---
title: "System Design — Complete Video Masterclass"
description: "17-chapter guide to Pillow Academy's 3h 19m System Design masterclass. Covers Fermi estimation, ID generation, clock synchronization, push/pull delivery, WebSocket scaling, push notifications, cardinality estimation, geospatial indexing, CDN architecture, storage appliances, chat at trillion-message scale, typeahead search, rate limiting, ticketing concurrency, and system shape."
keywords: ["system design", "system design masterclass", "distributed systems", "scalability", "architecture", "Pillow Academy", "Fermi estimation", "Snowflake ID", "NTP", "WebSocket", "push notifications", "HyperLogLog", "H3 geospatial", "CDN", "Cassandra", "ScyllaDB", "typeahead search", "rate limiting", "concurrency control"]
tags: ["system-design"]
sidebar_position: 0
---

# System Design — Complete Video Masterclass (17 Chapters)

This guide accompanies the **Pillow Academy — *Literally Everything There Is to Know About System Design*** masterclass (3 hours 19 minutes). The 17 chapters form a coherent arc: starting with estimation fundamentals, moving through identity and time, then real-time delivery mechanics, then planetary-scale storage and geography, and finally search, rate-limiting, queuing, and the overarching shape of a well-designed system.

| Act | Chapters | Theme |
|-----|----------|-------|
| 1 | 00–02 | **Foundations** — how to think in orders of magnitude, generate globally-unique IDs, and why the envelope math matters |
| 2 | 03–04 | **Time & Delivery** — synchronizing clocks across datacenters and choosing push vs pull for real-time streams |
| 3 | 05–07 | **Real-Time Mechanics** — holding millions of connections, reliable message delivery with acks, and the OS-owned push pathway |
| 4 | 08–11 | **Storage & Geography** — counting unique users, hexagonal geospatial grids, CDN appliance placement, and storage boxes |
| 5 | 12–16 | **Scale & Shape** — trillion-message chat, typeahead search, rate-limiting queues, ticketing concurrency, and the final synthesis |

```mermaid
flowchart LR
    A["Act 1 Foundations Ch 00-02"] --> B["Act 2 Time & Delivery Ch 03-04"]
    B --> C["Act 3 Real-Time Mechanics Ch 05-07"]
    C --> D["Act 4 Storage & Geography Ch 08-11"]
    D --> E["Act 5 Scale & Shape Ch 12-16"]
```

---

## Complete Syllabus

| # | Chapter | Time Range | Core Systems / Concepts | Link |
|---|---------|------------|-------------------------|------|
| 00 | Introduction | 00:00 – 01:39 | Course overview, how to watch, prerequisites | [Introduction](#docs_system-design_00-Introduction) |
| 01 | The Back of the Envelope | 01:39 – 13:50 | Fermi estimation, QPS, storage, bandwidth, latency budgets | [Chapter 1](#docs_system-design_01-The-Back-of-the-Envelope) |
| 02 | Seven Characters | 13:50 – 26:36 | Snowflake IDs, timestamp + worker + sequence, 64-bit layout | [Chapter 2](#docs_system-design_02-Seven-Characters) |
| 03 | Numbers That Know the Time | 26:36 – 38:59 | NTP, clock drift, leap seconds, TrueTime, hybrid logical clocks | [Chapter 3](#docs_system-design_03-Numbers-That-Know-the-Time) |
| 04 | Push or Pull | 38:59 – 50:58 | Polling vs WebSocket vs SSE, fan-out, backpressure, connection lifecycle | [Chapter 4](#docs_system-design_04-Push-or-Pull) |
| 05 | Two Million on One Machine | 50:58 – 01:03:15 | Epoll/kqueue, connection state, memory budget, TLS termination | [Chapter 5](#docs_system-design_05-Two-Million-on-One-Machine) |
| 06 | The Little Grey Ticks | 01:03:15 – 01:15:28 | Message IDs, ACKs, retries, deduplication, ordering guarantees | [Chapter 6](#docs_system-design_06-The-Little-Grey-Ticks) |
| 07 | A Tap on the Shoulder | 01:15:28 – 01:27:37 | APNs/FCM, device tokens, 4 KB payload, priority lanes, dead-token hygiene | [Chapter 7](#docs_system-design_07-A-Tap-on-the-Shoulder) |
| 08 | Counting the Crowd | 01:27:37 – 01:39:43 | HyperLogLog, register buckets, mergeable sketches, cardinality at scale | [Chapter 8](#docs_system-design_08-Counting-the-Crowd) |
| 09 | The Hexagon Earth | 01:39:43 – 01:52:18 | H3 grid, icosahedron projection, 16 resolutions, k-ring neighbor search | [Chapter 9](#docs_system-design_09-The-Hexagon-Earth) |
| 10 | Leaving the Cloud | 01:52:18 – 02:04:53 | Open Connect, ISP appliance placement, 350 TB boxes, 800 Gbps throughput | [Chapter 10](#docs_system-design_10-Leaving-the-Cloud) |
| 11 | Boxes Inside the Internet | 02:04:53 – 02:17:21 | Storage appliances, adaptive streaming, Gallatin optimization, chunked delivery | [Chapter 11](#docs_system-design_11-Boxes-Inside-the-Internet) |
| 12 | Trillions of Messages | 02:17:21 – 02:29:58 | Discord: MongoDB → Cassandra → ScyllaDB, 10-day buckets, request coalescing, tombstones | [Chapter 12](#docs_system-design_12-Trillions-of-Messages) |
| 13 | As You Type | 02:29:58 – 02:42:28 | Trie + inverted index, debouncing, prefix caching, fuzzy correction | [Chapter 13](#docs_system-design_13-As-You-Type) |
| 14 | Please Wait Your Turn | 02:42:28 – 02:55:00 | Token bucket, sliding window, fixed window burst, exponential backoff | [Chapter 14](#docs_system-design_14-Please-Wait-Your-Turn) |
| 15 | The Line for the Concert | 02:55:00 – 03:06:58 | Seat holding, wait-time math, fairness, priority lanes, cache separation | [Chapter 15](#docs_system-design_15-The-Line-for-the-Concert) |
| 16 | The Shape of a Good System | 03:06:58 – 03:19:04 | Synthesis: latency envelopes, complexity cost, layers of caching, where to pay | [Chapter 16](#docs_system-design_16-The-Shape-of-a-Good-System) |
| 17 | The Nine Core Concepts of System Design | Standalone Lecture | API design, data modeling, networking, indexing, caching, sharding, consistent hashing, CAP/PACELC, numbers to know + Archify blueprints | [Chapter 17](#docs_system-design_17-Nine-Core-Concepts) |

---

Each chapter page includes:
- Executive summary with clickable timestamp map
- Detailed concept walkthroughs with inline diagrams (SVG) and Mermaid flowcharts
- Numeric comparison tables derived from the video
- Trade-offs, failure modes, and takeaways
- Chapter navigation (previous/next)

Start at [Chapter 00 — Introduction](#docs_system-design_00-Introduction) or jump to any chapter above.