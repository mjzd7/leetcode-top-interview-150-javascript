---
title: "08. Rate Limiting & Traffic Shaping"
description: "Why database unique constraints protect correctness but not server capacity against a 10,000 req/sec bot, and how a Token Bucket rate limiter placed in front of the Load Balancer enforces fair caps with HTTP 429."
keywords: ["rate limiting", "token bucket", "429 Too Many Requests", "bot mitigation", "burst capacity", "API gateway"]
tags: ["system-design", "chapter-08", "rate-limiting", "token-bucket"]
sidebar_position: 9
---

# 08. Rate Limiting & Traffic Shaping

## Learning Objectives

By the end of this chapter, you will be able to:
1. Distinguish **data correctness protection** (idempotency / `UNIQUE` constraints) from **compute capacity protection** (rate limiting).
2. Explain the **Token Bucket** algorithm (`capacity`, `refill rate`, `burst allowance`) mathematically and implement it cleanly.
3. Justify why the **Rate Limiter sits in front of the Load Balancer** rather than deep inside database handlers, and explain **HTTP `429 Too Many Requests`**.

---

## 1. The Pizza Bot: Correctness Saved, Capacity Destroyed

Early one morning, the app crawls to **`6.0 seconds` per page**. Someone wrote an automated bot firing `POST /votes` for Pizza **10,000 times per second**.

Notice what our Chapter 07 protections already achieved:
- The `UNIQUE (user_id, round_id)` constraint still holds the bot to **1 vote**—Pizza's tally is uncorrupted.

Yet every single one of those `10,000 req/s` still walks through the Load Balancer, runs server authentication, checks the idempotency store, and hits the database shard—starving legitimate human voters like Ben behind a 6-second queue!

**Adding more servers here is a sucker's bet:** you would only be paying cloud bills to serve one abusive bot.

![Pizza bot flooding 10,000 req/s stalls real users at 6 seconds even though unique constraints block duplicate votes](./diagrams/sd-08-pizza-bot-flood.svg)

---

## 2. The Token Bucket Algorithm

We need a traffic cap per caller—specifically, the **Token Bucket** algorithm used by systems like Amazon API Gateway:

- Each user (`ticket` or `user_id`) owns a virtual bucket with:
  - **Bucket Capacity ($B$):** **`10` tokens** (maximum burst).
  - **Refill Rate ($r$):** **`+1` token per second** (sustained average), capped at $B$.
- **Cost per Endpoint:**
  - `POST /votes` spends **`1` token**. If `tokens == 0`, reject immediately with **`429 Too Many Requests`**.
  - `GET /results` (page refreshes) spends **`0` tokens**, so open live scoreboards are never blocked.

### Watching the Numbers in Action
- **Normal human (Ben):** Taps once (or double-taps quickly). Uses `1–2` of `10` tokens; refills in 1–2 seconds; never sees an error.
- **Pizza Bot (`10,000 req/s`):**
  - **Second 1:** Drains its `10` starting tokens in 1 millisecond. The remaining **`9,990` requests** hit an empty bucket and receive instant **`429`** responses.
  - **Second 2+:** Allowed at most **`1` vote/second** (`r = 1/s`).

```javascript
// Lazy-refill Token Bucket (O(1) memory & O(1) time per user — no background timers!)
function allowRequest(bucket, nowSeconds, capacity = 10, refillPerSec = 1) {
  const elapsed = Math.max(0, nowSeconds - bucket.lastRefill);
  bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerSec);
  bucket.lastRefill = nowSeconds;

  if (bucket.tokens < 1) {
    return false; // Empty -> caller returns HTTP 429 Too Many Requests
  }
  bucket.tokens -= 1;
  return true;
}
```

> **Stanford Teaching Note on Lazy Refill:** Never spawn a background timer per user to drip `+1` token every second! With `1,000,000` users, that creates a million timer ticks per second. Instead, compute `elapsed * refillRate` **on demand** whenever a request arrives—$O(1)$ math, zero idle CPU.

---

## 3. Placement Matters: In Front of the Load Balancer

Notice *where* the Rate Limiter lives: **at the very front edge, before the Load Balancer and application servers**.

If you placed rate limiting inside the database layer, the bot's `9,990` doomed requests would still consume TCP sockets, TLS handshakes, Load Balancer bandwidth, and server threads before being rejected. Stopping them at the front gate keeps downstream servers, caches, and shards quiet, restoring Ben's latency straight back to **`200 ms`**.

![Token bucket rate limiter in front of the load balancer drops 9,990 bot requests with 429 while keeping Ben at 200 ms](./diagrams/sd-08-token-bucket-rate-limiter.svg)

---

## 4. Failure Modes & Design Trade-Offs

| Question | Trade-Off / Pitfall | Production Answer |
|---|---|---|
| **Rate limit by IP vs by User/Ticket?** | University dorms or corporate offices share one public NAT IP—IP-only limits punish innocent coworkers | Rate limit authenticated endpoints by **`user_id`/`ticket`**, plus a generous IP ceiling for unauthenticated routes |
| **Token Bucket vs Fixed Window?** | Fixed-window counters (`10 req/min`) suffer a **`2×` boundary spike** at `00:59` + `01:00` | Token Bucket (or Sliding Window Log) bounds bursts cleanly to `capacity` |
| **Distributed Rate Limiter State?** | Multiple edge nodes need shared counters | Store buckets in a **central Redis cluster** using an atomic Lua script (`read-refill-decrement` in one round trip) |

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> A user has a Token Bucket with capacity $B = 10$ and refill rate $r = 1\text{ token/s}$. Starting full, they sit idle for 1 hour, then fire a burst of 25 requests in 100 ms. How many succeed?</summary>

**Answer:** Exactly **10** requests succeed; **15** receive `429`. Sitting idle never accumulates more than the bucket's **capacity ($B = 10$)**—that ceiling is precisely what prevents long-idle bots from hoarding infinite burst power.
</details>

<details>
<summary><strong>Question 2:</strong> Why should a rate limiter response include a <code>Retry-After</code> HTTP header alongside status <code>429</code>?</summary>

**Answer:** Well-behaved mobile clients and SDKs use `Retry-After` to wait until a token refills rather than hammering the edge immediately in a tight retry loop.
</details>

---

## Chapter Navigation

- **Previous:** [07. Idempotency & Retry Safety](#docs_system-design_07-idempotency)
- **Next:** [09. Resilience & Monitoring](#docs_system-design_09-resilience-and-monitoring)
