---
title: "14. Please Wait Your Turn"
description: "Deep dive into rate limiting: fixed window counters, sliding window log, Cloudflare's sliding window counter approximation, distributed counting, identity strategies, Stripe's layered limiters, exponential backoff, and the philosophy of fairness."
keywords: ["system design", "rate limiting", "token bucket", "fixed window", "sliding window", "Cloudflare", "Stripe", "exponential backoff", "API protection", "distributed systems"]
tags: ["system-design", "rate-limiting", "api-design", "distributed-systems", "cloudflare", "stripe"]
sidebar_position: 14
---

# 14. Please Wait Your Turn
## System Design Mastery — Chapter 14 (02:42:28 - 02:55:00)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `02:42:28 - 02:55:00`  
**Core Focus:** Rate limiting algorithms, their trade-offs, real-world implementations at Cloudflare and Stripe, and the client-server contract for graceful degradation.

---

## Executive Summary & Chapter Map

Rate limiting is the art of saying "please wait" so that one runaway client doesn't ruin the experience for everyone else. This chapter walks through the spectrum of designs:

| Section | Video Range | Core Idea |
|---------|-------------|-----------|
| **Why Rate Limiting Exists** | 02:42:31 – 02:44:52 | A single buggy loop can consume 2% of fleet capacity; 10 such loops = 20% waste. |
| **Fixed Window Counter** | 02:44:55 – 02:45:50 | Simple per-minute counter; boundary exploit allows 2× burst at minute rollover. |
| **Sliding Window Log** | 02:45:54 – 02:46:39 | Precise but stores every request timestamp → 80 GB for 1M customers at 10k/hr. |
| **Sliding Window Counter (Cloudflare)** | 02:46:41 – 02:48:49 | Two counters + weighted estimate; 0.003% error, 6% rate deviation, 2 numbers per customer. |
| **Distributed Counting** | 02:48:52 – 02:49:51 | Shared fast store (Redis); async background increments; local deny flags for hot keys. |
| **Identity: IP vs. Account** | 02:49:55 – 02:50:31 | IP blocks entire campuses; prefer API keys/accounts, fall back to IP for strangers. |
| **Stripe's Four-Layer Defense** | 02:50:32 – 02:52:24 | Request rate, concurrency, fleet reservation, load shedding — each guards a different failure mode. |
| **Operational Wisdom** | 02:52:27 – 02:53:36 | Launch in shadow mode, fail-open, return `Retry-After`, `X-RateLimit-*` headers. |
| **Client-Side Exponential Backoff** | 02:53:36 – 02:54:31 | 1s, 2s, 4s, 8s, 16s + jitter → 31s total after 5 retries, gentle on recovering services. |
| **Fairness & Next Chapter** | 02:54:34 – 02:55:00 | Explained limits feel like rules; silent limits feel like breakage. Teaser: concert ticket stampede. |

---

## Chapter Navigation

- **Previous:** [13. As You Type](#docs_system-design_13-As-You-Type)
- **Next:** [15. The Line for the Concert](#docs_system-design_15-The-Line-for-the-Concert)

---

## 1. Why Rate Limiting Exists — The Runaway Loop Problem [02:42:31]

> "Somewhere, right now, a program is stuck in a loop... asking a thousand times a second all night, very politely, without ever stopping to breathe." [02:42:31]

Every public API eventually faces clients that misbehave: bugs, greedy scrapers, or malicious floods. The service must decide **per request** whether to answer or politely refuse with **HTTP 429 Too Many Requests**.

### The Envelope Calculation [02:44:06]

Imagine an API with:

| Parameter | Value |
|-----------|-------|
| Customers | 100,000 |
| Fleet capacity | 50,000 req/s |
| Typical customer | handful of requests per minute |
| One runaway client | 1,000 req/s (2% of fleet) |
| 10 simultaneous runaways | 20% of fleet wasted |

![Runaway Loop Envelope](./diagrams/sd-ch14-runaway-loop.svg)

**Takeaway:** Without protection, a few mistakes starve legitimate traffic. Rate limiting protects **both the service and its well-behaved customers** from each other.

---

## 2. Fixed Window Counter — Simple but Flawed [02:44:55]

```
Algorithm: Fixed Window Counter
Limit: 100 requests per minute per customer
State: counter[customer][current_minute] += 1
Decision: if counter > limit → 429
Reset: at minute boundary, counter = 0
```

```mermaid
flowchart TD
    A["Request arrives"] --> B{"Local deny flag set?"}
    B -->|Yes| C["429 Too Many Requests"]
    B -->|No| D["Check sliding-window counter"]
    D --> E{"Estimated rate >= limit?"}
    E -->|Yes| F["Set local deny flag + 429"]
    E -->|No| G["Increment counter + allow 200"]
    C --> H["Client backs off exponentially"]
    F --> H
    G --> H
```

### Visual: Fixed Window Boundary Burst

![Fixed Window Boundary Burst](./diagrams/sd-ch14-fixed-window-burst.svg)

### The Famous Flaw [02:45:21]

At the boundary between two minutes, a client can send **200 requests in ~2 seconds**:

1. 100 requests at 12:00:59 (minute 0 counter empty → all allowed)
2. 100 requests at 12:01:00 (minute 1 counter starts at 0 → all allowed)

**Result:** 2× the intended rate for a brief window. For high-frequency APIs this is a real abuse vector.

---

## 3. Sliding Window Log — Precise but Expensive [02:45:54]

```
Algorithm: Sliding Window Log
Limit: 100 requests per 60-second rolling window
State: timestamps[customer] = sorted list of request times
On request:
  1. purge timestamps older than now - 60s
  2. if len(timestamps) >= limit → 429
  3. else append now, allow
```

### Memory Cost Analysis [02:46:20]

| Limit | Timestamps per customer | Bytes per timestamp | Memory per customer | 1M customers |
|-------|------------------------|---------------------|---------------------|--------------|
| 100/min | 100 | 8 | 800 B | 0.8 GB |
| 10,000/hr | 10,000 | 8 | 80 KB | **80 GB** |

**Verdict:** Precise, but **prohibitively expensive** at scale. We need a compromise.

---

## 4. Sliding Window Counter — Cloudflare's Clever Compromise [02:46:41]

> "Keep just two numbers per customer: the count for the previous minute and the count for the current minute." [02:46:96]

### Algorithm

```
State per customer:
  prev_count  — requests in previous full minute
  curr_count  — requests in current minute so far
  curr_minute_start — timestamp of current minute boundary

On request at time t:
  if t crossed into new minute:
      prev_count = curr_count
      curr_count = 0
      curr_minute_start = floor(t / 60) * 60
  
  # Weighted estimate of last 60 seconds
  elapsed = t - curr_minute_start          # seconds into current minute
  weight = (60 - elapsed) / 60             # fraction of previous minute covered
  estimated = prev_count * weight + curr_count
  
  if estimated >= limit: return 429
  else: curr_count += 1; return 200
```

### Walkthrough: Cloudflare's Example [02:47:16]

> Limit = 50 req/min. We're 15s into current minute. `curr_count = 18`, `prev_count = 42`.

```
elapsed = 15s
weight = (60 - 15) / 60 = 0.75
estimated = 42 * 0.75 + 18 = 31.5 + 18 = 49.5 < 50 → ALLOW
```

![Sliding Window Counter Estimation](./diagrams/sd-ch14-sliding-window-counter.svg)

### Production Validation [02:48:11]

Across **400M requests from 270,000 sources**:

| Metric | Value |
|--------|-------|
| Wrongly allowed / refused | 3 thousandths of 1% (≈12,000 / 400M) |
| Avg rate estimation error | ~6% |

**Two numbers per customer instead of a full log — cheap and nearly right.** This is the "view counting bargain" applied to rate limiting.

---

## 5. Distributed Counting — Where Do Counters Live? [02:48:52]

A large service runs on **hundreds of servers**; a single customer's requests can land on any of them.

### Naïve Per-Server Counters → Broken

If each server counts locally, a customer gets `limit × servers` effective quota.

### Shared Fast Store (Redis / Memcached) [02:49:13]

```
+----------------+     +----------------+
|   Server 1     |     |   Server 2     |
|  (increment)   |     |  (increment)   |
+-------+--------+     +-------+--------+
        |                       |
        v                       v
+-------------------------------+
|   Shared Counter Store        |
|   (atomic INCR, TTL)          |
+-------------------------------+
```

**Latency cost:** Every request pays a round-trip to the store.

### Cloudflare's Optimization: Async Counting + Local Deny Flags [02:49:27]

1. **Background increments** — the request doesn't wait for the store; counting happens asynchronously.
2. **Local deny flag** — once a customer exceeds the limit, a flag is set in each server's memory (with TTL). Subsequent requests are refused **locally** without touching the shared store.

```
Request → check local flag → if set: 429 immediately
                ↓
         async increment shared counter
                ↓
         if counter > limit: set local flag (TTL = window)
```

**Result:** Hot offenders are blocked at the edge with zero added latency.

---

## 6. Identity — Who Is a Customer? [02:49:55]

| Strategy | Pros | Cons |
|----------|------|------|
| **IP Address** | Works for anonymous callers | NAT / mobile carriers → thousands share one IP; one abuser blocks a campus |
| **API Key / Account** | Precise per-application quotas | Requires authentication |
| **Hybrid** | Keys for known clients, IP fallback for strangers | Extra logic |

**Best practice:** Count by **account / API key** wherever possible; fall back to IP only for unauthenticated endpoints.

---

## 7. Stripe's Layered Rate Limiting — Defense in Depth [02:50:32]

> "Rate limiting as several different tools, each guarding against a different kind of trouble." [02:50:45]

Paul Tarjan (Stripe, 2017) described **four independent limiters**:

| Layer | What It Guards | Example Config |
|-------|----------------|----------------|
| **1. Request Rate Limiter** | Too many *quick* requests per second | 100 req/s per user |
| **2. Concurrency Limiter** | Too many *slow/expensive* requests in flight | 20 concurrent requests |
| **3. Fleet Capacity Reservation** | Low-priority traffic starving critical work | Reserve 20% for payments |
| **4. Load Shedding (Last Resort)** | Workers themselves overloaded | Shed test → reads → writes → payments last |

### Visual: Stripe's Four-Layer Defense

![Stripe's Four-Layer Defense](./diagrams/sd-ch14-stripe-layers.svg)

#### Layer 1: Request Rate [02:50:55]
- Did **most of the work** (millions of blocked requests/month, mostly from test programs).

#### Layer 2: Concurrency [02:51:13]
- Protects against **pile-up of slow, expensive requests** hogging workers.
- Example: 20 simultaneous requests per user.

#### Layer 3: Fleet Reservation [02:51:35]
- Reserve a slice of capacity (20%) for **critical paths** (charging a card).
- If non-critical traffic tries to exceed the remaining 80%, it's turned away.

#### Layer 4: Load Shedding [02:52:00]
- Triggered when **workers are overloaded**.
- Shed in priority order: **test traffic → simple reads → other writes → critical payments**.
- Activated only ~100 times/month — exactly how a last line of defense should behave.

---

## 8. Operational Wisdom — Launching Limiters Safely [02:52:27]

Tarjan's practical checklist:

1. **Shadow Mode First** — deploy each limiter in "record only" mode. Log what *would* have been blocked without actually blocking. Observe impact before going live.
2. **Fail-Open** — if the limiter itself breaks (e.g., Redis down), **allow requests through** rather than refusing everything. A broken limiter must not become a denial-of-service vector.
3. **Explain the Refusal** — every 429 response should include headers telling the client what happened and when to retry:
   - `Retry-After: <seconds>`
   - `X-RateLimit-Limit: <max>`
   - `X-RateLimit-Remaining: <remaining>`
   - `X-RateLimit-Reset: <unix-timestamp>`

> "A limit that's explained feels like a rule. A limit that's silent feels like a broken service." [02:54:25]

---

## 9. Client-Side Exponential Backoff — The Polite Conversation [02:53:36]

A well-behaved client, when told to wait, **waits sensibly**:

```
wait = base * 2^attempt + jitter
base = 1 second
attempt = 0, 1, 2, 3, 4...
jitter = random(0, base)  # prevents thundering herd
```

### Backoff Schedule [02:53:44]

| Attempt | Base Wait | + Jitter (max) | Cumulative |
|---------|-----------|----------------|------------|
| 1 | 1 s | ~0.5 s | ~1.5 s |
| 2 | 2 s | ~1 s | ~4.5 s |
| 3 | 4 s | ~2 s | ~10.5 s |
| 4 | 8 s | ~4 s | ~22.5 s |
| 5 | 16 s | ~8 s | **~46.5 s** (video says 31s without jitter) |

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Service
    C->>S: Request
    S-->>C: 429 Too Many Requests + Retry-After: 1s
    C->>S: Retry after wait 1s + jitter
    S-->>C: 429 Too Many Requests + Retry-After: 2s
    C->>S: Retry after wait 2s + jitter
    S-->>C: 429 Too Many Requests + Retry-After: 4s
    C->>S: Retry after wait 4s + jitter
    S-->>C: 429 Too Many Requests + Retry-After: 8s
    C->>S: Retry after wait 8s + jitter
    S-->>C: 429 Too Many Requests + Retry-After: 16s
    C->>S: Retry after wait 16s + jitter
    S-->>C: 200 OK
```

> "After five refusals... waited one plus two plus four plus eight plus 16 seconds, which is 31 seconds in total." [02:53:55]

**Why this works:** Long enough for a struggling service to recover, short enough that a human barely notices.

![Exponential Backoff Timeline](./diagrams/sd-ch14-exponential-backoff.svg)

---

## 10. Fairness — The Philosophy of Rate Limiting [02:54:34]

Rate limiting is **less about refusing and more about fairness**:

- Keep one runaway program from spoiling the evening for everyone else.
- Protect the most important work when things get tight.
- Tell people clearly when to come back.

**Explained limit = rule.** **Silent limit = broken service.** People respond to the two very differently.

---

## 11. Teaser — When Everyone Wants the Same Thing [02:54:44]

> "Some days, the problem is the opposite. One thing, scarce and precious, and millions of people wanting it in the very same minute. In November 2022, millions of people tried to buy the same concert tickets on the same morning."

**Next chapter:** *The Line for the Concert* — handling flash crowds, virtual queues, and fairness at massive scale.

---

## Summary of Algorithms Compared

| Algorithm | Memory / Customer | Precision | Complexity | Used By |
|-----------|-------------------|-----------|------------|---------|
| Fixed Window Counter | 1 counter (8 B) | Low (2× burst at boundary) | O(1) | Simple internal tools |
| Sliding Window Log | N timestamps (8N B) | Perfect | O(N) purge | Low-volume, high-value APIs |
| Sliding Window Counter (Cloudflare) | 2 counters (16 B) | ~6% rate error, 0.003% wrong decisions | O(1) | High-scale edge (Cloudflare) |
| Token Bucket (previous lecture) | 2 numbers (tokens, last_refill) | Smooth burst allowance | O(1) | General purpose rate limiting |

---

## Key Takeaways

1. **Rate limiting is mandatory** for any public API — without it, a single buggy client can consume disproportionate resources.
2. **Fixed window is easy but flawed** — the minute-boundary burst is a real exploit.
3. **Sliding window log is precise but expensive** — memory scales with request rate.
4. **Cloudflare's sliding window counter** gives **near-perfect precision with O(1) memory** — a brilliant engineering compromise validated on 400M requests.
5. **Distributed counting needs a shared store** — but async background increments + local deny flags keep latency low.
6. **Identify by API key/account, not IP** — IP-based limits punish innocent bystanders behind NAT.
7. **Layer your defenses** — Stripe's four limiters each address a distinct failure mode (rate, concurrency, priority, overload).
8. **Fail-open, launch in shadow, communicate clearly** — `Retry-After` and `X-RateLimit-*` headers turn a 429 from "broken" into "please wait 3 seconds".
9. **Clients must back off exponentially with jitter** — prevents thundering herds and gives the service breathing room.
10. **Fairness is the goal** — explained limits build trust; silent limits breed frustration.

---

## Further Reading & References

- **Cloudflare Blog:** *"Counting Things"* by Julien De Gaa (June 2017) — sliding window counter design.
- **Stripe Blog:** *"Rate Limiters"* by Paul Tarjan (March 2017) — four-layer defense in depth.
- **RFC 6585** — HTTP 429 status code definition.
- **RFC 8470** — `Retry-After` header semantics.
- **Previous lecture:** Token Bucket algorithm (Chapter 13? Actually backend lecture on this channel).

---

*End of Chapter 14. Next: Chapter 15 — The Line for the Concert.*