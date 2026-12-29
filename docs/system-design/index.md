---
title: "System Design — One-Shot Master Synthesis"
description: "Complete first-principles guide to modern web system design: growing a single-server application from 10 users to 1,000,000 concurrent users by introducing each architectural component only when a concrete failure demands it."
keywords: ["system design", "scalability", "load balancer", "caching", "sharding", "consistent hashing", "CDN", "message queue", "idempotency", "rate limiting", "circuit breaker", "monitoring", "p99"]
tags: ["system-design", "architecture", "master-synthesis"]
sidebar_position: 0
---

# System Design — One-Shot Master Synthesis

> *"Every box in an architecture diagram is scar tissue from a real production failure. Never memorize the diagram—learn the failure that forced each box into existence."*

After forty years of teaching computer systems at Stanford, the single mistake I see smart engineers make most often in both production design reviews and whiteboard interviews is **starting from the finished cathedral**. They walk up to a blank whiteboard and immediately draw a CDN, an API gateway, three microservices, a Redis cluster, Kafka, and four database shards—before they have even written down what the application does or where the first bottleneck appears.

When you memorize a complex diagram without understanding the causal chain behind it, any unexpected constraint from an interviewer or a production outage collapses your design.

This guide takes the opposite approach. We will take one deceptively simple application—**Lunch Roulette**, a group voting app where teammates and online communities decide where to eat at noon—and grow it from **10 coworkers** to **1,000,000 concurrent users**. At each order-of-magnitude jump, the system breaks in a specific, measurable way. Only then do we introduce the single architectural mechanism that repairs it.

![Lunch Roulette complete end-to-end architecture](./diagrams/sd-00-full-map-teaser.svg)

---

## The Complete Map: Nine Ideas in Three Acts

Every scalable web architecture rests on **nine core ideas** organized into three progressive acts:

| Act | Scale Regime | Core Question | The Ideas |
|---|---|---|---|
| **Act I · One Server** | `10` users | How does one user tap travel to disk and back, and how do we measure health? | **1.** Client · Server · API · Database (`200 ms`, `500 req/s`) |
| **Act II · More Users** | `10,000 → 1,000,000` users | What breaks as traffic, rows, writes, and file sizes grow by $10^5\times$? | **2.** Load Balancers & Stateless Servers · **3.** B-Tree Indexes & Cache-Aside · **4.** Read Replicas & Sharding · **5.** Object Storage & CDNs |
| **Act III · When Things Go Wrong** | Planetary scale & adversarial traffic | How do we stay fast and correct under slow jobs, network drops, bots, and partial failures? | **6.** Message Queues & Workers · **7.** Idempotency · **8.** Token Bucket Rate Limiting · **9.** Timeouts, Backoff+Jitter, Circuit Breakers & Monitoring |

![System design: nine ideas in three parts](./diagrams/sd-00-nine-ideas-roadmap.svg)

---

## One-Shot Synthesis: How Every Failure Forces One Box

If you read nothing else before an interview or architecture review, study this causal chain. Every box below was earned by a concrete failure:

| Stage & Scale | What Broke | Observable Symptom | Architectural Fix | Trade-Off Introduced |
|---|---|---|---|---|
| **Baseline** (`10` users) | Manual 20-minute lunch debate | — | Single HTTP server + SQL `votes` table (`200 ms`, `500 req/s`) | Single machine limits |
| **Noon Rush** (`10k` users) | 1 server capped at `500 req/s` | CPU `100%`, `8 s` latency, `503 Service Unavailable` | **Load Balancer** (Round Robin + `/health` checks) + horizontal server replicas | In-memory sessions break across servers |
| **Sticky Logout** (`100k` users) | Server 1 holds Ben's session; Server 2 rejects him | Random logouts on next request | **Stateless Servers + Shared Store** (externalize session state) | Extra network hop (`<1 ms`) per auth check |
| **Full Scan** (`1M` rows) | `WHERE group_id = 42` scans all `1,000,000` rows | `2.0 s` per query, DB CPU `100%` | **B-Tree Index** (`CREATE INDEX ON votes(group_id)` → `3` steps, `4 ms`, $500\times$ faster) | Slower writes (index update) + disk space |
| **Viral Polls** (`5k` req/s) | 5,000 fans re-count `Pizza: 247` every second | Repeated `COUNT(*)` saturates DB CPU | **Redis Cache-Aside** (`1 ms` hit) + **Invalidation on write + 5s TTL** | Stale reads up to TTL window if delete fails |
| **Sole DB Crash** (`1M` users) | Single disk fails at 3:00 AM; reads overwhelm 1 DB | Complete outage & data loss | **Primary + Read Replicas** + automatic failover + **Read-Your-Writes** | Replication lag (eventual consistency) |
| **Write Wall** (`12:00` spike) | All writes funnel through 1 primary (`3 s` per vote) | Replicas cannot share write load | **Sharding** (`shard = group % 4`) + **Hot-Key Split** (`member % 4` for Group 6) | Cross-shard aggregation needed for hot groups |
| **Resharding** (`4 → 5` shards) | Modulo `group % N` relocates `16 / 20 = 80%` of keys | Massive data migration storm | **Consistent Hashing Ring** with virtual nodes (~$1/5 = 20\%$ moved) | Ring metadata + routing indirection |
| **Media Bloat** (`5 MB` photos) | Blobs choke DB backups & Pacific RTT hits `12 s` | `98%` CPU pushing bytes; `12 s` Tokyo load | **Object Storage (S3)** (`5 MB` + `100 KB` preview) + **CDN Edge Caching** (`~1 s`) | CDN only helps identical static/public assets |
| **200k Alerts** (`POST /close`) | Server tries sending 200,000 notifications before replying | Request times out; creator retries → duplicate alerts | **Message Queue + Worker Pool + Dead Letter Queue (DLQ)** (`0.2 s` ack) | At-least-once delivery → workers can double-send |
| **Train Tunnel** (dropped ACKs) | Vote/payment succeeds, ACK drops → client retries 4× | `4` duplicate vote rows or `$24` double charge | **Upsert (`UNIQUE` + `ON CONFLICT`)** + **Idempotency Keys** + **Deterministic Worker IDs** | Must persist key results in shared store |
| **Pizza Bot** (`10k` req/s flood) | Bot floods votes; `UNIQUE` stops ballot stuffing, not CPU | Legitimate votes stall at `6 s` behind bot queue | **Token Bucket Rate Limiter** (`10` burst, `+1/s`, `429` fast-reject before LB) | Must tune burst/refill to avoid false `429`s |
| **Slow Dependency** (`30 s` stall) | Restaurant service hangs; servers exhaust all request slots | **Cascading failure** blocks unrelated `POST /votes` | **Timeouts (`1 s`) + Exponential Backoff (`1s, 2s, 4s`) + Jitter + Circuit Breaker (`5` fails → `30 s` open)** | Temporary degraded UI (grey placeholder boxes) |
| **Blind Operations** | Sam learns about outages from angry user texts | Mean latency `300 ms` hides `5 s` pain for `2%` of users | **Four Golden Signals** (Latency, Traffic, Errors, Saturation) + **Logs + Traces + `p99`** | Instrumentation & storage overhead |

---

## End-to-End Trace: One Vote Across the Mature System

When all nine ideas are working in concert, follow a single tap from Ben's phone to storage and back:

1. **Static Media Fetch**: Ben opens *Lunch Roulette*. HTML, JS bundles, and `100 KB` restaurant preview photos load from the nearest **CDN edge** (populated lazily from **Object Storage**).
2. **Dynamic Page & Graceful Degradation**: Ben's phone fetches live counts from the **API servers** (which read **Redis Cache**, falling back to **Read Replicas**) and menus from the **Restaurant Service** guarded by a `1 s` **timeout**, **exponential backoff + jitter**, and a **Circuit Breaker** that shows grey placeholders if the service is open.
3. **Edge Protection**: Ben taps *Vote*. His phone attaches a client-generated **idempotency key** (`k7f2`). The request hits the **Rate Limiter** first (`bucket[ticket]` has tokens → passes; a bot at `10,000 req/s` receives instant `429`).
4. **Stateless Routing**: The **Load Balancer** forwards the request to any healthy **stateless server** (`Server 2` crashed earlier; `/health` already removed it from rotation).
5. **Deduplication & Sharded Write**: `Server 2` (or `1`/`3`) resolves `sessions[ticket] = ben` and checks `keys[k7f2]` in the **Shared Store**. Seeing a fresh key, the **Shard Router** maps `group 42` via the **Consistent Hash Ring** to `Shard 2 Primary`, executes an idempotent **upsert** (`ON CONFLICT DO UPDATE`), deletes the stale Redis count (**cache invalidation**), records `keys[k7f2] = "vote counted"`, and replies in **`200 ms`**.
6. **Async Fan-Out & Observability**: When the creator closes Group 6, the server drops one message onto the **Message Queue** (`0.2 s` reply), **workers** fan out `200,000` notifications using deterministic IDs (`round + member`), and the **Monitoring Dashboard** tracks `p99` latency, traffic, errors, saturation, logs, and distributed traces continuously.

![One vote: the whole trip end-to-end walkthrough](./diagrams/sd-10-complete-architecture-walkthrough.svg)

---

## Every Box Equals One Incident

Notice how clean the final topology becomes when every component is tied directly to the failure it prevents:

![Every box maps to one production incident](./diagrams/sd-10-every-box-one-incident.svg)

---

## Back-of-the-Envelope & Latency Reference Numbers

Keep these empirical benchmarks in working memory—they govern whether a proposed design is physically feasible:

| Operation / Metric | Typical Value | Design Implication |
|---|---|---|
| **In-memory cache hit (Redis)** | `~0.5 – 1 ms` | Absorb `5,000+` hot reads/sec without touching disk |
| **B-Tree indexed SQL lookup** (`1M` rows) | `~4 ms` ($\approx 3\text{–}4$ tree levels) | $500\times$ faster than a `2.0 s` full table scan |
| **Single server capacity** (typical app) | `~500 req/s` (`200 ms` RTT) | Trigger point for horizontal scaling + Load Balancer |
| **Sequential disk read (1 MB)** | `~20 ms` (Norvig table) | Why keeping `5 MB` photos inside relational rows stalls backups |
| **Transoceanic packet RTT (US ↔ Europe)** | `~150 ms` (US ↔ Tokyo higher) | $50$ uncached image round trips compound into `12 s` page loads |
| **Token bucket parameters (example)** | `10` burst, `+1/s` refill | Absorbs human double-taps while capping bots to `1 req/s` |
| **Resilience budget (example)** | `1 s` timeout, `1s+2s+4s` backoff | Max `11 s` worst-case before **Circuit Breaker** (`5` fails → `30 s` open) short-circuits to `0 ms` |
| **Tail latency vs Mean** | `98 × 200ms + 2 × 5000ms` | Mean looks benign (`~300 ms`), while **`p99 = 5,000 ms`** exposes real user pain |

---

## The Five Questions for Any Blank Whiteboard

Whenever you start a new system design from scratch, answer these five questions out loud before drawing a single box:

![Five questions framework for any blank whiteboard](./diagrams/sd-10-five-whiteboard-questions.svg)

1. **What are we building?** *(Requirements)* — Define the exact core invariant (e.g., *one vote per person per round, counted once*).
2. **How big?** *(Estimation)* — Pin concrete numbers for users, peak QPS, row count, and payload sizes (e.g., *1,000,000 users spiking at noon*).
3. **Where will it break first?** *(Bottlenecks)* — Walk sequentially: first CPU/throughput on one server, then DB scans & hot reads, then DB write limits, then media distance, then partial failures.
4. **What are we trading?** *(Trade-offs)* — Explicitly state what you sacrifice for speed or availability (e.g., *a few seconds of stale cache/replica freshness*).
5. **How will we know?** *(Observability)* — Name the exact metric that proves your SLA holds (e.g., *`p99` vote latency, error rate, and saturation*).

---

## Complete Chapter Syllabus

Work through the chapters in sequence to build each layer from first principles, complete with code, math, failure analyses, and seminar problems:

| Chapter | Title | Core Systems & Concepts | Link |
|---|---|---|---|
| **00** | Foundations: Why Every Box Exists | Problem-driven architecture, three-act roadmap, scaling mindset | [Chapter 00 — Foundations](#docs_system-design_00-overview) |
| **01** | One Request: Client, Server, API & DB | HTTP verbs, API contracts, relational persistence, latency vs throughput | [Chapter 01 — One Request](#docs_system-design_01-one-request) |
| **02** | Scaling Out: Load Balancers & Statelessness | Vertical vs horizontal scaling, Round Robin, health checks, shared session stores | [Chapter 02 — Scaling Out](#docs_system-design_02-scaling-out) |
| **03** | Indexes & Caching | Full table scans vs B-Trees, Redis cache-aside, invalidation & TTL | [Chapter 03 — Indexes & Caching](#docs_system-design_03-indexes-and-caching) |
| **04** | Replicas & Sharding | Primary-replica failover, replication lag, read-your-writes, sharding, hot keys, consistent hashing | [Chapter 04 — Replicas & Sharding](#docs_system-design_04-replicas-and-sharding) |
| **05** | Object Storage & CDNs | Blob separation (S3), thumbnails, speed-of-light RTTs, edge caching boundaries | [Chapter 05 — Object Storage & CDNs](#docs_system-design_05-object-storage-and-cdn) |
| **06** | Message Queues & Background Workers | Sync vs async split, producers/consumers, at-least-once delivery, Dead Letter Queues | [Chapter 06 — Message Queues](#docs_system-design_06-message-queues) |
| **07** | Idempotency & Retry Safety | Tunnel retries, `UNIQUE` + upsert, idempotency keys, deterministic worker IDs, HTTP methods | [Chapter 07 — Idempotency](#docs_system-design_07-idempotency) |
| **08** | Rate Limiting & Traffic Shaping | Bot floods, token bucket bursts & refill, HTTP `429`, edge placement | [Chapter 08 — Rate Limiting](#docs_system-design_08-rate-limiting) |
| **09** | Resilience & Monitoring | Cascading slot exhaustion, timeouts, backoff + jitter, circuit breakers, SRE Golden Signals & `p99` | [Chapter 09 — Resilience & Monitoring](#docs_system-design_09-resilience-and-monitoring) |
| **10** | The Whole System & Whiteboard Playbook | Full request trace, fault-injection drills, 5-question interview framework | [Chapter 10 — The Whole System](#docs_system-design_10-the-whole-system) |
| **11** | The Nine Core Concepts of System Design | Standalone zero-prerequisite lecture: API design, data modeling, networking, indexing, caching, sharding, consistent hashing, CAP/PACELC, numbers to know + embedded Archify blueprints | [Chapter 11 — Nine Core Concepts](#docs_system-design_11-Nine-Core-Concepts) |

Start with [Chapter 00 — Foundations: Why Every Box Exists](#docs_system-design_00-overview).
