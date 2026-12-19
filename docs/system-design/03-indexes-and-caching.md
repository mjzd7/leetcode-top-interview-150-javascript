---
title: "03. Indexes & Caching"
description: "Diagnosing the two wastes that pin a database at 100% CPU—full table scans and repeated aggregations—and fixing them with B-Tree indexes, Redis cache-aside, cache invalidation, and TTLs."
keywords: ["database index", "B-tree", "full table scan", "Redis", "cache-aside", "cache invalidation", "TTL", "stale data"]
tags: ["system-design", "chapter-03", "indexing", "caching"]
sidebar_position: 4
---

# 03. Indexes & Caching

## Learning Objectives

By the end of this chapter, you will be able to:
1. Distinguish **search waste** ($O(N)$ full table scans) from **repetition waste** (recomputing identical aggregations thousands of times per second).
2. Derive why a **B-Tree index** reduces a 1,000,000-row scan from `2.0 s` to `4 ms` (~$500\times$ speedup) and explain its exact write/storage trade-off.
3. Implement the **Cache-Aside** pattern with an in-memory store (Redis) and trace **cache hits** vs **cache misses**.
4. Prevent and bound **stale data** using both **cache invalidation** (delete-on-write) and **Time-to-Live (TTL)**.

---

## 1. Shifting the Bottleneck: Calm Servers, Melting Database

Horizontal scaling worked: the web servers are cool and comfortable. Yet at noon, page latency spikes again to **`3.0 s`** and the **single database hits `100%` CPU**.

Whenever you scale out stateless web servers, you push load straight downstream to the shared stateful layer. Inspecting the database's work reveals **two completely different wastes**:
1. **Waste 1 — Search**: Every time a user opens a group page, the database reads `1,000,000` rows one by one to find rows belonging to one group.
2. **Waste 2 — Repetition**: Five thousand fans in Group 6 refresh the results page every second, forcing the database to recount `Pizza Palace = 247` five thousand times per second.

![Two wastes at noon: full table scan and 5,000/s repeated counts pin DB CPU at 100%](./diagrams/sd-03-two-wastes-db-100pct.svg)

---

## 2. Waste 1: Full Table Scan ($O(N)$)

When Ben opens Group 42's page, the server executes:

```sql
SELECT * FROM votes
WHERE group_id = 42;
```

By now the `votes` table holds **1,000,000 rows** across all groups mixed in insertion order. Without an auxiliary lookup structure, the database has no shortcut—it must perform a **full table scan**, inspecting every single row (`1 → 2 → ... → 892,000 → 1,000,000`) and asking *"Is `group_id = 42`?"*

Under noon concurrency, that single linear scan takes **`2.0 seconds`**.

![Full table scan reading 1,000,000 unsorted rows in 2.0 seconds](./diagrams/sd-03-full-table-scan.svg)

---

## 3. Waste 2: Repetition (`5,000` Identical Counts/Sec)

Meanwhile, the food creator's **Group 6** has `5,000` fans watching the live scoreboard. Every second, each browser polls `GET /results?group=6`:
- `count Pizza votes` → `247`
- `count Pizza votes` → `247`
- ...repeated **5,000 times every second**, even when nobody voted in that second!

![Repetition: 5,000 fans polling the exact same Pizza = 247 count every second](./diagrams/sd-03-repetition-5000x.svg)

---

## 4. Fix 1: The B-Tree Index ($O(N) \to O(\log_B N)$)

How do you find every mention of *"caching"* in a 1,000-page textbook? You do not read pages 1 through 1,000—you flip to the sorted **index** at the back of the book.

A relational database index keeps a sorted B-Tree of one column (`group_id`), where each internal node branches across dozens or hundreds of sorted key ranges (`[1–33]`, `[34–66]`, `[67–99]`) and each leaf points directly to the matching row locations on disk.

```sql
-- One line creates a B-Tree index on group_id
CREATE INDEX votes_by_group ON votes (group_id);
```

### The Math Behind the `500×` Speedup
With branching factor $B \approx 100$ keys per tree page, searching $N = 1,000,000$ rows requires at most:
$$\lceil \log_{100}(1,000,000) \rceil = 3\text{ tree steps!}$$
- **Before (`full table scan`):** `1,000,000` rows examined → **`2.0 s`**
- **After (`B-Tree index`):** `3` steps → **`4 ms`** (**500× faster**)

**The Trade-Off:** Indexes are not free. Every `INSERT`, `UPDATE`, or `DELETE` on `votes` must also update the B-Tree, making writes slightly slower, and the index consumes extra disk and buffer-pool memory. Index columns you filter or join on frequently—never blindly index every column.

![B-Tree index finds Group 42 in 3 steps and 4 ms instead of scanning 1,000,000 rows](./diagrams/sd-03-btree-index-comparison.svg)

---

## 5. Fix 2: Cache-Aside in Memory (Redis)

For the `5,000 req/s` repeated tallies, why recompute `247` when we already computed it?

We place a small, fast, in-memory key-value store—**Redis**—beside the database. Because Redis serves from RAM rather than disk, reads complete in **`~1 ms`**. Servers follow the **Cache-Aside** pattern:

1. Check `cache.get(group)` first.
2. **Cache Hit:** Value exists (`Pizza: 247`) → return immediately (`1 ms`), zero database work.
3. **Cache Miss:** Value missing → query the database once, store the result in Redis (`cache.set`), and return it.

Database CPU immediately cools down from **`100%` to `14%`**, and read latency drops from **`3 s` to `1 ms`**.

![Cache-aside with Redis absorbs 5,000/s counts and cools database CPU to 14%](./diagrams/sd-03-cache-aside-redis.svg)

---

## 6. The Hardest Problem in Caching: Stale Data, Invalidation & TTL

Moments later, Ben votes for **Sushi Go**. The database increments Sushi Go from `30` to **`31`**—but Redis still holds **`Sushi: 30`** because nobody told the cache that the underlying truth changed!

An outdated value served after the source of truth changed is called **stale data**. Systems solve this with **two complementary defenses**:

1. **Cache Invalidation (Delete-on-Write):** Whenever `POST /votes` commits a new vote to the database, the server explicitly deletes (`DEL`) that group's cached count. The very next reader misses the cache, reads `31` from the database, and repopulates Redis.
2. **TTL (Time-To-Live):** Every cached entry carries a short expiration timer (e.g., **`5 seconds`**). Even if a server crashes *after* saving the vote and *before* deleting the cache key (a missed invalidation), stale data automatically expires within 5 seconds.

```javascript
// Cache-Aside with Explicit Invalidation + Safety TTL
async function getResults(groupId) {
  const key = `results:group:${groupId}`;
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached); // Cache Hit (~1 ms)

  // Cache Miss: compute once from DB and attach a 5-second safety TTL
  const counts = await db.countVotesByGroup(groupId);
  await redis.set(key, JSON.stringify(counts), { EX: 5 });
  return counts;
}

async function submitVote(userId, groupId, restaurant) {
  await db.saveVote(userId, groupId, restaurant);
  // Invalidate cached tally so next reader fetches fresh count
  await redis.del(`results:group:${groupId}`);
}
```

As Phil Karlton famously remarked: *"There are only two hard things in Computer Science: cache invalidation and naming things."*

![Stale data fixed by explicit cache invalidation on write and a 5-second TTL](./diagrams/sd-03-stale-data-and-invalidation.svg)

---

## 7. Failure Modes & Design Trade-Offs

| Technique | Primary Benefit | Hidden Risk / Failure Mode | Guardrail |
|---|---|---|---|
| **B-Tree Index** | $500\times$ faster selective reads | Slows bulk writes; bloats storage if over-indexed | Index only high-selectivity `WHERE` / `JOIN` columns |
| **Cache-Aside (Read)** | Offloads hot repeated reads (`1 ms`) | **Cache Stampede**: when a hot key expires, 5,000 requests miss simultaneously | Use request coalescing (singleflight) or jittered TTLs |
| **Delete vs Update on Write** | Deleting avoids concurrent write races | Very brief miss penalty on next read | Prefer **delete** over `set` on write—two concurrent updates can leave older data in cache |
| **Short TTL (`5 s`)** | Bounds worst-case staleness automatically | Unbounded traffic if TTL is shorter than DB query latency | Keep `TTL >> query_latency` and pair with explicit invalidation |

---

## 8. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why is <em>deleting</em> the cache key on write (<code>redis.del</code>) usually safer than <em>updating</em> the cache key (<code>redis.set</code>) with the new count?</summary>

**Answer:** Suppose Server A saves vote #31 and Server B saves vote #32 nearly simultaneously. If Server B updates the cache to `32` first, and Server A's slower network packet overwrites the cache with `31` right afterward, the cache stays stuck at `31` until TTL expiry. Deleting the key forces the next reader to pull the latest committed value (`32`) from the database.
</details>

<details>
<summary><strong>Question 2:</strong> If a table only has 500 rows, why might the database query planner ignore your B-Tree index and run a full table scan anyway?</summary>

**Answer:** Reading 500 tiny rows sequentially from one contiguous memory page is often faster than bouncing between index pages and heap pages (random I/O). Query planners choose indexes only when selectivity is high enough that skipping pages beats sequential scan cost.
</details>

---

## Chapter Navigation

- **Previous:** [02. Scaling Out: Load Balancers, Health Checks & Stateless Servers](#docs_system-design_02-scaling-out)
- **Next:** [04. Replicas & Sharding](#docs_system-design_04-replicas-and-sharding)
