---
title: "07. Idempotency & Retry Safety"
description: "Why dropped network responses make retries inevitable and dangerous, and how UNIQUE constraints with upserts, client idempotency keys, and deterministic worker IDs guarantee exact-once side effects."
keywords: ["idempotency", "idempotency key", "upsert", "ON CONFLICT", "unique constraint", "retries", "Stripe", "HTTP PUT", "POST", "deduplication"]
tags: ["system-design", "chapter-07", "idempotency", "correctness"]
sidebar_position: 8
---

# 07. Idempotency & Retry Safety

## Learning Objectives

By the end of this chapter, you will be able to:
1. Prove why clients **cannot distinguish** among a lost request, a mid-flight server crash, and a lost response.
2. Define **idempotency** formally and identify why HTTP `PUT`/`DELETE` are idempotent while `POST` is not.
3. Implement all three production idempotency mechanisms and know **exactly when to apply each**:
   - **Database `UNIQUE` Constraint + Upsert** (for stateful settings like votes)
   - **Client-Generated Idempotency Keys** (for append-only actions like payments and closed-round retries)
   - **Deterministic Composite IDs** (for async queue fan-out workers)

---

## 1. The Train Tunnel: Three Failures, One Error

Ben is riding a commuter train and taps **Vote for Pizza**.
1. His request crosses the network, hits Shard 2, and **successfully saves** his vote.
2. Half a second later, the train enters a tunnel—and the server's `200 OK` response **never reaches Ben's phone**.
3. His phone times out and displays **`! error`**.

From the phone's perspective, three completely different realities look **byte-for-byte identical**:
1. *Request never arrived* (dropped before reaching the server).
2. *Server crashed halfway* (before committing to disk).
3. *Saved cleanly, answer lost on the return trip.*

Because the vote might have been lost in cases 1 or 2, **retrying is the right behavior**. So Ben taps *Vote* three more times once signal returns—and now the `votes` table has **4 rows for Ben**, giving Pizza 4 votes from one person!

![The tunnel problem: three indistinguishable network failures cause 4 duplicate pizza rows](./diagrams/sd-07-tunnel-retry-duplicates.svg)

---

## 2. What Idempotency Means

> **An operation $f$ is *idempotent* if applying it multiple times produces the exact same system state as applying it once:**
> $$f(f(x)) = f(x)$$

On unreliable networks, retries are guaranteed. Rather than wishing duplicates away, we design every state-mutating operation so that **twice counts once**.

---

## 3. Tool 1: `UNIQUE` Constraint + Upsert (For Settings)

Originally, `POST /votes` acted like *"append a brand-new vote row."* Instead, model a vote as **a setting**: *Ben's current choice for Round 9* (`PUT` semantics—replace in place).

We enforce this directly inside the database engine—not just in application `if` checks, which suffer from race conditions:

```sql
-- 1. Enforce the invariant inside the database itself
ALTER TABLE votes
  ADD CONSTRAINT votes_one_per_round UNIQUE (user_id, round_id);

-- 2. Save every vote as an atomic upsert (insert or update in place)
INSERT INTO votes (user_id, group_id, round_id, restaurant)
VALUES ('ben', 42, 9, 'pizza')
ON CONFLICT (user_id, round_id)
DO UPDATE SET restaurant = EXCLUDED.restaurant;
```

Send `'pizza'` once or four times: there is still **1 row**. If Ben changes his mind to `'sushi'`, that exact row updates in place!

![UNIQUE constraint on (user_id, round_id) plus ON CONFLICT DO UPDATE collapses 4 duplicate rows into 1](./diagrams/sd-07-unique-constraint-upsert.svg)

---

## 4. Why Upsert Alone Breaks: The Closed-Round Edge Case

The next day, Ben votes at **`12:14:58`**, two seconds before voting closes at `12:15:00`. His vote saves cleanly on Shard 2, the response drops in the tunnel, and his phone retries at **`12:15:02`**.

What happens now? The server executes `if (round.isClosed()) reply("voting is closed")` *before* reaching the database! Even though **Ben's vote already counted at 12:14:58**, his phone displays *"Vote failed"* because the server had no way to recognize that the 12:15:02 request was a retry of the 12:14:58 attempt.

![Closed-round retry trap: Ben's 12:14:58 vote counted, but the 12:15:02 retry gets 'voting is closed'](./diagrams/sd-07-closed-round-retry-trap.svg)

---

## 5. Tool 2: Client-Generated Idempotency Keys

To solve both closed-round retries *and* actions that have no natural row to replace (like **charging a credit card `$12`**—without a key, retrying charges `$24`!), the client generates one random UUID (`key = "k7f2"`) per user intent and attaches it to every retry of that attempt:

1. **First arrival (`k7f2`):** Key not in `keys` store → execute vote (or `$12` Stripe charge), store `keys["k7f2"] = "vote counted"` in the **Shared Store**, and reply.
2. **Any retry (`k7f2`):** Server sees `k7f2` already in `keys` → **skip all database/payment work and immediately return the saved first answer** (`"vote counted"`), even after `12:15:00`!

This is exactly how payment processors like **Stripe** guarantee at-most-once charges (`Idempotency-Key` header).

```javascript
// Idempotent POST /votes combining idempotency key + database upsert
app.post('/votes', async (req, res) => {
  const ticket = req.cookies.ticket;
  const idemKey = req.headers['idempotency-key'];
  const user = await sharedStore.get(`session:${ticket}`);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  // 1. Check Shared Store for prior result of this exact intent
  const cachedReply = await sharedStore.get(`idem:${user}:${idemKey}`);
  if (cachedReply) {
    return res.status(200).json(JSON.parse(cachedReply));
  }

  // 2. Business rule check (only runs on first execution!)
  if (await isRoundClosed(req.body.groupId)) {
    return res.status(409).json({ error: 'voting is closed' });
  }

  // 3. Atomic DB upsert + cache invalidation
  const shard = getShard(req.body.groupId);
  await shard.upsertVote(user, req.body.groupId, req.body.roundId, req.body.restaurant);
  await redis.del(`results:group:${req.body.groupId}`);

  // 4. Persist response under idempotency key before returning
  const reply = { status: 'vote counted' };
  await sharedStore.set(`idem:${user}:${idemKey}`, JSON.stringify(reply), { EX: 86400 });
  res.status(200).json(reply);
});
```

![Idempotency keys stored in the shared store protect both late vote retries and Stripe payments](./diagrams/sd-07-idempotency-key-shared-store.svg)

---

## 6. Tool 3: Deterministic Keys for Queue Workers

Remember Chapter 06: if a background worker crashes after sending half of `200,000` notifications, the queue redelivers `"voting ended"` to another worker.

If that worker generated a *random* UUID while splitting the message, the second worker would generate a *different* UUID and send duplicates anyway!

Instead, the worker constructs a **deterministic ID from the domain identity itself**:
$$\text{id} = \text{round\_id} + \text{":"} + \text{member\_id} \quad (\text{e.g., } \texttt{r12-m1002})$$

Before sending, the worker checks `sent` in the Shared Store. If `r12-m1002` is already recorded, it skips sending—ensuring each member receives **at most one notification** even under at-least-once queue redelivery.

![Workers build deterministic round+member IDs so redelivered queue messages never send duplicate notifications](./diagrams/sd-07-deterministic-worker-dedup.svg)

---

## 7. Decision Guide: Which Tool When? (+ HTTP Semantics)

| Workload Pattern | Example | Right Idempotency Tool | Why |
|---|---|---|---|
| **Mutable setting** | Casting/changing one vote per round | **`UNIQUE` constraint + Upsert** | Naturally models replacement (`PUT` semantics) |
| **Append-only / Side effect** | Charging `$12`, or preserving late-retry response | **Client-generated random Idempotency Key** | Caches exact first response across retries |
| **Async fan-out expansion** | Expanding 1 event into `200k` alerts | **Deterministic Key (`round + member`)** | Re-running the split regenerates identical IDs |

Per the **HTTP specification (MDN)**: `GET`, `HEAD`, `PUT`, and `DELETE` are defined as **idempotent**, whereas `POST` and `PATCH` are **not guaranteed** idempotent unless you explicitly engineer them with keys or upserts.

![Idempotency decision guide and HTTP method specification summary](./diagrams/sd-07-idempotency-decision-matrix.svg)

---

## 8. Failure Modes & Design Trade-Offs

- **Race condition on concurrent retries with the same key:** If two identical retries arrive within 1 ms of each other before the first finishes writing `keys[k7f2]`, both could pass `if (key in keys)`. **Fix:** Acquire an atomic `SET NX` ("in-progress lock") on `idem:${key}` in Redis so the second concurrent retry gets `409 Conflict / Retry-After` or waits for the first to commit!
- **Key storage growth:** Storing every idempotency key forever fills RAM. **Fix:** Attach a bounded TTL (e.g., 24 hours for votes/payments) aligned with the maximum client retry window.

---

## 9. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why should the client—not the server—generate the random idempotency key?</summary>

**Answer:** If the server generated the key and returned it, and the response were lost in the tunnel, the client would never receive the key! Generating the key on the client before sending guarantees every retry of that user tap carries the exact same key.
</details>

<details>
<summary><strong>Question 2:</strong> Why does scoping an idempotency key by <code>(user_id, idempotency_key)</code> prevent cross-user security bugs?</summary>

**Answer:** If keys were global without user scoping, a malicious user could guess or replay another user's key to read their cached response or collide with their operation. Scoping by `user_id` isolates every tenant's idempotency namespace.
</details>

---

## Chapter Navigation

- **Previous:** [06. Message Queues & Background Workers](#docs_system-design_06-message-queues)
- **Next:** [08. Rate Limiting & Traffic Shaping](#docs_system-design_08-rate-limiting)
