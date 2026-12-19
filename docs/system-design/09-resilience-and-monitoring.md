---
title: "09. Timeouts, Backoff, Circuit Breakers & Monitoring"
description: "How a single slow microservice exhausts request slots into a cascading failure, and how timeouts, exponential backoff with jitter, circuit breakers, Google SRE's Four Golden Signals, logs, traces, and p99 protect the whole system."
keywords: ["cascading failure", "timeout", "exponential backoff", "jitter", "circuit breaker", "graceful degradation", "monitoring", "four golden signals", "p99", "tail latency", "distributed tracing"]
tags: ["system-design", "chapter-09", "resilience", "monitoring", "sre"]
sidebar_position: 10
---

# 09. Timeouts, Backoff, Circuit Breakers & Monitoring

## Learning Objectives

By the end of this chapter, you will be able to:
1. Trace how one slow downstream microservice triggers **thread/slot exhaustion** and a **cascading failure** across unrelated endpoints.
2. Combine **Timeouts**, **Exponential Backoff + Jitter**, and **Circuit Breakers (`Closed → Open → Half-Open`)** for **graceful degradation**.
3. Instrument a system using Google SRE's **Four Golden Signals** (Latency, Traffic, Errors, Saturation), **Logs**, and **Distributed Traces**.
4. Prove why **mean latency** hides severe outages and why **`p99` tail latency** is the essential SLA metric.

---

## 1. Cascading Failure: One Slow Part Takes Down Everything

Sam's growing engineering team extracts restaurant menus, ratings, and opening hours into a separate **Restaurant Service** (a **microservice**) so two teams can deploy independently.

One day at noon, the Restaurant Service does not crash cleanly—it **hangs**, taking **`30.0 seconds`** to respond.

Every web server holds a finite pool of concurrent **request slots** (worker threads, connection pool entries, or event-loop memory). Normally a slot returns in `0.2 s`. Now, every `GET /page` holds a slot hostage for `30 s` waiting on menus. Within seconds, **100% of slots are occupied**—so even `POST /votes`, which does *not even call the Restaurant Service*, cannot get a slot!

One slow dependency just triggered a **cascading failure** across the entire application—and Sam only finds out when users start complaining.

![Slow restaurant service (30s) fills all server request slots and blocks unrelated votes (cascading failure)](./diagrams/sd-09-cascading-failure-slots.svg)

---

## 2. Defense 1 & 2: Timeouts and Exponential Backoff + Jitter

### Never Wait Forever: Timeouts (`1 s`)
First, Sam adds a hard **`1 s` timeout** on calls to the Restaurant Service so request slots are freed promptly.

Wait—what happens if every server immediately retries the instant its `1 s` timeout fires? Because thousands of callers timed out together, they all slam the struggling Restaurant Service at the exact same millisecond—creating a **retry storm** that prevents it from ever recovering!

![Timeouts free request slots after 1s, but synchronized immediate retries trigger a retry storm](./diagrams/sd-09-timeouts-and-retry-storm.svg)

### Exponential Backoff + Jitter
To heal a struggling dependency instead of kicking it while it is down:
1. **Exponential Backoff:** Double the wait after each failure: **`1 s → 2 s → 4 s`** (capped at **4 tries maximum**).
2. **Jitter:** Add randomness to every backoff interval (as documented in the *Amazon Builders' Library*) so thousands of clients spread their retries smoothly over time instead of spiking in lockstep.
3. **Safety Rule:** **Only retry idempotent/safe calls!** Retrying `GET /menus` is safe; retrying `POST /votes` is safe *only* because Chapter 07 added an idempotency key.

![Exponential backoff (1s, 2s, 4s) with random jitter spreads retry spikes across time](./diagrams/sd-09-exponential-backoff-jitter.svg)

---

## 3. Defense 3: Circuit Breakers & Graceful Degradation

Suppose the Restaurant Service is completely dead. Even with timeouts and backoff (`4` tries × `1 s` + waits of `1 + 2 + 4 = 7 s`), every user page still wastes **`11 seconds`** waiting on a dead service!

Just like a fuse box in your house, a **Circuit Breaker** monitors consecutive failures and cuts the wire automatically:

| Breaker State | Behavior | Transition Trigger |
|---|---|---|
| **Closed** *(Normal)* | Calls pass through to Restaurant Service normally | **`5` consecutive failures** → trips **Open** |
| **Open** *(Fast Fail)* | Rejects calls in **`0 ms`**; server skips menus and shows **grey placeholder boxes** (**graceful degradation**) while votes run at `200 ms` | **`30 s` cooldown timer expires** → enters **Half-Open** |
| **Half-Open** *(Probe)* | Allows **1 single test request** through to check recovery | Probe succeeds → **Closed** · Probe fails → **Open** for another `30 s` |

```javascript
// Conceptual Circuit Breaker wrapper around Restaurant Service
class CircuitBreaker {
  constructor({ failureThreshold = 5, resetTimeoutMs = 30_000 } = {}) {
    this.state = 'CLOSED';
    this.failures = 0;
    this.nextAttemptAt = 0;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
  }

  async call(fn, fallback) {
    const now = Date.now();
    if (this.state === 'OPEN') {
      if (now < this.nextAttemptAt) return fallback(); // 0 ms graceful degradation
      this.state = 'HALF_OPEN';
    }
    try {
      const result = await fn();
      this.failures = 0;
      this.state = 'CLOSED';
      return result;
    } catch (err) {
      this.failures += 1;
      if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
        this.state = 'OPEN';
        this.nextAttemptAt = now + this.resetTimeoutMs;
      }
      return fallback();
    }
  }
}
```

![Circuit breaker state machine (Closed, Open 30s, Half-Open probe) and graceful degradation UI](./diagrams/sd-09-circuit-breaker-states.svg)

---

## 4. Monitoring: Four Golden Signals, Logs, and Traces

Up until now, Sam's monitoring system has been **angry users texting him**. Professional engineering requires knowing *before* users complain—and knowing *where* to look in seconds.

### Google SRE's Four Golden Signals
1. **Latency:** How long requests take (`ms` / `s`).
2. **Traffic:** Demand arriving per second (`req/s` vs `500/s` limit).
3. **Errors:** Rate of failed responses (`5xx`, timeouts, `429`s).
4. **Saturation:** How full each resource is (CPU %, memory %, request slots %).

### Signals vs. Logs vs. Distributed Traces
- **Metrics** tell you *that* something broke (`latency jumped at 12:00`).
- **Logs** tell you *what happened* (`12:00 menus 30 s`, `12:00 page 30 s`).
- **Distributed Traces** follow *one* slow request end-to-end across every service hop (`LB: 1 ms → server: 2 ms → cache: 1 ms → DB: 4 ms → restaurant service: 30 s`), pointing straight at the culprit!

![Monitoring dashboard with Four Golden Signals, structured logs, and distributed trace waterfall](./diagrams/sd-09-four-golden-signals-logs-traces.svg)

---

## 5. Why Averages Lie: `p99` Tail Latency

Suppose out of every `100` page loads:
- `98` pages finish in **`200 ms`**
- `2` pages stall for **`5,000 ms` (`5 s`)**—and one of them is Ben's!

Compute the arithmetic **mean (average)**:
$$\text{Mean} = \frac{98 \times 200\text{ ms} + 2 \times 5,000\text{ ms}}{100} = \frac{19,600 + 10,000}{100} = 296\text{ ms} \approx 300\text{ ms}$$

On a dashboard showing only averages, **`300 ms` looks completely healthy!**

Now compute the **99th percentile (`p99`)**—the latency within which `99` out of `100` requests finish. Because `2` out of `100` requests took `5 s`, lining all `100` requests up from fastest to slowest places the 99th request inside the slow tail: **`p99 = 5.0 s`**! At `1,000,000` users, `2%` means **`20,000` real people** staring at a frozen screen. Always alert on **`p95` and `p99`**, never averages alone.

![p99 tail latency exposes the 2% of requests taking 5s that a 300ms average hides](./diagrams/sd-09-p99-tail-latency.svg)

---

## 6. Failure Modes & Design Trade-Offs

- **Too-aggressive timeout:** Setting a `100 ms` timeout on a service whose normal `p99` is `150 ms` creates false failures and triggers constant retries (**self-inflicted DDoS**). Set timeouts comfortably above normal `p99` (`e.g., 1 s`).
- **Missing jitter:** Deterministic backoff (`1s, 2s, 4s`) without randomness merely shifts a retry storm forward by 1, 2, and 4 seconds.
- **Monitoring blind spots:** Watching only server CPU misses downstream 30 s network hangs unless you track **all Four Golden Signals** and **`p99`** per endpoint.

---

## 7. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why does a Circuit Breaker transition from <code>OPEN</code> to <code>HALF-OPEN</code> rather than staying open forever or jumping straight back to <code>CLOSED</code>?</summary>

**Answer:** Staying open forever would keep the feature degraded even after the Restaurant Service recovered. Jumping straight to `CLOSED` would slam a barely-recovered service with 100% of noon traffic at once, knocking it right back down. `HALF-OPEN` sends a single canary probe to verify health safely before reopening the floodgates.
</details>

<details>
<summary><strong>Question 2:</strong> If a page makes 5 independent parallel microservice calls and each call succeeds in 200 ms at $p_{99}$ (99% fast, 1% takes 5 s), roughly what percentage of pages experience at least one 5-second slow call?</summary>

**Answer:** $1 - (0.99)^5 \approx 4.9\%$! Tail latencies multiply across parallel fan-out calls—which is why large distributed architectures invest heavily in hedging, tight timeouts, circuit breakers, and `p99` monitoring.
</details>

---

## Chapter Navigation

- **Previous:** [08. Rate Limiting & Traffic Shaping](#docs_system-design_08-rate-limiting)
- **Next:** [10. The Whole System & Whiteboard Playbook](#docs_system-design_10-the-whole-system)
