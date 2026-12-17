---
title: "12. Trillions of Messages"
description: "Discord's chat exploded from a single group of machines into trillions of messages, solved by splitting data across machines, request coalescing, and switching databases."
keywords: ["system design", "Discord", "chat", "messaging", "cassandra", "scylla", "request coalescing"]
tags: ["system-design", "discord", "messaging", "cassandra", "scalability"]
sidebar_position: 12
---

# 12. Trillions of Messages
## System Design Mastery — Chapter 12 (02:17:21 - 02:29:58)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `02:17:21 - 02:29:58`  
**Core Focus:** Discord's chat exploded from a single group of machines into trillions of messages, solved by splitting data across machines, request coalescing, and switching databases.

---

## Executive Summary & Chapter Map

> *On December 18, 2022, Argentina and France played the final of the World Cup in Qatar — one of the most dramatic finals ever. Goals, a comeback, extra time, and a penalty shootout. Nine peaks on the graph, each a goal or halftime or the end of extra time or the shootout itself. Every peak is a crowd typing at once. His point was calm; the database barely noticed. To understand why it mattered, we go back years.* Discord launched in 2015, keeping messages in a single MongoDB group of machines. By November 2015 the cluster held 100 million messages and its indexes no longer fit memory. January 2017, co‑founder Stanislav Vishnevskiy wrote about the solution and moved to **Cassandra**, a distributed key‑value store. June 2022 Discord switched to **ScyllaDB** (a C++ rewrite with no garbage‑collector pauses), needing only 72 machines instead of 177 and about 9 TB per machine versus 4 TB average. A Rust‑written migration program pushed about 3.2 million messages per second, taking about 7 days in reality. The story ends with Ingram's 2023 post describing trillions of messages.

### Chapter section map with timestamps

- [The World Cup Final] — [02:17:23]
- [From MongoDB to Cassandra] — [02:18:44]
- [Cassandra's design] — [02:19:01]
- [How Discord keys messages] — [02:20:00]
- [Request coalescing & consistent hashing] — [02:20:42]
- [Hot spots / lock contention] — [02:23:32]
- [Trillions scaling: tombstones, 177 to 72 machines] — [02:25:56]
- [Key design principles] — [02:29:00]

---

## 1. The World Cup Final (02:17:23 - 02:18:16)

> [02:17:23] Chapter 12 opens with the 2022 FIFA World Cup final between Argentina and France in Qatar. It was one of the most dramatic finals ever: goals, a comeback, extra time, and a penalty shootout. The line rises and falls with nine peaks, each a goal or halftime or the end of extra time or the shootout itself. Every peak is a crowd typing at once. His point was calm; the database barely noticed. To see why that mattered, we go back years.

### 1.1 The graph of messages during the final

![The World Cup final message graph](./diagrams/sd-ch12-message-graph.svg)

```mermaid
flowchart TD
    subgraph peaks["Nine peaks"]
        P1["Goal 1: Messi"] --> P2["Goal 2: Mbappé"]
        P2 --> P3["Goal 3: Mbappé"]
        P3 --> P4["Goal 4: Messi"]
        P4 --> P5["Goal 5: penalty"]
        P5 --> P6["Shootout save"]
        P6 --> P7["End of extra time"]
        P7 --> P8["Penalty shootout"]
        P8 --> P9["Final whistle"]
    end
```

### 1.2 Continental math: 50 Tbps

> [02:06:42-02:06:53] 10 million streams times 5 megabits is 50 terabits a second.

$$10{,}000{,}000 \times 5 \text{ Mbps} = 50{,}000{,}000 \text{ Mbps} = 50 \text{ Tbps}$$

Central CDNs keep copies close to viewers, but every stream crosses several networks that may be congested at 8 PM. Pictures stutter, costs crush — classic CDNs help but not enough.

---

## 2. From MongoDB to Cassandra (02:18:44 - 02:19:31)

### 2.1 The scale problem

By November 2015 the cluster held 100M messages; data and indexes no longer fit in machine memory. MongoDB on a single group of machines was a perfectly sensible start.

### 2.2 Key design requirements

> [02:19:35-02:19:51] They wanted a system that could grow by simply adding machines. One that would carry on when a machine failed without someone waking up to fix it. One that needed little day-to-day care and gave predictable speed. And one that wasn't a blob store, because chat is millions of small things, not a few large ones.

### 2.3 How people read chat

> [02:20:05-02:20:27] You open a channel and see its latest messages. You scroll up and see older ones. You almost never want messages from many channels at once. So the natural key is the channel. Keep each channel's messages together, sorted by time, and reading them is fast.

Discord's messages already carried snowflake IDs (from Twitter's chapter 3), with a timestamp at the front, counted from the first moment of 2015. Sorting by ID is sorting by time for free.

### 2.4 The catch: busy channels grow without limit

> [02:20:49-02:21:13] Some channels are tiny, a few friends chatting once a week. Others are huge public communities with millions of messages an hour year after year. If every channel were stored as one single bundle, the busy ones would grow without limit. And Cassandra works best when no single partition grows too large.

---

## 3. Cassandra's design (02:19:01 - 02:19:31)

> [02:19:01] Cassandra was written in Java, which periodically pauses to tidy up memory it no longer needs. Usually the pauses were short. Sometimes they weren't, and a machine would stall long enough to cause trouble. Ingram described engineers having to step in by hand, restarting machines and coaxing the cluster back into health. On-call engineers were being paged far too often.

- **Hot partitions** (or hotspots): when many requests hit the same partition, updates queue behind a lock.
- **GC pauses**: Java garbage collection can stall a machine.
- **By the start of 2022**: Cassandra cluster had grown from 12 machines to 177, holding trillions of messages.

---

## 4. How Discord keys messages (02:20:00 - 02:20:57)

### 4.1 Snowflake IDs and channel as natural key

Messages carry snowflake IDs with a timestamp at the front (milliseconds since 2015-01-01). Sorting by ID sorts by time for free. The natural key is the channel — people read one channel at a time.

### 4.2 Splitting by time: 10‑day buckets

> [02:21:19-02:21:57] Discord split each channel's history by time as well. The key became the channel plus a bucket, a fixed window of time, about 10 days long. Take the timestamp from the message's snowflake ID (milliseconds since start of 2015). 10 days is 864,000,000 milliseconds. Divide the timestamp by that and throw away the remainder. A message sent 2,931 days after the start of 2015 lands in bucket 293.

Every message from that channel in that 10‑day stretch shares the same bucket and lives together on the same machines.

![Bucket key = channel ID + timestamp, 10-day buckets](./diagrams/sd-ch12-bucket-key.svg)

### 4.3 Bucket size check

| Channel type | Messages/min (peak) | Over 10 days | Size at 1 KB/msg |
|--------------|---------------------|--------------|------------------|
| Big community | 1,000 | 1,000 × 60 × 24 × 10 = 14.4M | ~14 GB (too big for one partition) |
| Quiet channel | 50 | 50 | ~50 KB (tiny) |

Most channels are nothing like the busiest ones, but the busiest remain a worry.

---

## 5. Request coalescing & consistent hashing (02:20:42 - 02:22:04)

### 5.1 Routing by channel ID

To make coalescing work, all requests for the same channel are routed to the same data‑service instance using consistent hashing on the channel ID. Duplicates arrive at the same place and get merged.

### 5.2 Request coalescing

> [02:24:35-02:25:32] Suppose 10,000 people open the same announcement channel at almost the same moment. Without coalescing, that's 10,000 identical requests to the database. With coalescing, the data service notices that a request for exactly this data is already on its way. The second, third, and 10,000th simply wait for that first answer; when it arrives, everyone gets a copy. 10,000 database reads become 1. The database never learns the crowd was there. It's like a crowd at a library desk — rather than the librarian walking to the shelf 10,000 times, she walks once, comes back, and holds the book up for everyone to read.

![Request coalescing — 10,000 reads become 1](./diagrams/sd-ch12-request-coalescing.svg)

---

## 6. Storage: boxes, throughput, Gallatin, adaptive streaming (02:11:22 - 02:15:44)

### 6.1 Box storage: 350 TB, 3,500 titles

> [02:11:22-02:12:15] A storage appliance holds up to about 350 terabytes. Each title with all its versions for different screens, connection speeds, and languages takes about 100 gigabytes. Then one box can hold around 3,500 titles. Viewing is very uneven — a small fraction of titles accounts for most of what people watch on any given night.

Hot titles go on fast flash storage near the edge; the long tail of rarely watched titles stays further back in the network.

![Box storage: 350 TB, 100 GB/title, 3,500 titles/box](./diagrams/sd-ch12-box-storage.svg)

### 6.2 Server throughput: 400 / 800 Gbps

> [02:12:23-02:13:06] Gallatin spent years tuning how data moves through these machines. In 2021 he described 400 Gbps; the following year, 800 Gbps. 400 Gbps divided by 5 Mbps per stream = 80,000 streams from one box. 800 Gbps = 160,000 streams. One machine, small enough to carry with some effort, quietly serving a small city's worth of evening viewing.

![Server throughput: 400 Gbps -> 80,000 streams; 800 Gbps -> 160,000 streams](./diagrams/sd-ch12-server-throughput.svg)

### 6.3 Gallatin's optimization: fewer copies

> [02:13:18-02:13:48] In an ordinary server, a chunk might be copied from disk into memory, then copied again to be encrypted, then copied again to be handed to the network card. Gallatin's work removed many of those copies and moved encryption as close to the network as possible. When you're sending hundreds of gigabits a second, every unnecessary trip through memory matters.

![Gallatin's optimization: minimizing copies disk->mem->enc->NIC](./diagrams/sd-ch12-gallatin-optimization.svg)

### 6.4 Adaptive streaming: ~30s buffer + quality steps

> [02:14:12-02:15:44] The player fetches chunks a little ahead, keeping a buffer of perhaps half a minute (≈30 MB). It constantly measures how fast chunks arrive. If the network stalls, you still have 30 seconds of film. If connection drops from 8 Mbps to 3 Mbps, the player steps down to a lower quality level. When speed returns, it steps back up. A slightly blurry minute is much better than a frozen one. The player makes a small bet every few seconds, guessing how fast the next chunk will arrive, and is built to lose those bets gracefully.

![Adaptive streaming: ~30s buffer, quality step up/down](./diagrams/sd-ch12-adaptive-streaming.svg)

---

## 7. Trillions scaling: tombstones, 177 to 72 machines (02:25:56 - 02:29:58)

### 7.1 From Cassandra to ScyllaDB

> [02:25:56-02:26:09] Discord moved to ScyllaDB, a database designed to work like Cassandra, accepting the same kinds of requests, but rewritten in C++ with no garbage collector to pause it. They were careful about disks, too. The fastest disks were attached directly to each machine, but if a machine was lost, so was its disk. The safer network‑attached disks survived anything but were slower. Discord combined them in what Ingram called a **super disk**: every write went to both, and reads came from the fast local copy. Speed from one, safety from the other.

### 7.2 Migration program in Rust

> [02:26:43-02:27:32] ScyllaDB's own migration tool estimated copying everything would take about three months — too long. Discord wrote its own migration program in Rust, building on the same data‑services code. First estimate: about 9 days with the migrator moving up to 3.2 million messages a second. 2 trillion messages at 3.2M/sec takes about 625,000 seconds; divided by 86,400 that's a little over 7 days. Nine days for the real thing is right in that neighborhood. The last few percent took longer than expected because of old deleted data that had to be cleaned up first.

$$2 \times 10^{12} \text{ msgs} \div 3.2 \times 10^6 \text{ msgs/sec} \approx 625{,}000 \text{ sec} \approx 7.2 \text{ days}$$

### 7.3 Tombstones

> [02:27:41-02:28:13] When you delete something in Cassandra, it isn't erased on the spot. Instead, the database writes a small marker saying this was deleted — called a **tombstone** — and the real cleanup happens later. A stretch of history with millions of deleted messages can be mostly tombstones, and reading through it means stepping over every one. Those ranges had to be tidied before they could be copied.

![Tombstone cleanup: markers slow reads; compaction purges them](./diagrams/sd-ch12-tombstone-cleanup.svg)

### 7.4 Results after the switch (May 2022)

> [02:28:18-02:28:59] Where Cassandra had needed 177 machines, ScyllaDB needed 72. Each machine now held about nine terabytes, compared with about four on average before. The slowest 1% of requests to fetch old messages, which had taken between 40 and 125 milliseconds, now took about 15. Sending messages went from an unpredictable 5 to 70 milliseconds to a steady five. Fewer than half the machines and several times faster where it mattered most.

| Metric | Cassandra | ScyllaDB |
|--------|-----------|----------|
| Machines | 177 | 72 |
| Storage per machine (avg) | 4 TB | 9 TB |
| P99 fetch latency | 40–125 ms | ~15 ms |
| Send latency | 5–70 ms | steady 5 ms |
| Language / GC | Java (GC pauses) | C++ (no GC) |

![Cassandra vs ScyllaDB: 177 vs 72 machines, 4 TB vs 9 TB](./diagrams/sd-ch12-cassandra-vs-scylladb.svg)

---

## 8. Hot spots & lock contention (02:23:32 - 02:24:08)

> [02:23:32-02:23:41] When a huge community posts an announcement, everyone opens that channel at once, and all their reads land on the same partition, on the same few machines. Those machines slow down, and because other requests wait for them, the slowness spreads to everything else. It's like one jammed lane at a toll plaza. Cars queue for it, then drift into neighboring lanes, and soon the whole plaza is crawling because of one booth.

- **Single‑partition hot spot**: one request fans out into many independent branches; total work is sum of branches; slowest branch sets perceived latency.
- **Fixes**: split channels by time into buckets; request coalescing merges duplicate reads; separate priority lanes for urgent alerts.

![Hot partition / lock contention: toll plaza analogy](./diagrams/sd-ch12-hotspot-contention.svg)

---

## 9. Key design principles (02:29:00 - 02:29:58)

> [02:29:00-02:29:38] What's encouraging about Discord's story is how ordinary the ideas are. Choose a key that matches how people read. Split big things by time. Notice when many people want the same thing and fetch it once. Pick tools that don't pause at the wrong moment. None of these needs a genius. Each needs someone paying close attention to how the system is actually used.

---

## Trade-offs, Failure Modes & Takeaways

| Trade-off | Choice | Takeaway |
|---|---|---|
| Single MongoDB cluster vs distributed key‑value | Cassandra → ScyllaDB | Horizontal scale; grow by adding machines; survive failures |
| One partition per channel vs bucketed | Channel + 10‑day time buckets | Prevents unbounded partition growth; busy channels split across buckets |
| All reads hit DB vs request coalescing | Consistent hashing + coalescing | 10,000 identical reads become 1; DB never sees the crowd |
| Java GC pauses vs no‑GC | ScyllaDB (C++) | Predictable latency; no operator intervention on GC stalls |
| Fast local disk (lost on failure) vs slow network disk | Super disk (write both, read local) | Speed from local, safety from network; best of both |

---

## Chapter Navigation

- **Previous:** [11. Boxes Inside the Internet](#docs_system-design_11-Boxes-Inside-the-Internet)
- **Next:** [13. As You Type](#docs_system-design_13-As-You-Type)

---

## Diagram References

All diagrams are standalone SVGs in `./diagrams/sd-ch12-*.svg`, rendered with the portal's dark card style (`#0D1017` fill, `#1E293B` stroke, `rx="12"`, font ≥ 12px):

![Netflix traffic math: 4.5 GB/film, 50 Tbps](./diagrams/sd-ch12-netflix-traffic-math.svg)

![Open Connect: control plane (cloud) vs data plane (appliances at ISPs)](./diagrams/sd-ch12-open-connect-architecture.svg)

![Appliance placement: qualifying ISPs get free boxes; smaller providers get boxes at exchange points](./diagrams/sd-ch12-appliance-placement.svg)

![Box storage: 350 TB, ~100 GB/title, ~3,500 titles/box](./diagrams/sd-ch12-box-storage.svg)

![Server throughput: 400 Gbps -> 80,000 streams; 800 Gbps -> 160,000 streams](./diagrams/sd-ch12-server-throughput.svg)

![Gallatin's optimization: reducing memory copies from disk->mem->enc->NIC to minimized path](./diagrams/sd-ch12-gallatin-optimization.svg)

![Adaptive streaming: chunks at multiple quality levels, ~30s buffer, quality step up/down](./diagrams/sd-ch12-adaptive-streaming.svg)

![The World Cup final message graph: nine peaks for goals/halftime/shootout](./diagrams/sd-ch12-message-graph.svg)

![Request coalescing: 10,000 reads become 1](./diagrams/sd-ch12-request-coalescing.svg)

![Tombstone cleanup: markers slow reads; compaction purges them](./diagrams/sd-ch12-tombstone-cleanup.svg)

![Hot partition / lock contention: toll plaza analogy](./diagrams/sd-ch12-hotspot-contention.svg)

![Cassandra vs ScyllaDB: 177 vs 72 machines, 4 TB vs 9 TB](./diagrams/sd-ch12-cassandra-vs-scylladb.svg)

*End of Chapter 12.*