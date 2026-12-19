---
title: "10. The Whole System & Whiteboard Playbook"
description: "Tracing one complete vote end-to-end across all nine architectural layers, running live fault-injection drills, and applying the Five Questions framework to any blank-whiteboard system design problem."
keywords: ["system design review", "end-to-end architecture", "fault injection", "whiteboard framework", "interview preparation"]
tags: ["system-design", "chapter-10", "synthesis", "whiteboard"]
sidebar_position: 11
---

# 10. The Whole System & Whiteboard Playbook

## Learning Objectives

By the end of this capstone chapter, you will be able to:
1. Trace a complete read and write request end-to-end across all **nine architectural components**.
2. Verify system resilience by running **simultaneous fault-injection drills** (server crash + dropped response + slow microservice + bot flood).
3. Apply the **Five Questions Blank-Whiteboard Framework** systematically to design any unfamiliar system from scratch.

---

## 1. One Vote: The Whole Trip

Every piece of Lunch Roulette is now in place—not because we memorized a diagram, but because every box earned its keep. Follow one user action across the entire board:

1. **Opening the App (`GET /page` + media):**
   - Static JavaScript bundles and `100 KB` photo previews load in milliseconds from the nearest **CDN Edge** (backed by **Object Storage**).
   - Dynamic counts come from the **stateless servers**, which check **Redis Cache** first (`1 ms` hit) and fall back to **Read Replicas** (`5 s` TTL).
   - Menu ratings come from the **Restaurant Service**, wrapped in a `1 s` **timeout**, **exponential backoff + jitter**, and a **Circuit Breaker**.
2. **Casting a Vote (`POST /votes`):**
   - Ben's phone attaches an **idempotency key** (`k7f2`) and taps *Vote*.
   - The **Token Bucket Rate Limiter** checks `bucket[ticket]` at the edge (`10` burst, `+1/s`), allowing Ben through while dropping bots with `429`.
   - The **Load Balancer** selects any healthy stateless server.
   - The server looks up `sessions[ticket] → ben` and checks `keys[k7f2]` in the **Shared Store**.
   - The **Shard Router** routes `group 42` via the **Consistent Hash Ring** to `Shard 2 Primary`, saves the vote with an atomic **upsert** (`ON CONFLICT DO UPDATE`), invalidates (`DEL`) the cached count in Redis, stores `keys[k7f2] = "vote counted"`, and replies **`200 OK`** in **`200 ms`**. Read replicas catch up moments later.
3. **Closing the Vote (`POST /close`):**
   - The server drops one `"voting ended"` message onto the **Message Queue** and replies `"done"` in `0.2 s`.
   - **Workers** fan out `200,000` notifications using deterministic IDs (`round + member`) and move permanent bounces to the **Dead Letter Queue**.
4. **Continuous Observability:**
   - The **Monitoring Dashboard** watches Latency (`p99`), Traffic, Errors, Saturation, Logs, and Distributed Traces every second.

![One vote end-to-end walkthrough across the complete Lunch Roulette system](./diagrams/sd-10-complete-architecture-walkthrough.svg)

---

## 2. Fault-Injection Drill: Breaking Everything at Once

Let us stress-test our architecture against **three simultaneous failures** during peak noon traffic:
1. **Server 2 crashes mid-noon:** Active `/health` probes remove Server 2 from the Load Balancer pool; Servers 1 and 3 carry all requests using the Shared Store for sessions—zero user logouts.
2. **Ben's train enters a tunnel on `POST /votes`:** His `200 OK` drops, his phone retries with key `k7f2`, the server matches `keys[k7f2]` in the Shared Store, and returns `"vote counted"` immediately—zero duplicate rows.
3. **The Restaurant Service slows to `30 s`:** After 5 consecutive `1 s` timeouts, the Circuit Breaker trips **Open** for `30 s`. Restaurant cards gracefully degrade to grey placeholders while **`POST /votes` continues running cleanly at `200 ms`**.

Look at the completed board once more: **every single box traces back to one specific incident.**

![Every architectural box mapped directly to the real incident it solves](./diagrams/sd-10-every-box-one-incident.svg)

---

## 3. The Five-Question Blank-Whiteboard Framework

Next time someone wipes a whiteboard clean and asks you to design a new system—whether it is a URL shortener, a ride-hailing dispatch engine, a chat service, or a ticketing queue—resist the urge to draw boxes right away. Answer these **five questions** out loud first:

![Five blank-whiteboard questions framework answered for Lunch Roulette](./diagrams/sd-10-five-whiteboard-questions.svg)

1. **What are we building?** *(Requirements & Core Invariant)*
   - State the essential rule in one crisp sentence: *"One vote per person per round, counted once, with live results and photo sharing."*
2. **How big?** *(Back-of-the-Envelope Estimation)*
   - Estimate scale and traffic shape: *"1,000,000 users spiking simultaneously at noon; 5 MB photos; 200k-member hot groups."*
3. **Where will it break first?** *(Bottleneck-Driven Evolution)*
   - Start with 1 server + 1 DB and step forward in causal order:
     `single server CPU → DB table scan & hot reads → DB single-disk SPOF & write wall → transoceanic blob latency → slow fan-out / duplicate retries / bot floods / cascading microservice hangs.`
4. **What are we trading?** *(Explicit Engineering Trade-Offs)*
   - Name the price of each optimization: *"We trade a few seconds of freshness (5 s cache TTL + replica lag) for 500× faster reads and high availability; we trade single-shard simplicity on Group 6 for cross-shard aggregation cached in Redis."*
5. **How will we know?** *(Observability & SLAs)*
   - Define how you verify health in production: *"Alert on `p99` vote latency, error rate, and saturation across the Four Golden Signals, backed by structured logs and distributed traces."*

---

## 4. Mastery Checklist: Can You Explain Each Box in One Sentence?

Before moving on to **Distributed Systems**, verify you can answer *"What breaks if I delete this box?"* for all nine components:

- **Load Balancer + Health Checks:** Without it, traffic cannot spread across stateless servers or route around crashed machines.
- **Shared Session Store:** Without it, horizontal servers forget logged-in users across Round Robin hops.
- **B-Tree Index:** Without it, filtered queries perform $O(N)$ full table scans (`2.0 s` instead of `4 ms`).
- **Redis Cache-Aside (+ Invalidation & TTL):** Without it, `5,000/s` identical reads hammer database CPU to `100%`.
- **Read Replicas + Failover:** Without it, one dead disk wipes availability and reads bottleneck on one machine.
- **Sharding + Consistent Hashing:** Without it, writes bottleneck on a single primary and resharding moves `80%` of keys.
- **Object Storage + CDN:** Without it, `5 MB` blobs choke database backups and cross-ocean trips take `12 s`.
- **Message Queue + Workers (+ DLQ):** Without it, slow `200k` fan-outs time out user HTTP requests.
- **Upsert + Idempotency Keys + Deterministic IDs:** Without it, normal network retries double-count votes, double-charge cards, or spam alerts.
- **Token Bucket Rate Limiter:** Without it, one `10,000 req/s` bot steals server capacity from real users.
- **Timeouts + Backoff/Jitter + Circuit Breaker + Golden Signals/`p99`:** Without it, one slow dependency cascades into a full outage that stays invisible behind misleading averages.

---

## Chapter Navigation

- **Previous:** [09. Timeouts, Backoff, Circuit Breakers & Monitoring](#docs_system-design_09-resilience-and-monitoring)
- **Back to Master Synthesis:** [One-Shot Master Synthesis](#docs_system-design_index)
