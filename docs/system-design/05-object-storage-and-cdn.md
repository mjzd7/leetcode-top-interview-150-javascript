---
title: "05. Object Storage & CDNs"
description: "Why storing 5 MB photos in relational databases stalls backups and servers, how Object Storage (S3) plus thumbnails separate binary blobs from structured data, and how CDN edge servers beat transoceanic latency."
keywords: ["object storage", "Amazon S3", "CDN", "edge server", "origin server", "latency", "speed of light", "cache miss", "static assets"]
tags: ["system-design", "chapter-05", "object-storage", "cdn"]
sidebar_position: 6
---

# 05. Object Storage & CDNs

## Learning Objectives

By the end of this chapter, you will be able to:
1. Explain why binary blobs (`5 MB` photos) degrade relational database backups, buffer pools, and API server throughput.
2. Design the **direct-upload Object Storage + thumbnail + URL reference** architecture.
3. Calculate how **physical distance** (`~150–200+ ms` transoceanic round trips) compounds into multi-second page loads.
4. Distinguish what a **CDN edge server** can cache (**static/shared assets**) from what must still travel to origin (**live counts and personalized state**).

---

## 1. Five Megabytes in Every Row

Sam adds photo sharing so coworkers can upload pictures of what they ate. Each photo is **`~5 MB`**, and Sam stores the raw bytes directly inside the sharded database alongside the votes.

Two failures hit immediately:
1. **Database & Server Bloat:** Photos now dominate `99%` of storage bytes. Database backups stretch from minutes to hours, buffer caches thrash, and API servers waste `98%` CPU streaming multi-megabyte payloads instead of serving fast votes.
2. **Global Latency:** An email arrives from **Tokyo**: *"Your page takes 12 seconds to load—by the time lunch loads, it is dinner."*

Each symptom demands its own dedicated component: **Object Storage** for big files, and a **Content Delivery Network (CDN)** for distance.

---

## 2. Fix 1: Object Storage (`file + metadata` → Short URLs)

Relational databases are built for small, structured, queryable rows (`user, group, round, restaurant`)—not multi-megabyte binary blobs.

**Object Storage** (such as **Amazon S3**) is engineered specifically to store trillions of immutable binary files cheaply, durably, and independently, addressing every file via a unique URL. Each entry is an **object**: the raw file bytes plus minimal metadata (`pizza_7.jpg`, `5 MB`, `image/jpeg`).

### The Clean Architecture Shift
1. **Direct Upload + Preview:** The phone creates a tiny **`100 KB` preview thumbnail** alongside the **`5 MB` full photo**, uploading both directly to Object Storage (e.g., via a pre-signed URL) without proxying 5 MB through the API servers.
2. **Links in Database:** The sharded relational database stores *only short string URLs* pointing to the preview and full image.
3. **Lazy Full-Resolution Load:** The group feed renders `100 KB` previews; the `5 MB` original loads only when a user taps a thumbnail.

Immediately, database backups shrink back to seconds and API servers return to calm CPU utilization.

![Object storage before vs after: moving 5 MB blobs out of DB shards into S3 with 100 KB previews](./diagrams/sd-05-object-storage-before-after.svg)

---

## 3. Fix 2: Distance & The Speed of Light

Moving photos to Object Storage near **New York** fixed the database—yet Tokyo still waits **`12 seconds`**. Why?

Physics. Fiber-optic signals travel at roughly $\frac{2}{3}c$ ($\approx 200,000\text{ km/s}$), plus router hops across undersea cables. In Peter Norvig's classic table (*Teach Yourself Programming in Ten Years*), a single round-trip packet from the US to Europe takes **`150 ms`**; across the Pacific to Tokyo takes even longer (`~180–220 ms`).

If a page loads **50 photo previews** sequentially or in limited browser connection batches across the Pacific, dozens of transoceanic round trips stack up to **`12 seconds`**!

![Distance latency: US-Europe 150 ms (Norvig) and New York to Tokyo 12s page load](./diagrams/sd-05-distance-latency-worldmap.svg)

---

## 4. The CDN: Caching at the Edge

What if Tokyo only had to cross the ocean **once** per photo?

A **Content Delivery Network (CDN)** is our Chapter 03 cache idea moved geographically next to users. A global fleet of **edge servers** sits inside major cities (Tokyo, London, Frankfurt, São Paulo).

Trace what happens on `GET /pizza_7.jpg`:
1. **First Tokyo User (Edge Cache Miss):** The Tokyo edge server checks its local disk/RAM, misses, fetches `pizza_7.jpg` once from the **Origin** (New York S3), saves a local copy, and serves it.
2. **Every Subsequent Tokyo User (Edge Cache Hit):** Served directly from inside Tokyo in a few milliseconds!
3. **Result:** Tokyo's **`12 s`** page load drops to **`~1 s`**.

```javascript
// Conceptual CDN Edge Server request handler
async function onEdgeRequest(url) {
  const cachedCopy = await edgeCache.get(url);
  if (cachedCopy) {
    return cachedCopy; // Cache Hit: served locally in milliseconds
  }
  // Cache Miss: pull once across the ocean from New York origin
  const copy = await origin.get(url);
  await edgeCache.put(url, copy);
  return copy;
}
```

### The Crucial Boundary: What a CDN Can and Cannot Cache
A CDN works **only for files that are identical for every user**:
- **Cache at the Edge (`✓`):** Uploaded restaurant photos (`5 MB` / `100 KB`), JavaScript bundles, CSS stylesheets, fonts.
- **Must Go to Origin (`✗`):** Live vote counts (`Pizza: 247` changing every second), `POST /votes`, and personalized user data (which differs for every caller).

![CDN edge caching in Tokyo: cache misses pull once from New York, serving static files in ~1s while live counts go to origin](./diagrams/sd-05-cdn-edge-caching.svg)

---

## 5. Failure Modes & Design Trade-Offs

| Component | Benefit | Failure Mode / Edge Case | Mitigation |
|---|---|---|---|
| **Direct S3 Upload** | Removes `5 MB` I/O from API servers | Unauthenticated users could upload arbitrary garbage | Issue short-lived, size-capped **pre-signed URLs** |
| **Immutable Image URLs** | Enables aggressive CDN caching (`max-age=1y`) | Editing an image at the same URL serves stale edge copies | **Content-hash filenames** (`pizza_8f3a.jpg`); new file = new URL |
| **CDN Edge Cache** | Cuts `12 s` ocean waits to `~1 s` | Accidentally caching personalized/auth responses leaks user data | Set `Cache-Control: private, no-store` on all dynamic/user APIs |

---

## 6. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why should a user's browser upload a 5 MB photo directly to Object Storage instead of sending it to our API server and having the server forward it to S3?</summary>

**Answer:** Proxying `5 MB` through the API server consumes double bandwidth (upload in + upload out), ties up server worker threads/sockets for seconds per upload, and risks triggering request-size or timeout limits. Issuing a pre-signed URL lets the client stream directly to S3's massively parallel ingestion layer while the API server only receives a tiny `100`-byte metadata confirmation.
</details>

<details>
<summary><strong>Question 2:</strong> Why does generating a <code>100 KB</code> preview thumbnail matter even after adding a CDN?</summary>

**Answer:** Even from a nearby Tokyo edge server, downloading fifty `5 MB` originals equals `250 MB` over cellular mobile networks. Fifty `100 KB` thumbnails total just `5 MB`—a $50\times$ bandwidth reduction for mobile users!
</details>

---

## Chapter Navigation

- **Previous:** [04. Replicas & Sharding](#docs_system-design_04-replicas-and-sharding)
- **Next:** [06. Message Queues & Background Workers](#docs_system-design_06-message-queues)
