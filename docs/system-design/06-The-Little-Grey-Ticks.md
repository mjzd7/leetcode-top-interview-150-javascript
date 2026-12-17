---
title: "06. The Little Grey Ticks"
description: "The journey of one chat message from thumb to screen: message IDs, sequence numbers, delivery and read receipts, idempotency, durable vs fleeting events, end-to-end encryption, group fan-out math, Slack two-stage fan-out, presence at scale, and multi-device sync."
keywords: ["system design", "whatsapp", "ticks", "message delivery", "sequence numbers", "idempotency", "end-to-end encryption", "group fan-out", "presence", "multi-device"]
tags: ["system-design", "messaging", "whatsapp", "reliability", "encryption", "presence"]
sidebar_position: 6
---

# 06. The Little Grey Ticks
## System Design Mastery — Chapter 06 (01:03:15 - 01:15:28)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `01:03:15 - 01:15:28`  
**Core Focus:** What each WhatsApp tick really means — one tick the server has it, two ticks their phone has it, blue ticks their eyes have seen it — and the engineering decisions behind delivery, ordering, idempotency, encryption, group fan-out, presence, and multi-device sync.

---

## Executive Summary & Chapter Map

> *Each tick is a promise kept at a different stage. One tick — the server has it. Two ticks — their phone has it. Blue — their eyes have seen it.*

Chapter 6 follows a single message from your thumb to someone else's screen, tick by tick. WhatsApp added blue read receipts in November 2014, and the change caused a small stir: suddenly everyone could see exactly when their messages had been read. Beneath the social drama is a neat piece of engineering, because each tick is a report from a different stage of a journey, and each stage is a small design decision.

You press send. Before anything leaves your phone, the app gives the message its own unique ID made right there on the device. The message travels up your phone's open line — the one from the last chapter — to a gateway server, whose whole job is holding connections. The gateway passes it inward to the conversation service, which writes the message down safely so it cannot be lost even if a machine fails a moment later, and gives it a sequence number within this conversation. Message 4,210, say. Then it sends an acknowledgment back: got it. That's your first tick.

The service finds the person you're writing to — looks in the directory of who's connected where, finds their gateway, sends the message across. Their phone receives it and sends back its own acknowledgment: received. That acknowledgment travels all the way back to you and the second tick appears. Eventually they open the conversation, their phone sends one more small message back — read — and the ticks turn blue.

Below is a clickable chapter section map with timestamps — every concept, intuition, calculation, trade-off, failure mode, and takeaway from the video, indexed by [MM:SS].

- [One Tick, Two, Then Blue](#one-tick-two-then-blue) — [01:03:17]
- [The Requirements](#the-requirements) — [01:04:18]
- [Press Send](#press-send) — [01:04:44]
- [Why a Sequence Number?](#why-a-sequence-number) — [01:05:37]
- [Finding the Other Person](#finding-the-other-person) — [01:06:13]
- [They Open It](#they-open-it) — [01:07:02]
- [Something Goes Wrong](#something-goes-wrong) — [01:07:33]
- [The ID from the Start: Idempotency](#the-id-from-the-start-idempotency) — [01:08:01]
- [Two Piles: Durable vs Fleeting](#two-piles-durable-vs-fleeting) — [01:08:59]
- [One More Twist: End-to-End Encryption](#one-more-twist-end-to-end-encryption) — [01:09:25]
- [The Envelope for a Group](#the-envelope-for-a-group) — [01:10:02]
- [For Much Bigger Rooms: Slack Two-Stage Fan-Out](#for-much-bigger-rooms-slack-two-stage-fan-out) — [01:11:21]
- [Presence: The Little Green Dot](#presence-the-little-green-dot) — [01:13:15]
- [Many Devices: Sequence Numbers as Bookmarks](#many-devices-sequence-numbers-as-bookmarks) — [01:14:12]
- [Trade-offs, Failure Modes, and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## One Tick, Two, Then Blue [01:03:17]

You've probably watched them without thinking. You send a message and a single small tick appears beside it. A moment later, a second tick joins the first. And then, sometimes after a few seconds, sometimes after an anxious hour, both ticks turn blue. WhatsApp added the blue ones in November 2014 and the change caused a small stir. Suddenly, everyone could see exactly when their messages had been read.

But beneath the social drama is a neat piece of engineering because each of those ticks is a report from a different stage of a journey and each stage is a small design decision. So let's follow one message slowly from your thumb to someone else's screen.

![One tick, two, then blue — the message journey](./diagrams/sd-ch06-message-journey.svg)

---

## The Requirements [01:04:18]

Messages must arrive, never silently lost. They must arrive in the order they were sent. They should arrive fast, ideally in well under a second. They have to work when the other person's phone is switched off. They have to work in groups. And these days, the same conversation has to appear on your phone, your laptop, and your tablet, all agreeing with each other.

That's a demanding list, and it shapes every decision that follows.

![The requirements — what chat must do](./diagrams/sd-ch06-requirements.svg)

| Requirement | Why it matters |
|---|---|
| Never silently lost | A dropped message breaks trust |
| In order sent | A reply must not appear above its question |
| Fast — well under a second | Chat feels real-time |
| Works when recipient phone is off | Messages wait on the server |
| Works in groups | One message, many recipients |
| Phone, laptop, tablet agreeing | Multi-device sync via sequence numbers |

---

## Press Send [01:04:44]

It starts when you press send. Before anything leaves your phone, the app gives the message its own unique ID made right there on the device. This matters later. From there, the message travels up your phone's open line — the one from the last chapter — to a gateway server, a machine whose whole job is holding connections.

The gateway passes it inward to the service that looks after your conversation. That service does two important things. It writes the message down somewhere safe so it can't be lost even if a machine fails a moment later. And it gives the message a sequence number within this conversation — message 4,210, say. Then it sends a little acknowledgment back to your phone. Got it. That's your first tick. One tick means the server has your message safely.

```mermaid
flowchart LR
    Phone["your phone"] -->|message id + text| Gateway["gateway server"]
    Gateway -->|pass inward| Service["conversation service"]
    Service -->|write safely · sequence 4,210| Store[(message stored)]
    Service -.->|ack: got it| Phone
    Phone -.->|tick 1 appears| Tick1["1 tick: server has it"]
```

![Press send — message ID, gateway, sequence number, first tick](./diagrams/sd-ch06-press-send.svg)

---

## Why a Sequence Number? [01:05:37]

The reason for a sequence number and for the server choosing it is that phones can't be trusted to agree on the time. One phone's clock might be 2 minutes fast, another's a minute slow. If messages were ordered by each phone's own clock, a reply could appear above the question it was answering. So, the server, sitting in the middle, decides the order and everyone agrees to use its numbering.

![Why a sequence number — clock drift and server-assigned ordering](./diagrams/sd-ch06-sequence-number.svg)

**The clock-drift problem:**

| Phone | Clock error | Sends | Reads |
|---|---|---|---|
| Phone A | 2 minutes fast | The question | 21:02 |
| Phone B | 1 minute slow | The reply | 21:00 |

If each phone stamped its own send time, Phone B's reply (21:00) would sort before Phone A's question (21:02), and the reply would appear above the question. The server's sequence number removes this ambiguity entirely.

---

## Finding the Other Person [01:06:13]

Next, the service needs to find the person you're writing to. It looks in the directory of who's connected where, finds their gateway server, and sends the message across. That gateway pushes it down their open line and their phone receives it. Their phone sends back its own acknowledgment. Received. That acknowledgment travels all the way back to you and the second tick appears. Two ticks means it has reached their phone.

And if their phone is switched off for a week, on a trip somewhere without signal, the message simply waits on the server in its numbered place, along with everything else sent to them. When the phone wakes up and reconnects, it collects the whole backlog in order, and on the sender's screens, a little rush of second ticks appears at once.

```mermaid
flowchart LR
    Service["conversation service"] -->|look up| Directory["directory: who's connected where?"]
    Directory -->|find their gateway| TheirGW["their gateway server"]
    TheirGW -->|push down open line| TheirPhone["their phone"]
    TheirPhone -->|ack: received| TheirGW
    TheirGW -->|ack travels back| Service
    Service -.->|tick 2 appears| Tick2["2 ticks: their phone has it"]
```

![Finding the other person — directory lookup and second tick](./diagrams/sd-ch06-finding-other-person.svg)

---

## They Open It [01:07:02]

Eventually, they open the conversation. Their phone sends one more small message back. Read. And the ticks turn blue.

Notice something about those ticks. Each one is itself a message, traveling the whole system in the opposite direction. A single message you send causes at least two more to come back — an acknowledgment that the server has it, an acknowledgment that their phone has it, and a read receipt when they open it.

---

## Something Goes Wrong [01:07:33]

Now, suppose something goes wrong in the middle. Say the acknowledgment from the recipient's phone gets lost on the way. The server doesn't know whether the message arrived, so it sends it again. Now, the recipient's phone might have two copies.

```mermaid
flowchart LR
    TheirPhone["their phone"] -->|ack sent| Network["ack lost on the way"]
    Network -->|server resends| Resend["message 4,210 sent again"]
    Resend --> TheirPhone
    TheirPhone -->|id 4,210 already seen| Dedup["duplicate thrown away"]
    Dedup -.->|idempotent| OK["at least once + dedupe"]
```

![Something goes wrong — lost ACK, resend, duplicate](./diagrams/sd-ch06-lost-ack.svg)

| Scenario | What happens | Result |
|---|---|---|
| ACK arrives | Server knows message delivered | Second tick appears |
| ACK lost | Server resends the message | Recipient may get two copies |
| Duplicate arrives | Recipient's phone checks the ID | Duplicate is thrown away |

---

## The ID from the Start: Idempotency [01:08:01]

This is where the ID your phone gave the message at the very start earns its place. The recipient's phone sees that it already has a message with that ID and quietly throws the duplicate away. The backend lecture called this idea **idempotency**: doing something twice with the same result as doing it once.

Chat systems rely on it constantly because the safe way to never lose a message is to resend whenever in doubt. And the safe way to resend is to make duplicates harmless. There's a phrase for this combination: **at least once delivery with deduplication**. It's what most chat systems actually do underneath the reassuring ticks.

![The ID from the start — idempotency makes duplicates harmless](./diagrams/sd-ch06-idempotency.svg)

**Idempotency in pseudocode:**

```javascript
function onMessageReceived(message) {
  if (seenMessageIds.has(message.id)) {
    return; // duplicate — throw away
  }
  seenMessageIds.add(message.id);
  deliverToConversation(message);
  sendAcknowledgment(message.id);
}
```

---

## Two Piles: Durable vs Fleeting [01:08:59]

Not everything in a chat deserves that much care, though. When the other person starts typing, you see a little note saying so. That note is also a message, but nobody writes it down. Nobody numbers it, and nobody resends it if it's lost. If it goes missing, the worst outcome is that you don't know someone was typing for a few seconds.

Good chat designs sort every event into one of two piles. **Durable things**, like messages, which must never be lost. **Fleeting things**, like typing notes and green dots, which can be dropped without regret. The fleeting pile is often far larger, and treating it lightly saves a great deal of work.

![Two piles — durable vs fleeting events](./diagrams/sd-ch06-durable-vs-fleeting.svg)

| Pile | Examples | Handling | Cost if lost |
|---|---|---|---|
| Durable | Messages | Numbered, acknowledged, retried, deduplicated | Broken trust, lost data |
| Fleeting | Typing notes, green dots | Fire-and-forget, no retry | Minor UI gap |

---

## One More Twist: End-to-End Encryption [01:09:25]

There's one more twist in WhatsApp's case. Since 2016, its messages have been end-to-end encrypted using the Signal protocol that the cryptography lecture described. The server carries each message as a locked box it can't open. That's wonderful for privacy, and it shapes the design. The server can route, store, number, and deliver a message, but it can never read it.

So anything clever like searching your history has to happen on your own phone.

![End-to-end encryption — the server carries a locked box](./diagrams/sd-ch06-e2e-encryption.svg)

**What the server can and cannot do with E2EE:**

| Server can do | Server cannot do |
|---|---|
| Route the message | Read the message content |
| Store the locked box | Search message history |
| Assign sequence numbers | Generate read receipts on your behalf |
| Deliver to the recipient | Decrypt for law enforcement |

---

## The Envelope for a Group [01:10:02]

Now, let's do the envelope for a group. Say you're in a family group of 256 people, which was WhatsApp's maximum group size for years before it was raised to 512 in 2022 and later to over a thousand. You post one photo of a cake. The server has to deliver that message to the 255 other members. Each of them sends back a delivery receipt, and each one who opens it sends back a read receipt. That's 255 deliveries plus up to 255 delivery receipts plus up to 255 read receipts.

**765** little messages from one cake.

![The envelope for a group — 256 people, 765 messages](./diagrams/sd-ch06-group-envelope.svg)

| Component | Count |
|---|---|
| Message deliveries | 255 |
| Delivery receipts (max) | 255 |
| Read receipts (max) | 255 |
| **Total messages from one post** | **765** |

That's why group size limits exist and why they grow slowly. Every member you add makes every message in the group a little more expensive.

For much bigger rooms, the design changes shape. Slack, the workplace chat service, has channels with thousands or even tens of thousands of members.

---

## For Much Bigger Rooms: Slack Two-Stage Fan-Out [01:11:21]

In April 2023, a Slack engineer named Samira Thangudu wrote up how its real-time messaging worked, and it's a tidy example of fanning out in two stages. Slack has gateway servers spread across regions of the world which hold everyone's open connections. And it has channel servers which each look after a set of channels. Which channel server owns which channel is decided by consistent hashing, the trick the database lecture explained, so that adding or removing a channel server moves only a small share of channels.

At peak, she wrote, each channel server was looking after about 16 million channels. When you post in a channel, your message goes to the one channel server that owns that channel. That server doesn't send it to every member individually. Instead, it sends one copy to each gateway server that has any members of that channel connected. Each gateway server then hands it out to its own local members.

Let's put numbers on that. Say a channel has 10,000 members and they happen to be connected through 20 different gateway servers. The channel server sends 20 copies, not 10,000. Each gateway then sends, on average, 500 copies to the people connected to it. The work is spread out and the long distance part of the journey happens only 20 times. Slack described messages reaching people across the world in about half a second.

It's like a head office that sends one parcel to each regional depot rather than posting 10,000 envelopes itself. Each depot knows its own streets. And a gateway server with no members of that channel connected receives nothing at all, which is most gateways most of the time.

```mermaid
flowchart TD
    Post["your post"] -->|goes to| ChannelServer["channel server that owns the channel"]
    ChannelServer -->|1 copy each| GW1["gateway 1"]
    ChannelServer -->|1 copy each| GW2["gateway 2"]
    ChannelServer -->|1 copy each| GW3["gateway 3"]
    ChannelServer -.->|20 gateways total| GWn["gateway 20"]
    GW1 -->|~500 copies| M1["local members"]
    GW2 -->|~500 copies| M2["local members"]
    GW3 -->|~500 copies| M3["local members"]
```

![Slack two-stage fan-out — channel server to gateways to members](./diagrams/sd-ch06-slack-fanout.svg)

| Stage | Copies sent | Recipients per copy |
|---|---|---|
| Channel server → gateways | 20 | 1 per gateway |
| Gateway → members | 20 × 500 ≈ 10,000 | ~500 per gateway |
| Total | ~10,020 | — |
| Naive one-by-one | 10,000 | 1 each |

The two-stage fan-out turns O(n) long-haul deliveries into O(g) where g is the number of gateways with members — a huge saving when n is large and g is small.

---

## Presence: The Little Green Dot [01:13:15]

There's one more piece of chat that's quietly expensive, and it's the little green dot that says someone's online — presence.

Presence is chattier than messages. People come and go all day. Their phones lock and unlock. Their laptops sleep. Say a company has 10,000 people and each person's status changes about four times an hour. That's 40,000 changes an hour. If every change had to be shown to all 10,000 colleagues, that would be 400 million updates an hour, which is over 100,000 updates a second just for green dots.

So systems like this cheat kindly. They send you presence updates only for the people you can actually see on your screen right now, perhaps a few dozen. The dots for everyone else can be checked when you look.

![Presence — 10K people, 4 changes/hour, 100K updates/sec](./diagrams/sd-ch06-presence.svg)

**Presence fan-out math:**

$$10{,}000 \text{ people} \times 4 \text{ changes/hour} = 40{,}000 \text{ changes/hour}$$

$$40{,}000 \times 10{,}000 = 400{,}000{,}000 \text{ updates/hour if shown to everyone}$$

$$400{,}000{,}000 \div 3{,}600 \approx 111{,}111 \text{ updates/second just for green dots}$$

The cheat: only push presence for the few dozen people visible on screen. Everyone else's dot is checked lazily when you look.

---

## Many Devices: Sequence Numbers as Bookmarks [01:14:12]

And finally, the many devices problem. Your phone, laptop, and tablet each keep their own copy of the conversation. The server's sequence numbers make this gentle. When your laptop wakes up, it simply says, the last message I have in this conversation is number 4,210. The server replies with everything after that. No confusion, no duplicates, just a bookmark and the pages that follow it.

![Many devices — sequence numbers as sync bookmarks](./diagrams/sd-ch06-many-devices.svg)

**Multi-device sync flow:**

1. Laptop wakes up and reconnects
2. Laptop sends: last message I have is 4,210
3. Server replies: everything after 4,210 (4,211, 4,212, 4,213, …)
4. All three devices now agree on the conversation

---

## Trade-offs, Failure Modes, and Takeaways

| Decision | Benefit | Cost / Failure Mode | Mitigation |
|---|---|---|---|
| **Device-assigned message ID** | Enables deduplication across resends | Extra bytes per message; ID collision risk | Use sufficiently random IDs (UUIDs) |
| **Server-assigned sequence numbers** | Total order across all devices | Single server decides order; bottleneck if overloaded | Partition by conversation; shard sequence numbers |
| **At-least-once delivery** | Never silently lose a message | Duplicates possible; receiver must dedupe | Idempotent message handling via ID check |
| **Read receipts (blue ticks)** | Sender knows message was read | Privacy pressure; social expectations | Optional disable; read receipt settings |
| **Durable vs fleeting split** | Fleeting events are cheap to drop | Fleeting events can be lost without notice | Acceptable for typing/presence; not for messages |
| **End-to-end encryption** | Server cannot read messages | Search must happen on device; key management | Client-side search; Signal protocol key exchange |
| **Group fan-out (256 members)** | Simple, reliable delivery | 765 messages per post; group size limits | Caps on group size; two-stage fan-out for huge rooms |
| **Slack two-stage fan-out** | O(g) long-haul instead of O(n) | Extra hop via gateway; gateway state | Consistent hashing for channel → gateway mapping |
| **Lazy presence updates** | Avoids 100K+/sec presence storm | Stale dots for people not on screen | Check on demand when user looks |
| **Sequence number bookmark** | Multi-device sync without duplicates | Client must track last-seen ID | Persist last-seen ID locally on each device |

**Ten takeaways to carry forward:**

1. **Each tick is a promise at a different stage.** One tick — the server has it. Two — their phone has it. Blue — their eyes have seen it. [01:14:50]

2. **Every ack is itself a message traveling back.** One outgoing message generates at least two incoming acknowledgments. [01:07:19]

3. **Phones can't agree on time, so the server assigns order.** Sequence numbers prevent replies from appearing above questions. [01:05:57]

4. **At-least-once delivery needs deduplication.** Resend whenever in doubt, but make duplicates harmless via message IDs. [01:08:11]

5. **Idempotency = doing something twice with the same result as once.** The backbone of reliable message delivery. [01:08:06]

6. **Sort events into durable and fleeting piles.** Messages must never be lost; typing notes and green dots can be dropped. [01:08:59]

7. **End-to-end encryption means the server carries a locked box.** It can route, store, number, and deliver — but never read. Search happens on your phone. [01:09:36]

8. **Group fan-out is quadratic in naive form.** One post to 256 members generates up to 765 messages. That's why group size limits grow slowly. [01:10:44]

9. **Two-stage fan-out turns O(n) into O(g).** Slack sends 20 gateway copies instead of 10,000 individual deliveries. [01:12:31]

10. **Presence is chattier than messages.** 10,000 people changing status 4 times an hour would be 100K updates/second if broadcast to all — so systems push presence only for people visible on screen. [01:13:43]

---

## Chapter Navigation

- **Previous:** [05. Two Million on One Machine](#docs_system-design_05-Two-Million-on-One-Machine)
- **Next:** [07. A Tap on the Shoulder](#docs_system-design_07-A-Tap-on-the-Shoulder)
