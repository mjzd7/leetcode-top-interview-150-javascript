---
title: "06. CAP Theorem & PACELC"
description: "What happens when a network partition cuts New York (3/5) from London (2/5), why 'pick 2 of 3' in CAP is misleading, and how Daniel Abadi's PACELC models both partition behavior and normal-day latency vs consistency per feature."
keywords: ["CAP theorem", "PACELC", "network partition", "Eric Brewer", "Gilbert and Lynch", "Daniel Abadi", "CP vs AP"]
tags: ["distributed-systems", "cap-theorem", "pacelc"]
sidebar_position: 7
---

# 06. CAP Theorem & PACELC

## Learning Objectives

By the end of this chapter, you will understand:
1. Exactly what happens inside a `5-node` geo-distributed cluster when a **network partition** cuts New York (`3/5`) from London (`2/5`).
2. Why Eric Brewer (2012) clarified that *"pick 2 of C, A, P"* is a bad framing—partitions happen physically, leaving a binary design choice **CP vs AP**.
3. Why **CAP alone says nothing about normal healthy operation**, and how **Daniel Abadi's PACELC** extends CAP per product feature (`CP / PC` for Evens wallet vs `AP / EL` for Evens chat).

---

## 1. The Transatlantic Cable Cut: New York (`3/5`) vs London (`2/5`)

Suppose Evens deploys its `5`-server cluster across two regions: `3` servers in **New York** and `2` servers in **London**. One afternoon, a backbone fiber fault splits them completely—a **network partition**:

![Network partition splitting New York 3/5 majority from London 2/5 minority](./diagrams/ds-06-network-partition-ny-london.svg)

Look carefully at each half under Raft:
- **New York (`3 of 5` servers — Majority):** Has a quorum (`3/5`). Keeps its Term-5 leader, commits new payments cleanly, and serves linearizable reads.
- **London (`2 of 5` servers — Minority):** Cannot reach `3` nodes. When Amy opens Evens in London to check her wallet or send money, the London nodes **cannot elect a leader, cannot commit writes, and cannot even confirm a read quorum**. They reject Amy with `"please try again later"`.

Why must London refuse Amy? Because from London's perspective across a silent wire, **London cannot know whether New York burned down or is merely unreachable and still modifying Amy's balance!** Answering Amy locally in London risks stale reads and conflicting writes (breaking **Consistency C**); refusing Amy preserves **C** while sacrificing **Availability A** in London.

---

## 2. Formal CAP Theorem & Brewer's 2012 Clarification

At PODC 2000, **Eric Brewer** conjectured—and in 2002 **Seth Gilbert & Nancy Lynch (MIT)** formally proved—the **CAP Theorem**:

> *In an asynchronous network where messages between nodes can be lost, it is impossible for a distributed data store to simultaneously guarantee both **Atomic Consistency (Linearizability, C)** and **100% Availability (A)** on every non-failing node.*

![CAP triangle, Gilbert & Lynch formal proof, and Brewer's 12-year clarification](./diagrams/ds-06-cap-theorem-and-brewer.svg)

For a decade, engineers oversimplified CAP into *"Pick two of C, A, P."* In 2012 (*CAP Twelve Years Later: How the "Rules" Have Changed*), Brewer famously corrected that misconception:
1. **Partition Tolerance (`P`) is not optional:** Real networks drop packets, switches reboot, and links flap. Calling a system `"CA"` means praying the network never splits—which fails whenever partial failure occurs.
2. **The real choice occurs *during* a partition (`P`):** When links break, does a disconnected side **stop answering (`CP`)** to remain right, or **keep answering (`AP`)** even if stale or divergent?
3. **Different features in the same app choose differently**—there is rarely one system-wide CAP label!

---

## 3. Beyond Partitions: Daniel Abadi's PACELC

What happens **99.9% of the time when the network is NOT partitioned?** Notice CAP stays completely silent about healthy networks! Yet even with every cable intact, Evens faces a daily trade-off between **Latency (`L`)** and **Consistency (`C`)**: waiting for New York $\leftrightarrow$ London cross-ocean quorum replication before replying adds `~80–150 ms` on every healthy action!

In 2012, **Daniel Abadi** extended CAP into **PACELC**:

> **If Partition (`P`):** choose **Availability (`A`)** or **Consistency (`C`)**;
> **Else (`E`, normal operation):** choose **Latency (`L`)** or **Consistency (`C`)**.

![PACELC applied per Evens feature: Wallet chooses CP/PC while Chat chooses AP/EL](./diagrams/ds-06-pacelc-per-feature.svg)

Look at how Sam configures **Evens** feature by feature—the same engineering decision we established back in Chapter 01, now quantified precisely:

| Evens Feature | Design Strategy | On Partition (`P`) | Normal Day (`E`) | Why This Matches the Product |
|---|---|---|---|---|
| **Wallet / Ledger** | Raft majority (`3/5`) + leader reads | **`C` (`CP`):** London refuses (`2/5`); NY keeps moving | **`C` (`PC`):** Pay cross-AZ/region quorum latency for zero lost/double-spent money | A wallet refusing briefly beats a wallet losing `$100` |
| **Group Chat** | Multi-leader datacenter replicas (async cross-region) | **`A` (`AP`):** Both NY and London accept chat messages independently | **`L` (`EL`):** Answer client in `<10 ms` locally; merge asynchronously after | A responsive chat that occasionally reorders or merges beats a dead UI—provided we fix ordering in Ch. 07! |

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose New York (`3/5`) stays online during a partition while London (`2/5`) returns HTTP 503. Did Evens choose `CP` or `AP` under the formal definition of CAP?</summary>

**Answer:** **CP.** CAP's **Availability (`A`)** requires *every non-failing node* that receives a request to return a non-error response (not just *"the majority datacenter stays up"*). Because London's non-failing servers refused requests rather than risk divergence, the wallet sacrifices `A` on the minority side to guarantee `C` everywhere.
</details>

<details>
<summary><strong>Question 2:</strong> Under PACELC, why do systems like Cassandra or DynamoDB defaults lean toward `PA / EL`, whereas ZooKeeper, etcd, Spanner, and Raft-backed ledgers lean toward `PC / EC`?</summary>

**Answer:** Systems designed for ultra-high availability and single-digit millisecond local writes (`PA / EL`) prioritize responding locally without waiting on wide-area synchronous quorums (`EL`) and accepting writes during splits (`PA`), pushing conflict resolution/last-write-wins onto reads or application logic. Coordination locks and financial ledgers (`PC / EC`) cannot permit split-brain writes during a partition (`PC`) or stale reads on normal days (`EC`).
</details>

---

## Chapter Navigation

- **Previous:** [05. Consensus: Raft & Paxos](#docs_distributed-systems_05-consensus-raft-and-paxos)
- **Next:** [07. Logical & Vector Clocks](#docs_distributed-systems_07-logical-clocks)
