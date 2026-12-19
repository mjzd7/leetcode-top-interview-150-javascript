---
title: "02. Timeouts, Silence & Heartbeats"
description: "Why all four distinct failure modes produce identical silence to an outside observer, and why timeouts and heartbeats form a probabilistic failure detector rather than ground truth."
keywords: ["timeouts", "heartbeats", "failure detector", "FLP impossibility", "asynchronous network", "distributed systems"]
tags: ["distributed-systems", "failure-detection"]
sidebar_position: 3
---

# 02. Timeouts, Silence & Heartbeats

## Learning Objectives

By the end of this chapter, you will understand:
1. The **Four Indistinguishable Cases of Silence** across an asynchronous network.
2. How **timeouts** bound per-request latency while leaving request outcome strictly unknown.
3. How **heartbeats** detect probable node crashes—and why every failure detector is fundamentally an **educated guess** rather than mathematical certainty.

---

## 1. The Four Cases That All Look Identical: Silence

Suppose the Evens App Server sends `"pay Amy $12"` to the Payments Server and stops receiving bytes back. Inside the distributed system, **four completely different realities** could have happened:

![Four distributed failure cases that all produce identical silence](./diagrams/ds-02-four-cases-silence.svg)

1. **Case ① — Request Lost on the Way:** A flaky router dropped Ben's payment packet. The payments server never heard about it. Amy still has `$100`; Ben still has `$40`.
2. **Case ② — Payments Server Crashed Mid-Work:** The request arrived, and the payments server died before saving to disk. Balances are unchanged (`$100`, `$40`).
3. **Case ③ — Work Succeeded, Answer Lost:** The payments server atomically updated Ben to `$28` and Amy to `$112`, persisted it to disk, and sent `"done!"`—but the return packet dropped in transit. **The money already moved.**
4. **Case ④ — Server Just Slow:** The request queued behind a garbage-collection stop-the-world pause or slow disk flush; the payments server is processing it right now and will reply in `3 s`.

Look at the symmetry from the App Server's perspective: in all four cases, the wire stays quiet. **From the outside, a slow machine, a dead machine, and a dropped reply are observationally indistinguishable.**

---

## 2. Bounding the Wait: Timeouts + Heartbeats

Sam cannot leave Ben staring at an infinite loading spinner, nor wait indefinitely to notice whether the payments server has crashed. Sam adds **two complementary timers**:

```text
# Per-request timeout (on App Server):
1  on Ben taps Pay:
2    send to payments server
3    wait up to 2 s for answer
4    on timeout: outcome unknown!   # Ben is not stuck forever, but did Amy get $12?

# Background liveness probe (Heartbeat):
5  every 1 s (app server): expect a heartbeat
6    if 3 missed in a row:
7      mark payments server SUSPECTED DEAD
8  every 1 s (payments): send "I'm alive"
```

![Timeouts and heartbeats acting together as an unreliable failure detector](./diagrams/ds-02-timeout-and-heartbeats.svg)

Look carefully at what each timer actually guarantees:

| Mechanism | Scope | Interval (Example) | What It Actually Tells You | What It Cannot Prove |
|---|---|---|---|---|
| **Request Timeout** | One RPC (`pay`) | `2.0 s` | *"I waited `2.0 s` and still heard nothing; stop blocking the caller."* | Whether Cases ①, ②, ③, or ④ happened |
| **Heartbeat** | Machine health | Ping every `1 s`; fail after `3` missed (`3 s`) | *"I have not heard from this host in `3 s`; treat it as **suspected dead**."* | Whether the host actually died or is simply paused / partitioned |

---

## 3. Why Every Failure Detector Is Only a Guess

Beginners assume you can fix false alarms by tuning timers better: *"Why not wait 60 seconds instead of 3 seconds?"*

Wait `60 s`, and two bad things happen simultaneously: real crashes take a full minute to detect (leaving users staring at errors), **and** a `65 s` network stall or BGP flap still fools you anyway. Conversely, tighten the timeout to `100 ms`, and routine OS scheduling jitter causes false crash declarations every minute.

This is a deep theoretical boundary formalized by **Fischer, Lynch, and Paterson (FLP Impossibility, 1985)** and Chandra–Toueg failure detectors: in an **asynchronous network** (where message delay has no known finite upper bound $D_{\max}$), **no deterministic algorithm can tell a dead node from a slow node with 100% accuracy.** Every real-world timeout and heartbeat threshold therefore sits on a **false-positive vs detection-latency trade-off curve**—and later protocols like **Raft** and **idempotency keys** must be explicitly engineered to remain safe even when the failure detector guesses wrong.

---

## 4. Failure Modes & Production Pitfalls

- **Retrying silently on timeout without checking Case ③:** Assuming timeout equals failure (Case ①/②) is the #1 bug behind double charges in payment systems.
- **Synchronous cascading timeouts:** Setting HTTP client timeout higher than server thread-pool saturation time lets slow dependencies exhaust every worker thread (the classic cascading failure covered in [System Design Ch. 09](#docs_system-design_09-timeouts-retries-monitoring)).
- **Shared clock assumptions on lease timeouts:** Relying on elapsed seconds across servers when one JVM pauses for `5 s` during GC can leave a paused process thinking its leadership lease is still valid when another server already took over (we solve this in [Ch. 05 Consensus](#docs_distributed-systems_05-consensus-raft-and-paxos)).

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> After a 2-second request timeout, Sam writes `retry(payment)` immediately. For which of the Four Cases does that produce a catastrophic bug, and for which does it help?</summary>

**Answer:** Retrying repairs **Case ① (request dropped)** and **Case ② (crashed before commit)** safely. However, in **Case ③ (answer lost after commit)** it executes the payment a *second time*, stealing another `$12` from Ben. In **Case ④ (server still processing)**, retrying risks running both requests concurrently and double-charging too.
</details>

<details>
<summary><strong>Question 2:</strong> Why does Sam wait for **3 missed heartbeats** rather than declaring a server dead after 1 missed 1-second ping?</summary>

**Answer:** UDP/TCP packets experience single-packet loss and micro-burst queuing delays far more often than actual machine crashes. Requiring `k = 3` consecutive missed heartbeats reduces false-positive failovers dramatically (if single-ping drop probability is $p = 0.01$, three consecutive drops occur at $p^3 = 10^{-6}$ if independent) while keeping crash detection to `3 s`. Even then, it remains a *suspicion* (`Φ`-accrual or suspect state), never mathematical certainty.
</details>

---

## Chapter Navigation

- **Previous:** [01. Partial Failure & Service Separation](#docs_distributed-systems_01-partial-failure)
- **Next:** [03. Idempotency & Delivery Guarantees](#docs_distributed-systems_03-idempotency-and-delivery)
