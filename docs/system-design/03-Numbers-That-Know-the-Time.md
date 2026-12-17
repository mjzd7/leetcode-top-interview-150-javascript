---
title: "03. Numbers That Know the Time"
description: "Design Twitter's Snowflake: why a single auto-increment counter breaks across shards, the 64-bit time-machine-sequence layout, hand-building and decoding an ID, the throughput and lifespan envelope, the three quiet dangers of clock drift, rough ordering and JavaScript precision, Instagram's shard-aware variant, and the UUID comeback."
keywords: ["system design", "Snowflake", "distributed ID generation", "Twitter", "epoch", "UUID", "pillow academy"]
tags: ["system-design", "snowflake", "distributed-systems", "identifiers", "trade-offs"]
sidebar_position: 3
---

# 03. Numbers That Know the Time
## System Design Mastery — Chapter 03 (26:36 - 38:59)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `26:36 - 38:59`  
**Core Focus:** How to hand out globally unique IDs across many machines with no coordination — by putting the time at the front of a 64-bit number — and what that one decision buys you, what it costs you, and how it quietly shapes a database index, a public API, and even JavaScript clients.

---

## Executive Summary & Chapter Map

Chapter 02 ended with a counter that worked at 39 writes a second on one machine. Chapter 03 asks what happens when you need **tens of thousands of IDs a second** on **hundreds of machines that never talk to one another**. The answer is one of the neatest designs of the night, and it fits in a single sentence: *put the time at the front.*

- Every tweet, Discord message, Instagram photo, and online order carries a hidden number whose only job is to be **different from every other number** [26:36].
- A traditional database hands out numbers with **auto increment** — tweet 1, tweet 2, tweet 3, up into the billions — and this works perfectly **as long as one database does the counting** [27:04].
- By 2010 Twitter had moved off MySQL onto **Cassandra** and **MySQL shards**. There was no longer one place to count, and the same number could be handed out twice [27:35].
- In June 2010 Twitter announced **Snowflake**, with three modest requirements: tens of thousands of IDs a second and always available; **64 bits**; and roughly nearby numbers for tweets posted at about the same time [28:07].
- The 64 bits are **1 sign bit (always 0) + 41 bits of time + 10 bits of machine + 12 bits of sequence**. The deli-counter analogy makes it tangible: each ticket is stamped with the time, the counter number, and a same-instant sequence number [28:52].
- Worked by hand: one day after the epoch is **86,400,000 ms**; machine **5**; the **eighth** ID gives sequence **7**; shifting and adding yields **362,387,865,620,487** [30:55].
- Decoding by division recovers the time, the machine, and the sequence — **every ID carries its own birthday**, readable to the millisecond [32:31].
- Because new IDs are always larger, new rows land at the **far end of the index**, and "everything newer than this tweet" becomes **one numeric comparison** [33:15].
- The envelope is extravagant: **4,096 per millisecond → over 4 billion IDs a second** with 1,024 machines, against tens of thousands needed [33:51].
- 41 bits of milliseconds is about **2.2 trillion ms ≈ 69.5 years**, so IDs last until around **2080** — which is why every company picks its own **epoch** (Discord uses 2015) [34:23].
- Three quiet dangers: clocks that drift **backwards**, ordering that is only **roughly** true (about a second), and JavaScript's exact-integer ceiling at **2⁵³** — fixed with an `id_str` text field [35:09].
- Others borrowed the idea: **Instagram** used 41 time + 13 logical shard + 10 sequence inside PostgreSQL; **UUIDs** are 128 random bits that scatter the index, and a 2024 standard finally put a timestamp at the front [37:13].
- The lesson: **when coordination is expensive, design it away** — give each worker its own corner of the space [38:24].

Section map:

- [A Number for Everything](#a-number-for-everything) — [26:36]
- [Auto Increment and the Single Counter](#auto-increment-and-the-single-counter) — [27:04]
- [The Breaking Point 2010](#the-breaking-point-2010) — [27:35]
- [June 2010 Snowflake and Its Requirements](#june-2010-snowflake-and-its-requirements) — [28:07]
- [Put the Time at the Front](#put-the-time-at-the-front) — [28:52]
- [The Deli Counter Analogy](#the-deli-counter-analogy) — [30:02]
- [Building One by Hand](#building-one-by-hand) — [30:55]
- [Decoding the Birthday](#decoding-the-birthday) — [32:31]
- [Why the Time at the Front Pays Off](#why-the-time-at-the-front-pays-off) — [33:15]
- [The Envelope](#the-envelope) — [33:51]
- [How Long It Lasts](#how-long-it-lasts) — [34:23]
- [Choosing an Epoch](#choosing-an-epoch) — [34:47]
- [Danger One Time Itself](#danger-one-time-itself) — [35:09]
- [Danger Two Roughly](#danger-two-roughly) — [36:02]
- [Danger Three JavaScript](#danger-three-javascript) — [36:26]
- [Other Companies Instagram](#other-companies-instagram) — [37:13]
- [UUIDs the Random Alternative](#uuids-the-random-alternative) — [37:45]
- [The Lesson Design Coordination Away](#the-lesson-design-coordination-away) — [38:24]
- [The Question Left Hanging](#the-question-left-hanging) — [38:43]
- [Trade-offs Failure Modes and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## A Number for Everything

[26:36] *"Chapter three. Numbers that know the time."* The chapter opens on the same quiet, human note as the ones before it: a familiar object with something invisible underneath.

[26:40] *"Every tweet ever posted has a number. So does every Discord message, every Instagram photo, and every order at many of the shops you've bought from online."* The video shows four cards, each with an ordinary thing and an unremarkable-looking number tucked beneath it [26:46]:

![A post, a message, a photo and an order each carry a hidden unique number](./diagrams/sd-ch03-number-for-everything.svg)

| Thing | Hidden number shown |
|---|---|
| A post | 1048203317295 |
| A message | 735192046118 |
| A photo | 50917730224 |
| An order | 9284401733 |

[26:55] *"You almost never see these numbers, but they're there underneath, quietly doing their job, which is to be different from every other number."* That is the entire specification, stated almost casually: the number's job is **not** to be meaningful, beautiful, or secret. It is to be **unique**. Everything else in this chapter is a consequence of making uniqueness cheap.

[27:01] *"That sounds easy. Count upward one at a time, and no two numbers will ever match."* The obvious solution is introduced so it can be dismantled. Counting is easy when there is exactly one counter — the difficulty begins when there are many.

---

## Auto Increment and the Single Counter

[27:04] *"For a long time, that's how most websites did it. A traditional database such as MySQL has a feature called auto increment. Every new row gets the next number in line."* The video draws a simple table with an `id` column and a `post` column, and a database cylinder beside it [27:16]:

![A database table where auto increment gives every new row the next number](./diagrams/sd-ch03-auto-increment-table.svg)

[27:19] *"Tweet one, tweet two, tweet three, all the way up into the billions."* The numbers are dense, sequential, and perfectly ordered by creation time — a free gift of counting upward.

[27:32] The crucial qualifier follows immediately: *"It works perfectly as long as there's one database doing the counting."* Auto increment is not a property of the data; it is a property of **a single writer**. Uniqueness is guaranteed only because one machine serializes every assignment. This is the hidden coordination cost that Chapter 03 will design away.

---

## The Breaking Point 2010

[27:35] *"By 2010, Twitter's single counter had become a problem."* The company was moving much of its data **off MySQL and onto systems spread across many machines** [27:41] — some running a distributed database called **Cassandra**, some running **MySQL split into shards** [27:49].

```mermaid
flowchart TD
    ONE["one MySQL database: one auto-increment counter"] --> FAN["data spread across many machines"]
    FAN --> CAS["Cassandra: spread across many machines"]
    FAN --> SHARD["MySQL split into shards"]
    CAS --> C1["no built-in way to hand out unique numbers"]
    SHARD --> C1
    C1 --> C2["no longer one place where counting can happen"]
    C2 --> DUP["the same number, twice: 42 and 42"]
```

[27:56] *"And neither of those had a built-in way to hand out unique numbers. There was no longer one place where the counting could happen."* The video makes the failure concrete with two identical **"42"** badges and the caption *"the same number, twice"* [27:58]. Once two machines can each issue a `42`, uniqueness is gone — and there is no obvious referee to ask, because the whole point of the migration was to have **no central place**.

[28:01] This is a classic distributed-systems fork: either add coordination (a lock, a lease, a leader) and pay the latency and availability cost, or **remove the need for coordination entirely**. Snowflake takes the second path.

---

## June 2010 Snowflake and Its Requirements

[28:03] *"So, in June 2010, Twitter's engineers announced a small service they'd built to solve it. They called it Snowflake, after the popular belief that no two snowflakes are ever alike."* [28:12]

[28:18] *"Their requirements, as they wrote them, were modest and precise."* The video lays out three cards [28:20]:

![Three requirements for Snowflake: throughput, 64 bit size and rough time ordering](./diagrams/sd-ch03-snowflake-requirements.svg)

1. **Tens of thousands of IDs a second, and stay available** [28:23]. Generation must never be the bottleneck, and it must not stop because a neighbor is down.
2. **Fit into 64 bits** [28:29]. *"Changing the size of an ID later across every program that touched it would be miserable."* This is a forecast about coordination cost in the *human* system: every language, database column, and client would have to migrate.
3. **Tweets posted at about the same time should get roughly nearby numbers**, so sorting by ID roughly sorts by time [28:42]. Note the deliberately careful word **roughly** — it will return as a danger later.

Each requirement rules out a family of designs:

| Requirement | Rules out | Forces |
|---|---|---|
| Tens of thousands/sec, always available | A single centralized counter or a lock per ID | Decentralized, local generation |
| Fits in 64 bits | UUID-style 128-bit identifiers | A tightly budgeted bit layout |
| Roughly time-ordered | Pure random IDs | The timestamp placed at the front |

[28:50] *"Here's how they did it. It's one of the neatest designs of the night and it fits in a single sentence: put the time at the front."*

---

## Put the Time at the Front

[28:52] *"A snowflake ID is 64 bits, a row of 64 ones and zeros."* The video shows the full 64-bit row and then builds the layout piece by piece [28:58].

[29:06] The **first bit is always zero**, which keeps the number positive (a signed 64-bit integer would otherwise turn a huge ID negative). Then come three fields:

![The 64 bit Snowflake layout: sign, 41 time bits, 10 machine bits, 12 sequence bits](./diagrams/sd-ch03-64-bit-layout.svg)

- **41 bits of time** — milliseconds since a starting moment of Twitter's choosing [29:12]. That starting moment, the **Twitter epoch**, falls in the early hours of **4 November 2010** [29:21].
- **10 bits naming the machine** — *"10 bits can count from zero up to 1,023, so up to 1,024 ID-making machines can work at once"* [29:30].
- **12 bits of sequence** — a small counter each machine keeps for itself and **resets every millisecond** [29:43]. *"12 bits count up to 4,095, so each machine can make 4,096 IDs in any single millisecond"* [29:52].

| Field | Bits | Range | Role |
|---|---|---|---|
| Sign | 1 | always 0 | Keeps the ID a positive number |
| Time | 41 | 0 to 2⁴¹ − 1 | Milliseconds since the chosen epoch |
| Machine | 10 | 0 to 1,023 | Which worker made the ID |
| Sequence | 12 | 0 to 4,095 | The Nth ID this worker made this millisecond |

The layout is a **partitioned namespace**: each worker owns a slice identified by its machine bits, and within that slice the pair (millisecond, sequence) is unique. Uniqueness is a *structural* guarantee, not a negotiated one — two IDs can collide only if the same machine emits the same sequence number in the same millisecond, which its local counter prevents.

- A clock going backwards is the one way that guarantee can break — handled in [Danger One Time Itself](#danger-one-time-itself).
- Machine IDs must be **unique and stable**; recycling a machine number while old IDs still exist is the operational counterpart of the same problem.

---

## The Deli Counter Analogy

[30:02] *"The everyday version of this is a deli with many counters."* The video cuts to a warm deli scene: several counters, each with its own roll of colored tickets hanging above it [30:05].

[30:08] *"Each counter has its own roll of tickets, and every ticket is stamped with three things: the exact time, the counter's number, and the little sequence number for anyone served in that same instant."*

![Three deli counters stamping tickets with time, counter number and sequence number](./diagrams/sd-ch03-deli-tickets.svg)

[30:19] The two uniqueness arguments are then stated plainly:

- *"Two tickets can never match because even if two counters print at the same moment, their counter numbers differ"* [30:22]. This is the **machine-bit** argument.
- *"And even if one counter prints twice in the same moment, its sequence number differs"* [30:28]. This is the **sequence-bit** argument.

[30:35] The payoff: *"And nobody has to phone anybody. Each counter works alone. That was the point."* [30:38] A machine making Snowflake IDs **never needs to ask another machine for permission**, which means it **never waits** and **never stops because a neighbor is down** [30:42]. The deli is not a cute aside; it is the availability argument in human form.

```mermaid
flowchart LR
    M1["machine 1: clock + own sequence"] --> I1["ID: time · 1 · sequence"]
    M2["machine 2: clock + own sequence"] --> I2["ID: time · 2 · sequence"]
    M3["machine 3: clock + own sequence"] --> I3["ID: time · 3 · sequence"]
    M1 --- NO["no cross-links: no permission, no waiting"]
    M2 --- NO
    M3 --- NO
```

---

## Building One by Hand

[30:53] *"Let's build one by hand so you can see the pieces sliding into place."* The video fills three cards one at a time — time, machine, sequence [30:55].

[30:58] The scenario: **exactly one day after the Twitter epoch**. *"One day is 86 million 400,000 milliseconds"* [31:02] — that is, $86,400$ seconds $\times 1,000 = 86,400,000$ ms. Our machine is **machine number five**, and this is the **eighth ID** it has made in this millisecond, so its **sequence number is seven**, since counting starts at zero [31:12].

**Step 1 — put the time in the high bits.** *"Putting the time at the front means shifting it left by 22 places to make room for the 10 machine bits and the 12 sequence bits behind it"* [31:21]. Shifting left by 22 is multiplying by **2²² = 4,194,304** [31:32]:

$$ 86,400,000 \times 4,194,304 = 362,387,865,600,000 $$

*"86 million 400,000 times that is about 362 trillion. Precisely, it's 362 trillion 387 billion 865 million 600,000"* [31:47].

**Step 2 — add the machine.** *"Now the machine number. Shifted left by 12 places, which means multiplying by 4,096"* [32:02]:

$$ 5 \times 4,096 = 20,480 $$

**Step 3 — add the sequence.** *"Add the sequence seven, and you have 20,487"* [32:17].

**Step 4 — combine.** *"Add that to the big number, and that's our ID. It ends in 620,487"* [32:22]:

$$ 362,387,865,600,000 + 20,487 = 362,387,865,620,487 $$

![Building a Snowflake ID by hand: one day after the epoch, machine five, eighth ID](./diagrams/sd-ch03-build-one-by-hand.svg)

The worked example is worth stating as code, because the whole generator is only three shifts and three additions:

```javascript
// Snowflake ID = (time << 22) | (machine << 12) | sequence
const EPOCH    = 1288834974657;   // 4 Nov 2010, early hours
const time     = 86400000;        // one day after the epoch, in ms
const machine  = 5;               // this worker's unique number
const sequence = 7;               // the eighth ID this millisecond (0-based)

const id = time * 4194304 + machine * 4096 + sequence;
// => 362,387,865,620,487
```

```text
time  << 22  =  86,400,000 x 4,194,304 = 362,387,865,600,000
machine << 12 =  5 x 4,096              =          20,480
sequence      =  7
                                           -----------------
                                           362,387,865,620,487
```

> In real JavaScript you would use `BigInt` — this ID is far beyond the safe-integer range, a problem covered in [Danger Three JavaScript](#danger-three-javascript).

---

## Decoding the Birthday

[32:31] *"Decoding goes the other way, and it's just as tidy."* Because the fields were placed by shifts, they come back out by **integer division and remainder** — no lookup table, no metadata, no database row required.

![Decoding a Snowflake ID by division to recover time, machine and sequence](./diagrams/sd-ch03-decoding.svg)

**Step 1 — recover the time.** *"Divide the ID by 4 million 194,304"* [32:35]:

$$ 362,387,865,620,487 \div 4,194,304 = 86,400,000 $$

The whole answer, **86,400,001** in the narration counting the starting instant [32:41] and **86,400,000** in the on-screen calculation, is the timestamp in milliseconds — *"one day of milliseconds"* [32:46]. The **remainder, 20,487**, holds the machine and sequence together.

**Step 2 — split the remainder.** *"Divide that by 4,096 and you get five remainder seven"* [32:52]:

$$ 20,487 \div 4,096 = 5 $$

That is **machine five, eighth ID in that millisecond** [32:55]. Decoding is exact and cheap — two divisions recover who, when, and in what order.

[33:01] *"Every tweet ID carries its own birthday inside it."* People who study Twitter data still use this trick to tell **exactly when a post was made, down to the millisecond, just from its number** [33:04]. This is a rare property: the metadata is *in the key itself*, so it survives export, caching, and copies that would otherwise drop a separate `created_at` column.

---

## Why the Time at the Front Pays Off

[33:15] *"The time at the front pays off in quieter ways, too."*

**Append-friendly index writes.** *"New IDs are always a little larger than old ones, so new rows land at the far end of a database index, the way new pages go at the back of a ledger, instead of being squeezed into the middle"* [33:18]. Random keys scatter B-tree insertions across the whole index and cause page splits; monotonically increasing keys append to the rightmost leaf. Contrast this with random UUIDs in [UUIDs the Random Alternative](#uuids-the-random-alternative).

![New IDs are larger so new rows append at the far end of an index like pages at the back of a ledger](./diagrams/sd-ch03-far-end-ledger.svg)

**One-comparison "since" queries.** *"Asking for everything newer than a given tweet becomes a simple comparison of two numbers"* [33:34]. Twitter's public developer API leaned on exactly that, letting a program ask for **tweets since a particular ID** [33:40]:

$$ id > 362,387,865,620,487 $$

Pagination becomes a range scan on a clustered key rather than a join against a timestamp column with tie-breaking — fast, stable, and easy to cache.

**The trade-off to remember:** monotonic IDs are wonderful for indexes and terrible for secrecy. Because they encode time and machine, they leak creation order and traffic patterns — the same "guessable neighbours" issue seen with sequential short-link keys in Chapter 02.

---

## The Envelope

[33:51] *"Now the envelope, which is where Snowflake looks almost extravagant."*

![Snowflake throughput envelope: 4096 per millisecond, over 4 billion per second, against tens of thousands needed](./diagrams/sd-ch03-envelope-throughput.svg)

[33:56] One machine makes **4,096 IDs per millisecond**, which is **4,096,000 IDs a second** [34:01]. With **1,024 machines**, that is **over 4 billion IDs a second** [34:06].

| Quantity | Value |
|---|---|
| Per millisecond, one machine | 4,096 |
| Per second, one machine | 4,096,000 |
| Per second, 1,024 machines | 4,194,304,000 (over 4 billion) |
| Twitter's stated need | tens of thousands per second |

[34:12] *"Twitter needed tens of thousands. The headroom is vast, which is exactly what you want from something you never want to think about again."* This is the same envelope discipline as Chapter 01: build in a factor-of-thousands margin so the component never becomes a decision you must revisit. The cost of the margin is zero — the bits were going to be there anyway.

---

## How Long It Lasts

[34:23] *"Then there's how long it will last."* 41 bits of milliseconds is **2 to the 41st power = 2,199,023,255,552 milliseconds**, *"about 2.2 trillion milliseconds"* [34:27]. Dividing by the milliseconds in a year gives **about 69 and a half years** [34:35].

![41 bits of milliseconds last about 69.5 years, from 2010 until around 2080](./diagrams/sd-ch03-lifespan-timeline.svg)

$$ 2,199,023,255,552 \div 31,536,000,000 \approx 69.5 $$

Dividing that enormous millisecond count by the roughly 31.5 billion milliseconds in a year gives **about 69.5 years**.

[34:41] *"Counting from November 2010, Snowflake IDs won't run out until around the year 2080."* A design decision made in an afternoon in 2010 silently commits to working for seventy years. That is the point of doing the envelope: **the lifetime must be checked, not assumed.**

---

## Choosing an Epoch

[34:47] *"That's why each company picks its own epoch."* The epoch is the zero point of the timestamp field — a custom birthday for the ID scheme.

![Choosing an epoch: starting at 1970 wastes 40 years, Twitter starts 2010, Discord starts 2015](./diagrams/sd-ch03-epoch-comparison.svg)

[34:51] *"Start the clock at 1970 as computers traditionally do, and you've wasted 40 years of your budget before you began."* With a 69.5-year budget, a 1970 epoch would have expired around 2040 instead of 2080 — forty years of headroom burned simply by choosing the wrong zero.

[35:00] *"Discord, which also uses snowflake-style IDs, starts its clock at the first moment of 2015."* [35:03] By shifting the epoch to their own founding moment, Discord gets the full lifetime starting from when the system actually exists.

| Scheme | Epoch | Effect |
|---|---|---|
| Traditional Unix time | 1 Jan 1970 | Wastes decades of a 69.5-year budget |
| Twitter Snowflake | 4 Nov 2010 | ~69.5 years of runway from launch |
| Discord | 1 Jan 2015 | Full runway from Discord's start |

The general lesson: when a field is a **countdown**, choose its zero as late as you legitimately can.

---

## Danger One Time Itself

[35:09] *"There are a few quiet dangers, and they're instructive. The first is time itself."* [35:12]

[35:15] *"Each machine reads its own clock, and computer clocks drift and get corrected. If a clock is nudged backwards, the machine could produce a timestamp it has already used."* The uniqueness argument depended on time moving forward; **a backwards step can replay a timestamp** and, if the sequence counter has also reset, generate a duplicate ID.

![A clock nudged backwards could reuse a timestamp, so the machine refuses to make IDs until time catches up](./diagrams/sd-ch03-clock-drift-nudge.svg)

[35:30] *"Twitter's original code took the cautious path, as it's usually described. If the clock went backwards, the machine refused to make IDs until time caught up again. A short pause is better than a duplicate."* [35:36]

```mermaid
flowchart TD
    A["machine wants a new ID"] --> B["read local clock"]
    B --> C["is this timestamp less than the last one used?"]
    C -- "yes, clock went backwards" --> D["refuse to make IDs"]
    D --> E["wait until time catches up"]
    E --> B
    C -- "no, time moved forward" --> F["emit time + machine + sequence"]
```

[35:45] *"Clocks are usually kept in step by a background service that checks with reference time servers, and the nudges are small, a few milliseconds here and there."* [35:48] This is NTP-style slewing: corrections are normally gentle.

[35:55] But the chapter's warning is a design-philosophy one: *"a design that only works when every clock behaves is a design waiting for a bad night"* [35:59]. Safety must not depend on the environment being well-behaved; the failure mode must be handled explicitly, even if the handling is as simple as **refusing to issue IDs**.

---

## Danger Two Roughly

[36:02] *"Then there's the word roughly."* IDs from different machines are only sorted **to within a little clock drift** [36:05]. Twitter's engineers describe their IDs as *"sorted to within about a second"* [36:11].

![IDs from different machines sort only to within about a second; two posts in the same second may swap](./diagrams/sd-ch03-roughly-sorted.svg)

[36:17] *"For a timeline, that's perfectly fine. Nobody minds if two tweets posted in the same second swap places."* [36:20] This is a deliberate trade: perfect global ordering would require coordination (the very thing being designed away), while approximately-correct ordering is invisible to the product.

The lesson is to match the guarantee to the consumer:

- A **feed timeline** needs "close enough" — a second of drift is imperceptible.
- A **system that needs a total order** (ledgers, serialization-sensitive workflows) cannot treat Snowflake IDs as a global sequence number; it would need an explicit ordering layer.

---

## Danger Three JavaScript

[36:26] *"The third danger was a surprise, and it came from the web browser."* [36:29]

[36:31] *"JavaScript, the language of web pages, stores ordinary numbers in a format that can only hold whole numbers exactly up to about nine quadrillion, which is 2 to the 53rd power"* [36:37] — **2⁵³ = 9,007,199,254,740,992**. Snowflake IDs go well beyond that [36:43].

![JavaScript is exact only up to 2 to the 53rd power; large Snowflake IDs get rounded, fixed by sending an id_str](./diagrams/sd-ch03-js-precision.svg)

[36:47] *"When developers loaded tweet IDs into JavaScript, the last few digits got silently rounded, and the program would ask for the wrong tweet."* The on-screen example shows the damage:

```text
a Snowflake ID (illustrative):  264543141888020487
what JavaScript holds:         264543141888020480
                                            ^ last digits rounded
```

[36:59] *"Twitter's fix was simple and a little sheepish. It began sending every ID twice, once as a number and once as a string of text, and asked developers to use the text."* [37:02]

```text
id:     264543141888020487
id_str: "264543141888020487"
```

There is no clever encoding here — just a **dual representation** that acknowledges the client's limitation. The takeaway: a backend identifier is not correct until it survives the **entire path to the client**, including the language's numeric model. This is the same class of boundary bug as JavaScript's `charCodeAt` and bitwise truncation gotchas elsewhere in the manual.

---

## Other Companies Instagram

[37:13] *"Other companies borrowed the idea and adjusted it to their own shape."* [37:15]

[37:18] In 2011, Instagram's engineers described their version, which they **generated inside their PostgreSQL databases** [37:21]. They kept **41 bits of time**, but used **13 bits to name a logical shard of the database** rather than a machine, and **10 bits for the sequence** [37:25].

![Instagram's 2011 ID layout: 41 time bits, 13 logical shard bits and 10 sequence bits](./diagrams/sd-ch03-instagram-layout.svg)

[37:37] *"So the ID told you not only when a photo was posted, but which slice of the database held it."* [37:40] The ID becomes a **routing hint** — it can tell you where to look, not just when the object was made.

| Layout | Time | Identity field | Sequence |
|---|---|---|---|
| Twitter Snowflake | 41 bits | 10 bits: machine | 12 bits |
| Instagram (2011) | 41 bits | 13 bits: logical shard | 10 bits |

This is a beautiful illustration of the design pattern: the bit budget is **fixed at 64**, so choosing a field width is a zero-sum decision about what the system values most. Twitter valued per-millisecond throughput (12 sequence bits); Instagram valued database locality (13 shard bits).

---

## UUIDs the Random Alternative

[37:45] *"There's a whole other family of identifiers called UUIDs, which are 128 bits long and are traditionally made almost entirely at random."* [37:49]

![A UUID is 128 random bits that scatter across an index; a 2024 standard puts a timestamp at the front](./diagrams/sd-ch03-uuid-layout.svg)

[37:55] *"With that many bits, two random ones matching is so unlikely you can forget it."* Random generation is the ultimate coordination-free design — no clock, no machine ID, no sequence counter.

[38:01] But *"random IDs scatter themselves all over a database index, which makes inserts slower, and they don't sort by time"* [38:03]. The two costs are exactly the two benefits Snowflake's time-at-the-front design provides: **append-friendly writes** and **rough time ordering**.

[38:09] *"In 2024, a new standard version of the UUID was published that puts a timestamp at the front for exactly that reason."* [38:16]

[38:22] *"The idea from the deli counter had come full circle."* [38:24] Randomness solved uniqueness but threw away structure; the newest standard quietly stole the structure back.

| Property | Snowflake | Classic random UUID | UUID v7 (2024) |
|---|---|---|---|
| Bits | 64 | 128 | 128 |
| Coordination | None (local clock + counter) | None (random) | None (random + timestamp) |
| Time-ordered | Roughly | No | Yes, timestamp at front |
| Index inserts | Append at the end | Scattered / slower | Append at the end |
| Fits in JavaScript safe integer | No | No | No |

---

## The Lesson Design Coordination Away

[38:24] *"So the lesson of Snowflake is a small one, but it echoes all night."* [38:27]

> **When coordination is expensive, design it away. Give each worker its own corner of the space and let them all work at once.** [38:31]

The 64-bit layout is more than a clever encoding: it is a **partition of responsibility**. The timestamp field lets time pass without a shared clock service, the machine field gives each worker its own namespace, and the sequence field handles bursts locally. No locks, no leader election, no round trips — and therefore no waiting and no dependency on a neighbor's health.

This is the same instinct that produced block allocation in Chapter 02: move the coordination out of the hot path, pay for it rarely or never, and accept a little waste in exchange for independence.

---

## The Question Left Hanging

[38:40] *"And now that every tweet has a number, the next question is how Twitter decides which of those numbers to show you when you open the app, out of the hundreds of millions posted that day?"* [38:43]

![A phone showing a timeline of messages — the next chapter decides which of millions of IDs to display](./diagrams/sd-ch03-timeline-phone.svg)

[38:54] *"That question has a short, famous name. Push or pull."* [38:58] Chapter 04 takes up the fan-out problem: the IDs exist; the hard part is assembling **your** timeline from them.

---

## Trade-offs Failure Modes and Takeaways

| Decision | Benefit | Cost / failure mode | Mitigation |
|---|---|---|---|
| 41 time bits at the front | Rough time order; append-only index; birthday in the ID | Clock dependence; ~69.5-year lifetime | Handle backwards clocks by pausing; pick a late epoch |
| 10 machine bits | 1,024 independent workers, no coordination | Machine numbers must be unique and stable | Assign and register IDs centrally once, then never reuse |
| 12 sequence bits | 4,096 IDs per ms per machine | Bursts beyond that in one ms must wait or spill | Vast headroom makes overflow rare; roll to next ms |
| 64-bit width | Fits everywhere cheaply | Beyond JavaScript's 2⁵³ safe range | Emit `id_str` alongside the numeric `id` |
| Rough ordering | No cross-machine coordination | IDs can swap within ~1 second | Fine for timelines; add explicit ordering if you need total order |
| Random UUID alternative | Maximum uniqueness, zero coordination | Scattered inserts, no time sort | Newer UUID standard restores a timestamp prefix |

Ten takeaways to carry forward:

1. **Uniqueness is a coordination problem in disguise** — counting is trivial with one writer and hard with many [27:32].
2. **The requirement "64 bits" is about future migration pain**, not just today's storage [28:29].
3. **Put the time at the front** and one sentence gives you order, append-friendly writes, and a free timestamp [28:55].
4. **A bit layout is a zero-sum budget** — Twitter spent 12 bits on sequence, Instagram 13 on shards [37:25].
5. **Partition the namespace** so no worker needs permission from another [30:35].
6. **Always check the lifetime** — 2⁴¹ ms is ~69.5 years, so the epoch choice matters [34:35].
7. **Choose your zero late** — a 1970 epoch wastes 40 years of a 69.5-year budget [34:54].
8. **Handle bad clocks explicitly** — a short pause beats a duplicate ID [35:39].
9. **Match ordering guarantees to the consumer** — "within a second" is plenty for a timeline [36:17].
10. **An ID is not correct until it reaches the client** — send it as text when the language cannot hold it [37:05].

---

## Chapter Navigation

- **Previous:** [02. Seven Characters](#docs_system-design_02-Seven-Characters)
- **Next:** [04. Push or Pull](#docs_system-design_04-Push-or-Pull)
