---
title: "09. The Whole Map: End-to-End Synthesis"
description: "Connecting all seven distributed systems mechanisms into one complete causal graph and tracing Ben's final $12 payment and chat reply end to end through Evens."
keywords: ["distributed systems synthesis", "causal dependency map", "end-to-end trace", "raft saga lamport idempotency"]
tags: ["distributed-systems", "synthesis", "architecture"]
sidebar_position: 10
---

# 09. The Whole Map: End-to-End Synthesis

## Learning Objectives

By the end of this chapter, you will be able to:
1. Trace every box in a modern distributed backend back along **one causal tree** to the Root Fact (*messages are slow or lost; machines fail independently*).
2. Follow a single real-world user action (**Ben's final `$12` payment + chat message**) simultaneously across **Idempotency Keys, Sagas, Sharded Raft Quorums, CAP/PACELC policies, and Lamport Clocks**.
3. Reason through unfamiliar distributed systems design interviews by starting from the failure invariants rather than jumping straight to buzzwords.

---

## 1. One Root Fact, Seven Connected Answers

Step back and look at the complete dependency graph connecting every chapter in this manual:

![The whole causal map of distributed systems concepts](./diagrams/ds-09-whole-causal-map.svg)

Read the map top-to-bottom—nothing stands isolated:
1. **Root Fact (`Ch. 01`):** Network packets stall or vanish; nodes crash independently (*partial failure*).
2. **Silence Ambiguity (`Ch. 02–03`):** Because a slow node, dead node, dropped request, and dropped ACK all look like silence, we pair **Timeouts + Heartbeats** (guessing failure safely) with **Retries + Atomic Idempotency Keys** (`at-least-once + key = 1× effect`).
3. **Replication & Order (`Ch. 04–05`):** Single servers cannot tolerate disk crashes or infinite write load, so we replicate—requiring **Leader Ordering + `2/3` Quorum Replication**, and then **Raft / Paxos** (numbered terms + `3/5` votes + read-quorum checks + election log restriction) so failover never creates two leaders (`split brain`) or loses committed entries.
4. **Partitions & Clocks (`Ch. 06–07`):** When wide-area networks split (`NY 3/5` vs `London 2/5`), **CAP & PACELC** guide per-feature trade-offs (`CP / PC` strict ledger vs `AP / EL` fast multi-leader chat)—and fast `AP / EL` chat uses **Lamport Clocks** (`max + 1`) to order causality and **Vector Clocks** (`[2, 1]` vs `[1, 2]`) to detect concurrent conflicts without wall clocks.
5. **Sharding Across Clusters (`Ch. 08`):** When one Raft leader bottlenecks, sharding splits state across clusters, forcing **2PC** (locked all-or-nothing, blocking on crash) or **Sagas** (non-blocking local commits + idempotent compensating refunds).

---

## 2. Tracing Ben's Final `$12` Payment & `"thanks!"` End to End

Let us run Ben's final `$12` tap one last time through the complete production **Evens** architecture:

![Ben's final $12 payment and chat message traced across idempotency, Saga, Raft shards, and Lamport clocks](./diagrams/ds-09-evens-end-to-end-trace.svg)

Watch every mechanism fire cleanly on one tap:

1. **Phone → Gateway (`Ch. 03`):** Ben taps **Pay**. His client generates UUID `key = p-9c41` (`$12` to Amy) and sends both payment + `"paid you back!"` chat intent.
2. **Wallet Path chooses `CP / PC` (`Ch. 06`):** Money demands strict correctness, even across a partition or healthy cross-region quorum latency.
3. **Cross-Shard Saga Coordinates Shard 1 & Shard 2 (`Ch. 08`):**
   - **Step ① on Shard 1 (Ben's Raft group):** Shard 1's Term-`t` leader replicates `(Ben -$12, key="p-9c41")` across `3 of 5` servers (`Ch. 04–05`), committing atomically (`Ben: $28 → $16`).
   - **Step ② on Shard 2 (Amy's Raft group):** Suppose the Shard 2 network ACK drops (`Ch. 02`) and the coordinator **times out**! The coordinator retries `credit(Amy, +$12, key="p-9c41")`. Because Shard 2 stores `p-9c41` inside the **same Raft-replicated atomic transaction** as Amy's balance (`Ch. 03`), Amy receives `$12` **once** (`$100 → $112`)—never twice! *(Had Amy's account failed a business check, the Saga would run its idempotent compensating credit `+$12` back onto Shard 1.)*
4. **Chat Path chooses `AP / EL` + Lamport Clock (`Ch. 06–07`):** Simultaneously, Ben's `"paid!"` chat entry writes directly to his nearest local datacenter with low latency, stamped `[L = 5]`. When Amy reads it in London—even if her phone clock runs `2 s` slow—her counter updates `max(2, 5) + 1 = 6`, and her reply `"thanks!"` records `[L = 7]`, preserving true causal history for every friend in the group (`[5] → [7]`).

---

## 3. Master Architectural Decision Table

| Problem You Face | Wrong Instinct | Principled Distributed Solution | Primary Cost Paid |
|---|---|---|---|
| Remote server hangs | Spin forever *or* retry blindly on timeout | Bounded timeout (`2 s`) + client `Idempotency-Key` committed atomically with state | Must persist deduplication records cleanly |
| Disk crash wipes DB | Copy blindly without ordering writes | Single Leader + `2 of 3` Majority Write Quorum + Validated Leader Reads | Writes need majority ack (`1` extra RTT) |
| Leader freezes `3 s` | Trigger naive timeout failover | **Raft / Paxos** (numbered terms, 1 vote/term, log restriction, ReadIndex quorum) | Stops accepting writes if minority (`< majority`) |
| Undersea fiber splits DCs | Apply one "CP" or "AP" label globally | **PACELC per feature**: `CP / PC` for ledger/locks; `AP / EL` for chat/feeds | Engineering discipline across consistency tiers |
| Skewed clocks reorder chat | Add NTP cron and sort by UTC timestamp | **Lamport Clocks** (`max(c,m)+1`) for cause-effect; **Vector Clocks** for concurrency | Metadata (`int` or vector per writer) + conflict UI |
| One action spans shards | Run two uncoordinated RPCs | **2PC** (short DB locks, strict isolation) or **Saga** (compensating undo, zero locks) | 2PC risks coordinator block; Saga exposes temporary intermediate state |

---

## 4. Seminar Final Check-In

<details>
<summary><strong>Comprehensive Synthesis Question:</strong> An engineer proposes replacing Ben's Shard 1 & Shard 2 **Raft consensus groups** with **eventual async multi-leader replication + Vector Clocks** to make wallet payments faster, arguing that Vector Clocks catch double-spend conflicts when partitions heal. As a systems architect, evaluate this design.</summary>

**Answer:** While **AP + Vector Clocks** detect conflicting writes *after* they happen, a wallet ledger requires **preventing double-spends before money moves**. If Ben disconnects NY from London and concurrently spends his `$100` in NY *and* spends `$100` in London (`[2, 1]` vs `[1, 2]`), Vector Clocks detect two days later that Ben spent `$200` on a `$100` balance—after both merchants already shipped goods! Unlike merging conflicting `"pizza"` vs `"sushi"` dinner text, money cannot tolerate conflicting concurrent branches without negative overdraft/fraud liability. Thus **CAP/PACELC** dictates **`CP / PC` (Raft / Paxos)** for money and reserves **`AP / EL` + Vector/Lamport Clocks** for chat, collaborative state, or shopping carts where merge reconciliation is safe.
</details>

---

## Chapter Navigation

- **Previous:** [08. Two-Phase Commit & Sagas](#docs_distributed-systems_08-two-phase-commit-and-sagas)
- **Return to:** [One-Shot Master Synthesis](#docs_distributed-systems_index)
