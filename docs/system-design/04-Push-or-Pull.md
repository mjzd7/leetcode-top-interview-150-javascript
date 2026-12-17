---
title: "04. Push or Pull"
description: "Design Twitter's home timeline: the 2012 Timelines at Scale numbers, pull versus push fan-out, Redis lists capped at 800 IDs, the memory and write envelopes, the celebrity problem, the hybrid push-and-merge read, why snowflake IDs make ordering free, search as the exact opposite, and the general rule of where to pay for work."
keywords: ["system design", "fan-out", "push vs pull", "Twitter timeline", "Redis", "celebrity problem", "pillow academy"]
tags: ["system-design", "fan-out", "queues", "trade-offs", "twitter"]
sidebar_position: 4
---

# 04. Push or Pull
## System Design Mastery — Chapter 04 (38:59 - 50:58)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `38:59 - 50:58`  
**Core Focus:** Given a firehose of tweets and a read-heavy audience, decide *when* to do the work of assembling a timeline — at write time (push, precompute) or at read time (pull, compute on demand) — and learn why the ratio in the envelope decides the answer, what breaks when one account has 31 million followers, and how a hybrid of the two plus a timestamp-prefixed ID fixes it.

---

## Executive Summary & Chapter Map

Chapter 03 ended with every tweet carrying a unique, roughly time-ordered number. Chapter 04 asks the obvious next question: once millions of those numbers exist, **which ones do we show you when you open the app?** The whole chapter is one famous decision — *push or pull* — and the surprising lesson is that the answer is not a taste or a trend. It is an arithmetic consequence of the read-to-write ratio.

- The story opens with a thumb pulling down on a screen, a spinner, and fresh posts arriving in about a second from a few hundred chosen accounts, roughly in the order written [39:02].
- The numbers come from Raffi Krikorian's 2012 QCon talk *Timelines at Scale*: 150 million active users, 400 million tweets a day, about 4,630 tweets a second on average, ~7,000 at daily peaks, over 12,000 during big events [39:32].
- People read far more than they write: around 300,000 home-timeline requests a second — more than 50 reads for every write [40:18].
- **Pull** fetches from each of ~500 followed accounts at read time and merges by time. Posting is cheap, but 300,000 reads × 500 accounts is 150 million lookups a second, mostly repeated work [40:45].
- **Push** copies each tweet into every follower's list at write time. Twitter kept each home timeline in Redis as a list of up to 800 snowflake IDs; opening the app just handed you the list [41:53].
- The envelope lands on the real system: 6,400 bytes per person, ~960 billion bytes ≈ 1 TB, ×3 copies ≈ 3 TB — "a couple of terabytes of RAM" [43:25].
- Writes: 400 million tweets → 30 billion timeline deliveries → 75 per tweet → ≈ 347,000 tiny Redis inserts a second [44:06].
- The trade worked because reads outnumber writes > 50 to 1; median timeline request ≈ 5 ms [44:54].
- Economy: timelines only for recently active users; a returning user is rebuilt once, the slow way [45:09].
- **The celebrity problem:** Lady Gaga's 31 million followers meant 31 million inserts per tweet — ~5 minutes at 100,000 inserts a second, against a 5-second goal, causing out-of-order replies and arriving at the busiest moments [45:29].
- **The hybrid:** keep pushing for normal accounts; for the few giants, write once and mix their latest tweets into your ready-made list at read time — 1 + 3 = 4 lookups instead of 500 [46:45].
- Snowflake IDs make the merge free: they begin with a timestamp, so "order by time" is just "compare numbers, bigger is newer" [47:45].
- The subtlety: total work is not the problem, **timing is** — 31 million inserts arrive in one burst while reads spread across the day [48:05].
- **Where to pay** is the transferable idea: precompute → fast reads, expensive writes; on demand → cheap writes, slow reads; the ratio from the envelope picks the winner [49:14].
- Twitter search went the exact opposite way — write once into one in-memory index part, ask every part on each search, gather in ~0.1 s — because searches are rare and every one is different [49:32].
- A million open connections to phones and browsers, once thought to need a room of servers, were "old news" on a single server [50:20].

Section map:

- [A Thumb, a Spinner, a Second](#a-thumb-a-spinner-a-second) — [39:02]
- [Timelines at Scale QCon 2012](#timelines-at-scale-qcon-2012) — [39:32]
- [The Envelope Writes](#the-envelope-writes) — [39:55]
- [The Read Envelope](#the-read-envelope) — [40:18]
- [The Design Question](#the-design-question) — [40:33]
- [Pull Fan-Out on Read](#pull-fan-out-on-read) — [40:45]
- [The Newsstand Analogy](#the-newsstand-analogy) — [41:08]
- [Pull Against the Envelope](#pull-against-the-envelope) — [41:31]
- [Push Fan-Out on Write](#push-fan-out-on-write) — [41:53]
- [Newspaper Delivery](#newspaper-delivery) — [42:15]
- [Twitter Chose Push Redis and the 800-Entry List](#twitter-chose-push-redis-and-the-800-entry-list) — [42:27]
- [The Cap of 800 Is a Bet](#the-cap-of-800-is-a-bet) — [43:00]
- [Memory One Terabyte Times Three](#memory-one-terabyte-times-three) — [43:25]
- [The Writes Thirty Billion Deliveries](#the-writes-thirty-billion-deliveries) — [44:06]
- [Tiny Inserts 347000 a Second](#tiny-inserts-347000-a-second) — [44:29]
- [Trading Write Work for Read Speed](#trading-write-work-for-read-speed) — [44:54]
- [The Small Sensible Economy](#the-small-sensible-economy) — [45:09]
- [The Celebrity Problem](#the-celebrity-problem) — [45:29]
- [The Five-Minute Tail](#the-five-minute-tail) — [45:55]
- [Strange Little Effects](#strange-little-effects) — [46:14]
- [The Hybrid Answer](#the-hybrid-answer) — [46:45]
- [One Read Four Lookups Not Five Hundred](#one-read-four-lookups-not-five-hundred) — [47:21]
- [Snowflake IDs Earn Their Keep](#snowflake-ids-earn-their-keep) — [47:45]
- [Where to Pay The Timing Insight](#where-to-pay-the-timing-insight) — [48:05]
- [The Ratio Comes from the Envelope](#the-ratio-comes-from-the-envelope) — [49:14]
- [Search The Exact Opposite](#search-the-exact-opposite) — [49:32]
- [A Million Open Connections](#a-million-open-connections) — [50:20]
- [Trade-offs Failure Modes and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## A Thumb, a Spinner, a Second

[39:02] *"Chapter four. Push or pull."* The chapter opens, like the ones before it, on a small human moment rather than a machine room:

> *"Somewhere tonight, a thumb is pulling down on a screen and a little spinner is turning at the top of a list. In about a second, fresh posts will appear from the particular few hundred people that thumb's owner chose to follow, in roughly the order they were written."* [39:05]

![A thumb pulls down on a phone, a spinner turns, and fresh posts arrive from a few hundred followed accounts](./diagrams/sd-ch04-opening-scene.svg)

[39:24] Then the pivot: *"That second hides one of the most famous decisions in system design."* Everything in this chapter is an attempt to account for what happens inside that second — and why a particular choice about *when to do work* is the reason it takes a second rather than a minute.

Notice the three constraints smuggled into the opening sentence. The posts come from **a particular few hundred** people (a bounded but large set), they appear **in roughly the order written** (an ordering requirement), and they arrive **in about a second** (a latency requirement). Every design decision later has to satisfy all three.

---

## Timelines at Scale QCon 2012

[39:27] *"In November 2012, at a software conference in San Francisco called QCon, an engineer named Raffi Krikorian stood up to explain how Twitter did it."* He ran the group responsible for Twitter's platform services, and the talk was titled *Timelines at Scale* [39:48].

![QCon November 2012: Timelines at Scale by Raffi Krikorian](./diagrams/sd-ch04-qcon-talk.svg)

[39:51] *"Its numbers have been quoted in system design discussions ever since. So, let's take them as our envelope."* This is the same move as Chapter 01: rather than guess at a system, adopt a measured envelope and let arithmetic constrain the design.

---

## The Envelope Writes

[39:58] The write side of the envelope is laid out on screen [40:00]:

![The write envelope: 150 million users, 400 million tweets a day, 4,630 per second, 7,000 peaks, 12,000 at big events](./diagrams/sd-ch04-envelope-writes.svg)

| Quantity | Value | Source / derivation |
|---|---|---|
| Active users | 150,000,000 | Krikorian's figure [39:58] |
| Tweets per day | 400,000,000 | Krikorian's figure [40:01] |
| Tweets per second, average | $\approx 4,630$ | $400,000,000 \div 86,400$ [40:05] |
| Tweets per second, daily peak | $\approx 7,000$ | measured peak [40:13] |
| Tweets per second, big events | $> 12,000$ | measured peak [40:15] |

[40:07] The average is "a little under 5,000 tweets a second," but the average is the least interesting number here. The daily peak is ~7,000, and during big events it climbs past 12,000. A design that only survives the average is not a design — the peaks are where systems fail, and the celebrity problem later in the chapter is precisely a peak-shaped problem.

---

## The Read Envelope

[40:18] *"But people read far more than they write."* Twitter was serving around **300,000 requests a second for home timelines** [40:23]. The ratio is the headline:

Reads outnumber writes by more than $50 : 1$: about $300,000$ home-timeline reads per second against roughly $4,630$ tweets written per second.

[40:28] *"Reads outnumbered writes by more than 50 to one."* Keep this number pinned to the top of the page. Nearly every subsequent decision — push over pull, an 800-entry cap, a hybrid for celebrities — is a consequence of it. When reads dominate, it is worth doing extra work at write time to make reads cheap. If the ratio were reversed, the answer would flip.

[40:33] *"So, here's the design question. When you open the app, how should your timeline be built? There are two basic answers, and they have short names, pull and push."* [40:45]

---

## The Design Question

The two answers differ only in **when the fan-out happens**. The work itself — collect tweets from the people you follow and put them in time order — is unavoidable. The question is whether that work happens once, when a tweet is written, or over and over, whenever someone reads.

| | Pull | Push |
|---|---|---|
| When | At **read** time | At **write** time |
| Name | Fan-out on read | Fan-out on write |
| Write cost | Cheap — write once, in one place | Expensive — copy to every follower |
| Read cost | Expensive — gather from hundreds of accounts | Cheap — hand over a ready-made list |
| Analogy | Walk to the newsstand every morning | Newspaper delivery to every doorstep |

[40:41] The rest of the chapter is a guided argument about which column wins for Twitter, followed by the two twists that make the simple answer insufficient: a celebrity with 31 million followers, and a search feature with completely different economics.

---

## Pull Fan-Out on Read

[40:45] *"Pull is the obvious one. You follow, say, 500 people. When you open the app, the system goes and fetches the latest tweets from each of those 500 accounts, merges them together by time, and shows you the newest."* [40:56]

```mermaid
flowchart LR
    A["open the app"] --> B["fetch latest tweets from each of 500 accounts"]
    B --> C["merge all tweets by time"]
    C --> D["show the newest first"]
    D --> E["fan-out on read"]
```

![Pull: fetch from 500 accounts and merge by time on read](./diagrams/sd-ch04-pull-newsstand.svg)

[41:02] *"Engineers call this fan out on read because the work spreads out at the moment someone reads."* The image on screen is a phone, a grid of 500 small account tiles, and a short merged list. The work is concentrated in the arrow between "open the app" and "show the newest."

[41:19] *"The nice thing about pull is that posting a tweet is cheap. You write it down once in one place. Done."* This is a genuine virtue. A write is one operation regardless of how many followers you have — which means pull contains, by construction, the seed of the solution to the celebrity problem.

---

## The Newsstand Analogy

[41:08] *"It's like walking to a newsstand every morning, picking up 500 different small newspapers, and reading the front page of each to decide what's new."* [41:16]

The analogy makes the cost structure intuitive:

- The **publisher** does almost nothing — the paper exists on the shelf whether or not you show up.
- The **reader** pays the full cost of the trip, every single morning.
- Two readers walking to the same newsstand repeat the entire journey independently. Nothing is cached between them.

That last point is the fatal flaw at Twitter's scale. There is no shared result to reuse; each reader reconstructs the same answer from scratch.

---

## Pull Against the Envelope

[41:28] *"The trouble shows up in the envelope."* [41:31]

![Pull cost envelope: 300,000 reads times 500 accounts equals 150 million lookups a second](./diagrams/sd-ch04-pull-cost.svg)

$$300,000 \times 500 = 150,000,000 \text{ little lookups a second}$$

[41:40] *"Every single time anyone opens the app, the system starts from nothing, and most of that work repeats what it did a minute ago for the same person."* There are two distinct wastes:

1. **Repeated work across readers** — thousands of people following the same account each fetch its latest tweet separately.
2. **Repeated work across time** — the same person opening the app twice re-does work that produced nearly the same answer a minute earlier.

Only a handful of tweets will actually be new, yet the system touches all 500 accounts every time. Pull is correct but wildly inefficient under a read-heavy ratio. This motivates turning the work inside out.

---

## Push Fan-Out on Write

[41:53] *"Push turns that around. When someone tweets, the system immediately copies that tweet into the timeline of every one of their followers."* [41:59]

```mermaid
flowchart TD
    T["someone posts one tweet"] --> F["fan out on write"]
    F --> L1["follower 1 timeline in Redis"]
    F --> L2["follower 2 timeline in Redis"]
    F --> L3["follower N timeline in Redis"]
    L1 --> R["open the app: hand over a ready-made list"]
    L2 --> R
    L3 --> R
```

![Push: one tweet copied into every follower's ready-made list at once](./diagrams/sd-ch04-push-delivery.svg)

[42:04] *"Each user has a ready-made list sitting in memory, waiting. When you open the app, the system simply hands you your list. This is fan out on write."* The expensive, 500-way gather has been moved out of the hot path of a read and into the background of a write. A read becomes a single memory lookup.

The trade is symmetric: the cost that used to be paid by every reader is now paid by every writer, multiplied by their follower count. For ordinary users with tens or hundreds of followers that is a small price; for a celebrity it is a catastrophe — the subject of the middle of this chapter.

---

## Newspaper Delivery

[42:15] *"It's newspaper delivery. The paper is printed once, then dropped on every subscriber's doorstep before they wake up. Opening the door is effortless."* [42:21]

| | Newsstand (pull) | Delivery (push) |
|---|---|---|
| Who does the work | Every reader, every morning | Publisher, once per issue |
| Cost scales with | Number of readers | Number of subscribers |
| Reader experience | Slow — go fetch it | Fast — it is already there |
| Waste | Repeated trips | Delivery to people who may not read it |

[42:23] *"Twitter chose push, and Krikorian described how."* The newspaper analogy also hints at the weakness: delivering to a subscriber who never opens the paper is wasted work. Twitter's economy for that case comes later [45:09].

---

## Twitter Chose Push Redis and the 800-Entry List

[42:27] *"Each active user's home timeline lived in Redis. The fast in-memory store that the backend lecture introduced, as a list of up to 800 entries."* [42:39]

![A Twitter home timeline in Redis with up to 800 snowflake IDs](./diagrams/sd-ch04-redis-timeline.svg)

[42:42] *"Each entry was tiny, mostly just the ID of a tweet — one of those snowflake numbers from the last chapter — along with a few small details. The actual text of the tweet lived elsewhere and was filled in only when you looked."* [42:56]

Three deliberate design choices are worth naming:

1. **Store IDs, not content.** A snowflake ID is an 8-byte number; the tweet body, author details, and media are fetched separately and only for the tweets actually displayed. The in-memory list stays tiny.
2. **Cap the list at 800.** A bounded list means bounded memory per user — this is what makes the whole design fit in an envelope.
3. **Keep it in memory.** Redis gives a precomputed list with single-digit millisecond access; the precomputation only pays off if reading the result is nearly free.

This is Chapter 03 paying off immediately: the timestamp-prefixed ID is not just unique, it is the *sort key*. Storing IDs alone is enough to reconstruct an ordered timeline.

---

## The Cap of 800 Is a Bet

[42:59] *"The cap of 800 was a quiet bet about people."* [43:03]

![The 800-entry cap: pay for the common case, let the rare case be slow](./diagrams/sd-ch04-cap-800.svg)

[43:03] *"Hardly anyone scrolls back through 800 tweets in one sitting, so the list holds what nearly everyone will ever look at, and the rare reader who keeps scrolling past the end gets served the slower way — by gathering older tweets on demand."* [43:17]

> **Pay for the common case, and let the rare case be a little slow.** [43:20]

This is a recurring pattern in systems design: instead of serving every possible request equally, identify the 99% path and optimize it aggressively, with a slower fallback for the tail. The cap converts an unbounded memory problem into a fixed one, and accepts a small latency penalty for the unusual deep scroller. The envelope that follows depends entirely on this cap being finite.

---

## Memory One Terabyte Times Three

[43:25] *"Let's check that design against the envelope."* [43:28]

![Memory envelope: 6400 bytes per person, about 1 TB, times 3 copies about 3 TB](./diagrams/sd-ch04-memory-envelope.svg)

$$800 \times 8 = 6,400 \text{ bytes per person}$$

$$6,400 \times 150,000,000 = 960,000,000,000 \text{ bytes} \approx 1 \text{ TB}$$

[43:44] *"Twitter kept three copies of each timeline on three different machines in case one failed. So, about 3 terabytes of memory."* [43:51]

$$960,000,000,000 \times 3 \approx 3,000,000,000,000 \text{ bytes} \approx 3 \text{ TB}$$

[43:54] *"Krikorian's own description was a couple of terabytes of RAM across the cluster. The envelope lands right next to the real thing, which is exactly what an envelope is for."* [44:04]

The agreement is not a coincidence — it is the point of doing the estimate. Three copies is a **replication** decision for fault tolerance (one machine can fail without losing anyone's timeline), and it triples the memory bill. Notice how a reliability requirement shows up directly in a capacity number: "3× replication" is not free, it is three terabytes instead of one.

---

## The Writes Thirty Billion Deliveries

[44:06] *"Now the writes. 400 million tweets a day, each copied into the timeline of every follower. Twitter's figure was about 30 billion timeline deliveries a day."* [44:16]

![Write envelope: 30 billion deliveries, 75 per tweet, about 347,000 inserts a second](./diagrams/sd-ch04-write-envelope.svg)

$$30,000,000,000 \div 400,000,000 = 75 \text{ timelines per tweet, on average}$$

[44:19] *"Divide 30 billion by 400 million and you find that an average tweet was delivered to about 75 timelines."* [44:26] Seventy-five is a plausible number for a typical user — not one, not a million. The average hides the distribution: most accounts have modest follower counts, and a tiny number have enormous ones. That skew is exactly what breaks the naive push design.

---

## Tiny Inserts 347000 a Second

[44:29] *"30 billion deliveries a day divided by 86,400 seconds is about 347,000 inserts a second spread across the Redis cluster."* [44:38]

$$30,000,000,000 \div 86,400 \approx 347,000 \text{ inserts a second}$$

[44:42] *"That's a lot, but it's spread across many machines and each insert is a tiny operation. Add one number to the front of a list and trim the list back to 800."* [44:54]

```text
fan_out_on_write(tweet):
    for each follower in followers(tweet.author):
        prepend tweet.id to follower.timeline   # O(1) at the head of a list
        trim follower.timeline to 800 entries   # drop the oldest tail
```

Two properties make 347,000 inserts/second tractable:

- The operation is **constant-time and tiny** — a prepend and a trim, no sorting, no fetching tweet text.
- It is **spread** across a cluster of Redis machines, so no single server sees the full rate.

Contrast with pull's 150 million lookups/second: push has replaced a huge number of *expensive, repeated* reads with a smaller number of *cheap, one-time* writes. That is the whole trade in one comparison.

---

## Trading Write Work for Read Speed

[44:54] *"Push traded work for read speed, and since reads outnumbered writes more than 50 to one, that trade was a good one."* [45:02]

![Balance scale: write work traded for read speed, 50 to 1, median 5 milliseconds](./diagrams/sd-ch04-trade-balance.svg)

[45:02] *"The median timeline request inside the service took about 5 milliseconds."* [45:09]

The arithmetic of the trade: doing 75 extra writes to save hundreds of per-read gathers is profitable when each read would have cost more than those writes combined. With a 50:1 read-to-write ratio, the system performs roughly 50 times more reads than writes — so a small tax on each write buys a large saving on each read. The 5 ms median is the prize: a precomputed list served from memory is one fast lookup.

This is the general form of **precomputation**: move work from the frequent operation to the infrequent one. The ratio tells you which operation is frequent.

---

## The Small Sensible Economy

[45:09] *"There was also a small sensible economy. Timelines were kept only for people who had been active recently."* [45:14]

![Timelines kept only for recently active users; inactive users are rebuilt once on return](./diagrams/sd-ch04-recent-activity.svg)

[45:14] *"If you hadn't logged in for weeks, there was no point pushing tweets into your list every few seconds. If you came back, your timeline could be rebuilt for you — the slow way — once."* [45:29]

This closes the waste loophole in the newspaper analogy. Delivery is only worthwhile to someone who actually reads the paper. By dropping the timelines of dormant users, Twitter avoids paying ongoing write costs for readers who are not present — and pays a one-time rebuild only when they return.

The pattern is the same as the 800 cap: **spend work on the common, active case; reconstruct the rare case on demand.** It is also an early hint that "pure push" is already a hybrid — there is a pull-style fallback hiding inside it.

---

## The Celebrity Problem

[45:29] *"But push has one weakness, and it's so well known that it has its own name, the celebrity problem."* [45:36]

[45:38] *"At the time of the talk, the singer Lady Gaga had about 31 million followers."* [45:44]

![The celebrity problem: one tweet becomes 31 million inserts](./diagrams/sd-ch04-celebrity-fanout.svg)

[45:44] *"Every time she tweeted, the system had to insert that one tweet into 31 million separate lists."* [45:50] One logical tweet becomes 31 million physical writes. The fan-out factor is not 75 here — it is 31,000,000, roughly **400,000 times the average**. Push's cost scales with follower count, and a heavy-tailed follower distribution means a few accounts can dominate the entire write load in a sudden spike.

This is the mirror image of pull's problem: pull made *reads* expensive for everyone; push makes *writes* expensive for a few. The average looked fine — 75 deliveries per tweet — but the tail is where the system breaks.

---

## The Five-Minute Tail

[45:55] *"Even at say, 100,000 inserts a second, 31 million takes about 5 minutes."* [45:58]

$$31,000,000 \div 100,000 = 310 \text{ seconds} \approx 5 \text{ minutes}$$

[46:00] *"Krikorian said as much. Twitter's goal was to deliver a tweet to its followers within 5 seconds, and for the largest accounts, it could take up to 5 minutes for the last followers to receive it."* [46:11]

The gap is **60×** the target: 300 seconds of work against a 5-second promise. Notice what is being measured — not the *first* follower to receive the tweet (that is fast) but the *last*. Push fan-out is a queue, and a queue has a tail; large accounts push the tail out from seconds to minutes. The system is not failing on total throughput, it is failing on **time to completion for the unlucky tail**.

---

## Strange Little Effects

[46:14] *"That causes strange little effects."* [46:17]

![One follower sees the post and reply while another still waits for the post](./diagrams/sd-ch04-out-of-order.svg)

[46:17] *"Some of Lady Gaga's followers might see her tweet straight away and start replying, while others were still waiting for it to arrive."* [46:25]

[46:25] *"A conversation could appear for some people out of order — the reply before the thing being replied to."* [46:32] This is a ** correctness-of-presentation** failure, not a throughput failure: the data is all there, but the timeline shows a reply above the post it answers, which looks broken to a human.

[46:34] *"And celebrities tend to tweet at the same busy moments everyone else does, during an award show or a final, when the system is already working hardest."* [46:42] This is the worst-case collision: the largest fan-out arrives at the moment of peak overall load. The celebrity spike is correlated with the global spike, so there is no spare capacity to absorb it. The hybrid answer must remove this correlated burst from the write path.

---

## The Hybrid Answer

[46:45] *"The answer, which Twitter was moving toward at the time, is a hybrid."* [46:48]

```mermaid
flowchart TD
    A["an account posts"] --> B{"very large following?"}
    B -->|"no: most accounts"| C["push into every follower list"]
    B -->|"yes: a handful of giants"| D["write once in one place"]
    C --> E["your precomputed list"]
    D --> F["fetched at read time"]
    E --> G["merge by snowflake ID"]
    F --> G
    G --> H["one ordered timeline"]
```

![Hybrid: push for most accounts, mix in giant accounts at read time](./diagrams/sd-ch04-hybrid-read.svg)

[46:51] *"For most accounts, keep pushing. For the handful of accounts with giant followings, stop pushing. Instead, when you open your timeline, the system takes your ready-made list and, at that moment, mixes in the latest tweets from the few huge accounts you follow."* [47:08]

[47:10] *"So, it's mostly newspaper delivery with a short walk to the newsstand for the three or four very famous papers that would take too long to deliver to everyone."* [47:21]

The rule is a **threshold on follower count**: below it, pay at write time; above it, pay at read time. This is the key engineering move — not choosing push or pull globally, but applying each where its cost model is favorable. Almost all accounts retain push's cheap reads; the few accounts that would explode the write path are handled with a bounded number of extra reads per user.

---

## One Read Four Lookups Not Five Hundred

[47:21] *"Let's walk through one read. You follow 500 accounts and three of them are celebrities. You open the app."* [47:27]

```mermaid
sequenceDiagram
    participant U as User
    participant A as App
    participant R as Redis list
    participant C as Celebrity shards
    U->>A: open the app
    A->>R: fetch ready-made list (1 lookup)
    R-->>A: up to 800 tweet IDs
    A->>C: fetch latest from 3 celebrities (3 lookups)
    C-->>A: 3 tweet IDs
    A->>A: sort all IDs, bigger is newer
    A-->>U: one time-ordered timeline
```

![A reader follows 500 accounts, 3 are celebrities: 4 lookups instead of 500](./diagrams/sd-ch04-500-grid-3-celebs.svg)

[47:30] *"The system fetches your ready-made list, which is one lookup. Then, it fetches the latest tweets from each of the three celebrities, which is three more."* [47:41]

$$1 + 3 = 4 \text{ lookups instead of } 500$$

[47:41] That is a $500 \div 4 = 125$-fold reduction in read-time lookups compared with pure pull, while retaining push's main benefit. The number of celebrities you follow is small and roughly constant, so the extra read cost is bounded — it does not scale with the 500 ordinary accounts or with each celebrity's 31 million followers.

---

## Snowflake IDs Earn Their Keep

[47:45] *"Then, it has to merge them in time order. And here, the snowflake IDs from the last chapter quietly earn their keep."* [47:50]

![Snowflake IDs let the two lists merge into one time-ordered list by comparing numbers](./diagrams/sd-ch04-snowflake-merge.svg)

[47:53] *"Because every ID begins with its own timestamp, putting tweets in order is just a matter of comparing numbers. Bigger number, newer tweet. No extra lookups needed."* [48:05]

```javascript
// Each snowflake ID already begins with a timestamp, so numeric order is time order.
const timeline = [...readyMadeIds, ...celebrityLatestIds].sort((a, b) => b - a);
```

[48:05] This is the payoff of Chapter 03's bit layout. If IDs were random (like classic UUIDs), ordering would require a separate timestamp lookup for every item — reintroducing the very read cost the hybrid was designed to avoid. Because the time is the high-order portion of the number, a single numeric sort produces the correct timeline. The two chapters interlock: **unique IDs make counting possible; time-prefixed IDs make ordering free.**

| Merge approach | Extra lookups to order | Result |
|---|---|---|
| Random IDs + timestamp field | One per tweet | Slow; defeats precomputation |
| Snowflake ID | Zero — compare numbers | Fast; order falls out of the ID |

---

## Where to Pay The Timing Insight

[48:05] *"There's a subtle point in all this. If you count total work, pushing a celebrity's tweet isn't actually wasteful."* [48:13]

![The inserts arrive all at once while the lookups spread across the whole day](./diagrams/sd-ch04-burst-vs-spread.svg)

[48:13] *"31 million inserts, once, is less work than 31 million followers each doing an extra lookup every time they open the app."* [48:24]

The two totals are close, and the one-time push is arguably *smaller*: 31 million inserts happen once, whereas 31 million followers doing one extra lookup on every app open accumulate repeatedly over the day. If you only counted total operations, pure push would look fine.

[48:24] *"The real trouble is timing. The inserts all arrive in one sudden burst, the moment she tweets, while the reads are naturally spread across the whole day."* [48:36]

> **Systems are rarely broken by the total amount of work, and very often by how much of it arrives at once.** [48:42]

This is one of the most transferable lessons in the chapter. Capacity is about peak rate, not daily volume. A burst concentrates work into a short window and overwhelms the system even when the average load is modest; spreading the same work over hours is harmless. The hybrid exists to **flatten the burst**: it removes the 31-million-insert spike from the write path and replaces it with a few extra reads spread across each user's day.

[48:44] *"Your ready-made list does most of the work. A few extra lookups at read time cover the celebrities, and a tweet from a famous singer is written once, in one place, and quietly picked up by millions of readers instead of being copied into millions of lists."* [49:02]

---

## The Ratio Comes from the Envelope

[49:02] *"This idea, deciding where in the system to pay for work — at write time or at read time — is one of the most useful in the whole subject."* [49:11]

![Where to pay: precompute versus compute on demand, decided by the ratio](./diagrams/sd-ch04-where-to-pay.svg)

[49:14] *"Precomputing makes reads fast and writes expensive. Computing on demand makes writes cheap and reads slow. Neither is right in general."* [49:25]

[49:26] *"The right answer depends on the ratio, and the ratio comes from the envelope."* [49:32]

| Strategy | Reads | Writes | Best when | Twitter example |
|---|---|---|---|---|
| Precompute (push) | Fast | Expensive | Reads ≫ writes | Home timeline, > 50:1 |
| On demand (pull) | Slow | Cheap | Writes ≫ reads, or results vary | Search (next section) |
| Hybrid | Fast for common case | Bounded for the tail | Skewed distribution | 500 accounts, 3 celebrities |

The decision procedure is now explicit:

1. Measure the read-to-write ratio from the envelope.
2. If reads dominate, move work to the write side (precompute a read-optimized structure).
3. If writes dominate or every read is unique, compute on demand.
4. If the distribution is skewed, use a threshold to apply each strategy where it wins.

This is the chapter's central generalization: there is no universally correct "push" or "pull." The envelope is not just background data — it is the input to the design decision itself.

---

## Search The Exact Opposite

[49:32] *"Twitter's own search, interestingly, went the other way."* [49:35]

![Search: write once into one index part, ask every part at once, gather answers](./diagrams/sd-ch04-search-index.svg)

```mermaid
flowchart LR
    W["new tweet written once"] --> I1["in-memory index part 1"]
    W --> I2["in-memory index part 2"]
    W --> I3["in-memory index part 3"]
    Q["one search query"] --> I1
    Q --> I2
    Q --> I3
    I1 --> G["gather answers in about 0.1 s"]
    I2 --> G
    I3 --> G
```

[49:38] *"When you searched, the system had to look through every recent tweet, not just the ones from people you follow, so it couldn't precompute anything useful."* [49:45]

[49:47] *"Each new tweet was written once into one part of a search index held in memory. Each search then asked every part of the index at the same time and gathered the answers, which took about a tenth of a second."* [50:01]

[50:02] *"Write once, read everywhere. The exact opposite of the timeline, and write for the opposite reason."* [50:09]

| | Home timeline | Search |
|---|---|---|
| Write | Copied into every follower's list (fan-out on write) | Written once into one index part |
| Read | One precomputed list (+ a few celebrity lookups) | Query every index part, gather results |
| Why | Reads frequent, results predictable | Searches rare, every query unique |
| Read latency | ≈ 5 ms | ≈ 100 ms |
| Pay at | Write time | Read time |

[50:09] *"Searching is rare compared with reading a timeline, and every search is different, so there's nothing worth preparing in advance."* [50:20] Two conditions justify pull here: low frequency (so paying at read time is affordable) and high variety (so no single precomputed answer would be reusable). "Write once, read everywhere" describes the index fan-out on queries — the inverse of the timeline's "write everywhere, read once."

---

## A Million Open Connections

[50:20] *"Krikorian mentioned one more number in passing. Twitter kept around a million connections open to phones and browsers at once, so it could push new tweets straight to people's screens."* [50:33]

![About a million connections converging on one server, not a room of them](./diagrams/sd-ch04-million-connections.svg)

[50:33] *"A million open connections sounds like a lot to hold on to. It's the kind of figure you'd expect to need a whole room of servers for."* [50:43]

[50:44] *"Earlier that same year, a small company with very few engineers had published a short post on its blog. Its title, more or less, was that 1 million connections on a single server was old news."* [50:56]

The chapter ends by flipping the intuition about scale once more. Just as 347,000 inserts/second became manageable once you noticed each insert was tiny, a million connections becomes manageable once you notice an idle connection is mostly a small amount of state, not active work. The "whole room of servers" intuition is wrong because it imagines a million *busy* connections; in reality most are idle and cheap to keep alive.

This is a fitting closing note for the whole chapter: **envelopes beat intuitions.** Write the number down, check what one unit actually costs, and let arithmetic — not dread — decide how big the problem is. It also sets up Chapter 05, which takes that "million on one machine" claim literally and asks how far a single machine can be pushed.

---

## Trade-offs Failure Modes and Takeaways

| Decision | Benefit | Cost / failure mode | Mitigation |
|---|---|---|---|
| Pull (fan-out on read) | Cheap writes; works for any follower count | 150 million lookups/s; repeated work; slow reads | Avoid when reads dominate; use only where results vary |
| Push (fan-out on write) | ~5 ms reads from a precomputed list | Write cost scales with followers; dormant-user waste | Cap lists; skip inactive users; hybrid for giants |
| 800-entry Redis list | Bounded, predictable memory (~1 TB, ~3 TB with replicas) | Deep scrollers past 800 get slower service | Gather older tweets on demand for the rare case |
| Store IDs, not text | Tiny entries; cheap inserts and memory | Requires a second lookup for tweet content | Fetch text only for tweets actually displayed |
| 3× replication | Survives a machine failure | Triples memory cost | Accept the 3× bill as the price of availability |
| Celebrity push to 31 million lists | No extra read lookups | ~5-minute tail; out-of-order replies; burst at peak load | Stop pushing giants; mix their latest in at read time |
| Hybrid push + pull | 4 lookups instead of 500; flattens the burst | Slightly more complex read path | Threshold on follower count; sort by snowflake ID |
| Search pulls from all shards | No wasted precomputation; every query fresh | ~100 ms reads | Fine because searches are rare and unique |
| 1 million open connections | Instant delivery to devices | Holds state for mostly idle clients | Each idle connection is cheap; one machine can hold them |

Ten takeaways to carry forward:

1. **Reads outnumbered writes 50 to 1 — and that ratio decided everything** [40:32]. The envelope is an input to the design, not just scenery.
2. **Fan-out is the same work, moved in time** — pull pays at read, push pays at write [40:45].
3. **Precomputation buys speed with the currency of the infrequent operation** [45:02]. 75 cheap writes beat hundreds of repeated gathers.
4. **A bounded list makes the problem finite** — the 800 cap is what turns "unbounded memory" into 1 TB [42:59].
5. **Pay for the common case; make the rare case slow** — for deep scrollers and dormant users alike [43:20].
6. **Averages hide tails** — 75 deliveries per tweet on average concealed a 31-million-follower outlier [44:26].
7. **Bursts break systems, totals do not** — 31 million inserts at once is worse than spread-out lookups [48:42].
8. **Hybridize on the skew** — threshold on follower count, push the many, pull the few [46:45].
9. **A timestamp-prefixed ID makes ordering free** — this is Chapter 03's gift to Chapter 04 [47:53].
10. **There is no universally right push or pull** — the ratio and the distribution decide, and search proves the opposite answer can be correct in the same product [49:32].

---

## Chapter Navigation

- **Previous:** [03. Numbers That Know the Time](#docs_system-design_03-Numbers-That-Know-the-Time)
- **Next:** [05. Two Million on One Machine](#docs_system-design_05-Two-Million-on-One-Machine)
