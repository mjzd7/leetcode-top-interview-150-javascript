---
title: "03. Idempotency & Delivery Guarantees"
description: "Why retrying after a timeout without deduplication causes double payments, how atomic idempotency-key persistence creates effectively-once execution under at-least-once delivery, and how Stripe implements it."
keywords: ["idempotency key", "at-least-once", "at-most-once", "exactly-once", "atomic transaction", "Stripe idempotency"]
tags: ["distributed-systems", "idempotency"]
sidebar_position: 4
---

# 03. Idempotency & Delivery Guarantees

## Learning Objectives

By the end of this chapter, you will understand:
1. Why both **Option A (retry blindly)** and **Option B (never retry)** fail after a `2 s` timeout.
2. How an **idempotency key** committed atomically alongside wallet balances reduces `2×` network attempts to **`1×` side effect**.
3. The precise difference between **at-most-once**, **at-least-once**, and **exactly-once (effective)** delivery semantics—and why true exactly-once *network delivery* is impossible.

---

## 1. The Retry Dilemma After a `2 s` Timeout

Once Ben's payment times out at `2 s`, the App Server faces two miserable options:

![The retry dilemma: retrying blindly double-charges; never retrying loses money](./diagrams/ds-03-retry-dilemma.svg)

- **Option A — Retry Blindly:** What if Case ③ happened (the money moved, only the ACK was lost)? Retrying runs `Ben -$12, Amy +$12` a **second time**. Ben has `$16` left instead of `$28`; Amy has `$124` for one `$12` lunch!
- **Option B — Never Retry:** What if Case ① happened (the packet dropped before arrival)? Not retrying leaves Amy with `$100` while Ben thinks the network is broken—lost work!

We are trapped: **we must retry to avoid losing work, yet retrying duplicates completed work.** The solution is to borrow the design of an **elevator call button**: pressing `Up` ten times summons the elevator **once**, because repeated signals share one deduplicated state (`f(f(x)) = f(x)`).

---

## 2. Idempotency Key + Single Atomic Transaction

Before leaving Ben's phone on tap, the Evens client generates one unique random UUID—say `key = "p-7f3a"`—and attaches that exact key to the initial call **and every retry** of that tap.

On the Payments Server, Sam stores processed keys inside the **same ACID database transaction** as the wallet balances:

```python
# On Payments Server:
def on_payment(sender, receiver, amount, key):
    if key in db.keys:
        return db.keys[key]   # Already ran! Return saved result without charging again

    with db.atomic_transaction():
        db.debit(sender, amount)       # Ben: $40 -> $28
        db.credit(receiver, amount)    # Amy: $100 -> $112
        db.keys[key] = "done"          # Committed atomically with balances!

    return "done"
```

![Idempotency key saved in one atomic database transaction with balances](./diagrams/ds-03-idempotency-key-atomic.svg)

Trace why combining `(debit, credit, key)` into **one atomic write** is non-negotiable:
- **Crash before `COMMIT`:** Neither balances nor `key` were written. Safe to retry with `p-7f3a`—the retry executes the payment cleanly once.
- **Crash after `COMMIT` (or dropped ACK):** Both balances **and** `key = "p-7f3a"` are durable on disk. Any retry hits `if key in db.keys`, skips the debit/credit entirely, and returns `"done"`.

If Sam wrote balances first and saved the idempotency key in a separate second query, a crash *between* those two lines would credit Amy while leaving no key recorded—re-opening the double-charge bug! In production, payment APIs such as **Stripe (`Idempotency-Key` header)** follow this exact pattern, saving both HTTP status code and response body alongside the committed operation so retries replay the exact original outcome.

---

## 3. Delivery Guarantees Compared

Every messaging or RPC layer offers one of three semantics:

![Comparison of at-most-once, at-least-once, and effectively exactly-once guarantees](./diagrams/ds-03-delivery-guarantees.svg)

| Semantic | Rule | Behavior on Packet Loss | Behavior on ACK Loss | When Used in Production |
|---|---|---|---|---|
| **At-most-once** | Never retry | Work lost (`Amy stays $100`) | Work succeeded once (`0` or `1`) | Real-time telemetry / metrics where losing an occasional ping is harmless |
| **At-least-once** | Retry until acknowledged | Eventually delivered (`≥ 1`) | Executed **twice or more** (`Amy $124!`) | Raw message queues & HTTP retries *without* deduplication |
| **Exactly-once (Effect)** | **At-least-once delivery + Idempotent receiver** | Retried until delivered | Deduplicated via persisted key (`1×` effect: `Amy $112`) | Financial transfers, order placement, Stripe / Evens wallet |

> **Professor's Precision Check:** Over a physical network with packet loss and crashes, *"exactly-once packet delivery"* is mathematically impossible. What systems actually achieve is **at-least-once transport + idempotent execution** (often called *effectively-once processing*), where multiple attempts produce the observable state change of a single execution.

---

## 4. Production Nuances & Edge Cases

- **Scoped keys & payload hash checks:** Bind each `idempotency_key` to `(user_id, request_payload_hash)`. If a buggy client accidentally reuses `p-7f3a` for a different `$50` payment, reject with `422 Unprocessable / 409 Conflict` rather than silently replaying the `$12` `"done"` receipt!
- **Concurrent in-flight retries (row/key lock):** What if retry #2 arrives *while* attempt #1 is still halfway through `atomic_transaction()` (Case ④ slow server)? Acquire an `IN_PROGRESS` lock row on `key` (or serialize transactions via `INSERT INTO idempotency_keys ... ON CONFLICT DO NOTHING`) so the second request returns `409 Conflict (retry shortly)` or waits for the first commit rather than running in parallel.
- **Bounded key retention (TTL):** Idempotency keys cannot grow forever without bound. Stripe typically expires keys after `24 hours`; long-lived ledgers purge or archive keys after `7–30 days`, matching the maximum client retry window.

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose Sam stores idempotency keys in a fast in-memory Redis cache with no persistence while wallet balances live in PostgreSQL. How can a double payment still occur?</summary>

**Answer:** Two ways: (1) If the PostgreSQL payment commits and then the server crashes—or Redis evicts the key under memory pressure / restarts—before replying, a retry misses Redis, checks PostgreSQL (or rather skips checking and runs again), and charges Ben `$12` a second time. Only saving the key inside the **same durable ACID transaction** as the balances guarantees zero divergence under crashes.
</details>

<details>
<summary><strong>Question 2:</strong> Why is generating the idempotency key on the **server** upon receiving the payment useless for preventing double payments?</summary>

**Answer:** If the ACK from attempt #1 is lost (Case ③), Ben's phone retries the HTTP call. If the *server* generated a new key on each request arrival, attempt #2 would get a brand-new key (`k-9999`), pass deduplication, and double-charge Ben! The **initiator of the logical user intent** (Ben's phone per tap of "Pay") must create and hold the key across all retries.
</details>

---

## Chapter Navigation

- **Previous:** [02. Timeouts, Silence & Heartbeats](#docs_distributed-systems_02-timeouts-and-heartbeats)
- **Next:** [04. Replication, Quorums & Consistency](#docs_distributed-systems_04-replication-and-consistency)
