---
title: "01. Partial Failure & Service Separation"
description: "Why real applications split state by consistency requirement (chat vs wallet money), and how partial failure shatters single-machine programming illusions."
keywords: ["partial failure", "Leslie Lamport", "service separation", "distributed money", "evens"]
tags: ["distributed-systems", "partial-failure"]
sidebar_position: 2
---

# 01. Partial Failure & Service Separation

## Learning Objectives

By the end of this chapter, you will understand:
1. Why engineers separate **high-invariant services** (like ledgers and payments) from **tolerant services** (like chat and notifications).
2. What **partial failure** means mathematically and operationally, and why single-computer intuitions fail immediately across two machines.
3. Why the exact code `send payment; wait; show "done"` works inside one database transaction yet corrupts reality across an RPC boundary.

---

## 1. Separating Money from Chat in Evens

Sam builds **Evens**, a mobile app for groups of friends—say **Amy** (`$100`) and **Ben** (`$40`). Ben owes Amy `$12` for lunch, taps **Pay**, sends `$12`, and chats `"paid you back!"`.

From day one, Sam splits the backend into two distinct services:
- An **App Server (Chat):** handles UI state and group messages.
- A **Payments Server + Payments DB:** owns persistent user balances (`Amy: $100`, `Ben: $40`).

![Evens application split between chat server and payments server](./diagrams/ds-01-evens-app-and-split.svg)

Why introduce a network hop between them instead of dumping everything into one process? Because **correctness budgets differ radically by domain**:
- **Chat tolerates delay and temporary reordering:** if Ben's message arrives `1 s` later, nobody loses money.
- **Money cannot tolerate even a temporary wrong ledger balance:** losing `$12`, inventing `$12`, or spending money that isn't there violates accounting invariants that users never forgive.

Yet separating the app server from the payments server crosses a fateful line: they now communicate over a **network** rather than shared memory.

---

## 2. Crossing the Network: When One Machine Dies Alone

Look at the naive pseudocode Sam writes across those two machines:

```text
# On App Server (when Ben taps Pay):
1  send pay($12, Ben -> Amy) to payments server
2  wait for an answer
3  show "done" on Ben's phone

# On Payments Server:
4  on payment(Ben -> Amy, $12):
5    Ben -= $12; Amy += $12
6    save balances -> reply "done"
```

On a **single machine**, line 1 either executes line 4–6 synchronously or crashes the entire process—there is no ambiguity about what happened. Over a **network**, the App Server (`alive`) calls `payments server`, and while waiting on line 2, the payments server loses power (`dead`) or the network switch drops the link.

![Partial failure across an unreliable network and Leslie Lamport quote](./diagrams/ds-01-partial-failure-lamport.svg)

This phenomenon—**one machine continuing to run while a machine it depends on silently fails or becomes unreachable**—is called **partial failure**.

In his famous May 28, 1987 email defining distributed systems, **Leslie Lamport** captured the human sting of partial failure:

> *"A distributed system is one in which the failure of a computer you didn't even know existed can render your own computer unusable."*

---

## 3. Single-Machine vs Distributed Failure Semantics

| Property | Single Process / Local DB | Multi-Machine Over Network |
|---|---|---|
| **Failure Mode** | **Total (Fail-Stop):** process crashes with caller; OS/DB cleans up locks & uncommitted writes | **Partial:** caller stays alive while callee, switch, or return link fails invisibly |
| **State Visibility** | Caller can inspect return value or crash stack trace deterministically | Caller sees only **silence**—no proof whether remote work ran before failing |
| **Latency Distribution** | Bounded nanoseconds (`RAM`) to milliseconds (`SSD`) | Heavy-tailed; seconds-long stalls due to congestion, GC pauses, or routing loops |
| **Default Correctness Trap** | Assuming sequential execution suffices | Assuming silence means failure (or assuming retry is harmless) |

Notice Sam's trap on line 2: `wait for an answer` has no exit if the payments server died before replying—Ben's phone spins forever. But even worse awaits when Sam tries to fix the infinite spinner with a timeout.

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> If Sam runs both chat and payments inside one single server binary talking to one local database, has Sam avoided distributed systems entirely?</summary>

**Answer:** No! The **phone ↔ single server** boundary is already a distributed system. Ben's phone sits across a wireless cellular network that drops packets mid-checkout while the server keeps running. Moving payments to its own backend server makes server-to-server partial failure explicit, but the root boundary exists the moment any client talks to a server over a network.
</details>

<details>
<summary><strong>Question 2:</strong> Why is partial failure fundamentally harder than total failure?</summary>

**Answer:** Under total failure (e.g., power outage of a single computer), nothing runs—no corrupted state gets served and recovery begins from a deterministic disk checkpoint when rebooted. Under partial failure, the surviving machine must decide what to tell the user, whether to retry, or whether to take over leadership *without knowing what the silent remote node actually committed*.
</details>

---

## Chapter Navigation

- **Previous:** [00. Overview: One Root Fact, Seven Ideas](#docs_distributed-systems_00-overview)
- **Next:** [02. Timeouts, Silence & Heartbeats](#docs_distributed-systems_02-timeouts-and-heartbeats)
