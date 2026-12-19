---
title: "05. Consensus: Raft & Paxos"
description: "How naive timeout failovers cause catastrophic split brain, and how Raft uses numbered terms, majority votes, read-quorum checks, and the log election restriction (matching Paxos) to guarantee at most one leader."
keywords: ["consensus", "Raft", "Paxos", "split brain", "leader election", "election restriction", "stale reads", "Diego Ongaro", "Leslie Lamport"]
tags: ["distributed-systems", "consensus", "raft"]
sidebar_position: 6
---

# 05. Consensus: Raft & Paxos

## Learning Objectives

By the end of this chapter, you will understand:
1. Why a **naive timeout takeover** creates **split brain**, allowing two active leaders to double-spend `$100` into `$200`.
2. How **Raft** uses strictly increasing **terms**, **one vote per term**, and **randomized election timeouts** so two leaders can never hold office in the same term.
3. Why stale reads still sneak past naive leader reads—and how **ReadIndex / Read Quorums** eliminate stale reads.
4. How Raft's **Election Restriction** (and equivalently **Paxos** quorum intersection) guarantees a committed log entry `#7` can never be overwritten during failover.

---

## 1. Split Brain: When a Wrong Guess Creates Two Leaders

Suppose Sam runs a **5-server cluster** (tolerating `2` crashes, majority `3 of 5`) and writes a naive failover rule:

```python
# NAIVE FAILOVER (BUGGY!):
every 2 s:
    if no heartbeat for 2 s:
        take over as leader!

on withdraw(Amy, $100):
    if balance >= $100: save on 3 of 5
```

Watch how this explodes on a Tuesday afternoon when the current leader experiences a `3 s` garbage-collection freeze (a **slow node**, not a dead node!):
1. After `2 s` of silence, a follower guesses the old leader died and **promotes itself as new leader**.
2. A moment later, the **old leader wakes up**, completely unaware anyone replaced it!
3. Amy connects her **phone** to the old leader and withdraws `$100` (say replicated across Followers 1, 2, 3); seconds later, she connects her **laptop** to the new leader—before it saw the phone's write—and withdraws `$100` across a conflicting trio of followers!
4. Both leaders checked `balance >= $100` independently and both saved on 3 of 5 replicas. **Amy just withdrew `$200` from a `$100` account.**

![Split brain catastrophe: two simultaneous leaders allow $200 withdrawn from $100](./diagrams/ds-05-split-brain-wrong-guess.svg)

This bug is **split brain**: two servers acting as authoritative leader simultaneously. The cluster cannot tell who is the rightful king because **no numbered epoch and no majority election prevented two winners**.

---

## 2. How Raft Elects at Most One Leader: Terms + Majority Votes

To eliminate split brain permanently, **Diego Ongaro and John Ousterhout (Stanford, 2014)** designed **Raft** around numbered logical epochs called **terms** (`term 1, term 2, term 3, ...`) and strict majority elections:

```python
# Raft leader election & higher-term step-down (N = 5 servers, majority = 3)
if no heartbeat for randomized_election_timeout:
    term += 1                 # e.g. 4 -> 5
    vote for self; ask all peers for VoteRequest(term, lastLogIndex, lastLogTerm)
    if 3 of 5 vote yes:
        become leader

on any RPC request or vote with msg.term > myTerm:
    myTerm = msg.term
    step down to follower immediately!
```

![Raft terms and votes: 3 + 3 = 6 > 5 proves two leaders cannot win one term](./diagrams/ds-05-raft-terms-and-votes.svg)

**The Ironclad Split-Brain Proof:**
- Suppose Evens has `N = 5` servers. Every server has **at most 1 vote per term** (recorded durably on disk so a reboot cannot vote twice in the same term).
- To win term $t$, a candidate must collect $\ge 3$ votes.
- For *two* candidates $A$ and $B$ to both win term $t$, they would need $3 + 3 = 6$ total votes—impossible when only $5$ votes exist! By the pigeonhole principle, **at most one leader can ever be elected per term.**
- When the paused **old leader (term 4)** wakes up and attempts any RPC with `term 4`, any server already in **term 5** rejects the stale RPC and replies with `term 5`—forcing the old leader to **step down immediately**.
- What if two candidates tie `2–2` (a **split vote**, like Term 2 above) because all followers timed out simultaneously? Raft gives each server a **randomized election timeout** (e.g., `150–300 ms`), ensuring one server almost always wakes up, increments to `term 3`, and gathers a majority cleanly before others even start campaigning.

---

## 3. Blocking Stale Reads Even With Terms

Notice a subtle bug that catches even experienced engineers: suppose Term 5 already elected a new leader and processed Amy's `$100` withdrawal (`balance: $0`), while the partitioned **old leader (term 4)** still has `Amy: $100` sitting locally in memory!

If Amy walks up and reads directly from `old leader` *without network contact*, `old leader` happily reads its own memory and lies: `"Balance is $100"`! **Stale read bug!**

![Raft read quorum protects linearizable reads by checking majority heartbeat before answering](./diagrams/ds-05-raft-stale-reads-quorum.svg)

**The Fix (`ReadIndex` / Quorum Heartbeat Check):**
Before returning any linearizable read (`readBalance(Amy)`), the leader sends a fast empty `AppendEntries` heartbeat round to a **majority (`3 of 5`)** asking `"Am I still leader?"`:
- If a real `term 5` leader already took over, at least one responder in every surviving majority (`3 of 5`) already knows `term 5`, replies with `term 5`, and forces the stale term-4 leader to **step down and refuse the read**.
- Only when `3 of 5` confirm `"yes, still current term"` does the leader answer from its state machine—guaranteeing **strong linearizable reads** (`$0`) without even paying a disk log write.

---

## 4. Election Restriction: Protecting Committed Logs (and Paxos)

One crucial question left from Chapter 04 remains: suppose entry `#7` (`Ben -$12, Amy +$12`) committed on `{S1, S2, S3}`, and then `S1` crashes. Meanwhile `S4` and `S5` missed entry `#7` (they only have `#1..#6`). **What stops lagging `S4` from winning Term 6 and overwriting `#7`?**

![Raft cluster logs, election restriction rule, and equivalence to Paxos](./diagrams/ds-05-raft-log-and-election-restriction.svg)

**Raft's Election Restriction Rule:**
When `S4` campaigns, it attaches `(lastLogTerm, lastLogIndex)` (here `#6`). Every voter compares candidate's log against its own: **a voter REFUSES to vote for any candidate whose log is less up-to-date than its own.**

Count the sets:
- Committed entry `#7` sits on `3` servers (`S1, S2, S3`).
- Any valid `term` winner needs `3` votes.
- Since $3 + 3 = 6 > 5$, **the winning candidate's voting quorum MUST contain at least one server (`S2` or `S3`) that already holds `#7`!** Neither `S2` nor `S3` will vote for `S4` or `S5`. Thus, **only a server guaranteed to already possess every committed log entry can ever win an election.**

Both **Raft** (Ongaro & Ousterhout, 2014) and **Paxos** (Leslie Lamport, *Paxos Made Simple*, 2001) rest on this exact same mathematical pillar—majority quorum intersection across Prepare/Vote and Accept/Append phases—with Raft explicitly decomposing consensus into Leader Election, Log Replication, and Safety to maximize human understandability (in their Stanford user study, `33 of 43` students scored higher on Raft than Paxos).

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose a Raft cluster of 5 servers loses **3 servers simultaneously**. Can the remaining 2 surviving servers continue processing Evens payments or elect a leader?</summary>

**Answer:** **No.** Two servers (`2/5`) cannot form a majority quorum ($\ge 3$). Both leader election and log commit halt until at least one failed node recovers and rejoins (bringing survivors back to `3/5`). That deliberate refusal is what preserves safety—never risking split brain against the other 3 potentially merely-partitioned nodes.
</details>

<details>
<summary><strong>Question 2:</strong> Why is saving `currentTerm` and `votedFor` to non-volatile disk **before** replying to `RequestVote` mandatory in Raft?</summary>

**Answer:** If Server `S3` votes for Candidate $A$ in `term 5` in RAM only, then reboots cleanly during `term 5` and forgets its vote, Candidate $B$ could ask `S3` for a `term 5` vote—giving `S3` two votes in one term and enabling *both* $A$ and $B$ to reach `3/5` (`split brain` inside Term 5!). Durable `votedFor` enforces strict one-vote-per-term across crashes.
</details>

---

## Chapter Navigation

- **Previous:** [04. Replication, Quorums & Consistency](#docs_distributed-systems_04-replication-and-consistency)
- **Next:** [06. CAP Theorem & PACELC](#docs_distributed-systems_06-cap-and-pacelc)
