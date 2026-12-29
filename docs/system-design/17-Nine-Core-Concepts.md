---
title: "17. The Nine Core Concepts of System Design"
description: "A self-contained single-lesson lecture synthesizing all nine building blocks of system design—API design, data modeling, networking, indexing, caching, sharding, consistent hashing, CAP/PACELC, and back-of-the-envelope math—illustrated through Glimpse, a photo-sharing app, with inline diagrams and interactive Archify blueprints."
keywords: ["system design", "core concepts", "API design", "cursor pagination", "JWT", "data modeling", "ACID", "normalization", "SSE", "WebSockets", "CDN", "B-tree indexing", "caching", "cache stampede", "sharding", "consistent hashing", "CAP theorem", "PACELC", "latency numbers", "Archify"]
tags: ["system-design", "architecture", "lecture", "core-concepts", "archify"]
sidebar_position: 17
---

# 17. The Nine Core Concepts of System Design
## System Design Mastery — Chapter 17 (Self-Contained Lecture)

**Core Focus:** A single-page, zero-prerequisite lecture covering the nine fundamental building blocks behind modern large-scale systems—Instagram, Uber, Ticketmaster, and everything in between—taught through a running case study: **Glimpse**, a photo-sharing application.

> **Interactive Archify Blueprints:** Explore the finished system in three validated, zoomable Archify diagrams right alongside this lecture:
> - [Glimpse Complete System Architecture (Archify)](./diagrams/glimpse-system.html)
> - [Glimpse End-to-End Data Flow (Archify)](./diagrams/glimpse-dataflow.html)
> - [Glimpse Request Sequence — Cache-Aside, Stampede Guard & SSE Push (Archify)](./diagrams/glimpse-cache-feed.html)

---

## Executive Summary & Chapter Map

Most engineers do not stumble in system design because they know nothing. They stumble because their fundamentals are **spiky**: strong in one corner, with wide gaps in the basics. Whenever you casually propose a component (*“let’s add a cache”*), an experienced reviewer immediately asks the next logical question (*“what happens when that entry expires?”*).

This chapter gathers all **nine core concepts** into one coherent story. We start with a single phone calling a single server for **Glimpse** (upload a photo, scroll a live feed, tap a heart, receive a real-time notification), and introduce each concept at the exact moment the previous design breaks.

```mermaid
flowchart LR
    C1["1. API Design"] --> C2["2. Data Modeling"] --> C3["3. Networking"]
    C3 --> C4["4. Indexing"] --> C5["5. Caching"] --> C6["6. Sharding"]
    C6 --> C7["7. Consistent Hashing"] --> C8["8. CAP & PACELC"] --> C9["9. Numbers to Know"]
```

| Section | Core Concept | The Question It Answers |
|---------|-------------|------------------------|
| **1** | **API Design** | How do clients speak to servers safely without duplicating live feed items? |
| **2** | **Data Modeling** | How should we structure, join, and persist data before reaching for exotic stores? |
| **3** | **Networking Essentials** | Which protocol is the cheapest that works, and how do bytes cross oceans? |
| **4** | **Indexing** | How do we locate one user’s posts among billions of rows in milliseconds? |
| **5** | **Caching** | How do we protect the database from hot reads—and survive key expiration? |
| **6** | **Sharding** | How do we scale heavy writes past a single well-tuned database? |
| **7** | **Consistent Hashing** | How do we add or remove nodes without migrating almost every key? |
| **8** | **CAP Theorem & PACELC** | How do replicas behave when a network link splits—and when it is healthy? |
| **9** | **Numbers to Know** | Which rough calculations actually justify our architectural choices? |

---

## 1. API Design — The Contract Between Client and Server

Think of an API as the **menu and waiter protocol** of a restaurant. You do not walk into the kitchen and stir the soup yourself; you place a structured order over an agreed contract.

Unless you have a compelling reason to choose gRPC, GraphQL, or WebSockets, **REST** (*Representational State Transfer*) is the default expectation: every resource gets a URL, and the HTTP verb states what you are doing to it (`GET` reads, `POST` creates).

| Endpoint | Purpose in Glimpse | Primary Design Concern |
|----------|-------------------|------------------------|
| `POST /posts` | Upload a new photo | Store metadata in DB, image bytes in Object Storage (S3) |
| `GET /feed` | Scroll through recent posts | Must be **paginated**—never return gigabytes in one response |
| `GET /users/{id}` | Load a user profile | Fast single-entity lookup when indexed/sharded by `user_id` |
| `POST /posts/{id}/likes` | Tap the heart icon | Very high write volume at scale |

### Pothole 1: Pagination — Cursor vs. Offset

If `GET /feed` returned every post ever created, the client would choke on gigabytes of JSON. You must paginate. For a live feed where new posts keep arriving at the top, **how** you mark your place determines whether users see duplicate posts:

![Cursor-Based vs. Offset-Based Pagination on a Live Feed](./diagrams/sd-ch17-pagination.svg)

- **Cursor-based pagination (Right for live feeds):** The client sends a unique marker (such as the timestamp of the last post seen). The server fetches rows strictly older than that marker (`WHERE created_at < cursor`). New posts arriving at the top never shift your place.
- **Offset-based pagination (`?page=2`, Poor choice for feeds):** While the user reads page 1, new posts push older posts down by several slots. Requesting page 2 serves posts the user **already saw**.

### Pothole 2: Authentication — Never Trust Client Inputs

The first law of security is simple: **never trust user IDs supplied blindly by the client**. Pass credentials in HTTP headers using one of two mechanisms:

![Stateless JWT vs. Stateful Session ID](./diagrams/sd-ch17-auth-jwt-session.svg)

- **JWT (JSON Web Token):** A cryptographically signed token carrying claims such as `user_id`. The server verifies the signature mathematically—**zero database lookup per request**. Trade-off: harder to revoke immediately before expiry.
- **Session ID:** An opaque random ID stored in a database alongside session details. Requires a **lookup on every request**, but you can **revoke access instantly** by deleting a single row.

---

## 2. Data Modeling — Choosing Structure Before Databases

The familiar question *“SQL vs. NoSQL?”* is outdated because “NoSQL” is a vague umbrella covering completely different storage engines. Reframe the question as: **“Why *not* use a relational database like PostgreSQL or MySQL?”**

### Three Superpowers of Relational Databases (The Default)

1. **ACID Transactions:** When Alice transfers $10 to Bob, deducting from Alice and crediting Bob must succeed **together** or fail **together**. Without transactions—or worse, across separate databases—a partial failure loses $10 in thin air.
2. **Native Joins & Normalization:** Relational databases model mathematical relations (tables) and join them natively at query time.
3. **Rich Extensions:** PostgreSQL stretches far further than most engineers expect with extensions like `PostGIS` (geospatial), `pg_trgm` (fuzzy text search), `pg_cron` (scheduled jobs), `pgvector` (vector search; move to Pinecone or Weaviate only at billions of vectors), `TimescaleDB` (time-series), and `Citus` (distributed Postgres).

> **Golden Rule of Data Modeling:** *Keep data that you query together in the same location until you can’t.* That is why healthy systems start on one primary database rather than a sprawling constellation of stores.

### Normalization vs. Denormalization

![Normalized vs. Denormalized Data Modeling](./diagrams/sd-ch17-normalization.svg)

- **Normalized (Default):** Store author details once in `authors` and place `author_id` on each row of `posts`. Join at query time. When an author renames themselves, you update **one single row**.
- **Denormalized:** Copy `author_name` onto every post. Reads avoid joins, but changing an author’s name forces you to update **billions of posts** (and risks half-finished inconsistency). Denormalize only when measured joins across huge tables become prohibitively expensive.

### When to Choose a Specialized Database

| Workload Pattern | Example Technologies | Why Relational Falls Short |
|-----------------|---------------------|---------------------------|
| High-scale reads/writes with tiny latency budgets (e.g., like counts) | **DynamoDB**, **Cassandra** | Horizontally partitioned stores absorb massive write throughput cleanly |
| Time-series metrics & logs | **InfluxDB** (or TimescaleDB) | Built for append-heavy timestamp windows and compression |
| Deep multi-hop graph traversals | **Neo4j** | *Caution:* graph-shaped data rarely requires a graph DB—even Facebook didn’t use Neo4j |
| Large-scale analytical workloads | **Snowflake**, **ClickHouse**, **S3** | Columnar warehouses scan billions of rows without slowing transactional traffic |

---

## 3. Networking Essentials — Pick the Cheapest Protocol That Works

Your friend likes your photo; now a notification must pop up on your phone. The core networking discipline is straightforward: **pick the simplest, cheapest protocol that meets the requirement**.

![HTTP vs. Server-Sent Events vs. WebSockets](./diagrams/sd-ch17-protocols.svg)

| Protocol | Direction | How It Works | Best Fit in Glimpse |
|----------|-----------|--------------|---------------------|
| **HTTP** (Default) | Client request → Server response | Short-lived request/response with headers | Loading `GET /feed`, uploading `POST /posts` |
| **SSE (Server-Sent Events)** | One-way Server → Client push | Client opens **one HTTP request**; server keeps it open and streams events down | “Someone liked your photo!” notifications; stock tickers |
| **WebSockets** | Bidirectional (full-duplex) | Both client and server send bytes anytime over one socket | Live chat, collaborative editing, multiplayer games |

### Long-Lived Connections Are State

Both SSE and WebSockets pin open TCP connections to a specific server. When that server crashes, **thousands of phones disconnect simultaneously**. If every client immediately reconnects to the same surviving node, they knock it over too (a *thundering herd*). Always spread reconnects with **delay + random jitter** behind a **load balancer**.

### Distance Is Physics: Regionalization & CDNs

A round trip between New York and London takes tens of milliseconds before your server runs a single line of code. Keep servers and databases close to their users (**regionalization**), and place a **CDN (Content Delivery Network)** of edge servers worldwide to cache Glimpse’s photo bytes near viewers.

---

## 4. Indexing — Finding One Needle in a Billion Rows

Without an index, answering *“find every post belonging to `user_id = 123`”* forces the database into a **full table scan**, reading every single row from disk. An **index** is a sorted copy of selected columns maintained as a tree so queries jump directly to matching rows in milliseconds.

![Full Table Scan vs. Disk-Friendly B-Tree Index](./diagrams/sd-ch17-btree-index.svg)

- **B-Tree Index (Default):** Unlike a binary tree, a B-tree packs **many keys and branches into each disk page**, keeping the tree shallow and minimizing disk reads. Supports both **exact matches** (`email = ...`) and **range queries** (`created_at > last_week`).
- **Hash Index:** Fast exact equality lookups only; **cannot handle range queries**.
- **Compound Index:** Indexes two or more columns together when a query filters on both—for example, `(user_id, created_at)` to load one user’s posts from the current month.

Start from your **read patterns**: in Glimpse, index `users.email` for login, `posts.user_id` for profile pages, and `(user_id, created_at)` for filtered timelines.

---

## 5. Caching — Trading Coordination for Millisecond Reads

Even well-indexed databases groan when billions of users repeatedly fetch the same feeds. Reading from **Redis** (in-memory) takes roughly **1 ms**, turning expensive multi-table joins into a single RAM lookup and shielding the database from redundant load.

![Cache-Aside Pattern and Cache Stampede](./diagrams/sd-ch17-cache-stampede.svg)

### The Workhorse Pattern: Cache-Aside

1. Check **Redis** first.
2. On a **cache hit**, return immediately (~1 ms).
3. On a **cache miss**, query **Postgres**, store the result in Redis with a **TTL (Time to Live)**, and return it to the caller.

### Failure Mode 1: Stale Data

When Alice edits her caption, Postgres updates while Redis may still serve the old caption to Bob. Fix this by **deleting the cached entry on every write**, keeping **TTLs short**, or combining both. Treat caches as **not strongly consistent**.

### Failure Mode 2: Cache Stampede

A celebrity’s profile handles thousands of requests per second out of Redis. The moment its TTL expires, all thousands of concurrent requests miss simultaneously and **smash Postgres at once**, knocking it over. Two defenses:

1. **Probabilistic Early Refresh:** As a key approaches expiration, each incoming request has a small, growing chance of refreshing it early. Hot keys renew *before* expiry; cold keys waste zero work.
2. **Single-Flight / Request Coalescing:** Allow only **one** request to rebuild the key from the database while other callers continue reading the cached value briefly.

> **Rule of Thumb:** Cache data that is **read frequently** and **changes rarely**. Do not introduce caching prematurely for cold or rapidly mutating data—you only inherit invalidation complexity.

---

## 6. Sharding — Scaling Writes Past One Machine

Caching helps **reads**. **Sharding** helps **writes** (and storage beyond one machine) by splitting data horizontally across independent database nodes. The real trigger is exhausting **one well-tuned instance**—not simply having “a few terabytes” of data.

![Sharding by user_id: Single-Shard Wins vs. Scatter-Gather Pain](./diagrams/sd-ch17-sharding.svg)

### The Shard Key Trade-Off

Sharding Glimpse’s `posts` table by `user_id` (`0–10M`, `10–20M`, `20–30M`, …) demonstrates the fundamental trade-off:

- **Fast:** Loading a user’s profile (`GET /users/{id}`) touches **exactly one shard**.
- **Slow:** Loading trending posts across all users requires **scatter-gather** across **every shard**, then merging the results.

### Three Sharding Strategies

| Strategy | Placement Rule | Main Trade-Off |
|----------|---------------|----------------|
| **Hash** | `hash(user_id) % N` | Even distribution, but changing `N` remaps almost every key |
| **Range** | Contiguous bands (`0–10M`, `10–20M`) | Great for range scans, prone to hot ranges |
| **Directory** | Lookup table (`key → shard`) | Complete placement control at the cost of an extra lookup hop |

Always watch for two sharp edges: **cross-shard ACID transactions** (near impossible) and **hot shards** (if a superstar’s account lands on one node, that shard melts while others sit idle).

---

## 7. Consistent Hashing — Adding Nodes Without Moving Everything

Suppose eight shards are balanced using `hash(user_id) % 8`. When traffic grows and you add a ninth node, the formula becomes `% 9`—and **almost every single key remaps to a different node**, triggering a massive migration storm across the network.

![Modulo Hashing vs. Consistent Hash Ring with Virtual Nodes](./diagrams/sd-ch17-consistent-hashing.svg)

Consistent hashing places servers around a circular **hash ring**:

1. Hash each key onto the ring and **walk clockwise** to the next server.
2. When you add or remove a server, only the keys along **one neighboring arc** change home—minimizing data movement.
3. Add **virtual nodes** (multiple ring entries per physical server) so keys and load spread evenly around the circle.

Consistent hashing is not limited to databases; it also assigns users cleanly to stateful chat and SSE notification servers.

---

## 8. CAP Theorem & PACELC — When the Network Cuts in Half

Replication keeps copies of data so one dead machine never destroys your app. Now imagine an undersea cable between your US and EU data centers gets cut—a **network partition**. Both databases are still running, yet they cannot talk to each other. Alice edits her caption in the US, and Bob opens that photo in Europe. What should Europe return?

![CAP Theorem and PACELC Per-Operation Matrix](./diagrams/sd-ch17-cap-pacelc.svg)

- **CP (Consistency over Availability):** Refuse or stall Bob’s request until the US update is confirmed. No stale data is served, at the cost of availability for that request.
- **AP (Availability over Consistency):** Serve Bob the older caption so the app stays responsive. Once the link heals, replication catches up (**eventual consistency**).

### Crucial Nuance: Per Operation, Not Whole System

Labeling an entire app “AP” skips the real engineering discussion. Within Glimpse itself:
- **Photo captions & feeds → AP (Eventual Consistency):** Seeing a slightly older caption for a few seconds is harmless.
- **Privacy settings (`This account is private`) → CP (Strong Consistency):** Serving a private photo from a stale replica violates user trust.
- **Money, inventory, & ticket booking (1 seat left) → CP (Strong Consistency):** Two replicas must never independently sell the same last seat.

### PACELC (When the Network Is Healthy Too)

Even with **no partition** (*Else*), waiting for another region to confirm an update trades off **Latency (L)** versus **Consistency (C)**. Always articulate *what goes wrong if a specific operation reads stale data*.

---

## 9. Numbers to Know — Math That Drives Real Decisions

Avoid both extremes: spending ten minutes multiplying irrelevant digits, or guessing *“100 shards”* with zero math. Compute only numbers that **change a design decision**.

![Data Locality Latency Ladder](./diagrams/sd-ch17-latency-ladder.svg)

### Throughput Ballparks (Per Well-Tuned Node)

| Workload | Approximate Throughput |
|----------|----------------------|
| Large multi-table joins | `A few hundred / sec` (hundreds of ms each) |
| Well-tuned DB small indexed queries | `~10,000 – 50,000 / sec` |
| In-memory Redis simple operations | `~100,000+ / sec` |

### Worked Glimpse Back-of-the-Envelope Estimates

Rounding `86,400` seconds/day to `100,000` is smart estimation—clarity beats false precision:

- **Feed Read Load:**
  $$100\text{M DAU} \times 20\text{ loads/day} = 2\text{B req/day} \div 100{,}000\text{ s/day} \approx 20{,}000\text{ req/s average}$$
  At `10` DB queries per feed, that is **`200,000` QPS** *before* traffic peaks—directly justifying **Redis caching** for popular feeds and **read replicas**.
- **Photo Storage Growth:**
  $$1\text{M photos/day} \times 2\text{ MB/photo} = 2\text{ TB/day}$$
  That reaches petabytes fast. Keep post metadata and a URL in **Postgres**, store image bytes in **Object Storage (S3)**, and serve them globally through a **CDN**.

**The 4-Step Estimation Checklist:** (1) Estimate the load → (2) compare against one machine → (3) account for traffic peaks → (4) leave room for failures.

---

## One-Page Master Summary

| # | Concept | Default Choice | Primary Failure Mode / Trade-Off |
|---|---------|----------------|----------------------------------|
| 1 | **API Design** | REST + cursor pagination + JWT/Session header | Offset paging duplicates live feed items; never trust client IDs |
| 2 | **Data Modeling** | Normalized Postgres + ACID | Huge like writes → Dynamo/Cassandra; analytics → warehouse |
| 3 | **Networking** | HTTP default; SSE for 1-way push; CDN for media | Server crash drops stateful streams → jittered reconnects |
| 4 | **Indexing** | B-tree (exact + range); compound for 2+ filters | Hash indexes cannot scan ranges |
| 5 | **Caching** | Redis cache-aside + TTL | Stale writes → delete/short TTL; stampede → early refresh + lock |
| 6 | **Sharding** | Split only after exhausting one tuned DB | Cross-shard txns; hot shards; scatter-gather queries |
| 7 | **Consistent Hashing** | Hash ring + virtual nodes | Modulo (`% N`) remaps almost all keys when resizing |
| 8 | **CAP & PACELC** | Decide **per operation** | Feed/captions = AP eventual; privacy/money/tickets = CP strong |
| 9 | **Numbers to Know** | Round numbers that change a decision | RAM ns, SSD µs, intra-DC ms, cross-continent tens of ms+ |

---

## Chapter Navigation

- **Previous:** [16. The Shape of a Good System](#docs_system-design_16-The-Shape-of-a-Good-System)
- **Next:** End of Guide
- **Interactive Archify Views:** [Architecture](./diagrams/glimpse-system.html) · [Data Flow](./diagrams/glimpse-dataflow.html) · [Sequence](./diagrams/glimpse-cache-feed.html)
