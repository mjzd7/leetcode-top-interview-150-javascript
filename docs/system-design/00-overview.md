---
title: "00. Foundations: Why Every Box Exists"
description: "Why memorizing architecture diagrams fails, and how growing one concrete application from 10 to 1,000,000 users reveals the exact problem behind every distributed systems building block."
keywords: ["system design foundations", "first principles", "whiteboard interview", "scalability", "lunch roulette"]
tags: ["system-design", "foundations"]
sidebar_position: 1
---

# 00. Foundations: Why Every Box Exists

## Learning Objectives

By the end of this introductory chapter, you will understand:
1. Why memorizing static architecture diagrams produces brittle engineering decisions.
2. The **Problem-First Architecture Rule**: how every infrastructure box corresponds to a specific bottleneck or failure mode.
3. The three-act progression—*One Server*, *Scaling to a Million*, and *When Things Go Wrong*—that structures all modern web system design.

---

## 1. The Blank Whiteboard Paradox

In forty years of mentoring undergraduate and graduate systems students, I have observed a curious paradox. Students who can effortlessly recite the properties of Red-Black trees or prove the correctness of Dijkstra's algorithm often freeze when handed a blank whiteboard and asked:

> *"Design a web service for a million users."*

Why? Because introductory computer science teaches algorithms inside a **single, reliable address space**: memory never disappears mid-function, CPU capacity is fixed, network partitions do not happen, and data fits on one machine.

Real-world system design lives in the **opposite universe**. When you look at a production architecture diagram—load balancers, Redis caches, database shards, object stores, CDNs, message queues, rate limiters, circuit breakers—it looks like an intimidating wall of arbitrary boxes wired together by convention.

![Complete Lunch Roulette architecture teaser](./diagrams/sd-00-full-map-teaser.svg)

The diagram is confusing for one reason: **the picture hides the failures that created it.** Nobody wakes up wanting to operate ten separate distributed systems. Every single box in that diagram was added reluctantly, late at night or after an outage, because a simpler design broke in a specific way.

---

## 2. Putting the Problems Back: The Lunch Roulette Case Study

To build true intuition, we will follow one concrete, familiar application—**Lunch Roulette**—from its birth on a Friday afternoon to its life serving **1,000,000 concurrent lunchtime users**.

The rules of Lunch Roulette are simple:
- A group of teammates (or followers of an online creator) needs to pick where to eat at noon.
- Users open the app, browse candidate restaurants with photos and menus, cast one vote per round, and watch live results.
- When voting closes, everyone in the group is notified of the winner.

We begin with **one server and one database serving 10 coworkers**. Whenever that baseline breaks under growth or failure, we diagnose the exact root cause and add **the one mechanism** that solves it.

---

## 3. The Three-Act Curriculum

Every production system passes through three distinct evolutionary phases, organized into **nine foundational ideas**:

![System design: nine ideas in three parts](./diagrams/sd-00-nine-ideas-roadmap.svg)

### Act I · One Server (Baseline Mechanics)
Before scaling anything, you must understand what happens on a **single request**:
- **Idea 1 — Client, Server, API & Database**: How an HTTP request leaves a phone, matches an API endpoint on the server, persists a durable row on disk, and returns a status code—and why **latency** and **throughput** are the two vital signs you watch first.

### Act II · More Users (`10 → 1,000,000`)
As word spreads and lunch traffic spikes by five orders of magnitude, four predictable bottlenecks appear in sequence:
- **Idea 2 — Load Balancers & Stateless Servers**: When one server saturates at `500 req/s` (`CPU 100%`, `503`), why vertical scaling hits cost, hardware, and availability ceilings—and how horizontal scaling requires Round Robin, health checks, and externalized session state.
- **Idea 3 — B-Tree Indexes & Caching**: When the database hits `100%` CPU from scanning `1,000,000` rows (`2.0 s`) and recomputing identical vote counts `5,000` times/sec, how $O(\log_B N)$ indexes and Redis cache-aside with invalidation/TTL restore millisecond reads.
- **Idea 4 — Read Replicas & Sharding**: When a single database disk failure causes total outage and writes saturate a single primary, how primary-replica failover, read-your-writes consistency, modulo sharding, hot-key splitting, and consistent hashing scale storage and writes horizontally.
- **Idea 5 — Object Storage & CDNs**: When `5 MB` user photos bloat database backups and cross-ocean round trips make Tokyo wait `12 s`, how separating blob storage (S3) and caching immutable static files at global edge locations brings page loads down to `~1 s`.

### Act III · When Things Go Wrong (Resilience & Correctness)
At a million users, rare failures happen every minute:
- **Idea 6 — Message Queues & Workers**: How decoupling slow background fan-out (`200,000` notifications) via a shared queue keeps user-facing endpoints at `0.2 s`, while retries and Dead Letter Queues isolate poison messages.
- **Idea 7 — Idempotency**: Why dropped network responses make clients and queue workers retry, and how `UNIQUE` constraints + upserts, client idempotency keys, and deterministic worker IDs guarantee *at-most-once side effects* under *at-least-once delivery*.
- **Idea 8 — Token Bucket Rate Limiting**: How placing a per-user token bucket in front of the load balancer stops a `10,000 req/s` bot flood with HTTP `429` before it burns downstream CPU.
- **Idea 9 — Timeouts, Backoff + Jitter, Circuit Breakers & Monitoring**: How to contain a slow microservice so it cannot exhaust server slots into a cascading failure, and how Google SRE's **Four Golden Signals**, logs, distributed traces, and **`p99` tail latency** expose hidden user pain.

---

## 4. The First-Principles Design Rule

As you move into Chapter 01, commit this discipline to memory:

> **Start with the simplest system that satisfies the functional invariant. Never introduce a cache, shard, queue, or circuit breaker unless you can name the exact metric or failure mode that forces it.**

In a Stanford systems seminar or a Staff Engineer interview, saying *"Let's add a Redis cache here because high-scale apps use Redis"* earns no credit. Saying *"At 5,000 reads/sec on the same group tally, `COUNT(*)` pins database CPU at 100%; adding cache-aside in Redis cuts DB read load by >99% at the cost of handling invalidation on writes"* proves you understand systems engineering.

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> An engineer proposes sharding the database and adding Kafka on Day 1 for an internal tool used by 20 coworkers. What is wrong with this?</summary>

**Answer:** Sharding introduces cross-node routing, hot-key risk, and distributed query complexity; Kafka introduces operational overhead and eventual-consistency handling. For 20 users (`< 5 req/s`), a single server and single relational database handle traffic with `< 5%` CPU and zero distributed failure modes. Complexity has a permanent maintenance tax—only pay it when a bottleneck demands it.
</details>

<details>
<summary><strong>Question 2:</strong> Why does this curriculum treat Latency and Throughput as prerequisites before discussing Load Balancers or Databases?</summary>

**Answer:** Every scaling decision optimizes one or both of these quantities (or trades one for the other). Without knowing baseline latency (`200 ms` per trip) and single-node throughput (`500 req/s`), you cannot calculate when a node will saturate or verify whether a proposed fix actually helped.
</details>

---

## Chapter Navigation

- **Previous:** [One-Shot Master Synthesis](#docs_system-design_index)
- **Next:** [01. One Request: Client, Server, API & Database](#docs_system-design_01-one-request)
