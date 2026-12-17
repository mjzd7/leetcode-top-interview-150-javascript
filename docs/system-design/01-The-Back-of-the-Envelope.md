---
title: "01. The Back of the Envelope"
description: "Fermi estimation, the arithmetic of nines, and a full back-of-the-envelope work-out for a photo app: 20 million photos a day, 230 writes a second, 14.6 petabytes a year, and the 25-to-1 read ratio that shapes the design."
keywords: ["system design", "back of the envelope", "Fermi estimation", "availability", "capacity planning", "pillow academy"]
tags: ["system-design", "estimation", "capacity", "trade-offs"]
sidebar_position: 1
---

# 01. The Back of the Envelope
## System Design Mastery — Chapter 01 (01:39 - 13:50)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `01:39 - 13:50`  
**Core Focus:** The estimating habit that every later chapter rests on. Break an unanswerable question into guessable pieces, accept an answer that is right within a factor of two, then let those numbers decide the architecture before any code is written.

---

## Executive Summary & Chapter Map

Chapter 00 ended by naming the question — *how big would this have to grow?* Chapter 01 supplies the instrument for answering it. It moves from a classroom party trick (piano tuners in Chicago), through a genuinely serious wartime estimate (the Trinity blast), into a worked example for an imaginary photo app, and out the other side with a design philosophy: **there is no perfect answer, only a set of costs you choose to pay — and the prices only make sense once you know the numbers.**

The arithmetic is the load-bearing content, so it is worth stating the headline figures now, exactly as they appear on screen: $3,000,000$ Chicagoans yield about **300 piano tuners**; a year has $8760$ hours, so three nines is **8.76 hours** of downtime and four nines is about **53 minutes**; the photo app takes **10 million users × 2 photos = 20 million photos a day**, which is **230 uploads a second** on average and roughly **700 at peak**; at 2 MB each that is **40 TB a day**, **14.6 PB a year**, and **more than 40 PB** with three copies; reads run at **5,800 a second** and outnumber writes **25 to 1**.

Read the chapter as a method, not as trivia. The piano, the plutonium, and the photographs are three instances of the same move: decompose, multiply rough factors, and stop worrying about precision you never had.

- [The Fermi Question How Many Piano Tuners in Chicago](#the-fermi-question-how-many-piano-tuners-in-chicago) — [01:41]
- [Why Being Rough Enough Beats Being Exact](#why-being-rough-enough-beats-being-exact) — [03:01]
- [Fermi at Trinity The Paper Scraps Estimate](#fermi-at-trinity-the-paper-scraps-estimate) — [03:30]
- [What System Design Actually Means](#what-system-design-actually-means) — [04:11]
- [The Six Step Design Sequence](#the-six-step-design-sequence) — [04:48]
- [The Cost of a Nine Availability Arithmetic](#the-cost-of-a-nine-availability-arithmetic) — [05:44]
- [The Photo App Envelope Writes](#the-photo-app-envelope-writes) — [07:03]
- [Forty Petabytes One Number Changes the Design](#forty-petabytes-one-number-changes-the-design) — [08:01]
- [Reads The Twenty Five to One Ratio](#reads-the-twenty-five-to-one-ratio) — [09:11]
- [The Four Building Blocks](#the-four-building-blocks) — [09:56]
- [The Heart of System Design Trade offs](#the-heart-of-system-design-trade-offs) — [11:12]
- [The Envelope Cuts Both Ways](#the-envelope-cuts-both-ways) — [11:58]
- [Say Your Assumptions Out Loud](#say-your-assumptions-out-loud) — [12:46]
- [The Questions for the Next Fifteen Chapters](#the-questions-for-the-next-fifteen-chapters) — [13:11]
- [Trade Offs Failure Modes and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## The Fermi Question How Many Piano Tuners in Chicago

[01:41] The chapter opens on a title card — **Chapter 1: The Back of the Envelope** — and moves immediately into a lecture hall. A professor stands at a green chalkboard covered in little boxes joined by arrows, each box scribbled with a wavy line: a picture of a question broken into pieces [01:59].

[01:45] *"There's a question that physics students have been handed for decades, usually credited to Enrico Fermi, who liked to toss it at his classes in Chicago."* [01:55] The question: **how many piano tuners are there in the city?** [02:01] Nobody in the room knows, there is no phone book to hand, and no way to look it up — *"and that's the point"* [02:03]. Fermi wanted his students to see that a sensible answer is reachable *"if you're willing to break the question into pieces small enough to guess"* [02:08].

The method is a chain of small, independently guessable links. This is the blackboard's box-and-arrow idea rendered as a flow:

```mermaid
flowchart LR
    Q["How many piano tuners in Chicago?"] --> P["How many people live there?"]
    P --> H["How many people per household?"]
    H --> F["What fraction of homes own a piano?"]
    F --> T["How often is a piano tuned?"]
    T --> C["How many tunings can one tuner do in a year?"]
    C --> A["Divide total tunings by tunings per tuner"]
```

[02:16] *"So, let's try it together, slowly."* The envelope — literally the back of one, drawn as a folded rectangle on screen — fills in line by line [02:19]:

![The piano-tuner estimate written on the back of an envelope](./diagrams/sd-ch01-piano-tuners-envelope.svg)

| Step | On-screen arithmetic | Narration [MM:SS] | Why the factor is guessable |
|---|---|---|---|
| 1 | $3,000,000$ | people in Chicago, roughly [02:19] | A city's population is common knowledge to an order of magnitude |
| 2 | $\div 2 = 1,500,000$ | households, about two people in each [02:23] | Average household size is a familiar, stable number |
| 3 | $\div 5 = 300,000$ | pianos: one household in five [02:31] | A rough guess about piano ownership, but only its order matters |
| 4 | $\times 1 = 300,000$ | tunings a year: each piano once a year [02:37] | A piano wants tuning about once a year |
| 5 | $4 \times 250 = 1000$ | tunings a year for one tuner: four a day, 250 days [02:46] | A working day and a working year are knowable |
| 6 | $300,000 \div 1000 = 300$ | ≈ 300 piano tuners [02:56] | Divide demand by per-tuner supply |

In one line, the whole estimate is a product of guesses divided by a rate. Let $P$ be population, $h$ people per home, $f$ the fraction of homes with a piano, and $t$ tunings per piano per year:

$$ N = P \div h \times f \times t \div (4 \times 250) $$

The multiplication runs left to right exactly as the envelope lines do; division by the per-tuner capacity turns a count of tunings into a count of people.

The parallel with system design is exact. A capacity estimate is also a product of a population, a per-user rate, and a service rate. The piano is simply the smallest possible example that still contains every moving part.

---

## Why Being Rough Enough Beats Being Exact

[03:01] *"You might be off by half or double, but you're not going to be off by a factor of a hundred."* The video draws a logarithmic number line and drops a green marker around **about 300**, with a bracket from 150 to 600 labelled *"off by half, or double"* [02:59]. Far to the left and right, red markers at 3 and 30,000 show what a factor-of-hundred error would look like — nowhere near the estimate.

![A log-scale number line showing that the estimate is right within a factor of two, not a factor of a hundred](./diagrams/sd-ch01-orders-of-magnitude-scale.svg)

[03:09] *"Each guess was rough, and the errors tend to pull against each other."* This is the mathematical soul of the method. The individual factors are uncertain, but their uncertainties are not correlated: if households are larger than guessed, piano ownership may be lower, and the two mistakes partially cancel. What survives is the **order of magnitude**.

| Error model | Consequence for the estimate | Why it is safe or unsafe |
|---|---|---|
| Each factor off by up to $2\times$, in random directions | Errors partly cancel; answer stays within roughly $2\times$ | Safe — enough to distinguish a good plan from a foolish one |
| All factors biased in the same direction | Errors multiply; answer can be off by $2^n$ after $n$ steps | Unsafe — this is why assumptions must be stated and challenged |
| A factor confused by $100\times$ | A whole order of magnitude disappears | Catastrophic — the wrong architecture follows from the wrong scale |
| False precision in the inputs | Time spent on digits the inputs never justified | Wasteful — it creates confidence the method cannot deliver |

[03:14] *"The answer is good enough to make a decision with, and that's the whole spirit of the thing."* [03:19] *"Nobody is trying to be exact. They're trying to be close enough to tell a good plan from a foolish one quickly, before anything gets built."* The purpose is **decision speed**, not numerical beauty. An estimate that is right to a factor of two, available in five minutes, beats an exact answer available in five weeks — because the decision has to be made now.

This is the first failure mode of the discipline: treating an order-of-magnitude answer as if it were a measurement. The number is a *bound on the design space*, not a promise about the future.

---

## Fermi at Trinity The Paper Scraps Estimate

[03:30] *"Fermi used the same habit in a far more serious moment."* [03:34] At the first atomic test in the New Mexico desert in July 1945, he stood about **16 kilometres** away. As the blast wave reached him [03:43], he let a few scraps of paper fall from his hand and watched how far they were pushed — about **two and a half metres** [03:51]. From that alone he estimated the explosion's power at roughly **10 kilotons** [03:55]. [04:01] The careful measurements later came out at about twice that — *"a remarkable result for a handful of paper"* [04:06].

![Fermi's quick estimate of 10 kilotons against the careful measurement of roughly twice that](./diagrams/sd-ch01-trinity-comparison.svg)

The point is not that paper is a good instrument. It is that a **cheap, immediate observation plus a scaling law** produces an answer in the right ballpark while the careful instruments are still being read. Three lessons transfer directly:

1. **A rough answer now has value even when a precise answer is coming later.** You can make a decision, position resources, or sanity-check the careful result while it is still pending.
2. **Cross-check with a method that shares no assumptions with the first.** Paper deflection and pressure instrumentation are independent; agreement between them is meaningful.
3. **A factor of two is a good result, not a bad one.** For the Trinity blast, being within $2\times$ was called remarkable. System design should hold itself to the same standard.

[04:08] *"That habit has a name in engineering. It's called the back of the envelope, and it's where system design begins."*

---

## What System Design Actually Means

[04:16] *"System design is the craft of deciding how a large piece of software should be arranged before anyone builds it."* [04:26] The emphasis lands on *"the whole shape rather than any single clever function."* This is the distinction between a good coder and a good designer: the coder optimizes a function; the designer chooses the arrangement of functions.

The questions that arrive with that definition [04:29]:

- **How many machines?** — a capacity question, answered by the envelope.
- **Where does the data live?** — a placement and ownership question.
- **What happens when a million people arrive at once?** — a peak-load question.
- **What happens when one machine quietly dies at 3:00 in the morning?** — a failure-mode question.

On screen a phone connects to a small gateway box, which fans out to three identical service boxes, which all meet at a single database cylinder [04:16]. The diagram is deliberately generic — it is a *shape*, with no clever function singled out.

```mermaid
flowchart LR
    PHONE["Phone"] --> GATE["A machine that decides where the request goes"]
    GATE --> S1["Identical server one"]
    GATE --> S2["Identical server two"]
    GATE --> S3["Identical server three"]
    S1 --> DB["Database where the facts live"]
    S2 --> DB
    S3 --> DB
```

[04:40] *"The people who do it well tend to follow the same gentle sequence, and it's worth walking through because every chapter tonight will use it."* That sequence is the subject of the next section, and it is the template applied to every system in the remaining fifteen chapters.

---

## The Six Step Design Sequence

[04:48] The video walks through six questions in a fixed order. The ordering itself is a lesson: you cannot answer "how" until you have answered "what", and you cannot choose machines until you have numbers.

```mermaid
flowchart TD
    S1["1. What must it do: requirements"] --> S2["2. How well must it do it: non-functional requirements"]
    S2 --> S3["3. The envelope: users, requests per second, storage per year"]
    S3 --> S4["4. The interface: the small set of outside requests"]
    S4 --> S5["5. The data: what is stored, in what shape, how it is looked up"]
    S5 --> S6["6. The arrangement of machines and how it will grow"]
```

| Step | Question asked [MM:SS] | Photo-app answer | What the step produces |
|---|---|---|---|
| 1 | What must it do? [04:54] | Upload a photo; see your friends' photos | The **core** — everything else can wait |
| 2 | How well must it do it? [05:09] | Under a second to appear; 5 seconds late acceptable; a photo must never be lost | Non-functional requirements and the nines budget |
| 3 | The envelope [06:30] | Users, requests per second, storage per year | The numbers that constrain every later choice |
| 4 | The interface [06:39] | Upload a photo; fetch a feed; follow a person | The contract the outside world can call |
| 5 | The data [06:50] | Photo bytes in a store; small facts in a database | A storage model and a lookup plan |
| 6 | The arrangement [06:56] | Machines and growth strategy | The architecture and its scaling path |

### Step 1 — The core and the things that can wait

[04:57] *"A photo app must let you upload a photo and see your friends' photos. That's the core."* On screen, two solid boxes are labelled `upload a photo` and `see your friends' photos` with the tag `the core`, while three dashed boxes — `filters`, `comments`, `stories` — sit beneath with `everything else can wait` [04:39]. The visual encoding is the point: solid means now, dashed means later.

The discipline here is **scope compression**. A design that tries to satisfy every feature at once hides the load-bearing requirements among optional ones. Naming the core first makes every subsequent estimate about the thing that actually has to work.

### Step 2 — Non-functional requirements matter more than they sound

[05:09] *"Should a photo appear in under a second? Is it acceptable for a friend to see your photo 5 seconds late? Can a photo ever be lost?"* [05:23] These are the **non-functional requirements**, and [05:28] *"they matter more than they sound."*

[05:30] The reason is concrete: *"A system that must never lose a photo is built very differently from one that may occasionally drop a like."* Durability forces replication, write acknowledgements after multiple copies are safely stored, and recovery procedures. A droppable like needs none of that. One sentence of requirements can double the system's cost.

### Steps 4 to 6 — Interface, data, machines

[06:39] Step 4 draws a phone and a single tall interface panel containing one line: `Upload a photo.` The interface is intentionally a small list; a large interface means the design has not been simplified enough. [06:50] Step 5 asks what gets stored, in what shape, and how it will be looked up. [06:56] Step 6 — *"and only then"* — asks for the arrangement of machines and how it will grow. The word *only* carries the whole pedagogy: architecture comes last, not first.

---

## The Cost of a Nine Availability Arithmetic

[05:38] *"One of these promises has its own little arithmetic, and it's worth hearing once."* [05:44] Engineers describe how often a system is up in **nines**. A year has $8760$ hours, so:

A year holds $8760$ hours. Three nines permits $8760 \times 0.001 = 8.76$ **hours** of downtime; four nines permits about **53 minutes**; five nines about **5 minutes**. The drop is not linear — it is a factor of ten each time.

[05:49] 99.9% *"sounds nearly perfect"*, but a tenth of one percent of a year is about **8 and three-quarter hours** of downtime [06:00]. [06:04] Adding one nine — **99.99%** — shrinks the allowance to about **53 minutes** a year [06:08]. **Five nines** leaves about **five minutes** [06:11].

![Downtime allowed per year at three, four, and five nines of availability](./diagrams/sd-ch01-availability-nines.svg)

| Availability | Nines | Allowed downtime per year | Typical meaning |
|---|---|---|---|
| 99% | Two | ≈ 87.6 hours | Internal tools, best-effort services |
| 99.9% | Three | ≈ 8.76 hours | Many consumer services |
| 99.99% | Four | ≈ 53 minutes | Paid SaaS, critical APIs |
| 99.999% | Five | ≈ 5 minutes | Telecom-grade, financial core |

[06:16] *"Each extra nine costs far more than the last one did because it means spare machines, spare buildings, and people on call at night."* The video's escalating bar chart makes the cost curve visible: a small step up for the first extra nine, a larger one for the next, and a tall bar for the last [06:19].

![Each additional nine costs disproportionately more: spare machines, spare buildings, and people on call](./diagrams/sd-ch01-nines-cost.svg)

So [06:27] *"the first honest question is always how many nines this thing really needs."* Availability is not a virtue to maximize; it is a budget to spend. Paying for five nines when three suffice is waste; promising three when the product needs five is a breach of contract. The envelope tells you which side you are on — and the on-call burden is part of the price.

---

## The Photo App Envelope Writes

[07:03] *"Let's do the envelope for that imaginary photo app so you can feel how it goes."* [07:10] Assume **10 million people** use it each day, and each uploads **two photos** a day. That is **20 million photos a day**.

[07:21] Turn that into a rate. A day has **86,400 seconds**. [07:26] *"Engineers often round that to 100,000 because it makes the arithmetic easy and the error is small."* [07:36] The exact division gives about **230 uploads a second** on average.

![The photo-app write envelope: 10 million users, two photos each, 230 uploads a second on average](./diagrams/sd-ch01-photo-app-writes.svg)

$$ 10^7 \times 2 = 2 \times 10^7 $$

Dividing by the number of seconds in a day gives the write rate:

$$ 20,000,000 \div 86,400 \approx 230 $$

That is about **230 uploads per second** on average.

[07:43] But *"people don't use apps evenly. They upload in the evening, after dinner, on holidays."* [07:52] A common rule of thumb is that the busiest moment is **two or three times** the average, so plan for roughly **700 uploads a second at peak** [07:57].

| Quantity | Value | Source |
|---|---|---|
| Daily active people | 10,000,000 | Assumption [07:10] |
| Photos per person per day | 2 | Assumption [07:12] |
| Photos per day | 20,000,000 | Multiply [07:16] |
| Seconds per day | 86,400, rounded to 100,000 | Definition and rounding shortcut [07:24] |
| Average upload rate | ≈ 230 / second | Divide by 86,400 [07:36] |
| Peak upload rate | ≈ 700 / second | 2–3× the average [07:55] |

Two habits are worth naming explicitly. First, **round deliberately** — $86,400 \approx 100,000$ is a ~16% error, which is dwarfed by the peak factor of three, so the shortcut costs nothing that matters. Second, **always compute the peak, not just the average**. Capacity is provisioned for the worst ordinary moment; an average-sized system falls over at dinner time.

---

## Forty Petabytes One Number Changes the Design

[08:01] Next comes storage. [08:05] Assume each photo is about **2 MB**. [08:07] $20,000,000 \times 2 = 40,000,000$ megabytes — which is **40 TB every day** [08:11]. [08:17] Over a year, $40 \times 365 = 14,600$ TB, or roughly **14.5 petabytes** [08:26].

![Daily and annual photo storage: 40 TB a day, 14.6 PB a year, multiplied by copies](./diagrams/sd-ch01-storage-growth.svg)

[08:30] *"No serious company keeps only one copy of your photos."* With three copies for safety, the total is **more than 40 petabytes a year** — the board labels it *"49 PB a year"* [08:34]. The exact rounding matters less than the order of magnitude, which is the whole point of the method.

| Horizon | Arithmetic | Capacity |
|---|---|---|
| One day | 20,000,000 photos × 2 MB | 40 TB |
| One year | 40 TB × 365 | 14,600 TB ≈ 14.5 PB |
| One year, three copies | 14.6 PB × 3 | ≈ 44 PB, shown on screen as ≈ 49 PB |

[08:42] *"That one number changes the whole design."* At [08:48] the video draws one small stack labelled `one computer`, then ten, then a wall of a hundred — and the point is that **40 PB does not fit on one computer, or ten, or 100**. This is the envelope doing its job before any code exists.

The design consequences follow immediately [08:55]:

- Photos must live in a **large, separate storage system** built for exactly this scale.
- The **main database should hold only small facts** about each photo — who took it, when, and where the actual bytes are kept.

![Forty petabytes cannot fit on one, ten, or a hundred machines: metadata in the main database, bytes in a separate store](./diagrams/sd-ch01-storage-architecture.svg)

This is the single most important structural move in the chapter. A naive design stores photo bytes in database rows; the number 40 PB makes that impossible, so the bytes are moved to an object store and the database is reduced to a metadata index. **The estimate produced the architecture.**

---

## Reads The Twenty Five to One Ratio

[09:11] *"Now the other direction. People look at far more photos than they post."* [09:17] Say each person views **50 photos a day**. [09:20] $10,000,000 \times 50 = 500,000,000$ views a day; divided by 86,400 that is about **5,800 a second on average**, perhaps **15,000 at peak** [09:33].

![The read envelope: 500 million views a day, 5,800 a second, about 25 reads per write](./diagrams/sd-ch01-reads-ratio.svg)

[09:35] *"So, reads outnumber writes about 25 to 1."* The ratio is computed from the per-user numbers directly:

$$ 50 \div 2 = 25:1 $$

[09:40] *"That ratio is another quiet signal. A system that's mostly read is a system that loves copies."* [09:49] *"Keep popular photos close to the people looking at them, and keep recent answers ready so you don't have to recompute them."*

| Metric | Writes | Reads | Ratio |
|---|---|---|---|
| Per person per day | 2 uploads | 50 views | 25:1 |
| Per day | 20,000,000 | 500,000,000 | 25:1 |
| Per second, average | ≈ 230 | ≈ 5,800 | ≈ 25:1 |
| Per second, peak | ≈ 700 | ≈ 15,000 | ≈ 21:1 |

The consequences are cache placement and replication: hot photos belong near their viewers, and computed feed answers should be stored rather than rebuilt. A read-heavy workload is the ideal case for caching, because each cached answer is reused many times before it goes stale. Note the asymmetry with the previous section: **writes determined the storage system; reads determine the copying strategy.** Two numbers, two different architectural decisions.

---

## The Four Building Blocks

[09:56] *"Which brings us to the building blocks. If you've heard the lecture on backend engineering on this channel, you'll know these already. So, here's only the briefest reminder."* Four pieces recur in nearly every design.

```mermaid
flowchart LR
    CLIENT["Client"] --> LB["Load balancer: the front door"]
    LB --> APP1["Server one"]
    LB --> APP2["Server two"]
    APP1 --> CACHE["Cache: quick memory"]
    APP2 --> CACHE
    CACHE --> DB["Database: the filing cabinet"]
    DB --> SHARD["Shards when one machine is too small"]
    APP1 -.-> Q["Queue: waiting line"]
    Q --> WORKER["Background worker"]
    WORKER --> DB
```

### The front door — the load balancer

[10:06] *"A load balancer stands at the front door and hands each arriving request to one of many identical servers, so no single one is overwhelmed. And so a broken one can simply be skipped"* [10:19]. Two benefits in one move: **spread the load** and **hide failure**. Identical servers are a design choice, not an accident — interchangeability is what makes skipping a broken one safe.

### The quick memory — the cache

[10:21] *"A cache is a small, fast memory of recent answers."* [10:25] When the same question returns, the answer is already waiting — *"the way a cafe keeps the most popular pastry on the counter instead of in the back"* [10:30]. On screen a phone asks once and the request travels all the way to the database; the second time, an `answer` box intercepts it [09:59].

```mermaid
sequenceDiagram
    participant C as Client
    participant K as Cache
    participant D as Database
    Note over C,D: First time
    C->>K: Same question
    K->>D: All the way to the database
    D-->>K: Answer
    K-->>C: Answer
    Note over C,D: Same question comes back
    C->>K: Same question
    K-->>C: Answer already waiting
```

### The waiting line — the queue

[10:37] *"Then there's the queue, a waiting line for work that doesn't need to happen right now."* [10:42] *"Upload the photo, say thank you, and let a background worker make the smaller thumbnail versions a few seconds later."* The phone gets a check mark and `thank you` immediately, while an empty-to-filled queue feeds a background worker [10:39].

```mermaid
flowchart LR
    UP["Upload a photo"] --> ACK["Thank you, immediately"]
    UP --> Q["Queue: a waiting line for work"]
    Q --> W["A background worker"]
    W --> THUMB["Smaller thumbnail versions, seconds later"]
```

The queue buys **low latency and resilience**: the user is not made to wait for work that is not on the critical path, and a burst of uploads becomes a backlog the workers drain at their own pace.

### The filing cabinet — the database and shards

[10:51] *"And then there are databases, which hold the facts and which get split into pieces called shards once they're too large for one machine."* Sharding is the database's answer to the same wall the photo bytes hit at 40 PB: when one machine cannot hold or serve the data, split it across machines.

![The four recurring building blocks: front door, quick memory, waiting line, and filing cabinet](./diagrams/sd-ch01-building-blocks.svg)

[11:05] *"Those four pieces, front door, quick memory, waiting line, and filing cabinet, turn up in nearly every design tonight. What changes from system to system is how they're arranged and which tradeoff the designers chose to live with."*

| Block | Video metaphor [MM:SS] | Job | Failure mode if missing |
|---|---|---|---|
| Load balancer | front door [11:05] | Spread requests; skip broken servers | One machine overwhelmed; a single server's death is an outage |
| Cache | quick memory [11:05] | Keep recent answers close | Repeated work, high database load, slow reads |
| Queue | waiting line [10:37] | Defer work off the critical path | Users wait for non-essential work; bursts become outages |
| Database and shards | filing cabinet [11:05] | Hold facts; split when too large | One machine becomes a capacity and availability ceiling |

---

## The Heart of System Design Trade offs

[11:12] *"Because that's the real heart of system design."* A balanced scale appears on screen with the caption *"almost never a perfect answer"* [11:23]. [11:26] *"There's almost never a perfect answer. There's a set of costs and you choose which ones to pay."*

![A balanced scale: there is almost never a perfect answer, only costs you choose to pay](./diagrams/sd-ch01-tradeoff-balance.svg)

The video then gives three concrete trades, each with a green *what you get* and a red *what you pay* [11:29]:

| What you get | What you pay | Video wording [MM:SS] |
|---|---|---|
| A timeline that's fast to read | More work when someone posts | "make a timeline faster to read by doing more work when someone posts" [11:34] |
| A counter that's fast | Slightly out of date | "make a counter fast by letting it be slightly out of date" [11:39] |
| Storage that's cheap | A little arithmetic on every read | "make storage cheap by doing a little arithmetic on every read" [11:44] |

Each row is the same shape: **move work from one moment or one resource to another**. Read-time work becomes write-time work; exactness becomes freshness; bytes become CPU. None of these is free, and none is wrong — the choice is only right or wrong relative to the numbers.

[11:48] *"Each choice has a price, and the price only makes sense once you know the numbers. That's why the envelope matters so much."* [11:58] *"Without it, you're arguing about taste."* This is the chapter's thesis in one sentence. Without numbers, design review is a contest of preferences; with numbers, a claim like "we need sharding now" can be checked against 200 writes a second and found wanting.

---

## The Envelope Cuts Both Ways

[12:01] *"With it, you can see that 40 petabytes a year rules out one approach entirely, or that 200 writes a second is small enough that a single good machine will be fine for years."* The video shows two stacked panels: speech bubbles reading *"without the envelope: arguing about taste"*, then `40 PB a year` pointing to a database with *"rules out one approach entirely"* [11:59].

![The envelope rules approaches in and out: 40 PB rules one out, 200 writes a second keeps the system small](./diagrams/sd-ch01-envelope-decision.svg)

```mermaid
flowchart TD
    E["Work the envelope first"] --> Q["Is the demand large?"]
    Q -- "Yes: 40 PB a year" --> BIG["Separate storage, sharding, replication, caches"]
    Q -- "No: 200 writes a second" --> SMALL["One good database and a handful of servers"]
    BIG --> COST["Pay in complexity and operations"]
    SMALL --> BENEFIT["Pay almost nothing extra"]
```

[12:16] *"Engineers sometimes forget that second lesson."* The envelope does not only tell you when a system **must be big**; [12:19] *"it also tells you when it can stay small."* [12:26] *"And a small system is easier to understand, cheaper to run, and far more pleasant to be woken up by."*

Over-engineering is therefore a failure of the same step as under-engineering. [12:36] *"Many famous systems started on a single database and a handful of servers. And some, as we'll see in the last chapter, stayed surprisingly close to that for years."* The night scene at [11:59] — a person asleep beside a single database cylinder, clock reading 3:02 — is the reward: a small, sound design lets you sleep.

| Envelope result | Correct conclusion | Error if ignored |
|---|---|---|
| 40 PB a year | Separate blob store, sharding, replication | A single database is chosen and collapses under volume |
| 200 writes a second | One good database is fine for years | Premature sharding adds cost and operational pain for no benefit |
| 25:1 read-to-write | Cache and replicate aggressively | Reads saturate the primary database at peak |
| Five nines promised | Spare machines, buildings, on-call staff | The promise is missed and trust is lost |

---

## Say Your Assumptions Out Loud

[12:46] *"There's one more habit worth carrying into the night."* [12:51] *"Good designers say their assumptions out loud."* The envelope board is rewritten with just three lines — **10 million users**, **2 uploads each**, **2 MB a photo** — with `anyone can challenge a number` to the right [12:59].

![Assumptions written on the envelope so anyone can challenge a number and redo the estimate](./diagrams/sd-ch01-say-it-out-loud.svg)

[13:01] *"Written down like that, anyone can challenge a number."* [13:04] *"And if the number changes, the whole estimate can be redone in a minute."* This is the practical payoff of the folded rectangle: it is not a trophy of a calculation but a **reusable, auditable worksheet**. Three lines of assumptions generate the 20 million photos, the 40 TB, and every downstream decision; change one line and the whole chain updates.

The discipline has two halves:

1. **Visibility.** Hidden assumptions cannot be reviewed. Writing them down turns a design argument into a factual one.
2. **Reversibility.** Because the arithmetic is short and explicit, a changed assumption does not require a new design from scratch — only a minute of recomputation.

---

## The Questions for the Next Fifteen Chapters

[13:11] *"So, over the next 15 chapters, we'll visit real systems that real people built."* [13:17] For each one the same patient questions are asked, shown on screen as three stacked cards [13:19]:

![The recurring question set: what it needed to do, how big it was, what was paid and what was gained](./diagrams/sd-ch01-final-questions.svg)

- **What did it need to do?** [13:20] — the functional requirements, step 1 of the sequence.
- **How big was it?** [13:23] — the envelope, step 3.
- **What did its designers choose to pay?** [13:26] — the trade-offs, section 11.
- **And what did they get in return?** [13:27] — the benefit that justified the price.

[13:30] *"We'll start with what might be the simplest famous system there is. It does one thing. It takes something long and makes it short."* [13:38] *"It began in January 2002 with a man who wrote a unicycle and newsgroup posts full of links that were far too long to share."* The closing image of a rider on a unicycle across a snowy field is the teaser for the next chapter: the URL shortener, where seven characters do the work of a very long link.

The arc of the chapter is now complete: Fermi's envelope, Trinity's paper, the photo app's petabytes, the four blocks, the scale of trade-offs, and the promise that every later system will be dissected with the same four questions.

---

## Trade Offs Failure Modes and Takeaways

Every quantitative claim in this chapter is a reusable move. The table makes the implicit failures explicit.

| Temptation | Failure mode | Discipline this chapter teaches |
|---|---|---|
| Look up the answer instead of decomposing | No intuition when the inputs change; no way to sanity-check a tool's output | Break the question into guessable pieces [02:08] |
| Demand exactness | Hours spent on digits the inputs cannot justify; decision delayed | Aim for a factor of two, not a decimal place [03:01] |
| Bias every guess in the same direction | Errors multiply instead of cancelling | State assumptions so others can challenge them [12:51] |
| Use the average rate for capacity | System collapses at the evening peak | Multiply by a 2–3× peak factor [07:52] |
| Store photo bytes in the main database | A 40 PB year overwhelms a single machine | Move bytes to a separate store; keep only metadata [08:55] |
| Treat reads like writes | The primary saturates under 25:1 read load | Cache and replicate for a read-heavy workload [09:40] |
| Add machines because scale "sounds big" | Premature complexity, cost, and 3 a.m. pages | Let the envelope decide big *or* small [12:19] |
| Promise five nines by default | Spare buildings and on-call shifts you never needed | Ask how many nines are actually required [06:27] |
| Defer non-essential work to the critical path | Users wait for thumbnails and filters | Put slow work behind a queue [10:37] |

Nine takeaways to carry forward:

1. **Break an unanswerable question into pieces small enough to guess** — that is the Fermi move [02:08].
2. **A factor-of-two answer, delivered in minutes, beats an exact answer delivered late** [03:14].
3. **Availability is a budget measured in nines**: 99.9% is 8.76 hours, 99.99% is 53 minutes, five nines is 5 minutes a year [06:11].
4. **Round deliberately** — 86,400 to 100,000 is harmless next to a peak factor of three [07:26].
5. **Compute peak load, not just average** — 230 uploads a second becomes about 700 at peak [07:57].
6. **One number can dictate architecture** — 40 PB a year forces bytes into a separate store and metadata into the database [08:42].
7. **A 25:1 read-to-write ratio means copies** — keep popular answers close and recent answers ready [09:35].
8. **Four blocks recur everywhere** — front door, quick memory, waiting line, filing cabinet; only their arrangement changes [11:05].
9. **The envelope tells you when to stay small** — a single good database can be the right answer for years [12:19].

---

## Chapter Navigation

- **Previous:** [00. Introduction](#docs_system-design_00-Introduction)
- **Next:** [02. Seven Characters](#docs_system-design_02-Seven-Characters)
