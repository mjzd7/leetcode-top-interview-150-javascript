---
title: "10. Leaving the Cloud"
description: "Dropbox's Magic Pocket migration: moving 500 petabytes out of Amazon S3 into its own exabyte-scale storage system."
keywords: ["system design", "Dropbox", "Magic Pocket", "erasure coding", "content-addressed storage", "storage migration", "SHA-256"]
tags: ["system-design", "dropbox", "magic-pocket", "erasure-coding", "content-addressed-storage", "storage-migration"]
sidebar_position: 10
---

# 10. Leaving the Cloud
## System Design Mastery — Chapter 10 (01:52:18 - 02:04:53)

**Source:** Pillow Academy — *Literally Everything There Is to Know About System Design*  
**Timestamp:** `01:52:18 - 02:04:53`  
**Core Focus:** Dropbox's Magic Pocket — moving 500 petabytes of user data out of Amazon S3 into its own exabyte-scale storage system, block by block, zone by zone, while the service stayed live.

---

## Executive Summary & Chapter Map

> *Moving house is hard enough. Now, try moving house while you're still living in it. Every book, every plate, every photo album has to travel to the new place. And the whole time, your family keeps reaching for things. Nothing can go missing. Nothing can be broken.* — [01:52:24]

Chapter 10 tells the story of Dropbox's migration from Amazon S3 to its own storage system, **Magic Pocket**, between 2013 and 2015. It opens with the analogy of moving house while still living in it — nothing can go missing, nothing can be broken, and every item must be findable at any moment, whichever house it happens to be in. For Dropbox, the house was full of 500 million people's belongings: more than 500 petabytes of files.

The chapter covers every layer of the system:

- **Content-addressed blocks**: every file cut into up-to-4-MB blocks, compressed, encrypted, and named by a SHA-256 fingerprint of its contents — enabling deduplication.
- **Block-list scale**: 500 PB ÷ 4 MB ≥ 125 billion blocks; at ~100 bytes per index entry, the index alone is ~12.5 TB — too big for one machine's memory.
- **Buckets, cells, zones**: blocks gather into ~1 GB buckets, buckets into ~50 PB cells, cells into zones across the Western, Central, and Eastern US — every block stored in at least two zones far apart, the second copy written within about a second of upload.
- **Erasure coding**: replaces triple replication (1.5 exabytes of disk) with six-data-plus-three-parity across nine slots (750 petabytes) — one and a half times storage instead of three.
- **Parallel rebuild**: one machine alone would take weeks; 500 machines each contributing 100 MB/s rebuild a petabyte in about 5.5 hours.
- **The migration itself**: 500 PB over a year ≈ 127 Gbit every second, day and night, all checked — the real fear being quiet corruption, not slowness.
- **Dark launch**: from September 2014, data was mirrored into Magic Pocket with nobody depending on it, guarded by independent checkers — storage watcher, trash inspector, disk scrubber.
- **The lesson**: most companies should never do what Dropbox did; running your own storage at scale takes years and rare specialists. It only made sense because storage was Dropbox's whole business, and its scale had grown past the point where renting stopped being cheap.

### Clickable chapter section map with timestamps

- [01:52:18] Chapter 10 intro — moving house while still living in it — [`#moving-house-while-still-living-in-it`](#moving-house-while-still-living-in-it)
- [01:53:24] Dropbox on Amazon S3: metadata on its own computers, heavy bytes in S3 — [`#dropbox-on-amazon-s3-metadata-vs-contents`](#dropbox-on-amazon-s3-metadata-vs-contents)
- [01:54:41] Building Magic Pocket, summer 2013 — [`#building-magic-pocket-summer-2013`](#building-magic-pocket-summer-2013)
- [01:55:41] Stop thinking about files — content-addressed blocks — [`#stop-thinking-about-files-content-addressed-blocks`](#stop-thinking-about-files-content-addressed-blocks)
- [01:56:23] The block list: 125 billion blocks, 12.5 TB index — [`#the-block-list-125-billion-blocks`](#the-block-list-125-billion-blocks)
- [01:56:53] Buckets, cells, zones — [`#buckets-cells-zones`](#buckets-cells-zones)
- [01:57:35] Erasure coding vs. three copies — [`#erasure-coding-vs-three-copies`](#erasure-coding-vs-three-copies)
- [02:00:39] Parallel rebuild: one machine vs. 500 — [`#parallel-rebuild-one-machine-vs-500`](#parallel-rebuild-one-machine-vs-500)
- [02:02:18] The migration: 500 PB in a year, 127 Gbit/sec — [`#the-migration-500-pb-in-a-year`](#the-migration-500-pb-in-a-year)
- [02:03:02] In the dark: mirroring, quiet corruption, checkers — [`#in-the-dark-mirroring-quiet-corruption`](#in-the-dark-mirroring-quiet-corruption)
- [02:04:02] Trade-offs, failure modes & takeaways — [`#trade-offs-failure-modes--takeaways`](#trade-offs-failure-modes--takeaways)
- [Chapter Navigation] — previous: [09. The Hexagon Earth](#docs_system-design_09-The-Hexagon-Earth) · next: [11. Boxes Inside the Internet](#docs_system-design_11-Boxes-Inside-the-Internet)

---

## Moving House While Still Living in It [01:52:18]

**[01:52:20]** Chapter 10 opens with an analogy: moving house is hard enough — now try doing it while you're still living in it.

**[01:52:33]** Every book, every plate, every photo album has to travel to the new place, and the whole time your family keeps reaching for things.

**[01:52:48]** Nothing can go missing. Nothing can be broken. And if someone asks for a particular spoon at any moment, it has to be found, whichever house it happens to be in.

**[01:52:55]** That's roughly what Dropbox did between 2013 and 2015. Only the house was full of other people's belongings — about 500 million people's.

**[01:53:05]** And the books and plates were more than 500 petabytes of files.

**[01:53:12]** Dropbox began in 2007, after founder Drew Houston left his USB memory stick behind once too often.

**[01:53:26]** The service was simple to describe: put a file in a folder on one computer, and it appears on all your others.

---

## Dropbox on Amazon S3: Metadata vs. Contents [01:53:24]

**[01:53:35]** From early on, Dropbox kept the actual contents of people's files in Amazon's storage service called S3.

**[01:53:43]** Dropbox's own computers kept track of the metadata — which files belong to whom, what folders they sat in, which versions existed.

**[01:53:52]** The heavy bytes lived with Amazon.

**[01:53:55]** For a young company, that was exactly right. Somebody else bought the disks, replaced the broken ones at 3:00 in the morning, and kept the copies safe. Dropbox could spend its energy on the product.

**[01:54:09]** But the envelope changes as a company grows. Dropbox's stored data grew from about 40 petabytes to around 500.

**[01:54:22]** At that size, a few cents saved per gigabyte per month stops being small change.

**[01:54:33]** And there's more than money. When your whole business is storing files, storage isn't a side detail. Handing it to someone else means you can't tune it, can't shape it to your own patterns, and can't fix it yourself.

**[01:54:41]** So, in the summer of 2013, a small team began building Dropbox's own storage system. They called it Magic Pocket.

**[01:55:14]** In March 2016, Dropbox's VP of Infrastructure Engineering, Akhil Gupta, described what they'd done: they'd moved about 90% of their users' data out of Amazon and into their own data centers. The milestone had quietly been reached the previous October.

**[01:55:25]** Gupta wrote that they knew they'd be building one of only a handful of exabyte-scale storage systems in the world. That May, an engineer named James Cowling wrote a longer post about how Magic Pocket worked inside.

![Two halves: metadata vs contents — Dropbox's computers tracked metadata; Amazon S3 held the heavy bytes](./diagrams/sd-ch10-two-halves.svg)

**[01:55:32]** Let's walk through it because it's a fine example of how large storage systems are shaped. The first idea is to stop thinking about files.

---

## Stop Thinking About Files: Content-Addressed Blocks [01:55:41]

**[01:55:41]** Files come in all sizes, from a three-line text note to a three-hour video.

**[01:55:50]** So Dropbox cut every file into blocks of up to 4 megabytes each, compressed and encrypted them, and stored the blocks.

**[01:56:00]** Each block is named by a fingerprint of its own contents — a hash called SHA-256.

**[01:56:08]** The same bytes always produce the same name.

**[01:56:15]** That has a gentle benefit. If the exact same block is uploaded again, the system can see it already has a block of that name — deduplication.

**[01:56:21]** Even the list of blocks is a serious piece of engineering.

![Content-addressed blocks — SHA-256 fingerprint, dedup on identical bytes](./diagrams/sd-ch10-block-sha256.svg)

---

## The Block List: 125 Billion Blocks [01:56:23]

**[01:56:26]** 500 petabytes in blocks of at most 4 megabytes means at least 125 billion blocks.

**[01:56:33]** If the index entry saying where each block lives takes about 100 bytes, that index alone is about 12 and a half terabytes.

**[01:56:45]** Far too big for one machine's memory, so the index itself has to be spread across many machines and looked up quickly on every read.

$$\text{blocks} = \frac{500\text{ PB}}{4\text{ MB}} \ge 125{,}000{,}000{,}000$$

$$\text{index} = 125{,}000{,}000{,}000 \times 100\text{ bytes} = 12{,}500{,}000{,}000{,}000\text{ bytes} \approx 12.5\text{ TB}$$

![The block list — 125B blocks × 100 bytes = 12.5 TB index, too big for one machine](./diagrams/sd-ch10-block-list-math.svg)

---

## Buckets, Cells, Zones [01:56:53]

**[01:56:56]** Blocks uploaded around the same time are gathered into containers of about a gigabyte called buckets.

**[01:57:01]** Buckets are grouped into cells, and each cell held about 50 petabytes of raw storage.

**[01:57:11]** And the cells live in zones, clusters of data centers in the Western, Central, and Eastern United States.

**[01:57:20]** Every block was stored in at least two zones far apart.

**[01:57:26]** The copy to the second zone was written within about a second of upload.

**[01:57:32]** If an entire region had a bad day, your files would still be somewhere else.

![Buckets, cells, zones — blocks → ~1 GB buckets → ~50 PB cells → zones across US regions](./diagrams/sd-ch10-buckets-cells-zones.svg)

---

## Erasure Coding vs. Three Copies [01:57:35]

**[01:57:41]** Now the heart of it: how you keep data safe without wasting huge amounts of disk.

**[01:57:45]** The simplest way to protect data is to keep copies. Three copies on three different machines is a classic choice. If one disk dies, two remain, and you make a new third copy from them.

**[01:57:58]** But look at the envelope. 500 petabytes of data kept three times over needs one and a half exabytes of disk.

**[01:58:11]** That's a lot of drives, a lot of power, and a lot of floor space.

**[01:58:14]** So Magic Pocket used erasure coding, a family of techniques closely related to the Reed-Solomon codes that let a scratched CD still play.

**[01:58:31]** Here's the idea in its simplest possible form. Say you have two numbers to protect, five and nine. Store them on two different machines. Then, on a third machine, store their sum, 14. That third number is called parity.

**[01:58:49]** Now suppose the machine holding nine dies. You still have five and you still have 14. 14 minus five equals nine. The lost number comes back from the others.

**[01:59:02]** You've protected two numbers using three slots, which is one and a half times the storage instead of the four slots that two full copies of each would need.

**[01:59:13]** Real erasure codes are cleverer and can survive several machines failing at once. A common pattern stores, say, six pieces of data plus three pieces of parity and can lose any three of the nine and still rebuild.

**[01:59:27]** That's nine slots for six slots worth of data, one and a half times again.

**[01:59:37]** So, instead of one and a half exabytes, 500 petabytes of data needs about 750 petabytes of disk — three quarters of an exabyte of disk, saved by arithmetic.

**[01:59:49]** At a few terabytes a drive, that's something like 100,000 hard drives that never had to be bought, powered, cooled, or replaced.

**[02:00:04]** The price is work. Rebuilding a lost piece means reading several others and doing the sums.

**[02:00:13]** Cowling described how Magic Pocket arranged its encoding so that ordinary reads usually come from a single machine with no arithmetic at all, and the rebuilding only happens when something breaks.

![Erasure coding — 5 + 9 = 14 simplest form; six data + three parity across nine slots](./diagrams/sd-ch10-erasure-coding.svg)

### Cost comparison: replication vs. erasure coding

| Approach | Slots for 6 units of data | Storage multiplier | Disk for 500 PB | Drives saved |
|---|---|---|---|---|
| Three full copies | 18 | 3× | 1,500 PB | — |
| Erasure coding (6+3) | 9 | 1.5× | 750 PB | ~100,000 |

---

## Parallel Rebuild: One Machine vs. 500 [02:00:39]

**[02:01:16]** Let's see how fast a lost machine can be rebuilt. One petabyte is a million gigabytes.

**[02:01:22]** If one surviving machine tried to rebuild all of it alone, at a few hundred megabytes a second, it would take weeks.

**[02:01:31]** But the lost data is spread across many volumes, and their partners are spread across many machines.

**[02:01:37]** Say 500 machines each contribute 100 megabytes a second. Together, that's 50 gigabytes a second.

**[02:01:46]** A petabyte divided by 50 gigabytes a second is 20,000 seconds, about five and a half hours.

**[02:01:58]** Spreading the work is what turns weeks into an afternoon. That pattern returns again and again tonight. A big job stuck behind one machine is usually best cured by sharing it among hundreds, each doing a small slice, rather than by hunting for one faster machine.

**[02:02:14]** The disks are slow. There are simply a great many of them.

![One machine alone takes weeks; 500 machines × 100 MB/s rebuild a PB in ~5.5 hours](./diagrams/sd-ch10-parallel-rebuild.svg)

### Rebuild time math

| Rebuild style | Contributors | Aggregate rate | Time to rebuild 1 PB |
|---|---|---|---|
| One machine alone | 1 | a few hundred MB/s | weeks |
| 500 machines together | 500 | 50 GB/s | ≈ 20,000 s ≈ 5.5 hours |

$$\text{time} = \frac{1\text{ PB}}{50\text{ GB/s}} = \frac{1{,}000{,}000\text{ GB}}{50\text{ GB/s}} = 20{,}000\text{ s} \approx 5.5\text{ hours}$$

---

## The Migration: 500 PB in a Year [02:02:18]

**[02:02:23]** And then there's the move itself, the moving house part. Say the move is spread over about a year.

**[02:02:31]** 500 petabytes in a year means sending, on average, roughly 127 gigabits every second, day and all night for 12 months.

**[02:02:43]** That's a large amount of steady traffic, and it all had to be checked.

**[02:02:48]** Because the real fear in a migration like this is quiet corruption, far more than slowness.

**[02:02:55]** A block copied with one bit flipped, which nobody notices for a year.

![The migration math — 500 PB/year ≈ 127 Gbit every second, day and night](./diagrams/sd-ch10-migration-rate.svg)

### Migration rate calculation

$$500\text{ PB} = 500{,}000{,}000\text{ GB}$$

$$500{,}000{,}000\text{ GB} \times 8 = 4{,}000{,}000{,}000\text{ Gbit}$$

$$\text{seconds in a year} \approx 31{,}536{,}000$$

$$\frac{4{,}000{,}000{,}000\text{ Gbit}}{31{,}536{,}000\text{ s}} \approx 127\text{ Gbit/s}$$

---

## In the Dark: Mirroring, Quiet Corruption, Checkers [02:03:02]

**[02:03:02]** Starting in September 2014, they ran the new system in the dark, mirroring real data into it without anyone depending on it.

**[02:03:14]** And they built independent checkers whose only job was to keep reading data back and confirming it was exactly what had been stored.

**[02:03:26]** Cowling later described a whole family of them with names like the storage watcher and the trash inspector and a disk scrubber that read back every bit on every disk every week or two.

**[02:03:40]** Gupta later said the team never lost sight of how important it was not to make a mistake, which sounds impossible. And in a way, it was.

**[02:03:50]** What it really meant was building a system in which mistakes were caught before they mattered.

![From September 2014: mirroring real data into Magic Pocket in the dark, guarded by independent checkers](./diagrams/sd-ch10-dark-launch.svg)

---

## Trade Offs, Failure Modes & Takeaways [02:04:02]

**[02:04:02]** Dropbox's move is often told as a story about money, and the money mattered. But the larger lesson is about knowing your own shape.

**[02:04:07]** Most companies should never do what Dropbox did. Running your own storage at scale takes years and a team of rare specialists.

**[02:04:19]** It only made sense because storage was Dropbox's whole business, and its scale had grown past the point where renting stopped being cheap.

**[02:04:33]** Another company, at around the same time, made almost the opposite set of choices. It moved its computing into Amazon's cloud completely. But for the one thing that made up almost all of its traffic, it built its own network of boxes and placed them inside other people's buildings — boxes full of films, sitting in your internet provider's racks, built up quietly each night while you sleep.

| Temptation | Failure mode | Discipline this chapter teaches |
|---|---|---|
| Rent storage forever (S3) | At exabyte scale, per-GB cents stop being small change; you can't tune or fix it | Know when your scale justifies owning the storage layer |
| Keep three full copies | 500 PB × 3 = 1.5 exabytes of disk — too many drives, power, floor space | Erasure coding (6+3 over 9 slots) cuts disk by half |
| Rebuild on one fast machine | Weeks to rebuild a petabyte | Spread rebuild across 500 machines: weeks → 5.5 hours |
| Migrate as fast as possible | 500 PB/year ≈ 127 Gbit/s steady traffic; quiet corruption is the real fear | Mirror in the dark first; independent checkers verify every bit |
| Think in files | Files range from notes to videos | Cut into 4 MB content-addressed blocks (SHA-256) |

**Takeaways to carry forward:**

1. **Know your own shape.** Most companies should never run their own storage at exabyte scale; it only made sense for Dropbox because storage was its whole business and renting had stopped being cheap. [02:04:02]
2. **Stop thinking in files.** Variable-size files become fixed up-to-4-MB blocks, compressed, encrypted, named by SHA-256 of their contents — identical bytes get the same name, giving deduplication for free. [01:55:41]
3. **The index is itself a systems problem.** 500 PB ÷ 4 MB ≥ 125 billion blocks; at ~100 bytes per entry the index is ~12.5 TB — too big for one machine's memory, so it's sharded and looked up on every read. [01:56:26]
4. **Erasure coding beats replication.** Six data + three parity across nine slots survives any three failures using 1.5× storage instead of 3× — about 750 PB instead of 1.5 exabytes for 500 PB of data. [01:59:13]
5. **Parallelize rebuilds.** One machine alone takes weeks to rebuild a petabyte; 500 machines at 100 MB/s each do it in about 5.5 hours. [02:01:46]
6. **Zone replication.** Every block lives in at least two zones far apart; the second copy is written within about a second of upload, so a whole region can have a bad day without losing data. [01:57:20]
7. **Mirror before cutover.** From September 2014, data streamed into Magic Pocket in the dark with nobody depending on it — guarded by the storage watcher, trash inspector, and disk scrubber that read every bit on every disk every week or two. [02:03:02]
8. **Quiet corruption is the real fear.** A block copied with one bit flipped, unnoticed for a year, is worse than slowness — every bit had to be checked during the ~127 Gbit/s migration. [02:02:48]

---

## Mermaid Diagrams

### Storage architecture: metadata vs. contents

```mermaid
flowchart TD
    subgraph Dropbox["Dropbox's own computers"]
        M1["Metadata: which files belong to whom"]
        M2["Metadata: which folders they sat in"]
        M3["Metadata: which versions existed"]
    end
    subgraph S3["Amazon S3 — the heavy bytes"]
        B1["File contents: compressed, encrypted blocks"]
    end
    Dropbox -->|tracks| S3
```

### Block pipeline: file → blocks → SHA-256 → dedup

```mermaid
flowchart LR
    File["A file: three-line note or three-hour video"]
    Cut["Cut into blocks of up to 4 MB each"]
    Compress["Compress and encrypt"]
    Hash["SHA-256 fingerprint of contents"]
    Dedup{"Same block uploaded again?"}
    Dedup -- yes --> Hit["Already have it — skip re-upload"]
    Dedup -- no --> Store["Store the new block"]
    File --> Cut --> Compress --> Hash --> Dedup
```

### Buckets → cells → zones

```mermaid
flowchart LR
    Block["Block: up to 4 MB"]
    Bucket["Bucket: about 1 GB"]
    Cell["Cell: about 50 PB raw storage"]
    ZoneW["Zone: Western US"]
    ZoneC["Zone: Central US"]
    ZoneE["Zone: Eastern US"]
    Block --> Bucket --> Cell
    Cell --> ZoneW
    Cell --> ZoneC
    Cell --> ZoneE
    ZoneW -.->|second copy within ~1s| ZoneC
    ZoneW -.->|second copy within ~1s| ZoneE
```

### Erasure coding: simplest form

```mermaid
flowchart LR
    A["Machine A: 5"] --> C["Machine C: 5 + 9 = 14 (parity)"]
    B["Machine B: 9"] --> C
    C -.->|"B dies: 14 − 5 = 9"| B
```

### Rebuild: one machine vs. many

```mermaid
flowchart TD
    One["One machine alone: 1 PB ÷ few hundred MB/s = weeks"]
    Many["500 machines × 100 MB/s = 50 GB/s"]
    Many --> Result["1 PB ÷ 50 GB/s = 20,000 s ≈ 5.5 hours"]
    One --> Many
```

### Migration: dark launch with checkers

```mermaid
flowchart TD
    S3["Amazon S3: live traffic, users depend on it"]
    MP["Magic Pocket: in the dark, from September 2014"]
    S3 -->|mirror real data| MP
    Watcher["Storage watcher"]
    Trash["Trash inspector"]
    Scrubber["Disk scrubber: every bit, every disk, every week or two"]
    Watcher --> MP
    Trash --> MP
    Scrubber --> MP
```

---

## Tables & Numeric Comparisons

| Quantity | Value | Derivation | Source |
|---|---|---|---|
| Stored data growth | 40 PB → 500 PB | Transcript [01:54:16] | Dropbox's data growth |
| Data moved out of Amazon | ~90% | Gupta, March 2016 | [01:55:14] |
| Max block size | 4 MB | Transcript [01:55:50] | Block size |
| Block count | ≥ 125 billion | 500 PB ÷ 4 MB | [01:56:30] |
| Index entry size | ~100 bytes | Transcript [01:56:36] | Per-block index |
| Total index size | ~12.5 TB | 125B × 100 bytes | [01:56:39] |
| Bucket size | ~1 GB | Transcript [01:56:58] | Blocks per bucket |
| Cell size | ~50 PB raw storage | Transcript [01:57:05] | Buckets per cell |
| Zones | Western, Central, Eastern US | Transcript [01:57:14] | Cell placement |
| Cross-zone copy delay | ~1 second | Transcript [01:57:26] | Second zone write |
| Three-copy disk | 1.5 exabytes | 500 PB × 3 | [01:58:02] |
| Erasure-coding disk | ~750 PB | 6 data + 3 parity over 9 slots | [01:59:37] |
| Drives saved | ~100,000 | 750 PB vs 1.5 EB at few TB/drive | [01:59:49] |
| Rebuild: one machine | weeks | 1 PB ÷ few hundred MB/s | [02:01:22] |
| Rebuild: 500 machines | ≈ 5.5 hours | 1 PB ÷ 50 GB/s | [02:01:46] |
| Migration rate | ≈ 127 Gbit/s | 500 PB/year | [02:02:31] |
| Dark launch start | September 2014 | Transcript [02:03:02] | Mirroring phase |

---

## Chapter Navigation

- **Previous:** [09. The Hexagon Earth](#docs_system-design_09-The-Hexagon-Earth)
- **Next:** [11. Boxes Inside the Internet](#docs_system-design_11-Boxes-Inside-the-Internet)

---

## Appendix: Diagram References

All diagrams are standalone SVGs in `./diagrams/sd-ch10-*.svg`, rendered with the portal's dark card style (`#0D1017` fill, `#1E293B` stroke, `rx="12"`, font ≥ 12px):

![Two halves: metadata vs contents](./diagrams/sd-ch10-two-halves.svg)

![Content-addressed blocks — SHA-256 fingerprint](./diagrams/sd-ch10-block-sha256.svg)

![The block list — 125B blocks × 100 bytes = 12.5 TB](./diagrams/sd-ch10-block-list-math.svg)

![Buckets, cells, zones](./diagrams/sd-ch10-buckets-cells-zones.svg)

![Erasure coding — simplest form and slots](./diagrams/sd-ch10-erasure-coding.svg)

![Parallel rebuild — one machine vs. 500](./diagrams/sd-ch10-parallel-rebuild.svg)

![Migration rate — 500 PB in a year](./diagrams/sd-ch10-migration-rate.svg)

![Dark launch — mirroring in the dark with checkers](./diagrams/sd-ch10-dark-launch.svg)

*End of Chapter 10.*
