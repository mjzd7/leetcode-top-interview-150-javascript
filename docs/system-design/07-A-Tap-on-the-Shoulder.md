---
title: "07. A Tap on the Shoulder"
description: "Push notifications — the shared front desk that holds one line open to your phone, device tokens, message size limits, quiet checks, quiet hours, priority lanes, staggering the send, dead-token housekeeping, and the two systems that make a buzz possible."
keywords: ["system design", "push notifications", "device tokens", "Firebase Cloud Messaging", "Apple Push Notification service", "quiet checks", "priority queue", "dead tokens", "staggering"]
tags: ["system-design", "push-notifications", "mobile", "reliability", "rate-limiting", "queueing"]
sidebar_position: 7
---

# 07. A Tap on the Shoulder
## System Design Mastery — Chapter 07 (01:15:28 - 01:27:37)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `01:15:28 - 01:27:37`  
**Core Focus:** Push notifications — how a dark, sleeping phone lights up within a second or two when a message arrives, through a single shared connection owned by the operating system, and how a thoughtful sender decides whether you really want to be woken at all.

---

## Executive Summary & Chapter Map

> *Your phone is dark and still. Most of its apps aren't running at all. And yet, if a message arrives tonight, that phone will light up and buzz within a second or two. No app was awake to receive it. So who answered the door?*

Chapter 7 tells the story of push notifications. It begins in June 2008 at Apple's developer conference, where Scott Forstall presented a push notification service so that no app had to keep its own background connection — which would have drained batteries in an afternoon. Instead, the phone keeps one single connection to Apple (or Google), and every app's server routes through it. The service was promised for September 2008 and finally arrived a year later, with iPhone OS 3 in June 2009; Google followed a similar path for Android (Cloud to Device Messaging 2010, Google Cloud Messaging 2012, Firebase Cloud Messaging 2016). The names changed, but the shape stayed the same: one connection per phone, owned by the operating system, shared by every app.

Behind that shared front desk sits the company's own notification service, which runs a series of quiet checks before anything buzzes — preferences, duplicate IDs, daily caps, quiet hours, channel choice — then routes through Apple or Google. The notes stay small (4 KB, or about 200 GB across 50 million phones for a single alert), the front desk holds messages when the phone is off, urgent messages get their own fast lane, and the service cleans up dead tokens so it doesn't send into the void.

Below is a clickable chapter section map with timestamps — every concept, intuition, calculation, trade-off, failure mode, and takeaway from the video, indexed by [MM:SS].

- [The Front Desk: One Connection Per Phone](#the-front-desk-one-connection-per-phone) — [01:15:30]
- [How the Pieces Fit — Device Tokens](#how-the-pieces-fit-device-tokens) — [01:18:57]
- [Keep the Notes Small — Message Size Limits](#keep-the-notes-small-message-size-limits) — [01:19:34]
- [When the Phone Is Off — Holding Messages](#when-the-phone-is-off-holding-messages) — [01:20:26]
- [Behind the Front Desk — The Series of Quiet Checks](#behind-the-front-desk-the-series-of-quiet-checks) — [01:21:03]
- [Saying No — Filters, Caps, and Quiet Hours](#saying-no-filters-caps-and-quiet-hours) — [01:23:00]
- [Breaking News at Scale — The News App Example](#breaking-news-at-scale-the-news-app-example) — [01:23:35]
- [Notifications Cause Traffic — Stagger the Send](#notifications-cause-traffic-stagger-the-send) — [01:24:54]
- [Priority Lanes — Urgent vs Promotional](#priority-lanes-urgent-vs-promotional) — [01:25:53]
- [Housekeeping — Removing Dead Tokens](#housekeeping-removing-dead-tokens) — [01:26:35]
- [Two Systems Working Together](#two-systems-working-together) — [01:27:07]
- [Trade-offs, Failure Modes, and Takeaways](#trade-offs-failure-modes-and-takeaways)
- [Chapter Navigation](#chapter-navigation)

---

## The Front Desk: One Connection Per Phone [01:15:30]

![Chapter opening scene — phone lighting up on a dark nightstand](./diagrams/sd-ch07-opening-scene.svg)

Your phone is probably resting somewhere near you right now, dark and still. Most of its apps aren't running at all — the operating system has frozen them in place to save the battery for tomorrow. And yet, if a message arrives for you tonight, that phone will light up and buzz within a second or two, showing you the name of the sender and the first few words.

No app was awake to receive it. So, who answered the door?

The story begins in June 2008 at Apple's developer conference in San Francisco. The iPhone was a year old, and outside developers had only just been allowed to write apps for it. But those apps had a limitation: when you left an app, it stopped. It couldn't sit quietly in the background listening for news.

Apple's answer, presented on stage that June by Scott Forstall, who ran iPhone software, was a push notification service. Rather than letting every app keep its own connection in the background — which would have drained batteries in an afternoon — the phone itself would keep one single connection to Apple. Any app's server that wanted to reach you would send its message to Apple, and Apple would pass it down that one shared line. The service was promised for September 2008.

September came and went. It finally arrived a year after it was announced, with iPhone OS 3 in June 2009. Getting it right had taken longer than anyone hoped, which tells you something about how hard this quiet little service really is. Google followed a similar path for Android: a first version called Cloud to Device Messaging appeared in 2010; its successor, Google Cloud Messaging, came in 2012; and in 2016, that became Firebase Cloud Messaging. The names changed, but the shape stayed the same. One connection per phone, owned by the operating system, shared by every app.

![Google's path — C2DM → GCM → FCM](./diagrams/sd-ch07-google-path.svg)

Here's an everyday version. Consider a large apartment building with a front desk. Couriers don't wander the corridors knocking on every door. They leave everything at the desk. The desk knows every resident and rings up each flat when something arrives. Residents can sleep or go out or keep their doors shut. The desk is always awake. And because there's only one desk, the phone's radio wakes for a delivery only when something has actually arrived, rather than every time some app gets curious.

Apple's and Google's services are the front desk. Your phone keeps its one line open to the desk, and every company that wants to reach you — every chat app, bank, airline, and news site — has to go through it.

![The front desk analogy — one desk shared by every app](./diagrams/sd-ch07-front-desk.svg)

**The core idea, in one sentence:** instead of N apps each maintaining N background connections (which kills battery), the OS maintains exactly one connection to the push service, and every app multiplexes through it.

![The push notification service — many connections vs one connection](./diagrams/sd-ch07-push-service.svg)

**Why this matters:** background connections are expensive. A radio that stays awake to listen drains the battery. By centralizing on a single OS-owned connection, the radio only wakes when the push service actually has something to deliver. This is the same principle behind the connection-progression work in Chapter 5 — one shared, long-lived line beats many short-lived ones.

---

## How the Pieces Fit — Device Tokens [01:18:57]

So let's look at how the pieces fit, starting from the phone. When you install an app and agree to notifications:

1. Your phone asks the operating system service for a **device token** — a long string that means, roughly, *this app on this particular phone*.
2. The app sends that token to its own company's servers, which file it away next to your account.
3. Later, when that company wants to reach you, its servers send a small package to Apple or Google containing the token and the message.
4. Apple or Google looks up which phone the token belongs to and sends it down that phone's open line.

![How the pieces fit — device token flow](./diagrams/sd-ch07-device-token-flow.svg)

```mermaid
flowchart LR
    Phone["your phone"] -->|1. install app, agree| OS["OS push service"]
    OS -->|2. issue device token| Phone
    Phone -->|3. send token| AppServer["the app's company server"]
    AppServer -->|4. file token next to account| Store[(account + token store)]
    AppServer -->|5. token + message| Push["Apple / Google push service"]
    Push -->|6. look up token| Lookup["which phone?"]
    Lookup -->|7. send down open line| Phone
    Phone -.->|8. light up + buzz| Buzz["the user sees it"]
```

**Key insight:** the device token is the routing key. It binds a specific app installation on a specific phone to an account on the company's server. Without it, Apple and Google wouldn't know which phone to deliver to. The token is long and opaque by design — it's an address, not a secret.

The device token is also what makes the rest of the chapter possible: it's the handle the push service uses to find the phone, the key the company uses to file messages next to your account, and the identifier the push service returns to the sender when a token goes stale (see Housekeeping, below).

---

## Keep the Notes Small — Message Size Limits [01:19:34]

small really does mean small. In the early years, the whole of an Apple notification — the words you'd see plus any little instructions for the app — had to fit in **256 bytes**. That's about the length of a short paragraph. The limit was later raised to 2 kilobytes and then to 4, but the spirit stayed: the front desk passes on notes, not parcels.

Even notes add up though. Consider the math:

$$4\text{ KB} \times 50{,}000{,}000\text{ phones} = 200{,}000{,}000\text{ KB} \approx 200\text{ GB}$$

So a single 4 KB alert sent to 50 million phones is about **200 GB** of traffic for one alert. That's why the notes stay short, and why the real content waits inside the app to be fetched by the people who actually tap.

![Even notes add up — message size math](./diagrams/sd-ch07-message-size.svg)

| Era | Limit | Rough size |
|-----|-------|------------|
| Early Apple push | 256 bytes | ~one short paragraph |
| Later | 2 KB | a few sentences |
| Then | 4 KB | words + app instructions |

**Design implication:** a push notification is not the message itself. It's a pointer — a small, cheap instruction that says "there's something for you." The payload (the article, the photo, the chat message) lives on the company's own servers and is fetched lazily by the app once the user taps. This keeps the push path cheap and lets the expensive content delivery happen over the app's normal, optimized channels.

---

## When the Phone Is Off — Holding Messages [01:20:26]

If your phone is off or out of signal, the front desk holds on to the message for a while — but it isn't a full mailbox. Apple's service, for example, has generally kept only the **most recent notification per app** for an offline device. If three news alerts arrive while your phone is off, you may only see the last one when it wakes.

![When the phone is off — front desk holds the message](./diagrams/sd-ch07-offline.svg)

A notification is more a **tap on the shoulder** than a letter. The real content lives in the app, which fetches it when you open it. This shapes expectations: push is best-eelivered, timely, and lightweight; it is not guaranteed durable storage. If you need guaranteed delivery (a message that must never be lost), that's the chat system from Chapter 6 — sequence numbers, acknowledgments, retries, and deduplication. Push is the lightweight counterpart: cheap, fast, best-effort.

---

## Behind the Front Desk — The Series of Quiet Checks [01:21:03]

Now, that's the shared front desk. But behind it, every large company also builds its own notification system to decide what to send, to whom, and when. That's the part that's usually meant when engineers talk about *designing a notification service*, and it's full of small, thoughtful decisions.

Something happens. A friend comments on your photo. A parcel is out for delivery. A news story breaks. Some part of the company's system raises an event. This person might want to know about this thing. The notification service works through a series of quiet checks:

![A series of quiet checks — every event is screened before sending](./diagrams/sd-ch07-quiet-checks.svg)

```mermaid
flowchart TD
    Event["something happens"] -->|event raised| Service["the company's notification service"]
    Service --> C1["do they want this kind of notification?"]
    C1 -->|preferences checked every time| C2["have they already been told?"]
    C2 -->|each event's ID remembered, no double buzz| C3["have they been told too much today?"]
    C3 -->|cap per person per day| C4["is it the middle of the night where they live?"]
    C4 -->|quiet hours, own time zone| C5["which way should it go?"]
    C5 -->|phone, email, text, or all three| Send["only then: message goes to Apple / Google's front desk"]
    Send --> Buzz["the phone buzzes"]
```

1. **Whether this person wants this kind of notification at all.** Everyone's preferences are stored and checked every time.
2. **Whether they've already been told.** If the same event is raised twice — perhaps because something was retried — the service must not buzz the phone twice. So each event carries its own ID, and the service remembers which IDs it has already sent. That's the same duplicate-proofing we met with the chat ticks in Chapter 6.
3. **Whether they've been told too much today.** Most services cap how many notifications any one person gets, because a phone that buzzes constantly gets its notifications switched off, and then the company can't reach that person at all.
4. **Whether it's the middle of the night where they live.** Quiet hours are kept in the person's own time zone.
5. **Which way it should go.** A phone notification, an email, a text message, or all three. Each channel has its own queue and its own workers that talk to the outside services.

Only after all that does the message go out to Apple or Google's front desk.

It's worth noticing how much of the work is saying no. A large social app raises a vast number of these events every day — a like here, a comment there, a friend nearby. Most of them never become a buzz at all. The filters, the caps, and the quiet hours throw away far more than they send, and that restraint is a feature carefully designed.

---

## Saying No — Filters, Caps, and Quiet Hours [01:23:00]

This restraint deserves emphasis because it is the central economic fact of notification design. The work of a notification service is largely *suppression*: deciding not to send.

- **Preferences** let users opt out of entire categories (marketing, breaking news, likes, comments).
- **Deduplication** (event IDs) prevents the same buzz from firing twice on retry.
- **Daily caps** prevent notification fatigue — if you buzz someone constantly, they turn notifications off entirely, and you lose the channel forever.
- **Quiet hours** respect the user's local time zone, so a 3 AM alert in New York doesn't wake someone in London.
- **Channel choice** lets the service pick the cheapest appropriate channel — an email can wait, a text costs money, a push notification is essentially free.

All of this is "saying no," and it's what makes the system sustainable at scale.

---

## Breaking News at Scale — The News App Example [01:23:35]

Say a news app has 50 million people subscribed to breaking-news alerts, and a big story breaks. The company wants everyone to know quickly.

If its senders can push 100,000 notifications a second, then:

$$50{,}000{,}000 \div 100{,}000 = 500\text{ seconds} \approx 8\text{ minutes}$$

The first person hears about the story 8 minutes before the last person. If the company wants everyone told within 1 minute, it needs to send about:

$$50{,}000{,}000 \div 60 \approx 833{,}000\text{ per second}$$

— more than eight times as fast.

![Breaking news at scale — 50 million subscribers, 8 minutes vs 1 minute](./diagrams/sd-ch07-scale-math.svg)

**The lesson:** fan-out speed is bounded by send throughput. To reach 50 million people in a minute rather than eight minutes, you need roughly 8× the sending capacity. There's no free lunch — the pipes must be wide enough, or the news arrives late.

---

## Notifications Cause Traffic — Stagger the Send [01:24:54]

But here's the twist, and it catches teams out again and again: notifications cause traffic.

When 50 million phones buzz, a good number of their owners tap straight through and open the app, all wanting the same article at the same moment. Say 5% of them open the app within the first minute. That's two and a half million people in 60 seconds:

$$2{,}500{,}000 \div 60 \approx 42{,}000\text{ requests per second}$$

all arriving at once, all caused by the company's own alert.

The notification system can accidentally knock over the rest of the company, so careful teams **stagger the send**. They release the notifications in waves, perhaps over a few minutes, and they make sure the article is already sitting in caches close to readers before the first wave goes out.

![Stagger the send — waves over a few minutes, article pre-cached](./diagrams/sd-ch07-scale-math.svg)

The alert goes out at the speed the rest of the system can bear. This is the classic push-vs-pull tension from Chapter 4, applied inside a single company: pushing a notification is cheap, but the pull it triggers (everyone opening the app at once) is expensive. You throttle the push to protect the pull.

---

## Priority Lanes — Urgent vs Promotional [01:25:53]

There's one more design decision worth hearing, because it's about kindness to users. Not all notifications are equal. A one-time login code — the six digits you're waiting for so you can get into your bank — needs to arrive in seconds. A promotional message about a sale can arrive whenever. If they share one queue, the sale can get in the way of the code.

Say a marketing campaign has just put 20 million messages into the queue, and the senders manage a hundred thousand a second. A login code that joins the back of that line would wait:

$$20{,}000{,}000 \div 100{,}000 = 200\text{ seconds}$$

— more than three minutes, while you stand at a checkout staring at your phone.

The fix is simple, and it's everywhere once you know to look: **separate lanes**. A small fast queue for urgent messages, always served first. A big slow queue for everything that can wait. The priority lane is like the express checkout at a supermarket, and it makes the whole system feel more trustworthy than any amount of raw speed.

![Separate lanes — fast queue for urgent, slow queue for promotional](./diagrams/sd-ch07-priority-lanes.svg)

| Lane | Contents | Served | Target latency |
|------|----------|--------|----------------|
| Fast (priority) | Login codes, 2FA, urgent alerts | Always first | Seconds |
| Slow (bulk) | Promotions, marketing, news digests | After fast queue | Minutes to hours |

This is priority queueing applied to notifications: latency-sensitive traffic gets a dedicated, lightly-loaded path, while best-effort traffic waits. It's the same idea as giving read traffic a fast path and write traffic a slow path — isolate the classes that have different service-level needs.

---

## Housekeeping — Removing Dead Tokens [01:26:35]

Finally, there's the gentle housekeeping. Phones get replaced. Apps get deleted. When that happens, the device tokens go stale, and Apple and Google tell the sender so.

A well-run notification service listens for those replies and removes dead tokens so it doesn't keep sending into the void. Over years, an untended token list can fill up with millions of phones that no longer exist.

![Housekeeping — dead token cleanup](./diagrams/sd-ch07-dead-token.svg)

```mermaid
flowchart LR
    Sender["sender's token list"] -->|send| Push["Apple / Google push service"]
    Push -->|token is stale| Reply["reply: this token is stale"]
    Reply --> Remove["remove dead token"]
    Remove -.->|clean list| Sender
    Phones["phones replaced, apps deleted"] -->|tokens go stale| Push
```

**Why this matters:** sending to a dead token wastes battery (the push service still attempts delivery), wastes bandwidth, and pollutes metrics. A list that never shrinks grows unboundedly — millions of phones that no longer exist — and every broadcast becomes more expensive than it needs to be. Housekeeping keeps the denominator honest.

---

## Two Systems Working Together [01:27:07]

So that small buzz on your bedside table rests on two systems working together:

1. **A shared front desk** that holds one line open to your phone — Apple's or Google's push service, owned by the OS, shared by every app.
2. **A thoughtful sender** that decides whether you'd really want to be woken at all — running quiet checks, honoring caps and quiet hours, using priority lanes, staggering the send, and cleaning up dead tokens.

![Two systems working together — front desk + thoughtful sender](./diagrams/sd-ch07-two-systems.svg)

Often, of course, what the buzz announces is something to watch — a new video from someone you follow. And the moment you start watching, a number somewhere goes up by one. Counting things turns out to be much harder than it sounds — and that's the next chapter.

---

## Trade-offs, Failure Modes, and Takeaways

| Decision | Benefit | Cost / Failure Mode | Mitigation |
|----------|---------|---------------------|------------|
| **Single OS-owned connection** | Saves battery; one radio wake instead of N | Central point of failure; OS controls delivery | Rely on Apple/Google SLOs; graceful degradation |
| **Device token routing** | Precise targeting; binds app+phone+account | Tokens go stale; need housekeeping | Listen for stale-token replies; remove dead tokens |
| **Small payloads (4 KB)** | Cheap fan-out; 200 GB/alert at 50M scale | Can't carry rich content | Fetch content lazily in-app after tap |
| **Best-effort offline holding** | Message waits when phone is off | Only most recent per app retained | Acceptable for push; use durable chat for must-not-lose |
| **Quiet checks (prefs, dedup, caps, quiet hours)** | Prevents notification fatigue; users keep channel | Adds latency and complexity to send path | Run checks asynchronously; cache preferences |
| **Daily caps per person** | Stops constant buzzing; preserves opt-in | May suppress legitimate urgent alerts | Exempt priority/urgent classes from caps |
| **Priority lanes (urgent vs bulk)** | Login codes arrive in seconds | Extra queue complexity; bulk waits longer | Classify by urgency at enqueue time |
| **Staggering the send** | Protects app servers from traffic spikes | Slower time-to-full-audience | Pre-warm caches; release in waves over minutes |
| **Dead-token housekeeping** | Stops sending into the void; keeps list accurate | Requires processing push-service replies | Batch-process stale-token feedback daily |

**Ten takeaways to carry forward:**

1. **One connection per phone, owned by the OS.** Push works because the phone keeps a single shared line to Apple/Google instead of every app maintaining its own background connection. [01:16:39]
2. **The device token is the routing key.** "This app on this particular phone" — filed next to your account, used to deliver every later notification. [01:19:14]
3. **Push is notes, not parcels.** Early limit 256 bytes, later 4 KB; a single 4 KB alert to 50M phones is ~200 GB. Real content is fetched in-app after the tap. [01:19:53]
4. **A notification is a tap on the shoulder, not a letter.** Best-effort, timely, lightweight — not guaranteed durable storage. [01:20:53]
5. **When the phone is off, the front desk holds — but only the most recent per app.** Three alerts while off may surface as one. [01:20:44]
6. **Much of the work is saying no.** Preferences, deduplication, daily caps, quiet hours, channel choice — most events never become a buzz. [01:23:09]
7. **Fan-out speed is bounded by send throughput.** 50M subscribers at 100K/sec takes ~8 minutes; reaching everyone in 1 minute needs ~833K/sec. [01:24:01]
8. **Notifications cause traffic — stagger the send.** 5% of 50M opening in a minute is ~42,000 requests/second; release in waves, pre-warm caches. [01:24:54]
9. **Separate lanes for urgency.** A login code behind 20M promos at 100K/sec waits 200 seconds (>3 minutes); priority lane served first. [01:25:53]
10. **Housekeeping removes dead tokens.** Phones get replaced, apps deleted, tokens go stale — an untended list fills with millions of dead phones. [01:26:46]

---

## Chapter Navigation

- **Previous:** [06. The Little Grey Ticks](#docs_system-design_06-The-Little-Grey-Ticks)
- **Next:** [08. Counting the Crowd](#docs_system-design_08-Counting-the-Crowd)
