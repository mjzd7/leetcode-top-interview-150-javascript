---
title: "Distributed Systems — One-Shot Master Synthesis"
description: "Complete first-principles guide to distributed systems: how one root fact—unreliable networks and independent machine failures—forces all seven core mechanisms across Evens, a split-expense and group-chat app."
keywords: ["distributed systems", "partial failure", "idempotency", "replication", "raft", "paxos", "CAP theorem", "PACELC", "lamport clocks", "vector clocks", "two-phase commit", "sagas"]
tags: ["distributed-systems", "consensus", "master-synthesis"]
sidebar_position: 0
---

# Distributed Systems — One-Shot Master Synthesis

> *"A distributed system is one in which the failure of a computer you didn't even know existed can render your own computer unusable."* — Leslie Lamport (May 28, 1987)

After forty years of teaching distributed systems at Stanford, the single deepest insight I want students to carry out of the seminar room is this: **distributed systems is not a catalog of seven unrelated algorithms.** It is the logical consequence of **one physical reality**:

> **Messages across a network can be arbitrarily slow or silently lost, and independent machines fail independently.**

When you build software on a single machine, shared memory either works or the entire process halts together. The moment you put two machines across a network cable, that binary certainty vanishes. Neither side can distinguish a crashed partner from a slow partner or a dropped packet—yet your users still demand that money never be double-spent or vanished, and that conversations remain ordered.

Throughout this manual, we build and harden **Evens**, a split-expense wallet and group-chat application created by Sam for friends like **Amy** (`$100`) and **Ben** (`$40`). Every time Evens breaks under network loss, server crashes, datacenters cutting in half, skewed phone clocks, or cross-shard payments, we derive the exact mechanism that restores safety or liveness.

![Distributed Systems: one root fact forcing seven core ideas](./diagrams/ds-00-one-root-fact-seven-ideas.svg)

---

## The Seven Mechanisms Derived from One Root Fact

Every distributed systems protocol organizes around **three inescapable failure questions**:

| Question Forced by the Root Fact | What Breaks in Evens | Mechanism Derived | Key Invariant / Guarantee |
|---|---|---|---|
| **1. What if a machine stops answering?** | Ben pays Amy `$12`; network goes silent after `2 s` | **02. Timeouts & Heartbeats** | Bound wait at `2 s` (`outcome unknown`); infer suspect crashes after `3` missed `1 s` heartbeats (best guess, never proof) |
| **1. (cont.) How do we retry without duplicating side effects?** | Retrying after a dropped ACK doubles Amy's credit (`$124`, Ben charged `$24`) | **03. Idempotency Keys & Delivery Guarantees** | Persist `(key, outcome)` atomically with balance updates (`at-least-once + key = effectively-once`) |
| **2. What if two machines hold different copies?** | One DB dies or multiple copies accept conflicting withdrawals | **04. Replication, Quorums & Consistency** | Single leader serializes writes; `2 of 3` write quorum + leader reads prevent lost writes & stale reads |
| **2. (cont.) Who decides who the single leader is?** | Two servers believe they are leader after a `3 s` pause → `$200` withdrawn from `$100` | **05. Consensus (Raft & Paxos)** | Numbered terms + `3/5` majority votes + election restriction guarantee at most one valid leader and preserve committed logs |
| **2. (cont.) What happens when datacenters split completely?** | New York (`3/5`) and London (`2/5`) lose connectivity | **06. CAP Theorem & PACELC** | Split forces **C** (refuse minority) vs **A** (answer stale); normal operation trades **L** (latency) vs **C** (consistency) per feature |
| **2. (cont.) How do independent writers order events?** | Amy's phone (`12:00:08`) and Ben's phone (`12:00:10`) invert chat or concurrently edit dinner notes | **07. Logical & Vector Clocks** | Lamport `max(c, m) + 1` enforces causal order (`A → B ⇒ L(A) < L(B)`); vector clocks `[2, 1]` vs `[1, 2]` catch true conflicts |
| **3. What if one action spans separate databases?** | Ben's `$12` leaves Shard 1, but Shard 2 rejects Amy's deposit (`security hold`) | **08. Two-Phase Commit & Sagas** | **2PC** locks shards across `Prepare → Commit/Abort` (atomic, blocking on coordinator crash); **Saga** commits step-by-step and runs compensating undo on failure (non-blocking, eventual isolation) |

---

## End-to-End Trace: Ben's Final `$12` Payment & Message

Look how all seven mechanisms operate together inside a single payment-plus-chat action when Evens reaches production scale:

![Ben's last payment traced end-to-end across all mechanisms](./diagrams/ds-09-evens-end-to-end-trace.svg)

1. **Money Path (Strong Consistency · `CP / PC`):** Ben taps **Pay** (`$12` to Amy). His app stamps an idempotency key `p-9c41` so any retry on timeout cannot double-charge.
2. **Cross-Shard Coordination (Non-blocking Saga + Intra-Shard Raft):** Ben lives on **Shard 1** and Amy on **Shard 2**, each a 5-node **Raft** consensus group (`3/5` log quorum, numbered terms). A **Saga** coordinator commits Ben `-$12` alongside `p-9c41` on Shard 1, then calls Shard 2 (`+$12`). Even if the Shard 2 network ACK drops and the coordinator times out and retries `p-9c41`, Shard 2 recognizes the committed key and replies `"done"` without crediting `$12` twice. Had Shard 2 permanently rejected the deposit (e.g., security hold), the Saga runs its compensating step (`+$12` back to Ben).
3. **Chat Path (Low Latency · `AP / EL` + Lamport Clock):** Ben's `"paid you back!"` message accepts locally on the nearest datacenter (low latency over strict global lock), stamped with Lamport timestamp `L = 5`. When Amy reads it, her clock jumps to `max(2, 5) + 1 = 6`, and her reply `"thanks!"` carries `L = 7`—guaranteeing the chat timeline always places cause before effect even if her phone wall clock runs `2 s` behind Ben's.

---

## Complete Study Path

![The whole causal map connecting all distributed systems topics](./diagrams/ds-09-whole-causal-map.svg)

| Chapter | Focus | Diagrams Included |
|---|---|---|
| **[00. Overview: One Root Fact, Seven Ideas](#docs_distributed-systems_00-overview)** | Why every distributed protocol follows from network unreliability + partial failure | `ds-00-one-root-fact-seven-ideas` |
| **[01. Partial Failure & Service Separation](#docs_distributed-systems_01-partial-failure)** | Separating Evens chat from payments; why partial failure breaks single-machine assumptions | `ds-01-evens-app-and-split`, `ds-01-partial-failure-lamport` |
| **[02. Timeouts, Silence & Heartbeats](#docs_distributed-systems_02-timeouts-and-heartbeats)** | The 4 indistinguishable silence cases; failure detectors as probabilistic guesses | `ds-02-four-cases-silence`, `ds-02-timeout-and-heartbeats` |
| **[03. Idempotency & Delivery Guarantees](#docs_distributed-systems_03-idempotency-and-delivery)** | Why retries double-spend without keys; atomic `(balance, key)` persistence; at-most/at-least/exactly-once | `ds-03-retry-dilemma`, `ds-03-idempotency-key-atomic`, `ds-03-delivery-guarantees` |
| **[04. Replication, Quorums & Consistency](#docs_distributed-systems_04-replication-and-consistency)** | Leader ordering, async vs sync trade-offs, majority overlap `2 of 3`, leader read linearizability | `ds-04-copies-and-ordering`, `ds-04-consistency-choices-matrix`, `ds-04-async-vs-sync-replication`, `ds-04-quorum-majority-overlap` |
| **[05. Consensus: Raft & Paxos](#docs_distributed-systems_05-consensus-raft-and-paxos)** | Split-brain catastrophe, Raft terms + majority votes, read-quorum checks, log election restriction & Paxos | `ds-05-split-brain-wrong-guess`, `ds-05-raft-terms-and-votes`, `ds-05-raft-stale-reads-quorum`, `ds-05-raft-log-and-election-restriction` |
| **[06. CAP Theorem & PACELC](#docs_distributed-systems_06-cap-and-pacelc)** | NY vs London partition, Brewer & Gilbert-Lynch, Abadi's PACELC applied per feature | `ds-06-network-partition-ny-london`, `ds-06-cap-theorem-and-brewer`, `ds-06-pacelc-per-feature` |
| **[07. Logical & Vector Clocks](#docs_distributed-systems_07-logical-clocks)** | Why NTP wall clocks fail, Lamport `max(c,m)+1`, Vector Clocks detecting `[2,1] ∥ [1,2]` conflicts | `ds-07-clock-skew-wrong-order`, `ds-07-lamport-clock-rules`, `ds-07-vector-clocks-concurrent` |
| **[08. Two-Phase Commit & Sagas](#docs_distributed-systems_08-two-phase-commit-and-sagas)** | Cross-shard partial payments, 2PC blocking hazard on coordinator crash, Sagas & compensating actions | `ds-08-multi-shard-partial-payment`, `ds-08-two-phase-commit`, `ds-08-saga-compensating-actions`, `ds-08-2pc-vs-saga-comparison` |
| **[09. The Whole Map: End-to-End Synthesis](#docs_distributed-systems_09-the-whole-map)** | Tracing Evens from a naive 1-server app to sharded consensus + Sagas + Lamport chat | `ds-09-whole-causal-map`, `ds-09-evens-end-to-end-trace` |

---

## Chapter Navigation

- **Next:** [00. Overview: One Root Fact, Seven Ideas](#docs_distributed-systems_00-overview)
