---
title: "02. Seven Characters"
description: "Design a URL shortener from first principles: a 100 million-links-a-month envelope, base 62 keys, the birthday collision surprise, counters handed out in blocks, redirects as a business decision, an uneven-click cache, and why forever is the hardest requirement."
keywords: ["system design", "URL shortener", "base 62", "birthday problem", "caching", "pillow academy"]
tags: ["system-design", "url-shortener", "hashing", "caching", "trade-offs"]
sidebar_position: 2
---

# 02. Seven Characters
## System Design Mastery — Chapter 02 (13:50 - 26:36)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `13:50 - 26:36`  
**Core Focus:** Apply the six-step sequence from Chapter 01 to the gentlest possible system — a URL shortener — and discover that even a tiny system is a lattice of decisions: how many characters a key needs, whether keys come from a hash or a counter, why a redirect is really a choice about money, and why "work forever" is the one promise that is almost impossible to keep.

---

## Executive Summary & Chapter Map

Chapter 01 taught the instrument. Chapter 02 is the first time we use it on a real system, and the system is deliberately small: a URL shortener. The whole design fits in a handful of numbers, and every one of them is on screen.

- **100,000,000 new short links a month**, which is about **39 writes a second** — small enough for one ordinary database.
- **100 clicks per link over its life**, giving **10,000,000,000 clicks a month** or about **3,900 clicks a second** — a **100:1 read-to-write** system.
- **100,000,000 links per month × 120 months = 12,000,000,000 links**; at **500 bytes** each that is **6 TB**, "a hard drive in your coat pocket."
- The alphabet is **26 lowercase + 26 capitals + 10 digits = 62** characters per position. $62^6 \approx 56.8$ billion, $62^7 \approx 3.5$ trillion, so **12 billion links fit in six characters** and seven would last for centuries.
- Hashing keys runs into the **birthday surprise**: with 3.5 trillion possible keys, the first collision arrives after only about **2 and a third million links** — less than a day's work.
- A **counter** has no collisions; the millionth link is **4c92** in base 62. But a single counter is a bottleneck, so numbers are **handed out in blocks** of a million. Counters are also **guessable**, so services scramble them first.
- Reads are served by a **cache**: 20 million popular links at 500 bytes is **10 GB**, fitting in one server's memory, so most clicks never reach the database.
- A **permanent** redirect saves work; a **temporary** one brings every click back so it can be counted — "a technical choice that's really a decision about money."
- **Forever is the hardest requirement**: tr.im shut down in 2009, goo.gl wound down in 2019 and switched off old links in 2025, and Twitter wrapped every link in t.co.

The chapter closes by pointing at the next one: the counter worked at 39 a second, but what about thousands a second on hundreds of machines, with IDs that encode when they were made?

- [The Annoyance That Started It All](#the-annoyance-that-started-it-all) — [13:52]
- [A Little Website](#a-little-website) — [14:28]
- [When 140 Characters Made Short Links Essential](#when-140-characters-made-short-links-essential) — [14:48]
- [The Requirements](#the-requirements) — [15:24]
- [The Envelope Writes](#the-envelope-writes) — [15:46]
- [The Envelope Reads](#the-envelope-reads) — [16:20]
- [Storage Ten Years in Six Terabytes](#storage-ten-years-in-six-terabytes) — [16:42]
- [The Data One Table One Question](#the-data-one-table-one-question) — [17:21]
- [How Short Can the Short Part Be](#how-short-can-the-short-part-be) — [17:59]
- [Where the Keys Come From Hashing and the Birthday Surprise](#where-the-keys-come-from-hashing-and-the-birthday-surprise) — [19:12]
- [The Counter and One Million in Base 62](#the-counter-and-one-million-in-base-62) — [20:23]
- [Numbers in Blocks Beating the Bottleneck](#numbers-in-blocks-beating-the-bottleneck) — [21:43]
- [The Quiet Problem Sequential Keys Are Guessable](#the-quiet-problem-sequential-keys-are-guessable) — [22:32]
- [The Reading Side Redirects Are a Business Decision](#the-reading-side-redirects-are-a-business-decision) — [22:58]
- [The Cache Popularity Is Uneven](#the-cache-popularity-is-uneven) — [23:50]
- [Forever the Hardest Promise](#forever-the-hardest-promise) — [24:30]
- [A Few Choices the Whole Design in Four Lines](#a-few-choices-the-whole-design-in-four-lines) — [25:48]
- [The Question Left Hanging](#the-question-left-hanging) — [26:12]
- [Trade Offs Failure Modes and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## The Annoyance That Started It All

[13:52] *"Chapter two, seven characters."* The scene is a night-time apartment: a person alone in a chair by a window, city lights scattered across the dark — the quiet, human setting the lecture keeps returning to [14:00]. The story begins with a small, specific irritation rather than a grand problem.

[13:55] In **January 2002**, a programmer in **Minnesota** named **Kevin Gilbertson** was a keen unicyclist. He wanted to share postings from the unicycling newsgroups as ordinary web pages, but the addresses were *"long, absurdly long"* [14:13]. The video shows one in an email window:

```text
http://groups.example.com/group/unicycling/
browse_thread/thread/8c3f2a91d07e4b65/5e19d9c
0a7b2f3e487h1=en#e19d9c0a7b2f3e48
```

[14:19] Paste a link like that into an email and *"it would break across two or three lines, and the person at the other end would click on half of it and land nowhere."* This is the entire problem statement, delivered as an annoyance: a **long address is fragile in human hands**. The copy-paste chain breaks, the visual width exceeds the message width, and a truncated URL silently goes nowhere.

The lesson hiding in the anecdote is that system design often starts from a *friction*, not a specification. There is no benchmark for "unicycling links are too long" — there is a person who cannot share a link. The requirements are derived from the pain.

---

## A Little Website

[14:28] *"So, he built a little website. You gave it a long address and it handed you back a short one. When anyone visited the short one, the site quietly sent them on to the long one. He called it TinyURL."* [14:41]

The whole system, at its simplest, is one box with two doors:

```mermaid
flowchart LR
    LONG["a long address"] --> WEB["a little website"]
    WEB --> SHORT["a short one back"]
    SHORT --> VISIT["someone visits the short one"]
    VISIT --> REDIRECT["quietly sent on to the long address"]
    REDIRECT --> LONG
```

[14:42] It spread far beyond unicycling, and for years it was *"the way people shared links."* Then Twitter arrived with a limit of 140 characters, and a short link stopped being a convenience and became a necessity.

The design sequence from Chapter 01 is now applied explicitly. The system does one thing — take something long and make it short — which makes it the *"gentlest possible system design problem"* [15:16] and the reason so many engineers meet it first. But gentleness does not mean there are no decisions; it means the decisions are visible.

---

## When 140 Characters Made Short Links Essential

[14:48] The video draws two bars against a 140-character ruler. The first is a long address: **120 of the 140 characters**, *"almost no room left"* for the actual message. The second is a short link: **13 characters**, leaving **127** for the words [14:57].

![A 140-character budget: a long address consumes 120 characters while a short link consumes 13](./diagrams/sd-ch02-tweet-character-budget.svg)

[14:51] *"When Twitter arrived a few years later with its limit of 140 characters, a short link stopped being a convenience and became a necessity."* [15:01] In **May 2009** Twitter switched its default shortener from TinyURL to a newer service called **bit.ly**, and the short link *"became part of the furniture of the internet"* [15:11].

This is a useful reminder that requirements are often **imposed from outside the system**. The shortener did not get more clever; the environment changed, and a nice-to-have became load-bearing. Design for the constraint you actually have, and expect the constraint to change.

---

## The Requirements

[15:21] *"Let's design one together using the steps from the last chapter."* [15:24] The requirements are short, and the video lays them out as three cards [15:30]:

1. **Given a long address, return a short one.**
2. **Given a short one, send the visitor to the long one, quickly.**
3. **A short link should keep working for a very long time, ideally forever.**

[15:40] Nice extras: **custom names** and **counting how often the link is clicked** [15:43].

Every requirement plants a later design decision:

| Requirement | The question it forces | Section where it is answered |
|---|---|---|
| Long address in, short one out | How many characters does a key need? | [How Short Can the Short Part Be](#how-short-can-the-short-part-be) |
| Short one in, long one out quickly | What does a lookup look like, and what is cached? | [The Reading Side](#the-reading-side-redirects-are-a-business-decision), [The Cache](#the-cache-popularity-is-uneven) |
| Keep working ideally forever | Who keeps the promise, and what happens when they stop? | [Forever the Hardest Promise](#forever-the-hardest-promise) |
| Custom names [15:40] | Keys cannot be a pure sequence; users need a chosen alias | [Where the Keys Come From](#where-the-keys-come-from-hashing-and-the-birthday-surprise) |
| Count clicks [15:43] | Redirect type becomes a revenue decision | [The Reading Side](#the-reading-side-redirects-are-a-business-decision) |

```mermaid
flowchart TD
    R1["long address in, short one out"] --> D1["choose a key space and an encoding"]
    R2["short in, long out, quickly"] --> D2["fast lookup and a redirect"]
    R3["keep working, ideally forever"] --> D3["durable storage and a kept promise"]
    D1 --> S["a design you can defend"]
    D2 --> S
    D3 --> S
```

Notice that "quickly" and "forever" are the two genuinely hard words. The first is about reads; the second is about institutions, not technology.

---

## The Envelope Writes

[15:46] *"Now the envelope."* Assume the service creates **100,000,000 new short links a month** — *"a busy, successful service"* [15:54]. A month has about $30 \times 86,400$ seconds, which is about **2,600,000 seconds** [16:03]. Then:

$$ 100,000,000 \div 2,600,000 \approx 39 $$

That is about 39 new links a second.

![The write envelope: 100 million links a month divided by 2.6 million seconds is about 39 writes a second](./diagrams/sd-ch02-write-envelope.svg)

[16:12] *"That's small. A single ordinary database handles 39 writes a second without noticing."* This is the first envelope conclusion, and it is a negative one: **there is no write-scaling problem**. Chapter 01's lesson cuts both ways — the envelope tells you when a system can stay small.

The reason the write rate stays low is that **links are created once and clicked many times** [16:17]. Writes are a one-time event per link; reads are repeated forever. Any design effort spent sharding the write path would be wasted.

---

## The Envelope Reads

[16:20] Assume each link is clicked about **100 times over its life**. Then 100 million links a month × 100 clicks = **10,000,000,000 clicks a month**, which is about **3,900 clicks a second** [16:30].

![The read envelope: 10 billion clicks a month, about 3900 a second, and 100 reads for every write](./diagrams/sd-ch02-read-envelope.svg)

[16:33] *"Still not huge, but now we're doing a hundred reads for every write. This system is overwhelmingly about reading."* [16:42]

This is the load-bearing ratio of the chapter. The dramatic difference between "39 writes a second" and "3,900 reads a second" is not a quantity difference — both are modest — it is a **shape** difference. A 100:1 read-heavy workload tells you where to spend effort:

| Rate | Value | Design consequence |
|---|---|---|
| Writes | about 39 / second | One ordinary database is enough |
| Reads | about 3,900 / second | Needs a fast lookup path and caching |
| Ratio | 100 reads per write | Optimize for reads, not writes |
| Peak | not discussed explicitly | Even a 3× peak is only thousands of reads a second |

The failure mode is treating reads like writes: sending every click to the primary database would work at 39 a second and degrade as popularity concentrates. The envelope says the design should be built around **copies** from the start.

---

## Storage Ten Years in Six Terabytes

[16:42] *"As for storage, a hundred million links a month for 10 years is a hundred million times 120 months, which is 12 billion links."* [16:54] If each record — the long address, the short key, a creation date, and a little bookkeeping — takes about **500 bytes**, then $12,000,000,000 \times 500 = 6$ trillion bytes, or **6 TB** [17:06].

![The storage envelope: 12 billion links at 500 bytes each is 6 terabytes, one hard drive in a coat pocket](./diagrams/sd-ch02-storage-envelope.svg)

[17:11] *"10 years of a very busy link service fits in 6 terabytes. You could carry that on a single hard drive in your coat pocket."* [17:21]

The conclusion is decisive: **storage is not our problem here; reading fast is** [17:24]. The envelope has now eliminated two entire classes of solution — write sharding and storage engineering — leaving exactly one hard question: how to answer the lookup quickly. This is the same *"one number changes the design"* move as the 40 PB photo app in Chapter 01, except here the number is reassuringly small.

---

## The Data One Table One Question

[17:27] *"The data is almost embarrassingly simple, too. One table with a short key, the long address it points to, when it was made, and who made it."* [17:41] The video shows the table directly [17:30]:

| short key | long address | made | by whom |
|---|---|---|---|
| 4c8Y | http://example.com/recipes/… | 2025-03-14 | user 731 |
| 4c82 | http://example.org/maps/… | 2025-03-14 | user 88 |
| 4c90 | http://example.net/news/… | 2025-03-14 | user 5102 |
| 4c92 | http://groups.example.com/… | 2025-03-14 | user 42 |

[17:41] *"Nearly every request asks the same single question. Given this key, what's the address?"* [17:47]

![One table of four columns, one repeated lookup question, and a design that splits cleanly across machines by key](./diagrams/sd-ch02-one-table-one-question.svg)

[17:47] *"A lookup like that by one exact key is about the easiest thing you can ask of any database, and it splits cleanly across machines if it ever has to"* [17:57].

This is a gift. An **exact-key lookup** is the best-case access pattern: it needs no scan, no join, no range, no sorting. With a key-value store, the key can be hashed to a partition, so the data can be split across machines later without changing the question. The schema has exactly four columns, and the whole service is one query against the primary key.

The trade-off hidden in the simplicity: because the key is the only thing a client presents, the key must be **globally unique** and **stable forever**. That pushes all the design difficulty into how keys are made — the next subject.

---

## How Short Can the Short Part Be

[17:59] *"Now the interesting part, which is how short the short part can be."* Suppose a key may use lowercase letters, capital letters, and digits [18:08]:

- lowercase: **26**
- capitals: **26**
- digits: **10**

![The base 62 alphabet: 26 lowercase plus 26 capitals plus 10 digits gives 62 characters per position](./diagrams/sd-ch02-base62-alphabet.svg)

[18:10] That is $26 + 26 + 10 = 62$ possible characters in each position. We call this **base 62**. With one character you get 62 keys; with two, $62 \times 62 = 3,844$ [18:26]. Each extra character multiplies the room by 62:

| Characters | Approximate keyspace | Enough for |
|---|---|---|
| 1 | $62$ | a small school |
| 2 | $3,844$ | a large school |
| 3 | $238,328$ | a town |
| 4 | $14.8$ million | a country's web |
| 5 | $916$ million | a large service |
| 6 | $56.8$ billion | our 12 billion links |
| 7 | $3.5$ trillion | centuries of links |

[18:41] $62^6 \approx 56.8$ billion keys. [18:47] $62^7 \approx 3.5$ trillion. [18:50] *"So, our 12 billion links fit comfortably into six characters, and seven would last us for centuries."*

![Key-space growth by length: six characters hold 56.8 billion keys and seven hold 3.5 trillion, with 12 billion links fitting inside six](./diagrams/sd-ch02-keyspace-growth.svg)

[19:00] *"That's why so many short links you've seen have six or seven characters after the slash. The number wasn't chosen for looks. It fell out of exactly this arithmetic."* [19:11]

In KaTeX, the capacity of an $n$-character base-62 key is:

$$ K(n) = 62^n $$

The design decision is then an inequality: choose the smallest $n$ such that $62^n$ exceeds the number of links you expect to ever create, with headroom. The video picks six for today and seven for centuries — a reminder that key length is a **promise about the future** encoded as a single integer.

---

## Where the Keys Come From Hashing and the Birthday Surprise

[19:12] *"Next comes the question of where the keys come from."* [19:17] The first idea most people have is to scramble the long address through a **hash function** — *"a recipe that turns any text into a fixed-looking jumble"* — and keep the first seven characters of the result [19:27].

```text
function shorten(longURL):
    candidate = firstSevenCharacters(hash(longURL))
    while keyExists(candidate):
        candidate = firstSevenCharacters(hash(longURL + salt))
        salt = salt + 1
    store candidate -> longURL
    return candidate
```

[19:30] *"It's tidy. The same long address always gives the same short key."* That determinism is a real virtue: repeat submissions produce one link, not many. But there is a catch — *"the famous birthday surprise"* [19:37].

[19:40] In a room of only **23 people**, it is more likely than not that two of them share a birthday, even though there are **365 days** to choose from [19:50]. Our intuition expects collisions after roughly half the options are used; the mathematics says they arrive near the **square root** of the space. The same thing happens with keys [19:57]: with 3.5 trillion possible seven-character keys, you would expect your first collision — two different addresses producing the same short key — after only about **2 and a third million links** [20:11].

![The birthday surprise: 23 people and 365 days, and 3.5 trillion keys colliding after about 2.3 million links](./diagrams/sd-ch02-birthday-collision.svg)

[20:13] *"That's less than a day's work for our busy service. So, the hashing approach needs a check on every insert and a fallback when two addresses collide."* [20:23]

The intuition behind the square root is worth holding on to. With $N$ possible keys, the number of pairs grows roughly as $m^2$ for $m$ issued links, so the expected number of colliding pairs crosses one when $m$ is on the order of the square root of $N$. For $N$ of about 3.5 trillion, that square root is a little under two million — matching the video's 2⅓ million. This is why "3.5 trillion possible keys" is **not** the same as "3.5 trillion safe links."

```mermaid
flowchart TD
    A["a long address"] --> H["hash it"]
    H --> K["take the first seven characters"]
    K --> CHK["is the key already used?"]
    CHK -->|no| OK["store key and return it"]
    CHK -->|yes| FB["fallback: change the input and rehash"]
    FB --> K
    OK --> CUSTOM["custom names live outside this path"]
```

The mandatory consequence: **every insert must check for a collision**, and a **fallback** must exist. Forgetting the check is the classic failure mode of a hash-based shortener — it silently overwrites one link with another. Custom names are the other constraint here: a user-chosen alias cannot be produced by a pure hash, so the design needs a namespace where chosen keys coexist with generated ones.

---

## The Counter and One Million in Base 62

[20:23] *"The second idea is simpler. Keep a counter. The first link gets number one. The next gets number two, and so on."* [20:32] Then write that number in **base 62** [20:36].

[20:39] *"Let's convert one million slowly. Use the digits zero to nine first, then lowercase A to Z, then uppercase A to Z."* [20:47] In this alphabet, lowercase **c** stands for **12**. The repeated division is [20:50]–[21:18]:

| Division | Quotient | Remainder | Character |
|---|---|---|---|
| $1,000,000 \div 62$ | $16,129$ | $2$ | 2 |
| $16,129 \div 62$ | $260$ | $9$ | 9 |
| $260 \div 62$ | $4$ | $12$ | c |
| $4 \lt 62$ | stops | $4$ | 4 |

[21:18] *"Read the leftovers from the last to the first, and you get 4, 12, 9, 2. In our alphabet, that's 4 C 9 2."* [21:32] *"The millionth link would be the short key 4C92."*

![Converting one million to base 62: remainders 4, 12, 9, 2 read last-to-first give the key 4c92](./diagrams/sd-ch02-base62-conversion.svg)

The conversion is ordinary base conversion, but the video is careful to show *why* it works: each division peels off the least-significant digit, so reading the remainders **backwards** reconstructs the number. The pseudocode is three lines:

```text
function base62(n):
    digits = empty
    while n > 0:
        digits.append(ALPHABET[n mod 62])
        n = n div 62
    return reverse(digits)
```

[21:37] *"No collisions ever, because no two links share a number."* [21:41] This is the counter's great advantage over hashing: **uniqueness is structural, not probabilistic**. No check on insert, no fallback, no birthday problem. The cost, as the next sections show, is that the counter itself has to live somewhere and be coordinated.

---

## Numbers in Blocks Beating the Bottleneck

[21:43] *"The trouble with a counter is that it has to live somewhere."* [21:45] If one machine hands out every number, *"that machine becomes the bottleneck and the single point of failure."*

[21:56] *"The usual answer is to hand out numbers in blocks. A small coordinating service gives each server a range, say one million numbers at a time."* [22:05] Server A gets **1 to 1,000,000**; server B gets the next million; each server then counts through its own block in memory with no need to ask anyone, and only comes back for more when it runs out [22:17].

![Numbers in blocks: a coordinator gives server A the range 1 to 1,000,000 and server B the range 1,000,001 to 2,000,000, each counting from memory](./diagrams/sd-ch02-block-allocation.svg)

[22:20] *"If a server crashes halfway through its block, a few hundred thousand numbers go unused, and nobody minds because there are trillions to spare."* [22:32]

This is a beautiful engineering trade: you buy **horizontal scale and crash tolerance** by deliberately **wasting** numbers. The waste is acceptable precisely because the earlier envelope established a key space of trillions. A tighter key space would make block allocation expensive; a loose one makes it free. The lesson generalizes: **slack in one dimension buys simplicity in another**.

| Scheme | Collisions | Coordination | Failure behaviour |
|---|---|---|---|
| Hash of the address | Possible; needs a check and fallback | None between servers | Collisions handled per insert |
| Single global counter | None | One machine; bottleneck and SPOF | Counter loss or stall stops all creation |
| Counter in blocks | None | Small coordinator, rare contact | Crash wastes part of a block; harmless |

---

## The Quiet Problem Sequential Keys Are Guessable

[22:32] *"There's a quieter problem with counters, though. Sequential keys are guessable."* [22:34] The video shows a browser with *"your link sho.rt/4c92"* and two empty boxes beneath it [22:37] — the invitation to try **4c93** and **4c94** and *"see what other people have been shortening"* [22:48].

![Sequential keys are guessable: from 4c92 a curious visitor can try 4c93 and 4c94, so services scramble numbers before converting](./diagrams/sd-ch02-guessable-keys.svg)

[22:49] *"Some services shuffle the numbers with a reversible scramble before converting them, so that neighboring links look unrelated."* [22:57]

This is a **security-by-obscurity** measure in the mild sense: the links are not made cryptographically secret, but they stop leaking their neighbours. The important property is *reversibility* — the scramble must be a bijection over the number space, otherwise two numbers could map to the same key and reintroduce collisions. That is a different constraint from hashing: here we need a permutation, not a digest.

Note the failure mode this addresses is not data breach but **enumeration**: a sequential key space reveals creation order, volume, and the existence of other links. For a service whose links may be private, that is a real leak, and it is cheap to close.

---

## The Reading Side Redirects Are a Business Decision

[22:58] *"Now, the reading side, which is where the real traffic is."* [23:02] When someone clicks a short link, the server looks up the key and replies with a **redirect** — *"a small message that says, in effect, what you want is over there"* [23:11].

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Shortener
    participant D as Destination
    B->>S: click sho.rt/4c92
    S-->>B: redirect 301 permanent or 302 temporary
    B->>D: follow the long address
    Note over S,D: a 301 may be cached so repeat visits skip the shortener
    Note over S,D: a 302 returns every click so the shortener can count it
```

[23:14] The web has two common kinds. A **permanent** redirect tells the browser it may remember the answer and *"never ask again"* [23:22]. A **temporary** one says *"ask me every time"* [23:26].

[23:27] *"That choice looks technical, but it's really a business decision."* [23:33] Permanent redirects save the service a lot of work because repeat visits never reach it. Temporary ones bring every click back through the service, which costs more — **but lets it count clicks**. [23:47] *"And counting clicks is how many shorteners make their living."*

![Permanent versus temporary redirects: permanent saves work by caching, temporary returns every click so it can be counted](./diagrams/sd-ch02-redirect-types.svg)

| Redirect | Browser behaviour | Load on service | Click analytics |
|---|---|---|---|
| Permanent (301) | Caches the answer; repeat visits skip the service | Low | Poor — repeat clicks are invisible |
| Temporary (302) | Asks the service every time | High | Complete — every click is seen |

The trade-off is explicit and quantified by the envelope: at 3,900 reads a second, caching saves a large fraction of requests. But if the business model is analytics, each saved request is a **lost event**. There is no technically correct answer — only an answer that matches what the service is paid for. This is the chapter's clearest statement that a system design decision can be a **revenue** decision wearing a technical costume.

---

## The Cache Popularity Is Uneven

[23:50] For the lookups that *do* arrive, *"we lean on a cache."* [23:53] Link popularity is *"very uneven"* — a small fraction of links, the ones in a viral post this morning, get most of the clicks [24:03].

![A steep power-law chart: a small fraction of links receives most of the clicks](./diagrams/sd-ch02-click-power-law.svg)

[24:05] *"Keep those in memory. 20 million popular links at 500 bytes each is 10 gigabytes, which fits in the memory of one ordinary server."* [24:15]

$$ 20,000,000 \times 500 = 10,000,000,000 $$

That is 10 GB of memory on one ordinary server.

![A cache of 20 million popular links at 500 bytes is 10 GB in one server's memory, so most clicks never touch the database](./diagrams/sd-ch02-cache-layer.svg)

[24:16] *"Most clicks never touch the database at all, and the ones that do are the rare forgotten links, the ones nobody has clicked in years, which can afford to take a few milliseconds longer."* [24:30]

```mermaid
flowchart TD
    CLICK["a click arrives"] --> LOOK["look up the key"]
    LOOK --> POP["is this link popular and cached?"]
    POP -->|yes| MEM["answer from memory"]
    POP -->|no| DISK["rare lookup from the database"]
    MEM --> REDIR["send the redirect"]
    DISK --> REDIR
    DISK --> FILL["fill the cache for next time"]
```

The design now has a complete read path: cache first, database second, with the cache sized by a simple multiplication. The 10 GB figure matters because it fits on **one machine** — no distributed cache, no cluster, no consensus. Again the envelope has kept the system small. The popularity skew is what makes caching effective: if clicks were uniform across 12 billion links, a 20-million-entry cache would help almost nobody. The **shape of the distribution**, not just its average, decides whether caching works.

---

## Forever the Hardest Promise

[24:30] *"There's one more requirement, the one that sounds easiest, and it's the hardest one to keep. A short link should work forever."* [24:38]

[24:40] In **August 2009**, a small shortener called **tr.im** announced it was shutting down, and people suddenly realized that *"millions of links scattered across the web depended on one small company staying in business"* [24:57]. [24:58] A small band of volunteers who had started copying shortener databases earlier that year *"suddenly looked very wise"* [25:06].

[25:06] Google wound down its own **goo.gl** service in stages: it stopped making new links in **2019** [25:17], and in **August 2025** it switched off the old ones, *"keeping alive only the links people were still clicking"* [25:24].

![A timeline of shortener lifetimes: TinyURL 2002, tr.im and bit.ly 2009, goo.gl 2019 and 2025, and Twitter wrapping links in t.co](./diagrams/sd-ch02-link-lifetimes-timeline.svg)

[25:27] *"Every short link is a promise, and a promise is only as durable as the people keeping it."* [25:33]

[25:33] Twitter eventually built its own shortener, **t.co**, and began wrapping every link posted to the service [25:38], *"partly so it could check links for danger, and partly so it could count clicks itself"* [25:46].

| Event | Date | What it taught |
|---|---|---|
| TinyURL launched | January 2002 | A tiny tool can outlive its original purpose |
| tr.im shuts down | August 2009 | Millions of links depend on one company's survival |
| Volunteers copy shortener databases | Earlier in 2009 | Preservation is a real, if informal, insurance policy |
| Twitter adopts bit.ly | May 2009 | A platform decision can make a shortener ubiquitous |
| goo.gl stops new links | 2019 | Even a giant winds down in stages |
| goo.gl switches off old links | August 2025 | "Forever" ended for most links; active ones were kept |
| Twitter wraps links in t.co | 2010s | Owning the shortener gives safety checks and click data |

The deep lesson is that **durability is not a technical property**. The data is 6 TB and trivially copyable; the hard part is who pays to keep the service running, the domain registered, and the redirects answering. A system can be perfectly designed and still fail its oldest requirement because its owner went away. When you promise "forever," the real question is *who is promising*.

---

## A Few Choices the Whole Design in Four Lines

[25:48] *"So, the whole of a URL shortener comes down to a few choices."* [25:51] The video closes the design with four cards:

![A summary of the few choices that make up a URL shortener](./diagrams/sd-ch02-design-summary.svg)

- **Base 62 keys, six or seven characters long** [25:56].
- **A counter handed out in blocks, or a hash with a collision check** [25:59].
- **A cache for the popular links** [26:05].
- **A decision about redirects that's secretly a decision about money** [26:08].

| Decision | Chosen value | Why |
|---|---|---|
| Key alphabet | Base 62 | Maximizes keys per character without reserved symbols |
| Key length | Six for today, seven for centuries | $62^6$ covers 12 billion links; $62^7$ gives headroom |
| Key source | Counter in blocks, or hash plus collision check | Counter: no collisions; hash: stable for repeated URLs |
| Read path | Cache 20 million popular links | 10 GB fits one server; clicks are highly skewed |
| Redirect | Permanent or temporary | Work saved versus clicks counted — a business choice |
| Longevity | Keep the promise | Data is easy; the institution is hard |

The smallness of this list is the point. A famous, ubiquitous system reduces to a handful of decisions, each one forced by a number from the envelope. There is no big infrastructure, no exotic database — only choices made deliberately.

---

## The Question Left Hanging

[26:12] *"But that counter left a question hanging."* [26:14] *"What if you need unique numbers not 39 times a second, but thousands on hundreds of machines at once?"* [26:23] *"And you'd like the numbers to tell you roughly when they were made."* [26:25]

![A grid of hundreds of machines needing thousands of IDs per second, with IDs that encode roughly when they were made](./diagrams/sd-ch02-id-scale-teaser.svg)

[26:26] In **2010**, Twitter needed exactly that. The answer they built was named after something no one expected [26:32].

The counter in blocks solved coordination at 39 writes a second. Scale the write rate by two orders of magnitude and spread it across hundreds of machines, and the simple block allocator strains: the coordinator becomes busier, and a bare sequence number no longer carries any meaning about time. The next chapter answers this with an ID that embeds a timestamp, a machine identity, and a sequence — an idea that will be named, memorably, after a weather phenomenon. The seed of that design is planted right here.

---

## Trade Offs Failure Modes and Takeaways

Every quantitative claim in this chapter is a reusable move. The table makes the implicit failures explicit.

| Temptation | Failure mode | Discipline this chapter teaches |
|---|---|---|
| Assume a long key is needed because the link is long | Characters are wasted and links look ugly | Compute $62^n$ and pick the smallest length that fits [18:41] |
| Hash the URL and stop | Birthday collisions silently overwrite links | Check every insert and provide a fallback [20:13] |
| Use one global counter | Bottleneck and single point of failure | Hand out numbers in blocks of a million [21:56] |
| Fear wasted IDs from crashes | Over-engineer consensus for a problem that does not exist | Accept the gap; trillions to spare [22:20] |
| Ship sequential keys unchanged | Neighbours are guessable and leak activity | Apply a reversible scramble before base 62 [22:49] |
| Always choose a permanent redirect | Repeat clicks vanish from analytics | Decide whether the service is paid for work saved or clicks counted [23:27] |
| Send every read to the database | Popular links saturate the primary | Cache the skewed head in 10 GB of memory [24:05] |
| Promise "forever" without an owner | Links die when a small company shuts down [24:40] | Treat durability as an institutional, not technical, problem [25:27] |
| Treat the counter as a solved problem | It cannot scale to thousands of IDs a second across machines [26:14] | Expect the next design to encode time in the ID [26:25] |

Ten takeaways to carry forward:

1. **A long address is fragile in human hands** — the first requirement is convenience, not performance [14:19].
2. **A 100:1 read-to-write ratio decides the whole design** — optimize for reads from the start [16:38].
3. **Storage may be a non-problem** — 12 billion links at 500 bytes is only 6 TB [17:06].
4. **Key length falls out of arithmetic** — $62^6 \approx 56.8$ billion covers 12 billion links [18:45].
5. **Collisions arrive near the square root of the space** — 3.5 trillion keys still collide after about 2⅓ million links [20:08].
6. **A counter trades collisions for coordination** — blocks of a million numbers remove the bottleneck [21:59].
7. **Sequential keys leak their neighbours** — scramble reversibly before encoding [22:49].
8. **A redirect is a money decision in disguise** — permanent saves work, temporary counts clicks [23:27].
9. **Caching wins because popularity is skewed** — 20 million links in 10 GB serve most clicks [24:08].
10. **Forever is a promise kept by people** — tr.im, goo.gl, and t.co show the risk [25:27].

---

## Chapter Navigation

- **Previous:** [01. The Back of the Envelope](#docs_system-design_01-The-Back-of-the-Envelope)
- **Next:** [03. Numbers That Know the Time](#docs_system-design_03-Numbers-That-Know-the-Time)
