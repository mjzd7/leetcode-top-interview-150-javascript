---
title: "08. Two-Phase Commit & Sagas"
description: "Why sharded Raft groups cannot make a cross-shard payment atomic alone, how Two-Phase Commit (2PC) enforces strict lock-and-vote atomicity with blocking risk, and how Sagas replace locks with step-by-step commits plus compensating actions."
keywords: ["Two-Phase Commit", "2PC", "Saga", "compensating transaction", "sharding", "distributed transaction", "Garcia-Molina", "Ken Salem"]
tags: ["distributed-systems", "distributed-transactions", "sagas"]
sidebar_position: 9
---

# 08. Two-Phase Commit & Sagas

## Learning Objectives

By the end of this chapter, you will understand:
1. Why scaling Evens beyond one Raft cluster by **sharding** users across separate Raft groups breaks single-DB transaction atomicity.
2. How **Two-Phase Commit (2PC)** enforces strict all-or-nothing atomicity—and why a coordinator crash leaves participating shards **blocked holding locks**.
3. How **Sagas** (Garcia-Molina & Salem, 1987) trade strict isolation for zero cross-shard locks using **forward commits + semantic compensating undo actions**.

---

## 1. Cross-Shard Partial Failure: One Payment, Two Shards

Eventually Evens outgrows a single `5-node` Raft group—one leader cannot serialize payments for millions of users. Sam **shards** users across separate independent Raft groups: **Shard 1** owns **Ben** (`$28`), and **Shard 2** owns **Amy** (`$100`). Each shard has strong Raft consistency *inside itself*.

Now Ben pays Amy `$12`:
- Ben's debit hits **Shard 1**: succeeds immediately (`Ben: $28 → $16`).
- Amy's credit hits **Shard 2**: **Shard 2 refuses** (`NO — Amy's account is on security hold`).

![Partial cross-shard payment: Ben loses $12 on Shard 1 while Shard 2 rejects Amy's credit](./diagrams/ds-08-multi-shard-partial-payment.svg)

Look at why **retries and idempotency keys cannot fix this!** Shard 2 did not drop the packet—Shard 2 actively rejected a business rule. Retrying forever still returns `"security hold"`. Unless Shard 1 and Shard 2 coordinate, **Evens destroys `$12` out of thin air** (`Ben $16`, `Amy $100`).

Two classic protocols solve cross-shard transactions, taking opposite sides on locking vs availability.

---

## 2. Two-Phase Commit (2PC): Agree First, Then Execute

**Two-Phase Commit** introduces a **coordinator** that splits one transaction into two synchronized rounds (`Prepare` then `Commit/Abort`):

![Two-Phase Commit protocol vs blocking hazard when coordinator crashes after Phase 1](./diagrams/ds-08-two-phase-commit.svg)

- **Phase 1 (Prepare / Vote):** Coordinator asks Shard 1 and Shard 2: *"Acquire locks on these accounts, write prepared changes to WAL (uncommitted), and confirm whether you CAN commit."*
  - Shard 1 locks Ben's `$28` and votes **YES**.
  - Shard 2 checks Amy, sees security hold, and votes **NO**.
- **Phase 2 (Commit or Abort):** Because not every participant voted YES, Coordinator sends **ABORT** to both. Shard 1 releases locks and discards its prepared `$16` change; Ben keeps `$28` safely. If *all* voted YES, Coordinator durably logs `COMMIT` and tells both shards to commit atomically.

**The Fatal Catch — 2PC is a Blocking Protocol:**
Suppose both Shard 1 and Shard 2 voted **YES** in Phase 1 (both holding locks on Ben and Amy's accounts and promising they can commit if told), and **the Coordinator crashes before sending Phase 2**!
- Can Shard 1 safely abort on its own? **No!** Maybe the coordinator logged `COMMIT` locally right before crashing and told Shard 2 `COMMIT` before dying.
- Can Shard 1 safely commit on its own? **No!** Maybe another shard voted `NO` and the coordinator decided `ABORT`.
- Both shards must stay **blocked holding locks** until the coordinator recovers (or a human/quorum manual override intervenes)—freezing Ben and Amy's accounts across the network!

*(Even **Three-Phase Commit, 3PC**, cannot guarantee non-blocking progress in an asynchronous network prone to arbitrary partitions—and paying consensus replication via **Paxos/Raft for the coordinator itself**, as Google Spanner does with Paxos-on-each-participant + 2PC, mitigates coordinator outage at the expense of higher WAN latency.)*

---

## 3. Sagas: Step-by-Step + Compensating Undo (No Locks)

In 1987, **Hector Garcia-Molina and Kenneth Salem (Princeton)** published *"Sagas"* for long-lived or loosely coupled workflows where holding locks across RPCs is unacceptable.

Instead of locking every shard ahead of time, a **Saga** decomposes one business action into **local committed sub-transactions**, each paired with a **compensating undo action**:

![Saga execution committing step by step and running a compensating refund on failure](./diagrams/ds-08-saga-compensating-actions.svg)

Trace Ben's `$12` payment as a Saga:
1. **Step ① (Local Commit):** Shard 1 immediately debits Ben (`$28 → $16`) and commits with **zero locks held afterward**.
2. **Step ② (Local Attempt):** Shard 2 tries crediting Amy (`+$12`) and **fails** (`Amy on security hold`).
3. **Step ③ (Compensating Action — Semantic Undo):** The Saga orchestrator dispatches the paired compensating transaction to Shard 1: `credit(Ben, +$12, key="comp-p-9c41")`, bringing Ben cleanly back from **`$16` to `$28`**! *(Notice both forward steps and compensating steps must themselves be **idempotent** and retried until acknowledged!)*

**The Trade-Off (Sacrificing Isolation):**
Between Step ① and Step ③, no locks hold—if Ben checks his screen during that short window (or if Step ② paused momentarily before rejecting), **Ben briefly observes `$16` while Amy still sees `$100`** (`missing isolation`, akin to dirty/unisolated intermediate state). Eventual consistency—not snapshot isolation—restores the total conservation invariant `$28 + $100 = $128`.

---

## 4. Direct Comparison: 2PC vs Saga

![Side-by-side comparison of Two-Phase Commit vs Saga trade-offs](./diagrams/ds-08-2pc-vs-saga-comparison.svg)

| Dimension | Two-Phase Commit (2PC) | Saga |
|---|---|---|
| **Protocol Flow** | `Prepare (lock) → Vote → Commit / Abort` | `Commit T1 → Commit T2 → (on failure) Compensate C1` |
| **Isolation** | **Strict atomicity & isolation** (no intermediate state visible) | **No cross-shard isolation** (in-between `$16 / $100` briefly visible) |
| **Locking & Blocking** | Holds locks across network calls; **blocks if coordinator dies** | **Zero distributed locks**; non-blocking throughput |
| **Best Used When** | Tightly coupled DB shards inside low-latency infrastructure (e.g. distributed SQL engines) requiring strict ACID invariants | Independent microservices, external payment gateways/banks, or high-contention workflows where holding remote locks causes outages |

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why must a Saga's **compensating transaction** (`C1: Ben +$12`) be both **idempotent** and backed by **unbounded / persistent retries** (`pivot/backward recovery`)?</summary>

**Answer:** Once Step ① committed Ben `-$12` and Step ② permanently failed (`security hold`), aborting compensation halfway would leave Ben permanently missing `$12`! Unlike a 2PC `Prepare` log that can cleanly discard uncommitted RAM/WAL work, a committed Saga forward step can *only* be undone semantically. Therefore the orchestrator persists the Saga state log durably, retries `C1` with its own deterministic idempotency key until Shard 1 confirms `"done"`, and guarantees Ben receives exactly one `+$12` refund even if networks flap mid-rollback.
</details>

<details>
<summary><strong>Question 2:</strong> Suppose Ben transfers `$12` via Evens (`Shard 1`) to an external bank (`Partner Bank API`). Why is **2PC** effectively impossible across company boundaries here, leaving **Sagas** as the only practical option?</summary>

**Answer:** An external bank partner API will never allow an outside startup's 2PC coordinator to acquire and hold internal `YES` row locks on their banking ledger indefinitely while Evens orchestrates a two-phase commit! Nor can two organizations share a single transaction coordinator. Only step-by-step committed requests paired with reversal/refund API calls (a Saga pattern) work across trust and organizational boundaries.
</details>

---

## Chapter Navigation

- **Previous:** [07. Logical & Vector Clocks](#docs_distributed-systems_07-logical-clocks)
- **Next:** [09. The Whole Map: End-to-End Synthesis](#docs_distributed-systems_09-the-whole-map)
