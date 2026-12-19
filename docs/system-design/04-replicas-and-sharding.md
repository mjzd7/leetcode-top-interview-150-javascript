---
title: "04. Replicas & Sharding"
description: "Surviving single-disk database failure with read replicas and failover, fixing replication lag with read-your-writes, scaling writes via sharding, splitting hot keys, and minimizing data movement with consistent hashing."
keywords: ["read replicas", "failover", "replication lag", "eventual consistency", "read your writes", "sharding", "shard key", "hotspot", "resharding", "consistent hashing", "virtual nodes"]
tags: ["system-design", "chapter-04", "replication", "sharding", "consistent-hashing"]
sidebar_position: 5
---

# 04. Replicas & Sharding

## Learning Objectives

By the end of this chapter, you will be able to:
1. Scale **read capacity** and achieve **data redundancy + failover** using a **Primary–Read Replica** topology.
2. Explain **replication lag** (eventual consistency) and enforce **Read-Your-Writes** consistency for users who just mutated data.
3. Prove why adding more replicas **cannot scale write throughput**, and design **horizontal sharding** with a well-chosen **shard key**.
4. Detect and mitigate **hotspots** via **hot-key splitting**, and prove mathematically why **consistent hashing with virtual nodes** reduces resharding movement from **`80%`** to **`~20%`**.

---

## 1. Two Threats to One Database: Read Overload & The 3:00 AM Crash

Lunch Roulette reaches **1,000,000 users**. Even with Redis absorbing most popular counts, cache misses, unique user queries, and heavy write bursts still exceed what one database server can sustain. Worse, that single machine holds **the only copy of every vote, user, and group**.

When that lone disk fails at 3:00 AM, the entire application goes dark until backups finish restoring.

To scale past one database, we need two distinct operations:
- **Replicas** (*copy the data*) → scale reads & survive hardware crashes.
- **Sharding** (*split the data*) → scale writes & total storage beyond one machine.

---

## 2. Read Replicas, Failover, and Replication Lag

### Primary + Read Replicas
In a **Primary–Replica** architecture:
- One database is designated the **Primary**. Every **write** (`INSERT`, `UPDATE`, `DELETE`) goes exclusively to the Primary.
- The Primary streams its write log to two or more **Read Replicas**.
- Application servers spread `GET` reads across the replicas, multiplying read capacity (`2×`, `3×`, ...).
- **Failover:** If the Primary's disk dies at 3:00 AM, an up-to-date replica is automatically promoted to become the new Primary—Sam sleeps through the hardware failure.

![Read replicas scale read capacity and provide automatic failover if the primary fails](./diagrams/sd-04-read-replicas-failover.svg)

### Replication Lag & Read-Your-Writes Consistency
Copying changes across a network takes time—typically tens of milliseconds, or seconds under heavy write bursts. That delay is called **replication lag**, which makes replicas **eventually consistent**.

Watch how this breaks user trust:
1. Ben votes for Pizza (`count` updates from `4 → 5` on the **Primary**).
2. His app immediately reloads results from a **Read Replica** that has not yet received the copy—and displays **`4`**.
3. Ben assumes his vote was lost!

**The Fix (`Read-Your-Writes`):** Right after a user writes data (for a short window, or for their own recent writes), route that user's reads straight to the **Primary** so they always see their own changes. Everyone else can continue reading slightly-lagged replicas.

![Replication lag causes Ben to read 4 instead of 5; read-your-writes routes post-write reads to the primary](./diagrams/sd-04-replication-lag-read-your-writes.svg)

---

## 3. Why Replicas Cannot Scale Writes → Enter Sharding

As noon traffic climbs further, **writes** saturate the Primary (`3.0 s` per vote). Adding five more replicas makes writes *worse*, not better: every write still passes through the **one Primary**, and now that Primary must replicate every write to five followers instead of two.

**Replicas share reads; they cannot share writes.**

To scale writes, we **split the data** across independent database clusters called **shards**—each shard owning its own Primary and Read Replicas. A lightweight **Shard Router** picks the destination shard using a **shard key**:

$$\text{shard} = \text{group\_id} \bmod 4$$

- Group `42 % 4 = 2` → lives on **Shard 2**.
- Why choose `group_id` as the shard key? Because `GET /results` for Group 42 only needs Group 42's rows—it hits **one shard** (no scatter-gather across the cluster!), cutting write latency right back from `3.0 s` to **`200 ms`**.

### The Hotspot Problem & Splitting a Hot Key
What happens when **Group 6** (the food creator's group) explodes to **200,000 members**?
$$6 \bmod 4 = 2$$
Every single vote from those 200,000 fans lands on **Shard 2**! Shard 2 melts at `100%` load while Shards 0, 1, and 3 sit nearly idle. This skew is a **hotspot**.

**The Fix (`Splitting a Hot Key`):** For hot keys like Group 6 *only*, the router overrides the shard key to use the member ID:
$$\text{if } \text{group\_id} = 6: \quad \text{shard} = \text{member\_id} \bmod 4$$
Writes spread evenly across all four shards. The trade-off? Counting Group 6's total now requires querying all 4 shards and summing the partial counts—which we cache immediately in **Redis** so 200,000 viewers read from RAM!

![Sharding by group % 4 and splitting Group 6 hot key by member % 4](./diagrams/sd-04-sharding-modulo-and-hotspot.svg)

---

## 4. Resharding: Why Modulo Breaks (`80%` Moved)

Eventually 4 shards fill up, so we add a **5th shard** (`N: 4 → 5`). Look at what happens under modulo routing (`group % N`):
- Group `6 % 4 = 2`, but `6 % 5 = 1` → **must move from Shard 2 to Shard 1!**
- Because $\operatorname{lcm}(4, 5) = 20$, inspect groups `0` through `19`: **only groups `0, 1, 2, 3` keep their shard.**
- **16 of every 20 groups (`80%` of the entire database!)** must be migrated across machines just to add 25% more capacity.

![Modulo resharding from 4 to 5 shards moves 16 of every 20 groups (80%)](./diagrams/sd-04-resharding-80pct-move.svg)

---

## 5. Consistent Hashing: Moving `~20%` Instead of `80%`

**Consistent Hashing** replaces `hash(key) % N` with a fixed circular hash space—a **ring** from $0$ to $2^{32}-1$ (like a clock face):

1. Each **group** is hashed to a fixed position on the ring—a spot that **never depends on $N$** (the number of shards).
2. Each **shard** is placed on the ring, and a group belongs to the **next shard clockwise**.
3. **Virtual Nodes (vnodes):** If each shard had only 1 spot on the ring, random luck could give one shard a giant slice. Placing each physical shard at many virtual spots around the ring guarantees roughly equal slices (`fair share`).
4. **Adding Shard 5:** Shard 5 inserts its spots onto the ring and claims only the small slices immediately preceding its new spots. Every other key on the ring stays put! Only **$\approx \frac{1}{5} = 20\%$** of data moves on average.

```javascript
// Conceptual Consistent Hash Ring lookup
function getShardForGroup(groupId, sortedRingPoints) {
  const pos = hash32(`group:${groupId}`);
  // Binary search for the first ring point >= pos (clockwise wrap-around)
  let lo = 0, hi = sortedRingPoints.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedRingPoints[mid].pos < pos) lo = mid + 1;
    else hi = mid;
  }
  return sortedRingPoints[lo % sortedRingPoints.length].shardId;
}
```

![Consistent hashing ring with virtual nodes moves ~20% instead of 80% when adding a shard](./diagrams/sd-04-consistent-hashing-ring.svg)

---

## 6. Failure Modes & Design Trade-Offs

| Pattern | Core Benefit | Trade-Off / Failure Mode |
|---|---|---|
| **Read Replicas** | Scales reads; automatic failover | Replication lag (`read-your-writes` needed after mutations) |
| **Shard by `group_id`** | Single-shard reads & writes per group | Celebrity group creates a **hotspot**; requires hot-key splitting |
| **Modulo (`% N`)** | Trivially fast $O(1)$ arithmetic | Resharding moves $\approx \frac{N}{N+1}$ keys (`80%` at $4 \to 5$) |
| **Consistent Hashing + Vnodes** | Minimal key movement ($\approx \frac{1}{N+1}$) on resize | Requires storing/synchronizing ring topology across routers |

---

## 7. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why did we shard <code>votes</code> by <code>group_id</code> rather than by <code>user_id</code>?</summary>

**Answer:** Look at the dominant query pattern: *"Show me all votes for Group 42."* If we sharded by `user_id`, every results page for a 100-person group would have to fan out to *all* shards (scatter-gather) and merge results. Sharding by `group_id` keeps every normal group's votes co-located on a single shard!
</details>

<details>
<summary><strong>Question 2:</strong> Under modulo hashing, moving from $9$ shards to $10$ shards relocates roughly what percentage of keys?</summary>

**Answer:** $\operatorname{lcm}(9, 10) = 90$. Only keys $0..8$ stay on the same shard—meaning $81$ of every $90$ keys (**90%**) must move! With consistent hashing, only $\approx \frac{1}{10} = 10\%$ moves.
</details>

---

## Chapter Navigation

- **Previous:** [03. Indexes & Caching](#docs_system-design_03-indexes-and-caching)
- **Next:** [05. Object Storage & CDNs](#docs_system-design_05-object-storage-and-cdn)
