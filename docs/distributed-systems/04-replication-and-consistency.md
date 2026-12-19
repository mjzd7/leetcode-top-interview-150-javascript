---
title: "04. Replication, Quorums & Consistency"
description: "Why multi-copy replication creates conflicting orders without a single leader, how async/sync/quorum replication trade latency for durability, and why any two majority quorums intersect."
keywords: ["replication", "single leader", "quorum", "majority overlap", "linearizability", "eventual consistency", "async vs sync"]
tags: ["distributed-systems", "replication", "consistency"]
sidebar_position: 5
---

# 04. Replication, Quorums & Consistency

## Learning Objectives

By the end of this chapter, you will understand:
1. Why keeping **multiple uncoordinated copies** destroys order invariants—and how a **single leader** creates one agreed timeline.
2. The exact two design knobs (**when the leader acknowledges writes** and **which replica answers reads**) that define **eventual** vs **strong consistency**.
3. Why **Asynchronous** replication risks lost writes and stale reads, why **Synchronous (all)** replication halts on a single dead node, and how **Majority Quorum** avoids both failure modes using the pigeonhole principle.

---

## 1. Copies Disagree Unless One Leader Orders Writes

With idempotency in place, Evens still has a fatal flaw: everything lives on **one Payments DB**. If its disk melts, balances vanish. To survive machine failure, Sam replicates the database across **three copies**.

Immediately, a new bug strikes: if two replicas both accept writes independently (*multi-leader* without coordination), **Amy's `$112` balance can diverge forever.** Suppose Amy deposits or spends via two concurrent operations: `tx A: -$100` (needs `$112 ≥ $100`) and `tx B: -$50` (needs remaining balance `≥ $50`):
- **Copy 1 sees `A` then `B`:** `-$100 ✓` (`$12` left), rejects `-$50 ✗` → **Final balance: `$12`**.
- **Copy 2 sees `B` then `A`:** `-$50 ✓` (`$62` left), rejects `-$100 ✗` → **Final balance: `$62`**.

Neither copy violated local rules, yet the two replicas disagree permanently (`$12` vs `$62`).

![Replicating copies without a leader diverges; single leader imposes one identical order](./diagrams/ds-04-copies-and-ordering.svg)

**Fix:** Elect **one copy as Leader**. All writes go exclusively to the leader, which assigns one canonical sequence—`1) -$100, 2) -$50 ✗`—and streams that ordered log to Followers 1 and 2, guaranteeing every healthy replica reaches `$12`.

---

## 2. Two Knobs That Pick Your Consistency Model

Once one Leader orders writes for 3 replicas, Sam chooses **two independent policy knobs** that place Evens on the consistency spectrum:

![Consistency choices matrix: ack timing and read source place features on the ladder](./diagrams/ds-04-consistency-choices-matrix.svg)

1. **Knob 1 — When does the leader reply `"done"`?**
   - ① **Right away (Async):** Save locally on leader, reply immediately, copy in background.
   - ② **After every copy saves (All-Sync):** Wait for all `3 of 3` nodes before replying.
   - ③ **After a majority saves (Quorum):** Wait for `2 of 3` nodes before replying.
2. **Knob 2 — Which copy answers a read?**
   - **Any replica (followers included):** High read throughput, but followers can lag behind the leader.
   - **The leader only:** Only one source of truth answers reads.

On the **Consistency Ladder**, **Eventual Consistency** sits at the bottom (copies converge *if* writes stop, making stale reads possible—fine for chat history), while **Strong Consistency (Linearizability)** sits at the top (the replicated cluster behaves externally *as if only one single machine existed*—mandatory for bank balances).

---

## 3. Asynchronous vs Synchronous Replication Trade-Offs

![Async replication loses writes on leader crash; all-sync replication stalls on one dead follower](./diagrams/ds-04-async-vs-sync-replication.svg)

Look at why the two naive extremes break in production:
- **Pure Async (`1 of 3`):** The leader tells Amy `-$12 "done"`, then crashes before forwarding the byte stream to Follower 1 or Follower 2. Not only do followers serve stale `$112` reads right after `"done"`, **if a follower promotes to replace the crashed leader, Amy's confirmed `$12` withdrawal vanishes permanently!**
- **Strict All-Sync (`3 of 3`):** Confirmed writes are never lost. **However**, if Follower 2 suffers a dead disk or slow switch, the leader blocks forever waiting for `3/3` ACKs—**one broken node brings the entire Evens payment platform to a complete standstill.**

---

## 4. Majority Quorums & Quorum Intersection (`2 of 3`)

Here is the mathematical jewel at the heart of fault-tolerant replication:

> **Rule:** Acknowledge writes once a **majority quorum** ($\lfloor N/2 \rfloor + 1$) has durably saved the write (`2 of 3`), and serve strongly consistent reads from the **leader only** (once validated).

```python
# Quorum write + leader read (N = 3 replicas)
def write(change):            # Leader only
    save_locally(change)      # 1 of 3
    send_to_followers(change)
    wait_until_saved(count=2) # Majority (Leader + at least 1 follower)
    return "done"

def read():                   # Leader only
    return read_local_state() # Guaranteed to see every acknowledged write
```

![Majority quorum 2 of 3 ensures every survivor pair overlaps with the write set](./diagrams/ds-04-quorum-majority-overlap.svg)

**Why `2 of 3` solves both latency and crash survival:**
1. **No single slow/dead node stalls writes:** Leader (`1`) + Follower 1 (`2`) reach `2 of 3` and return `"done"` even while Follower 2 is dead or congested!
2. **Pigeonhole Overlap Guarantee:** Out of 3 nodes $\{L, F_1, F_2\}$, there are only three possible pairs of size 2: $\{L, F_1\}$, $\{L, F_2\}$, and $\{F_1, F_2\}$. Whenever a write succeeds on `2 of 3` nodes (say $\{L, F_1\}$) and the Leader subsequently dies, **the surviving quorum $\{F_1, F_2\}$ MUST intersect $\{L, F_1\}$ in at least one node ($F_1$)** that holds the committed `-$12` write!

General formula for cluster size $N$ tolerating up to $f$ crashes ($N = 2f + 1$):

$$\text{Quorum } Q = \left\lfloor \frac{N}{2} \right\rfloor + 1 \implies Q + Q = 2f + 2 > 2f + 1 = N$$

Any two majorities always share $\ge 1$ up-to-date node. **Wait—one open danger remains!** Notice in the diagram above that $F_2$ was behind! What stops $F_2$ from declaring itself leader on failover and erasing `-$12`, or what stops two leaders from emerging at once? That exact puzzle leads straight into **Chapter 05: Consensus (Raft & Paxos)**.

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why do systems almost always deploy consensus/quorum clusters with an **odd** number of nodes (3, 5, 7) instead of an even number (4, 6)?</summary>

**Answer:** A 3-node cluster requires majority $2$ (`tolerates 1 failure`: $3 - 2 = 1$). A 4-node cluster requires majority $\lfloor 4/2 \rfloor + 1 = 3$, which also only tolerates $4 - 3 = 1$ failure—paying extra hardware, bandwidth, and failure-surface cost for **zero extra fault tolerance** (and risking 2-vs-2 election ties). Going to $5$ nodes bumps majority to $3$, doubling fault tolerance to $2$ simultaneous failures ($5 - 3 = 2$).
</details>

<details>
<summary><strong>Question 2:</strong> Under majority quorum writes (`2 of 3`), why must reads go through the leader rather than reading from a random single follower?</summary>

**Answer:** Writing to `2 of 3` leaves **1 follower behind** on any given write. If Amy reads directly from Follower 2 before replication catches up, she reads stale `$112` right after seeing `"done"`. Reading from the leader guarantees seeing the committed stream (provided the leader verifies it is still leader—see Ch. 05), or reading from a quorum itself ($R + W > N$) in Dynamo-style leaderless systems.
</details>

---

## Chapter Navigation

- **Previous:** [03. Idempotency & Delivery Guarantees](#docs_distributed-systems_03-idempotency-and-delivery)
- **Next:** [05. Consensus: Raft & Paxos](#docs_distributed-systems_05-consensus-raft-and-paxos)
