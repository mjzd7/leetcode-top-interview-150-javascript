---
title: "05. Two Million on One Machine"
description: "Design WhatsApp's architecture for 2 million concurrent connections on a single machine: Erlang processes, envelope calculations, heartbeat overhead, Mnesia waiting room, message storage, the $19B Facebook acquisition, and two lessons about tool choice and system simplicity."
keywords: ["system design", "erlang", "concurrent connections", "whatsapp", "envelope calculations", "facebook acquisition"]
tags: ["system-design", "messaging", "erlang", "scalability"]
sidebar_position: 5
---

# 05. Two Million on One Machine
## System Design Mastery — Chapter 05 (50:58 - 01:03:15)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `50:58 - 01:03:15`  
**Core Focus:** How WhatsApp achieved 2 million concurrent connections on a single machine using Erlang processes, envelope-driven design, and careful trade-offs — and the two fundamental lessons about choosing tools that fit the problem shape and keeping a system small enough to understand.

---

## Executive Summary & Chapter Map

> *The most dangerous phrase in system design is "3 million connections on one server" — and why that's exactly where WhatsApp found its limit.*

Chapter 5 begins with a New Year's blog post from January 6, 2012: WhatsApp had just crossed **2,277,845** open network connections on one server, and the title was a playful shrug — *"One million, it said, is so 2011."* The post's single number told a deceptively simple story. Almost every phone running WhatsApp anywhere in the world wants one open line to a WhatsApp server, all day and all night. Hundreds of millions of lines, and almost all of them are silent almost all of the time. Silent, but not completely. Mobile networks and home routers tend to forget connections that have been quiet too long and quietly drop them. So a phone holding an open line usually sends a tiny heartbeat every few minutes — a little message that says, *still here*.

This chapter asks: how many of these silent connections can one machine really hold? The answer is about 2.3 million — and the path there reveals a cascade of envelope calculations, runtime patches, and two profound lessons about choosing tools that fit the problem shape and keeping a system small enough to understand.

Below is a clickable chapter section map with timestamps — every concept, intuition, calculation, trade-off, failure mode, and takeaway from the video, indexed by [MM:SS].

- [The New Year Post and the Number](#the-new-year-post-and-the-number) — [51:00]
- [The Design Problem: Polling vs. Persistent Connections](#the-design-problem-polling-vs-persistent-connections) — [52:41]
- [Heartbeat Overhead](#heartbeat-overhead) — [54:13]
- [Erlang Processes and the Telephone Exchange Analogy](#erlang-processes-and-the-telephone-exchange-analogy) — [55:19]
- [The Envelope: Memory and CPU per Connection](#the-envelope-memory-and-cpu-per-connection) — [56:25]
- [Connection Growth Progression](#connection-growth-progression) — [57:33]
- [Server-to-Server Message Routing](#server-to-server-message-routing) — [58:28]
- [The Thundering Herd: Failure and Recovery](#the-thundering-herd-failure-and-recovery) — [58:49]
- [Message Storage: Mnesia Waiting Room](#message-storage-mnesia-waiting-room) — [59:54]
- [Photos, Videos, and the Heavy/Light Separation](#photos-videos-and-the-heavylight-separation) — [1:00:38]
- [Scale: $19B Acquisition and Message Volume](#scale-19b-acquisition-and-message-volume) — [1:01:16]
- [Two Lessons: Tool Choice and System Simplicity](#two-lessons-tool-choice-and-system-simplicity) — [1:02:09]
- [Trade-offs Failure Modes and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## The New Year Post and the Number [51:00]

On January 6, 2012, WhatsApp posted a short, cheerful message on its engineering blog. Mostly it was a screenshot of a computer terminal — the kind of gray text readout system administrators stare at all day. In among the lines was a single number:

```
2,277,845
```

That was the number of open network connections on one server. One machine holding more than two million phones on the line at once. The company was WhatsApp. A few months earlier, the same blog had celebrated reaching one million connections on a single server. The new post's title was a playful shrug: *"One million, it said, is so 2011."*

To feel why that number caught people's attention, you have to know what a connection is and why a messaging app needs so many of them. WhatsApp was founded in 2009 by Jan Koum and Brian Acton, two former Yahoo engineers. Koum had grown up in Ukraine and moved to California in 1992 when he was 16. The app they built did one thing and did it carefully: it sent messages between phones over the internet, quickly, cheaply, and with as little fuss as possible. The design problem at its heart: when someone sends you a message, how does your phone find out?

![New Year post — one server, January 2012](./diagrams/sd-ch05-newyear-screenshot.svg)

---

## The Design Problem: Polling vs. Persistent Connections [52:41]

When someone sends you a message, how does your phone find out? Two approaches exist:

1. **Polling** — The phone asks the server every few seconds, *"is there anything for me?"* It works, but it's wasteful. Almost every answer is no, and each question wakes the phone's radio and drains its battery. Worse, a message can sit waiting for up to a whole polling interval before you see it.

2. **Persistent connection** — The phone opens one connection to the server and simply keeps it open. Nothing much travels down it most of the time, but the instant a message arrives for you, the server sends it straight down the line and your phone buzzes.

The persistent connection approach is dramatically more efficient. Almost every phone's connection is silent most of the time, meaning the server can hold millions of them on one machine. But there's a catch: mobile networks and home routers tend to forget about connections that have been quiet too long and quietly drop them. So a phone holding an open line usually sends a tiny heartbeat every few minutes, a little message that says, *still here*.

```mermaid
flowchart LR
    P["phone"] -->|poll every few seconds| S["server"]
    S -->|answer: no| P
    P -.->|battery drain| B["radio wakes"]

    P2["phone"] -->|open one connection & keep open| S2["server"]
    S2 -->|message arrives| P2
    P2 -.->|instant delivery| B2["phone buzzes"]
```

---

## Heartbeat Overhead [54:13]

Let's put a number on the heartbeat load. Say each phone sends a heartbeat every 5 minutes (every 300 seconds). With 2.28 million phones:

$$2,280,000 \div 300 \approx 7,600$$

Each heartbeat is only a few bytes and needs almost no work, but it's a steady pattern like rain on a roof. That's a strange kind of load — minimal computation, but a persistent background traffic that the server must accommodate.

| Parameter | Value | Derivation |
|---|---|---|
| Connected phones | 2,280,000 | New Year screenshot [51:32] |
| Heartbeat interval | 300 s (5 min) | typical keep-alive [54:19] |
| Heartbeats / second | ≈ 7,600 | 2,280,000 / 300 |
| Bytes per heartbeat | a few bytes | ~10–20 B [54:36] |
| Total heartbeat bandwidth | ~60–150 KB/s | negligible |

> *[MM:SS 54:13]*

![Heartbeat envelope — 2,280,000 phones](./diagrams/sd-ch05-heartbeat-envelope.svg)

---

## Erlang Processes and the Telephone Exchange Analogy [55:19]

Erlang's special talent is **processes** — tiny independent workers, far lighter than the threads an ordinary program uses. An Erlang system can run millions of them at once on a single machine. Each one has its own small memory and its own mailbox, and if one fails, it fails alone.

So WhatsApp servers gave every connected phone its own little Erlang process. One phone, one tiny worker, sitting quietly with its mailbox, asleep until something arrives.

Here's the everyday version. Go back in your mind to an old telephone exchange with a vast switchboard of sockets. Now, give every socket its own very small clerk who sleeps in a chair beside it. When a call comes in for that socket, only that clerk wakes up, deals with it, and dozes off again. The other two million clerks don't stir. And clerks this small cost almost nothing to keep.

```mermaid
flowchart TD
    subgraph SERVER["WhatsApp server (single machine)"]
        P1["process for phone 1 own memory + mailbox"]
        P2["process for phone 2 own memory + mailbox"]
        P3["process for phone 3 own memory + mailbox"]
        PN["... process for phone N"]
    end

    Phone1["phone 1"] --> P1
    Phone2["phone 2"] --> P2
    Phone3["phone 3"] --> P3
    PhoneN["phone N"] --> PN

    P1 -.->|failure isolated| P2
    P2 -.->|failure isolated| P3
```

> *[MM:SS 55:19]*

---

## The Envelope: Memory and CPU per Connection [56:25]

The video shows a New Year screenshot with the server's specifications: **24 processor cores and about 96 gigabytes of memory**. Let's do the math.

**Memory envelope — upper limit:** If you divide the whole 96 GB by 2.28 million connections, you get about **45,000 bytes per connection** as an upper limit.

But the screenshot also showed how much memory was actually **in active use**: about 35 GB. Divide that by the connections, and it comes to roughly **16,000 bytes per phone** — 16 kilobytes to keep one person's phone connected and ready, including the operating system's own record of the connection and the little Erlang process. That's about the size of a short email.

And the processors were far from busy. The screenshot showed them **idle about 42% of the time**. More than 2 million people connected, and the machine still had nearly half its thinking time to spare. Getting there wasn't magic, and it wasn't just Erlang.

| Metric | Value | Derivation |
|---|---|---|
| Total memory | 96 GB | screenshot [56:32] |
| Active memory | 35 GB | screenshot [56:48] |
| Connections | 2,277,845 | screenshot [51:32] |
| **Upper limit / connection** | ≈ 45,000 bytes | 96 GB / 2.28M |
| **Active / connection** | ≈ 16,000 bytes (16 KB) | 35 GB / 2.28M |
| CPU idle | ≈ 42% | screenshot [57:18] |

> *[MM:SS 56:25]* The engineers, among them Rick Reed, who'd earlier built high performance messaging systems at Yahoo, spent years measuring and tuning. They adjusted the operating system's limits on open sockets and files. They patched the Erlang runtime itself where it slowed down under extreme load. In the early days, a server handled about 200,000 connections. Then a million, then 2 million. At the peak, a single server held about 2.8 million, and an attempt at 3 million didn't hold — which is a system's way of saying gently, that's enough.

> *[MM:SS 57:33]*

![Envelope: 96 GB total vs 35 GB active](./diagrams/sd-ch05-memory-envelope.svg)

---

## Connection Growth Progression [57:33]

The engineers' journey to 2 million connections was incremental. Each threshold required operating system tuning, Erlang runtime patches, and careful measurement.

![Connection growth on one server — 2.8M peak, 3M fails](./diagrams/sd-ch05-connection-progression.svg)

| Stage | Connections | Notes |
|---|---|---|
| Early days | ~200,000 | first milestone [57:55] |
| Next | ~1,000,000 | blog post celebrated [51:49] |
| New Year 2012 | ~2,277,845 | blog post title: "One million is so 2011" [52:01] |
| Peak achieved | ~2,800,000 | single server held this [58:05] |
| Attempted | 3,000,000 | did not hold [58:08] |

The progression from 200K → 1M → 2M → 2.8M shows the engineering investment required to squeeze out each order of magnitude. The 3M attempt failing is a system's way of saying gently: *that's enough*.

---

## Server-to-Server Message Routing [58:28]

There's also the matter of finding people. If you're connected to one server and your friend is connected to another, your message has to hop from one to the other. So the system keeps a directory of who's connected where.

Your server looks up your friend, finds their server, and passes the message across. This directory is a critical infrastructure piece — without it, messages are confined to the server where the originator is connected.

```mermaid
flowchart LR
    PhoneA["phone A connected to server S1"] --> S1["server S1"]
    PhoneB["phone B connected to server S2"] --> S2["server S2"]
    S1 --> Dir["directory: who's connected where?"]
    S2 --> Dir
    Dir --> S1
    Dir --> S2
    S1 -.->|message hops| S2
```

![Directory of who's connected where](./diagrams/sd-ch05-server-directory.svg)

> *[MM:SS 58:28]*

---

## The Thundering Herd: Failure and Recovery [58:49]

And there's the question every designer of a system like this eventually has to face: what happens when one of these huge servers fails?

> 2 million phones lose their line at the same instant, and 2 million phones immediately try to reconnect. If they all reconnect in the same second, the servers that are still standing get hit with 2 million new connections at once and may topple too.

The usual defense used across the industry is to have the phone wait a small random amount of time before trying again. Spread 2 million reconnections across a minute instead of a second, and each second brings about 33,000 — which a healthy server can absorb. A little patience, chosen at random, keeps one failure from becoming many.

| Scenario | Reconnection Rate | Result |
|---|---|---|
| All at once | 2,000,000 / second | servers topple [59:03] |
| Spread over 1 minute | ≈ 33,000 / second | healthy server absorbs [59:23] |

This is a classic thundering-herd problem, and random backoff is the classic solution. The key insight: **spreading reconnection attempts temporally turns a catastrophic burst into a manageable sustained load**.

> *[MM:SS 58:49]*

![Thundering herd — 2M at once vs 33K/sec spread over a minute](./diagrams/sd-ch05-thundering-herd.svg)

---

## Message Storage: Mnesia Waiting Room [59:54]

There's an important design choice hiding in how WhatsApp stored messages, too.

When you send a message, it goes to the server. If the person you're writing to is connected, the server passes it straight on. If they're not, perhaps their phone is off or out of signal, the server keeps the message in a waiting area until they reconnect. WhatsApp kept much of that waiting area in memory, in **Mnesia** (referred to as *amnesia* in the video), a database built into Erlang itself.

And then, once their phone has accepted the message, the server deletes it. Your chat history lives on your phone, not on WhatsApp's servers. That single choice makes the envelope dramatically kinder.

The server keeps no archive of every message ever sent, only a waiting room, and most messages pass through it in a fraction of a second. So the storage needed doesn't grow year after year with every conversation in the world. It only has to hold whatever's currently in transit.

```mermaid
stateDiagram-v2
    [*] --> Sent: send message
    Sent --> Delivered: recipient connected
    Sent --> WaitingRoom: recipient offline
    WaitingRoom --> Delivered: recipient reconnects, accepts
    Delivered --> Deleted: message removed from waiting room
    Deleted --> [*]
```

![Waiting room — messages held until the phone reconnects](./diagrams/sd-ch05-mnesia-waiting-room.svg)

> *[MM:SS 59:54]*

---

## Photos, Videos, and the Heavy/Light Separation [1:00:38]

Photos and videos took a separate path. A photo was uploaded to an ordinary web server, and the message itself carried only a link and a tiny blurry preview. Heavy things went one way, light things went the other. The chat servers stayed lean.

A photo might be a few megabytes. The message pointing to it might be a few hundred bytes. Keeping those two apart meant the machines holding millions of conversations never had to carry the heavy luggage themselves.

| Payload | Size | Path |
|---|---|---|
| Chat message (text) | few hundred bytes | through chat server (Erlang process) |
| Photo / video | few megabytes | upload to ordinary web server; message carries link + blurry preview |

> *[MM:SS 1:00:38]*

![Heavy vs light — chat vs media](./diagrams/sd-ch05-photo-message-separation.svg)

---

## Scale: $19B Acquisition and Message Volume [1:01:16]

Now the scale this all added up to. In February 2014, Facebook agreed to buy WhatsApp for about **$19 billion**. At the time, WhatsApp had about 450 million people using it each month and roughly 32 engineers. Divide 450 million by 32 and you get about **14 million users for every engineer**.

On New Year's Eve 2013, as midnight rolled around the planet from time zone to time zone, WhatsApp handled a record of about **18 billion messages** in a single day. Divided by 86,400 seconds, that's over **200,000 messages a second** averaged over the whole day and far higher around each midnight.

| Metric | Value | Derivation |
|---|---|---|
| Acquisition price | $19 billion | Feb 2014 [1:01:18] |
| Monthly active users | ~450 million | [1:01:28] |
| Engineers | ~32 | [1:01:31] |
| Users per engineer | ~14 million | 450M / 32 [1:01:40] |
| Messages in one day (NYE 2013) | ~18 billion | [1:01:51] |
| Average messages/second | > 200,000 | 18B / 86,400 [1:01:56] |
| Peak messages/second | far higher | around each midnight [1:02:08] |

![Scale numbers — $19B acquisition and message volume](./diagrams/sd-ch05-scale-numbers.svg)

---

## Two Lessons: Tool Choice and System Simplicity [1:02:09]

There are two lessons from WhatsApp. The first, and the one people usually draw, is about **efficiency** — and it's a fair one. A messaging service is millions of quiet independent conversations. Erlang is millions of quiet independent processes. The match was almost perfect. Choose a tool that fits the shape of the problem.

But there's a second lesson, quieter and just as useful. **Keep the system small enough to understand.** Fewer machines, each doing more, meant fewer things to break and fewer people needed to fix them. When every server can hold 2 million people, you need far fewer servers, and a small team can still know where everything is.

> *[MM:SS 1:02:38]*

> *[MM:SS 1:03:15]* So now we have a phone holding an open line and a server holding millions of them, but we haven't yet followed a single message from one person's thumb to another person's screen. On the way, it collects some small gray ticks. This leads into Chapter 6.

![Two lessons — tool choice and system simplicity](./diagrams/sd-ch05-two-lessons.svg)

---

## Trade-offs Failure Modes and Takeaways

| Decision | Benefit | Cost / Failure Mode | Mitigation |
|---|---|---|---|
| **Persistent connections vs polling** | Instant delivery; zero per-check radio wake-up | Network/router drops idle connections; heartbeat overhead | Send periodic tiny heartbeats; keep connections alive |
| **Erlang processes vs threads** | Millions concurrent on one machine; failure isolation | Steeper learning curve; different programming model | Invest in Erlang training; start with isolated services |
| **Memory per connection envelope** | 16 KB per connection sustains 2.3M on 96 GB | Upper theoretical limit 45 KB if all memory active | Measure active vs total; tune OS limits and GC |
| **Connection growth progression** | Incremental scaling from 200K → 2.8M | Each threshold requires OS/runtime tuning | Plan ahead for socket limits, file descriptors |
| **Random backoff on reconnect** | Spreads thundering herd; 33K/sec manageable | Adds delay to recovery; may prolong outage | Choose backoff range based on traffic patterns; combine with circuit breakers |
| **Waiting room / Mnesia storage** | Storage only for in-transit messages; no year-over-year growth | Memory pressure if messages accumulate | TTL on waiting room entries; delete once phone acks |
| **Photos separate from messages** | Chat servers stay lean; heavy items on dedicated storage | Extra hop for media; need CDN for previews | Use dedicated media servers; cache blurry previews |
| **Directory for cross-server routing** | Messages reach anyone, anywhere | One more lookup; single point if centralized | Distributed directory; gossip protocol; eventual consistency |
| **Random patience for reconnection** | 33K/sec manageable vs 2M/sec catastrophic | Recovery delayed; may need multiple backoff rounds | Exponential backoff with jitter; max retry cap |
| **14M users per engineer scale** | Small team can know where everything is | Coordination overhead grows nonlinearly | Ownership zones; on-call rotations; runbooks |
| **Tool fitting the problem shape** | Near-perfect match between Erlang and messaging | None if tool mismatched; rewrites costly | Evaluate problem shape before tool selection; prototype before commit |

Ten takeaways to carry forward:

1. **Reads outnumbered writes 50 to 1 — and that ratio decided everything** [40:32 in Ch. 4, but the principle carries forward]. The envelope is an input to the design, not just scenery.

2. **Fan-out is the same work, moved in time** — pay at write (push) or at read (pull). In Chapter 5, the choice is: keep connections open (pay at maintain-time) or poll (pay at check-time).

3. **Precomputation buys speed with the currency of the infrequent operation** [45:02 in Ch. 4]. 75 cheap writes beat hundreds of repeated gathers. Persistent connections amortize the cost of maintaining state.

4. **A bounded list makes the problem finite** — the 800 cap turns "unbounded memory" into 1 TB [42:59 in Ch. 4]. In Ch. 5, the envelope (16 KB per connection × 2.3M) turns 96 GB into a sustainable configuration.

5. **Pay for the common case; make the rare case slow** — for dormant users and deep scrollers alike [43:20 in Ch. 4]. Here: pay for the 2.3M active connections; make the disconnected-user path (waiting room) slow but rare.

6. **Averages hide tails** — 75 deliveries per tweet on average concealed a 31-million-follower outlier [44:26 in Ch. 4]. Here: average 16 KB per connection hides the OS/router overhead that drops idle connections.

7. **Bursts break systems, totals do not** — 31 million inserts at once is worse than spread-out lookups [48:42 in Ch. 4]. Here: 2M simultaneous reconnections would topple a server; random backoff spreads to 33K/sec.

8. **Hybridize on the skew** — threshold on follower count, push the many, pull the few [46:45 in Ch. 4]. Here: hybrid of persistent connections for online users + waiting room for offline; photos on separate path.

9. **A timestamp-prefixed ID makes ordering free** — this is Chapter 03's gift to Chapter 04 [47:53 in Ch. 4]. Not directly relevant to Ch. 5's core topic, but the Snowflake ID pattern shows how one good design ripples forward.

10. **There is no universally right push or pull — the ratio and the distribution decide** [49:32 in Ch. 4]. In Chapter 5, the equivalent: there is no universally right connection strategy; it depends on your envelope (memory, CPU, network), your runtime (Erlang vs other VMs), and your users (always-on vs sporadic).

---

## Chapter Navigation

- **Previous:** [04. Push or Pull](#docs_system-design_04-Push-or-Pull)
- **Next:** [06. The Little Grey Ticks](#docs_system-design_06-The-Little-Grey-Ticks)
