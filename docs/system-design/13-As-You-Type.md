---
title: "13. As You Type"
description: "Google Suggest / autocomplete system design: tries, top-10 prefix lists, precompute, batch rebuild, gentle swap, blending, debouncing, Google Instant"
keywords: ["autocomplete", "trie", "precompute", "debounce", "google-suggest", "latency-envelope", "batch-rebuild", "sharding"]
tags: ["system-design", "autocomplete", "trie", "precompute", "debounce", "latency"]
sidebar_position: 13
---

# 13. As You Type
## System Design Mastery — Chapter 13 (02:29:58 – 02:42:28)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `02:29:58 – 02:42:28`  
**Core Focus:** Autocomplete / "as you type" suggestion systems — Google Suggest, trie-based prefix lookup, precomputed top-10 lists, batch rebuild with gentle swap, size estimation, blending of stable and recent layers, debouncing, and Google Instant.

---

## Executive Summary & Chapter Map

This chapter dissects one of the most demanding latency problems in everyday computing: search suggestions that appear as you type. A suggestion list must return before the next keystroke — roughly 300 ms — while serving hundreds of thousands of requests per second. The core design principle is **precompute everything in advance and keep it in memory**.

### Chapter section map

| Section | What it covers | Timestamp |
|---|---|---|
| The Origin Story | Kevin Gibbs, the shuttle bus, Marissa Mayer, Google Suggest on Google Labs | [02:30:00] |
| The Latency Envelope | 300 ms between keystrokes, everything must fit in that budget | [02:31:37] |
| The Volume Envelope | 5B searches/day × 8 keystrokes = 40B requests/day ≈ 463K req/sec | [02:32:22] |
| Read-Heavy Workload | Tremendous read speed, almost nothing to update | [02:33:00] |
| Precompute Everything | Work it out in advance, keep it in memory | [02:33:03] |
| The Trie Data Structure | Tree of letters, each path spells a word | [02:33:15] |
| Top-10 Answers at Each Node | Precomputed sorted completion list at every prefix node | [02:34:05] |
| The Librarian Analogy | Trolleys of top-10 books wheeled to the reader | [02:34:31] |
| Batch Rebuild & Gentle Swap | Build from scratch, swap in behind a curtain | [02:35:03] |
| Size Estimation | 500M prefixes × 10 × 8 bytes = 40 GB | [02:35:58] |
| Sharding & Geographic Copies | Hash by prefix, copy to data centers worldwide | [02:36:28] |
| Staleness & Blending | Daily rebuild is too slow; add a fast recent layer | [02:36:58] |
| Blending Worked Example | Yesterday × 0.5 + today — rising query edges ahead | [02:37:40] |
| Typo Forgiveness | Corrections for mistyped letters | [02:38:19] |
| Careful Work / Censorship | Filtering hateful, dangerous, cruel suggestions | [02:38:50] |
| Debouncing | Wait for a pause, cut 16 requests to 3 | [02:39:20] |
| Browser-Side Caching | Remember past lists, instant backspace restore | [02:40:14] |
| Google Instant | Full results as you type, 2010–2017 | [02:40:31] |
| Lessons That Stayed | Precompute, keep in memory, ask the client to be patient | [02:41:41] |

---

![Latency envelope: browser → data center between keystrokes](./diagrams/sd-ch13-latency-envelope.svg)

## The Origin Story

[02:30:00] The chapter opens with a story: a shuttle bus runs between San Francisco and Google's offices in Mountain View. Around 2004, an engineer named Kevin Gibbs was turning over an idea on one of those rides. Gibbs had studied at Stanford and worked at IBM before joining Google. Google's famous "20% time" let engineers spend part of their time on projects of their own choosing, and Gibbs was using his to build a tool that guessed which web address you were typing before you finished. When he showed it to colleagues, someone suggested a better use: why not guess searches instead?

His own short launch post traced the idea to a lunch conversation a few months earlier — the bus may be where the idea grew rather than where it began. Marissa Mayer, who looked after Google's search products, preferred the name **Google Suggest** to Gibbs's own name, Google Complete. On the 10th of December, 2004, it appeared as an experiment on Google Labs: a few letters in the search box and a little list drops down, offering to finish your thought.

Today it feels so natural that it's hard to remember search boxes ever sat there silently. But behind that little list is one of the most demanding latency problems in everyday computing.

## The Latency Envelope

[02:31:37] The suggestions are only useful if they appear before you type the next letter. People typing at an ordinary pace leave about **300 milliseconds** between keystrokes, and that budget has to cover everything:

- your keystroke traveling to a data center,
- the lookup,
- the reply traveling back,
- your browser drawing the list.

In practice, the server side wants to answer in a small fraction of that time.

![Envelope calculation: 5B searches × 8 keystrokes ÷ 86,400 seconds](./diagrams/sd-ch13-envelope-calc.svg)

## The Volume Envelope

[02:32:22] Google doesn't publish exact numbers, and estimates of searches per day vary. Using a round, modest figure:

- **5 billion searches a day**
- About **8 keystrokes per search** that trigger a suggestion request
- That's **40 billion suggestion requests a day**
- 40 billion ÷ 86,400 seconds ≈ **463,000 requests a second** on average
- Perhaps **1 million at busy moments**

Each one must be answered in a few tens of milliseconds. And there's nothing to write, almost nothing to update — it's reading at tremendous speed.

## Read-Heavy Workload

[02:33:00] When the requirement is reading that fast, the answer is almost always the same: **work everything out in advance and keep it in memory.**

The system is overwhelmingly read-heavy. Suggestion lists are built once and served billions of times. Writes (rebuilding the structure) are batched and rare compared to reads.

---

![Precompute everything — work it out in advance, keep in memory](./diagrams/sd-ch13-trie-tree.svg)

## The Trie Data Structure

[02:33:15] The algorithms lectures described a structure called a **trie** — a tree of letters where each path from the top spells out a word. To find everything starting with `w e a`, you walk down three branches: `w`, then `e`, then `a`, and everything below that point begins with those letters.

That's the right shape, but it isn't fast enough on its own. Below `w e a`, there might be millions of queries: weather, weather tomorrow, weather radar, wearable tech, weasels — and millions more. Walking all of them to find the 10 most popular on every keystroke would be far too slow.

## Top-10 Answers at Each Node

[02:34:05] The classic design stores the answer directly at each point in the tree. At the node for `w e a`, you keep a little list of the **10 most popular completions, already sorted**. A lookup becomes: walk three steps, read the list, done. No searching at all.

The price is paid once when the lists are built, and never again while people type.

![Top-10 completion list kept at the trie node](./diagrams/sd-ch13-top10-list.svg)

## The Librarian Analogy

[02:34:31] It's like a librarian who has already pulled the 10 most borrowed books for every combination of the first few letters and stacked them on little trolleys. You say `w e a`, and she simply wheels over the right trolley.

Those lists come from the past. Every search people make is logged. A batch job runs over those logs, counts how often each query was searched, and builds the whole structure of prefixes and top-10 lists from scratch. Then the new structure is shipped out to the serving machines, which swap it in.

---

![Gentle swap: old lists keep answering while new lists load](./diagrams/sd-ch13-swap.svg)

## Batch Rebuild & Gentle Swap

[02:35:03] The swap itself is done gently. Each machine loads the new structure into memory alongside the old one, while the old one keeps answering. Only when the new one is completely ready does the machine switch over in a single instant and then quietly let the old one go. Nobody typing at that moment sees a gap.

It's like a stage crew building the next scene behind a curtain, then raising it.

And there isn't just one structure. People search in hundreds of languages and from every country. What's popular in Lisbon isn't what's popular in Osaka. So, in practice, there are many sets of lists by language and region, each built and shipped the same way.

## Size Estimation

[02:35:58] Let's estimate the size. Say we keep around **500 million distinct prefixes** worth suggesting. For each, we store **10 suggestions**. And rather than storing the whole text each time, we store a short **eight-byte ID** pointing to it.

500 million × 10 × 8 bytes = 40 billion bytes = **40 gigabytes**, plus the text of the queries themselves and the tree's own bookkeeping. That fits in the memory of a handful of machines.

![Size calculation: 500M prefixes × 10 suggestions × 8 bytes = 40 GB](./diagrams/sd-ch13-size-calc.svg)

## Sharding & Geographic Copies

[02:36:28] The whole thing can be split into a few pieces by a hash of the prefix, so that busy prefixes don't all land on one machine. And each piece is copied many times over in data centers around the world. Then each of the half a million requests a second goes to a nearby copy, which reads from memory and answers in a millisecond or two.

![Data centers around the world, each holding shards of the prefix structure](./diagrams/sd-ch13-global-copies.svg)

---

## Staleness & Blending

[02:36:58] But a structure built once a day has a weakness: **the world changes faster than that.** A storm is named. A film is released. A famous person does something surprising. People start searching for it within minutes, and a suggestion list built yesterday knows nothing about it.

So real systems blend **two layers**:

1. A **large, stable layer** rebuilt from long stretches of history.
2. A **small, fast layer** built from the last few minutes or hours that notices sudden rises in a query's popularity and lifts it into the lists.

### Blending worked example

[02:37:40] Say a query was searched 100 times yesterday and 40 times today, and we count yesterday's searches at half their value:

$$100 \times 0.5 + 40 = 90$$

Another query searched 30 times yesterday but 80 times today:

$$30 \times 0.5 + 80 = 95$$

The newer, rising query edges ahead — 95 vs 90 — even though it had fewer searches in total. Fading the past a little is how a suggestion list stays awake.

![Blending worked example: rising query scores higher despite fewer total searches](./diagrams/sd-ch13-blending.svg)

## Typo Forgiveness

[02:38:19] The lists also have to forgive. People mistype constantly, and a suggestion system that only matched exact letters would fall silent at the first slip. So real systems keep a few likely corrections in mind, so that `w e t h e r` can still lead you toward `weather`.

That forgiveness costs extra lookups — which is one more reason the main path has to be so cheap.

![Typo forgiveness: wether still leads toward weather](./diagrams/sd-ch13-forgiveness.svg)

## Careful Work / Censorship

[02:38:50] There's also careful work that isn't about speed at all. Suggestions appear before people have chosen to search for anything, so they can put ideas in front of someone who never asked. Search companies filter them, removing suggestions that are hateful, dangerous, or cruel about real people.

A good portion of the engineering effort in this little drop-down goes into deciding what it should **never** say.

## Debouncing

[02:39:20] Then there's the browser's side of the bargain, which matters as much as the servers. If you type quickly, the browser doesn't need to ask about every single letter. It can wait a few tens of milliseconds to see whether another keystroke follows and only ask when you pause. That little wait is called **debouncing**, and it can cut the requests substantially.

Say someone types `weather tomorrow` — 16 characters including the space — in one quick burst, then pauses twice along the way.

![Debouncing: 16 requests without, 3 with debouncing](./diagrams/sd-ch13-debounce.svg)

Without debouncing, that's **16 requests**. With debouncing, the browser might ask only **three times** — once at each pause and once at the end. Three instead of 16 is a cut of more than 4/5, multiplied across billions of searches.

## Browser-Side Caching

[02:40:14] The browser also remembers. If you type `w e a t` then press backspace to correct a mistake, the list for `w e a` is still sitting in its memory, and it can show it instantly without asking anyone.

## Google Instant

[02:40:31] In September 2010, Google pushed the idea much further with **Google Instant**. Now, it didn't just suggest searches as you typed — it showed full search results as you typed, changing with every letter. Google said it would save people two to five seconds per search.

The technical lead, Othar Hansson and his colleagues, described some of the tricks needed:

- Results for predictable searches were served from caches before people finished typing.
- Once someone had typed `b a t`, Google could reasonably start sending results for Batman.
- The servers had to start remembering what they'd already sent to each person during a search session — which meant more memory in the data centers.
- The browser code had to draw results within a few hundred milliseconds in step with the rhythm of typing.

Google Instant was eventually retired in 2017 as more searching moved to phones, where results flickering under your thumb made less sense. But the suggestion list stayed, and so did the lessons.

![Google Instant timeline: 2004 idea → 2004-12-10 Google Suggest → 2010-09 Google Instant](./diagrams/sd-ch13-timeline.svg)

## Lessons That Stayed

[02:41:41] So now we've built a service that answers half a million requests a second for anyone who asks. But what happens when someone asks too much? Not a person typing at 300 milliseconds a letter, but a program asking 10,000 times a second, on purpose or by accident. Every public service eventually has to learn to say politely: please wait your turn.

The three lessons that stayed:

1. **Precompute what you can.** Work everything out in advance.
2. **Keep it in memory.** Read from RAM, not disk.
3. **Ask the client to be patient, and to remember.** Debounce, cache past results.

And remember that a guess shown to millions of people is itself a kind of publishing — so filter what it should never say.

![Three lessons that outlived Google Instant](./diagrams/sd-ch13-lessons.svg)

---

## Key Takeaways

| Concept | Design Principle | Why It Matters |
|---|---|---|
| Autocomplete suggestions | Must return before next keystroke (~300 ms) | Users won't wait |
| Volume | ~463K req/sec average, ~1M at peak | Needs massive read scale |
| Trie + top-10 at each node | Precomputed sorted completions per prefix | O(prefix length) lookup, no search |
| Batch rebuild + gentle swap | Build new structure alongside old, swap atomically | Zero downtime for users |
| Size estimate | 500M prefixes × 10 × 8 bytes ≈ 40 GB | Fits in a handful of machines |
| Sharding + geo copies | Hash by prefix, replicate worldwide | Load spread, low latency |
| Staleness fix | Blend stable history layer + fast recent layer | Catches trending queries |
| Blending formula | Score = yesterday × 0.5 + today | Rising queries edge ahead |
| Debouncing | Wait for pause before requesting | Cuts requests >80% |
| Browser cache | Remember previous lists | Instant backspace restore |
| Censorship | Filter hateful/dangerous/cruel suggestions | Responsible publishing |

---

## Chapter Navigation

- **Previous:** [12. Trillions of Messages](#docs_system-design_12-Trillions-of-Messages)
- **Next:** [14. Please Wait Your Turn](#docs_system-design_14-Please-Wait-Your-Turn)
