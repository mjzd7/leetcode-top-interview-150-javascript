---
title: "00. Overview: One Root Fact, Seven Ideas"
description: "How all seven foundational concepts of distributed systems emerge sequentially from one physical constraint: messages across an asynchronous network can be delayed or lost, and nodes fail independently."
keywords: ["distributed systems overview", "partial failure", "fault tolerance", "evens case study"]
tags: ["distributed-systems", "overview"]
sidebar_position: 1
---

# 00. Overview: One Root Fact, Seven Ideas

## Learning Objectives

By the end of this chapter, you will be able to:
1. Articulate the **single physical root fact** that separates distributed computing from single-machine programming.
2. Group the seven core distributed systems topics under the **three concrete problems** that motivate them.
3. Explain why different features inside the same product (payments vs group chat) intentionally choose opposite distributed guarantees.

---

## 1. Why Distributed Systems Feel Complicated—Until They Don't

When students first open a distributed systems textbook, they encounter a blizzard of proper nouns and acronyms: heartbeats, idempotency tokens, write quorums, Raft, Multi-Paxos, CAP, PACELC, Lamport timestamps, Vector Clocks, Two-Phase Commit, and Sagas. Taught as independent topics, they feel like unrelated trivia.

Taught from **first principles**, every single one is an answer to one physical constraint:

> **The Root Fact:** Messages across a network can be delayed arbitrarily or lost completely, and machines fail independently of one another.

Inside a single computer process, function calls share one clock, one memory bus, and one power supply. If the CPU halts, your caller halts with it. Across a network, a remote machine can die silently while your local machine keeps executing as if nothing happened.

![One root fact forcing seven distributed systems ideas](./diagrams/ds-00-one-root-fact-seven-ideas.svg)

---

## 2. Three Questions That Generate Every Protocol

Every mechanism in this manual answers one of three cascading questions that hit **Evens**—Sam's shared expense wallet and group-chat app—as it grows:

1. **Question 1 — What happens when a machine does not answer?**
   - You cannot tell whether the remote server crashed, the request dropped, the response dropped, or the server is simply slow.
   - This forces **Timeouts & Heartbeats** (bounding the wait and guessing liveness) and **Idempotency Keys** (making retries safe without duplicating side effects).

2. **Question 2 — What happens when two machines hold copies and might disagree?**
   - One database cannot survive a disk failure or handle global read/write load, so you make copies. Copies introduce ordering conflicts, split-brain leaders, datacenter network partitions, and clock drift.
   - This forces **Replication & Quorums** (single leader ordering + majority overlap), **Consensus (Raft / Paxos)** (electing one leader per term safely), **CAP & PACELC** (choosing correctness vs availability/latency per feature), and **Logical & Vector Clocks** (ordering cause and effect without trusted wall clocks).

3. **Question 3 — What happens when one logical action must update separate machines?**
   - Eventually a single cluster bottlenecks and accounts are sharded across independent databases. Paying Ben-to-Amy crosses two machines.
   - This forces **Two-Phase Commit (2PC)** (strict lock-and-vote atomicity with blocking risk) and **Sagas** (step-by-step commits backed by compensating undo actions).

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why can we not simply "solve distributed failures by buying faster hardware and more reliable Ethernet cables"?</summary>

**Answer:** Hardware reliability follows diminishing returns while partial failure never drops to zero: NIC buffers overflow during microbursts, garbage-collection pauses stall processes for seconds, switches reboot, and undersea fibers get cut. Even at `99.999%` component reliability, across hundreds of servers and millions of RPCs per day, timeouts and partial failures occur continuously as normal operating conditions.
</details>

<details>
<summary><strong>Question 2:</strong> Which comes first in system reasoning: picking an algorithm like Raft, or asking whether stale data is acceptable for the feature?</summary>

**Answer:** Determining data invariants always comes first. For Evens wallet balances, stale or conflicting state loses money, forcing strong consistency (Raft + idempotency + CP). For group chat, seeing `"thanks!"` a second late is harmless while going offline whenever a remote link blips feels broken—justifying AP / low-latency replication paired with logical clocks.
</details>

---

## Chapter Navigation

- **Previous:** [One-Shot Master Synthesis](#docs_distributed-systems_index)
- **Next:** [01. Partial Failure & Service Separation](#docs_distributed-systems_01-partial-failure)
