---
title: "07. Logical & Vector Clocks"
description: "Why physical wall clocks fail to order distributed events due to clock skew, how Leslie Lamport's logical clocks order cause before effect, and how Vector Clocks detect concurrent edits like [2,1] vs [1,2]."
keywords: ["Lamport clocks", "Vector clocks", "clock skew", "happens-before", "causality", "concurrent conflicts", "NTP"]
tags: ["distributed-systems", "logical-clocks", "causality"]
sidebar_position: 8
---

# 07. Logical & Vector Clocks

## Learning Objectives

By the end of this chapter, you will understand:
1. Why **physical wall clocks** across phones and servers suffer **clock skew**, scrambling causal timelines (`"thanks!"` sorted *before* `"paid you back!"`).
2. How **Lamport Logical Clocks** maintain one integer counter `max(c, m) + 1` to guarantee the causal invariant $A \to B \implies L(A) < L(B)$.
3. What **Lamport clocks cannot tell apart**—the converse $L(A) < L(B)$ does not prove causality—and how **Vector Clocks** (`[c_1, c_2, ...]`) distinguish causal updates from true concurrent conflicts during multi-leader edits.

---

## 1. Clock Skew: Why Wall Clocks Lie About Order

Remember in Chapter 06 we let **Evens Group Chat** choose **`AP / EL`**: Ben writes in New York, Amy writes in London, both succeed fast locally without waiting on a single lock.

Now Sam sorts the merged chat messages by the sender's phone clock—and breaks reality:
- Ben's phone clock runs slightly fast at **`12:00:10`**: Ben sends `"paid you back!"`.
- Amy receives it, reads it, and immediately replies `"thanks!"`—yet Amy's phone clock lags 3 seconds behind at **`12:00:08`**.
- Sorted by wall-clock timestamp, Evens displays **`[12:00:08] Amy: "thanks!"` BEFORE `[12:00:10] Ben: "paid you back!"`**—the **effect** printed before its **cause**!

![Physical clock skew between phones and Leslie Lamport's 1978 happens-before paper](./diagrams/ds-07-clock-skew-wrong-order.svg)

Even servers wired to NTP suffer millisecond clock drift, NTP step jumps backward, and leap-second smear discrepancies. In his landmark July 1978 paper *"Time, Clocks, and the Ordering of Events in a Distributed System,"* **Leslie Lamport** showed the fundamental shift: **we do not need synchronized physical wall clocks to order distributed programs—we only need to track causality (*happens-before*, $A \to B$).**

---

## 2. Lamport Clocks: Counting Cause & Effect (`max + 1`)

A **Lamport clock** gives every participant one plain integer counter `c` (initialized to `0`), updated by **three trivial rules**:

1. **Local event:** `c = c + 1`
2. **Send message:** `c = c + 1`; attach `c` onto the outgoing message.
3. **Receive message (timestamp `m`):** `c = max(c, m) + 1`

![Lamport clock rules and Ben->Amy causal trace turning wrong wall order into [5] -> [7]](./diagrams/ds-07-lamport-clock-rules.svg)

Trace Ben and Amy again without looking at wall time:
- Ben sends `"paid you back!"` at `c = 5`.
- Amy's local counter happens to sit low at `c = 2`. When Amy receives Ben's message (`m = 5`), Rule 3 forces her counter to jump: `max(2, 5) + 1 = 6`!
- Amy then sends `"thanks!"` (`c = 6 + 1 = 7`).
- Sorted by Lamport timestamp, `[5] "paid you back!"` **always precedes** `[7] "thanks!"`—even though Amy's phone clock read `12:00:08`!

**Mathematical Guarantee:**

$$\text{If event } A \text{ causally caused event } B \; (A \to B), \quad \text{then strictly } L(A) < L(B).$$

**(Ties broken arbitrarily by unique node ID, e.g. `(5, ben) < (5, amy)`, yield a consistent global total order.)**

---

## 3. When One Counter Isn't Enough: Vector Clocks Catch Conflicts

Suppose Ben and Amy use Evens's **AP** shared group note (`Friday dinner: tacos`) during a NY–London partition, starting at identical state `[1, 1]` (slot 0 = New York / Ben, slot 1 = London / Amy):
- **In New York (without seeing Amy):** Ben edits to **`Friday dinner: pizza`** and increments his own slot: **`[2, 1]`**.
- **In London (without seeing Ben):** Amy edits to **`Friday dinner: sushi`** and increments her own slot: **`[1, 2]`**.

Wait—if Sam only tracked scalar Lamport counters (`2` vs `2`, or `2` vs `3`), scalar numbers **always compare cleanly** (`2 < 3` or tie-broken), tempting the database into blindly choosing `"pizza"` and **silently deleting `"sushi"`**! Why? Because scalar Lamport clocks satisfy $A \to B \implies L(A) < L(B)$, **but NOT the converse**: knowing $L(A) < L(B)$ does **not** prove $A$ caused $B$!

![Vector clocks comparing [2,1] vs [1,2] to detect concurrent conflicting edits](./diagrams/ds-07-vector-clocks-concurrent.svg)

A **Vector Clock** stores **one counter per writer/datacenter** ($[c_{\text{NY}}, c_{\text{London}}]$) instead of one shared integer. When the partition heals, comparing vectors gives an **exact** causal verdict:
- **Causal Dominance (`A` caused `B`):** Every slot of $B$ is $\ge$ the corresponding slot of $A$ (with at least one strictly greater)—e.g. `[1, 1] → [2, 1]` (`2 > 1, 1 ≥ 1`). Safe to overwrite `"tacos"` with `"pizza"`!
- **Concurrent Conflict (`A || B`):** Neither vector dominates the other! Here **`[2, 1]` vs `[1, 2]`** has $2 > 1$ in slot 0 *and* $1 < 2$ in slot 1. Neither author saw the other's edit! Evens surfaces both `"pizza"` and `"sushi"` as sibling conflict branches to the group so **no user edit is silently discarded.**

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose Event $X$ has Lamport timestamp `L(X) = 4` and Event $Y$ has `L(Y) = 9`. Does this prove $X$ caused $Y$?</summary>

**Answer:** **No.** The Lamport guarantee is strictly one-directional: $X \to Y \implies L(X) < L(Y)$, whose contrapositive says if $L(X) \ge L(Y)$, then $X$ definitely did *not* cause $Y$. You cannot infer causality backward from scalar values—Event $Y$'s machine might simply have run 9 isolated local increments with zero communication with $X$'s machine. Only **Vector Clocks** provide equivalence ($X \to Y \iff V(X) < V(Y)$).
</details>

<details>
<summary><strong>Question 2:</strong> Compare `[3, 2, 1]` and `[4, 2, 2]`. Are these updates concurrent or causally ordered—and what about `[3, 2, 1]` vs `[3, 1, 4]`?</summary>

**Answer:** `[3, 2, 1]` vs `[4, 2, 2]`: every coordinate in `[4, 2, 2]` satisfies $4 \ge 3, 2 \ge 2, 2 \ge 1$ with at least one strict inequality, so **`[3, 2, 1]` happened-before `[4, 2, 2]`** (`[4, 2, 2]` supersedes safely). Between `[3, 2, 1]` and `[3, 1, 4]`: slot 1 has $2 > 1$ while slot 2 has $1 < 4$—neither dominates the other, so **they are concurrent (`conflict`)**.
</details>

---

## Chapter Navigation

- **Previous:** [06. CAP Theorem & PACELC](#docs_distributed-systems_06-cap-and-pacelc)
- **Next:** [08. Two-Phase Commit & Sagas](#docs_distributed-systems_08-two-phase-commit-and-sagas)
