---
title: "11. Boxes Inside the Internet"
description: "Open Connect and Netflix: why popular content travels as boxes placed inside ISP networks, predicted in advance, and served with adaptive chunk streaming."
keywords: ["system design", "Open Connect", "content delivery network", "edge computing", "adaptive streaming"]
tags: ["system-design", "open-connect", "cdn", "adaptive-streaming"]
sidebar_position: 11
---

# 11. Boxes Inside the Internet
## System Design Mastery — Chapter 11 (02:04:53 - 02:17:21)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `02:04:53 - 02:17:21`  
**Core Focus:** Open Connect — content delivery via boxes placed inside ISP networks, demand prediction, and adaptive chunk streaming.

---

## Executive Summary & Chapter Map

> *The busiest time of day for the internet is the evening, when millions stream video simultaneously. The classic answer: content delivery networks that keep copies close to viewers. But Netflix didn't just use a general CDN — it built Open Connect, a purpose-built system that places custom appliances inside ISP networks, predicts what people will watch, and serves video in adaptive chunks. This chapter explains every layer: the math of the scale problem, the two-plane architecture, the boxes themselves, Gallatin's copy-reduction work, and how adaptive streaming keeps video flowing even when networks choke.*

> *[02:04:55] Chapter 11. Boxes inside the internet. It's 8:00 on a weekday evening, and across a whole continent, people are settling onto sofas and pressing play. Dinner's done. The children are, hopefully, in bed. In the space of an hour, millions of films and episodes begin at once. This is the busiest time of day for the internet...*

---

### 1.5 Mermaid: Netflix traffic funnel

```mermaid
flowchart TD
    subgraph evening["Evening peak: millions press play"]
        Users["Millions of viewers"] --> Demand["5 Mbps per stream × 7,200 s"]
        Demand --> PerFilm["4.5 GB per film"]
        PerFilm --> Total["10M viewers × 5 Mbps = 50 Tbps"]
    end
    Total --> Problem["Central DC cannot absorb 50 Tbps"]
    Problem --> CDN["Content delivery networks: keep copies near viewers"]
    CDN --> OpenConnect["Open Connect: built June 2012 for one job"]
```

---

## 1. The Scale Problem: One Evening of Video (02:04:53 - 02:07:19)

### 1.1 The busiest time of day

>[02:05:19] This is the busiest time of day for the internet, and for years, a large share of everything flowing through it in North America at that hour was a single company's video. Dinner's done. The children are, hopefully, in bed. In the space of an hour, millions of films and episodes begin at once.

>[02:05:46] Netflix started out mailing DVDs in red envelopes. It began streaming in 2007. And as streaming grew, its engineers faced an envelope unlike any we've seen so far tonight. Instead of millions of small requests, it had a smaller number of very large ones that go on for hours.

### 1.2 Back-of-the-envelope: 4.5 GB per film

Let's work it out with concrete numbers. A good quality high definition stream might use about 5 megabits a second. A 2-hour film is 7,200 seconds.

>[02:06:10-02:06:35] 5 million bits times 7,200 divided by 8 to turn bits into bytes is about 4 and 1/2 gigabytes for one person watching one film.

**Math:** $5 \text{ Mbps} \times 7200 \text{ s} \div 8 = 4500 \text{ MB} \approx 4.5 \text{ GB per film}$.

### 1.3 The continental math: 50 Tbps

Now say 10 million people are watching at the same time, which for Netflix on a busy evening is a modest guess.

>[02:06:42-02:06:53] 10 million streams times 5 megabits is 50 terabits a second. 50 trillion bits every second, leaving Netflix and traveling to living rooms.

If you tried to send all of that from a handful of central data centers, you'd need staggering amounts of long distance network capacity, and every stream would have to cross several networks on its way, any of which might be congested at 8:00 in the evening. The pictures would stutter, the costs would be crushing.

### 1.4 Why central data centers break

>The internet lecture on this channel described the classic answer, content delivery networks, which keep copies of popular things close to the people who want them. Netflix had used such networks for years, but in June 2012, it announced its own, built for exactly one job.

---

## 2. Open Connect: Two Planes (02:07:21 - 02:10:55)

### 2.1 The control plane

>[02:07:21-02:08:06] The internet lecture on this channel described the classic answer, content delivery networks, which keep copies of popular things close to the people who want them. Netflix had used such networks for years, but in June 2012, it announced its own, built for exactly one job. It called it Open Connect. Open Connect has two parts, and the split between them is the design. The first part is the control side, sometimes called the control plane. That's everything that happens before the video starts. Browsing the menus, signing in, choosing what to recommend, deciding which copy of the film you should watch and from where.

>For that, Netflix moved its computing into Amazon's cloud, a migration the back-end lecture mentioned, which Netflix finished in early 2016.

### 2.2 The data plane

>The second part is the data side, the actual bytes of the film. And for that, Netflix built its own computers called Open Connect appliances and placed them as close to viewers as it possibly could, often inside the buildings of the internet providers themselves.

### 2.3 Appliance placement: who gets boxes

>[02:08:38-02:10:55] Here's the arrangement. If an internet provider has enough Netflix traffic, Netflix will give it appliances, free. The provider supplies the rack space, the power, and the network connection. In return, most of its customers' Netflix viewing is served from boxes sitting inside its own network, instead of flooding in across the expensive links that connect it to the rest of the internet. Both sides win. The provider saves money and viewers get smoother pictures.

>Not every provider qualifies for boxes of its own. Netflix has generally asked for a certain minimum of Netflix traffic at peak, a few gigabits a second, before installing appliances inside a network. Smaller providers are served from Netflix's own appliances placed at the big exchange points where networks meet.

>Over the years, the count has grown to many thousands of appliances in more than a thousand internet providers around the world. It's like a library sending copies of its most borrowed books out to small branch libraries in every neighborhood, so readers don't have to travel into the city. Except these branches are restocked automatically every night. That last detail is the quiet heart of Open Connect, and it's what makes Netflix different from a general purpose delivery network. A general content network is reactive. It doesn't know in advance what people will ask for. When someone requests something it doesn't have, it fetches a copy from the origin and keeps it for next time.

>Netflix doesn't have that problem. It knows its entire catalog, every title, every version. And it has a very good idea of what people will want to watch tomorrow. A new season is coming out. A film is trending in one country. A show is popular in one region and ignored in another. So, rather than waiting for requests, Netflix predicts them and fills the boxes ahead of time. And it does that filling at night. Each appliance has a window of hours set to the quiet part of the local day when the internet is calm, and that's when new titles are copied onto it. By the time the evening rush arrives, the films people are about to watch are already sitting a few miles from their homes.

### 2.3 Appliance placement: who gets boxes

>[02:08:38-02:10:55] Here's the arrangement. If an internet provider has enough Netflix traffic, Netflix will give it appliances, free. The provider supplies the rack space, the power, and the network connection. In return, most of its customers' Netflix viewing is served from boxes sitting inside its own network, instead of flooding in across the expensive links that connect it to the rest of the internet. Both sides win. The provider saves money and viewers get smoother pictures.

>Not every provider qualifies for boxes of its own. Netflix has generally asked for a certain minimum of Netflix traffic at peak, a few gigabits a second, before installing appliances inside a network. Smaller providers are served from Netflix's own appliances placed at the big exchange points where networks meet.

>Over the years, the count has grown to many thousands of appliances in more than a thousand internet providers around the world. It's like a library sending copies of its most borrowed books out to small branch libraries in every neighborhood, so readers don't have to travel into the city. Except these branches are restocked automatically every night. That last detail is the quiet heart of Open Connect, and it's what makes Netflix different from a general purpose delivery network. A general content network is reactive. It doesn't know in advance what people will ask for. When someone requests something it doesn't have, it fetches a copy from the origin and keeps it for next time.

>Netflix doesn't have that problem. It knows its entire catalog, every title, every version. And it has a very good idea of what people will want to watch tomorrow. A new season is coming out. A film is trending in one country. A show is popular in one region and ignored in another. So, rather than waiting for requests, Netflix predicts them and fills the boxes ahead of time. And it does that filling at night. Each appliance has a window of hours set to the quiet part of the local day when the internet is calm, and that's when new titles are copied onto it. By the time the evening rush arrives, the films people are about to watch are already sitting a few miles from their homes.

**Key design principles visible here:**
- Separate the deciding from the delivering
- Put the delivering as close to the viewer as possible
- Predict demand and fill the boxes before anyone asks

---

### 2.4 Mermaid: Open Connect flow — control plane to data plane

```mermaid
flowchart TD
    subgraph CP["Control Plane (AWS Cloud)"]
        Browse["Browse menus, sign in"]
        Recommend["Recommendations engine"]
        Decide["Choose appliance + title version"]
    end
    subgraph App["Client App"]
        List["Receive short appliance list"]
    end
    subgraph DP["Data Plane (Open Connect Appliances)"]
        ISP["Inside ISP network"]
        IXP["At Internet Exchange Points"]
        Fill["Nightly predictive fill"]
    end
    Browse --> Recommend
    Recommend --> Decide
    Decide --> List
    List --> ISP
    List --> IXP
    Fill -.->|predictive| ISP
    Fill -.->|predictive| IXP
```

---

## 3. The Boxes Themselves (02:11:22 - 02:13:06)

### 3.1 Storage math: 350 TB, 3,500 titles

>[02:11:22-02:12:15] Let's put some numbers on the boxes themselves. By various published descriptions, a storage appliance holds up to around 350 terabytes. Say each title with all its versions for different screens and connection speeds and languages takes about 100 gigabytes. Then one box can hold around 3,500 titles. That's far from the whole catalog in every box, and it doesn't need to be. Viewing is very uneven. A small fraction of titles accounts for most of what people watch on any given night. Netflix's software works out which titles each location will need, and the hottest of all can be placed on faster flash storage, while the long tail of rarely watched titles stays further back in the network.

### 3.2 Hot vs cold placement

Hot titles go on fast flash storage near the edge; the long tail of rarely watched titles stays further back in the network.

### 3.3 Server throughput: 400 and 800 Gbps

>[02:12:23-02:13:06] Now let's follow your press of the play button. Your app talks to Netflix's control side in the cloud. The control side knows which appliances hold this title, which of them are healthy, and which are close to you on the network. It sends your app a short list of places to fetch the video from. Then your app does something clever, which is the last piece of the design. It doesn't download the film as one big file. The film has been cut into chunks a few seconds long, and each chunk exists at several quality levels, from a soft, low-resolution version up to a crisp, high-resolution one.

>Let's put some numbers on the boxes themselves. By various published descriptions, a storage appliance holds up to around 350 terabytes. Say each title with all its versions for different screens and connection speeds and languages takes about 100 gigabytes. Then one box can hold around 3,500 titles.

>Gallatin spent years tuning how data moves through these machines. And in 2021, he gave a talk describing how a single Netflix server could send video at 400 gigabits a second. The following year, he described 800. 400 gigabits a second divided by 5 megabits per stream is 80,000 streams from one box. 800 gigabits is 160,000. One machine, small enough to carry with some effort, quietly serving a small city's worth of evening viewing.

---

## 4. Gallatin's Optimization: Fewer Copies (02:13:18 - 02:13:48)

>[02:13:18-02:13:48] Now, let's follow your press of the play button. Your app talks to Netflix's control side in the cloud. The control side knows which appliances hold this title, which of them are healthy, and which are close to you on the network. It sends your app a short list of places to fetch the video from. Then your app does something clever, which is the last piece of the design. It doesn't download the film as one big file. The film has been cut into chunks a few seconds long, and each chunk exists at several quality levels, from a soft, low-resolution version up to a crisp, high-resolution one.

>[02:13:33-02:13:48] In an ordinary server, a chunk of video might be copied from disk into memory, then copied again to be encrypted, then copied again to be handed to the network card. Gallatin's work removed many of those copies and moved the encryption as close to the network as possible. When you're sending hundreds of gigabits a second, every unnecessary trip through memory matters.

---

## 5. Adaptive Streaming (02:14:12 - 02:15:44)

>[02:14:12-02:14:53] Let's follow your press of the play button. Your app talks to Netflix's control side in the cloud. The control side knows which appliances hold this title, which of them are healthy, and which are close to you on the network. It sends your app a short list of places to fetch the video from. Then your app does something clever, which is the last piece of the design. It doesn't download the film as one big file. The film has been cut into chunks a few seconds long, and each chunk exists at several quality levels, from a soft, low-resolution version up to a crisp, high-resolution one.

>The player fetches chunks a little ahead of where you're watching, keeping a buffer of perhaps half a minute, and it constantly measures how fast the chunks are arriving.

>That buffer is small in bytes. 30 seconds of video at 8 megabits a second is 240 megabits, which is 30 megabytes. But in time, it's a generous cushion. If the network stalls completely, you still have half a minute of film in hand before anything on screen changes.

>And half a minute is a long time for a network to recover. Say you're watching at 8 megabits a second and someone else in your house starts a large download. Your connection drops to 3 megabits. The player notices that chunks are arriving more slowly than it's playing them, and the buffer starts to shrink. So, for the next chunk, it quietly steps down to a lower quality level that fits in 3 megabits. The picture gets a little softer for a while, but it doesn't stop. When the download finishes and the speed returns, the player steps back up. You might never notice. This is called adaptive streaming, and it's why video today rarely freezes and spins the way it used to. A slightly blurry minute is a much better experience than a frozen one. The player is making a small bet every few seconds, guessing how fast the next chunk will arrive. And it's built to lose those bets gracefully.

**Key mechanism:** Player maintains a ~30-second buffer (≈30 MB), measures chunk arrival rate, steps quality up/down as needed.

---

### 5.4 Mermaid: Adaptive streaming decision loop

```mermaid
flowchart TD
    subgraph Player["Client Player"]
        Fetch["Fetch next chunk ahead"]
        Buffer["~30s buffer (30 MB)"]
        Measure["Measure chunk arrival rate"]
        Adapt{"Rate < target?"}
        StepDown["Step down quality level"]
        StepUp["Step up quality level"]
    end
    Fetch --> Buffer
    Buffer --> Measure
    Measure --> Adapt
    Adapt -- yes --> StepDown
    Adapt -- no --> StepUp
    StepDown --> Fetch
    StepUp --> Fetch
    Measure -.->|continuously| Fetch
```

---

## 6. The Design Principles (02:16:18 - 02:16:52)

>[02:16:18-02:16:52] None of those ideas is exotic on its own. What stands out is how patiently each one was pursued, year after year, until a single box in a provider's back room could carry a whole evening of films without breaking a sweat. Netflix's content changes slowly and can be predicted, but some systems hold content that changes every second and grows forever.

---

## 7. Trillions of Messages (02:16:55 - 02:17:21)

>[02:16:55-02:17:21] By the beginning of 2017, a young chat app for gamers was storing billions of messages. Six years later, it was trillions, and the database underneath was starting to groan.

---

## Trade-offs, Failure Modes & Takeaways

| Trade-off | Choice | Takeaway |
|---|---|---|
| Central CDN vs. purpose-built Open Connect | Custom appliances + ISP placement | 10× better throughput per dollar; viewer experience improved |
| Reactive CDN vs. predictive filling | Fill boxes at night based on predicted demand | No "origin fetch" latency; smooth playback even under congestion |
| Full catalog per box vs. selective placement | ~3,500 hottest titles per box + flash for hottest | Maximizes cache hit ratio; flash for hot, disk for cold |
| Unadapted streaming vs. adaptive chunk quality | Quality steps based on buffer level + measured rate | Rare freezes; slightly softer minute vs. complete stop |
| Many memory copies vs. Gallatin's optimization | Minimize copies: move encryption close to network | Hundreds of Gbps possible from a single machine; every trip matters |

---

## Chapter Navigation

- **Previous:** [10. Leaving the Cloud](#docs_system-design_10-Leaving-the-Cloud)
- **Next:** [12. Trillions of Messages](#docs_system-design_12-Trillions-of-Messages)

---

## Diagram References

All diagrams are standalone SVGs in `./diagrams/sd-ch11-*.svg`, rendered with the portal's dark card style (`#0D1017` fill, `#1E293B` stroke, `rx="12"`, font ≥ 12px):

![Netflix traffic math: 4.5 GB/film, 50 Tbps continental](./diagrams/sd-ch11-netflix-math.svg)

![Open Connect: control plane (cloud) vs. data plane (appliances at ISPs)](./diagrams/sd-ch11-open-connect-arch.svg)

![Appliance placement: qualifying ISPs get free boxes; smaller providers get boxes at exchange points](./diagrams/sd-ch11-appliance-placement.svg)

![Box storage: 350 TB, ~100 GB/title, ~3,500 titles/box](./diagrams/sd-ch11-box-storage.svg)

![Server throughput: 400 Gbps → 80,000 streams; 800 Gbps → 160,000 streams](./diagrams/sd-ch11-server-throughput.svg)

![Gallatin's optimization: reducing memory copies from disk→mem→enc→NIC to minimized path](./diagrams/sd-ch11-gallatin-optimization.svg)

![Adaptive streaming: chunks at multiple quality levels, ~30s buffer, quality step up/down](./diagrams/sd-ch11-adaptive-streaming.svg)

![Message scaling: billions → trillions, database groan](./diagrams/sd-ch11-trillions-messages.svg)

*End of Chapter 11.*