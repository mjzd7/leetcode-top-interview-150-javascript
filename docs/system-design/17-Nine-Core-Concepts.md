---
title: "17. The Nine Core Concepts of System Design"
description: "An elaborate, zero-prerequisite single-page computer science lecture teaching all nine core building blocks of modern system design—API design, data modeling, networking, indexing, caching, sharding, consistent hashing, CAP/PACELC, and back-of-the-envelope numbers—through a complete photo-sharing app case study, with embedded inline SVG diagrams and live interactive Archify blueprints."
keywords: ["system design", "core concepts", "API design", "cursor pagination", "offset pagination", "JWT", "session ID", "data modeling", "ACID", "normalization", "denormalization", "Postgres extensions", "SSE", "WebSockets", "CDN", "B-tree index", "hash index", "compound index", "caching", "cache aside", "cache stampede", "probabilistic early refresh", "sharding", "hot shard", "consistent hashing", "virtual nodes", "CAP theorem", "PACELC", "eventual consistency", "latency numbers", "Archify"]
tags: ["system-design", "architecture", "lecture", "core-concepts", "archify"]
sidebar_position: 17
---

# 17. The Nine Core Concepts of System Design
## A Complete, Zero-Prerequisite Computer Science Lecture

> **How to read this lesson:** You do not need to know any distributed-systems jargon before starting. Whenever a technical word appears—*API, REST, cursor, JWT, ACID, join, B-tree, cache stampede, shard, hash ring, partition, latency*—this lecture explains it from the ground up with everyday analogies, concrete step-by-step traces, and diagrams right on the page.

---

## Prelude: Why Nine Building Blocks Explain Almost Everything

If you have ever wondered how apps like **Instagram**, **Uber**, and **Ticketmaster** work, they seem wildly different on the surface. One lets people share photos and scroll a feed; one matches drivers and riders on a live map; one sells ten thousand concert seats in sixty seconds.

Yet underneath the paint, they are all constructed from the **same nine fundamental building blocks**.

Most software engineers do not struggle with system design because they lack intelligence or coding skill. They struggle because their fundamentals are **uneven**—deep in one corner, with wide blank spots in another. Those blank spots act like magnets during technical reviews. The moment you casually say, *"Let's add a cache,"* a seasoned engineer silently wonders, *"Do they actually understand what happens when that cached entry expires?"*—and then asks that exact question. If you have never heard of a **cache stampede**, your credibility drops in a single sentence.

To make every concept concrete, we will design one complete application from scratch as we go:

### Our Running Case Study: **Glimpse**
Imagine a photo-sharing app called **Glimpse** (similar to Instagram). Users can do four things:
1. **Upload a photo** with a caption (`POST /posts`).
2. **Scroll through a feed** of recent photos (`GET /feed`).
3. **Visit a user's profile** to see their photos (`GET /users/{id}`).
4. **Tap the heart icon** to like a photo (`POST /posts/{id}/likes`)—and receive a **real-time notification** when someone likes *their* photo.

Every single chapter below solves the **exact bottleneck** created by the chapter before it.

```mermaid
flowchart LR
    C1["1. API Design"] --> C2["2. Data Modeling"] --> C3["3. Networking"]
    C3 --> C4["4. Indexing"] --> C5["5. Caching"] --> C6["6. Sharding"]
    C6 --> C7["7. Consistent Hashing"] --> C8["8. CAP & PACELC"] --> C9["9. Numbers to Know"]
```

---

## The Finished Machine: Interactive System Design Blueprints

Before we zoom into each individual brick, look at the completed **Glimpse** system from three angles. All three diagrams below are **live interactive Archify blueprints**—you can zoom, pan, switch dark/light mode, and inspect nodes directly inside each frame (or open fullscreen if you want more room).

### Blueprint A — Complete System Architecture (All 9 Concepts Connected)
Notice how every component maps directly to a chapter in this lecture:
- **Client → CDN** serves cached photos close to users *(Concepts 1, 3, 9)*.
- **Client → Load Balancer → API Servers → Auth Service** handles REST requests, cursor pagination, and JWT verification *(Concepts 1, 3)*.
- **API → Redis Cache** accelerates hot feed reads in ~1 ms *(Concept 5)*.
- **API → Shard Router (Consistent Hash Ring)** routes writes across Postgres shards without massive remapping *(Concepts 6, 7)*.
- **Postgres Shards + B-tree Indexes + ACID Transactions** persist relational data cleanly *(Concepts 2, 4, 6)*.
- **Object Storage (S3)** stores bulky 2 MB image bytes outside the database *(Concept 9)*.
- **SSE Push Nodes** keep one-way streams open to push live like notifications *(Concept 3)*.
- **EU Read Replica** illustrates cross-region replication and per-operation CAP decisions *(Concept 8)*.

<iframe src="./diagrams/glimpse-system.html" title="Glimpse Complete System Architecture (Archify)" style="width:100%;height:620px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

[Open Architecture Diagram Fullscreen ↗](./diagrams/glimpse-system.html)

### Blueprint B — End-to-End Data Flow
Follow how data actually moves from left to right across five stages: **Client & API → Edge & Auth → Cache & Ring → Durable Storage → Delivery & Sync**. Watch how uploads, feed reads, and likes split into separate paths suited to their volume and durability needs.

<iframe src="./diagrams/glimpse-dataflow.html" title="Glimpse End-to-End Data Flow (Archify)" style="width:100%;height:620px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

[Open Data Flow Diagram Fullscreen ↗](./diagrams/glimpse-dataflow.html)

### Blueprint C — Request Sequence (Cache-Aside, Stampede Guard & SSE Push)
This timeline shows the **exact back-and-forth order** of messages over time for two real interactions: (1) reading a cursor-paginated feed when Redis misses or nears expiry (including the single-flight lock that prevents a cache stampede), and (2) tapping like, invalidating stale cache data, and pushing a real-time SSE alert.

<iframe src="./diagrams/glimpse-cache-feed.html" title="Glimpse Request Sequence (Archify)" style="width:100%;height:640px;border:1px solid #2a3548;border-radius:12px;background:#0d1117;margin:12px 0;" loading="lazy"></iframe>

[Open Sequence Diagram Fullscreen ↗](./diagrams/glimpse-cache-feed.html)

Now that you have seen the whole city from a helicopter, let's walk through all nine streets one by one, starting from zero.

---

## Chapter 1: API Design — How Clients Talk to Servers

### First, what is an API?
Your phone app and your company's backend servers are two separate programs running on completely different computers. They need an agreed language to talk to each other. That contract is called an **API** (*Application Programming Interface*).

Think of a **restaurant**:
- Your phone is the **customer**.
- The backend server and database are the **kitchen**.
- The API is the **menu and ordering format**. You do not walk into the kitchen and stir the soup yourself—you send a structured order like *"one photo upload"* or *"give me the next 20 posts."*

### Choosing a Protocol: Start with REST
There are several ways computers can structure API calls (gRPC, GraphQL, WebSockets, and more—we will cover real-time protocols in Chapter 3). Unless you have a strong reason to pick something else, the universal default is **REST** (*Representational State Transfer*).

In REST, every **resource** (a post, a user, a like) gets a clean URL, and the **HTTP method** tells the server what action you want to perform:
- `GET` means **read** data (do not change anything).
- `POST` means **create** new data.

For **Glimpse**, four simple endpoints cover the entire app:

| Method & URL | Plain-English Meaning | What Happens Behind the Scenes |
|---|---|---|
| `POST /posts` | "Upload a new photo." | Saves caption & metadata in the database, stores image bytes in object storage (S3). |
| `GET /feed` | "Show me recent photos." | Returns a **small page** of posts (never the whole history at once). |
| `GET /users/{id}` | "Open this user's profile." | Loads that user's info and their list of uploaded photos. |
| `POST /posts/{id}/likes` | "I tapped the heart on post `{id}`." | Records a new like and notifies the photo's owner. |

In real companies, API design can take weeks of meetings. When sketching a system, aim to write down four or five clean endpoints in a couple of minutes and move on—the real engineering depth happens *behind* those endpoints. Still, there are **two classic potholes** that immediately reveal whether someone truly understands APIs.

### Pothole 1: Pagination — Why `?page=2` Breaks Live Feeds
Suppose `GET /feed` tried to return *every* post a user is allowed to see in one response. For an active user, that could be **gigabytes of data**. The server would run out of memory, the mobile network would stall, and the phone app would crash.

The solution is **pagination**: return results in small chunks (say, 20 posts at a time). There are two famous ways to ask for the "next chunk":

1. **Offset-based pagination (`?page=2`):** The client says *"Skip the first 20 posts and give me items 21–40."*
   - **Why it breaks on a live feed:** Suppose you load page 1 and see posts from `12:04`, `12:03`, `12:02`. While you are admiring them, a friend uploads a brand-new post at `12:05`. Every older post gets **pushed down by one slot**. When you scroll down and request page 2, the server skips the top items and hands you `12:03` **a second time**. Users hate seeing duplicate posts as they scroll!
2. **Cursor-based pagination (`?cursor=12:03`):** A **cursor** is simply a bookmark pointing to the exact last item you saw—for example, a unique timestamp. The client says *"Give me 20 posts older than `12:03`."*
   - **Why it works:** Even if ten new posts arrive at the top at `12:05`, the query `WHERE created_at < 12:03` ignores them completely and returns the exact next slice (`12:02`, `12:01`, ...) with **zero duplicates**.

![Cursor-Based vs. Offset-Based Pagination on a Live Feed](./diagrams/sd-ch17-pagination.svg)

### Pothole 2: Security — Never Trust Inputs from the Client
One of the most important laws of computer security is: **you cannot trust anything sent by the client.** A clever attacker can inspect and edit any request leaving their own phone.

If your API accepted `DELETE /posts/55?acting_as_user=alice`, an attacker named Bob could simply type `alice` and delete Alice's photos! Instead, the server must verify *who* is calling on every request using an **HTTP header** containing a credential the server itself issued during login.

There are two standard ways to do this:

![Stateless JWT vs. Stateful Session ID](./diagrams/sd-ch17-auth-jwt-session.svg)

- **JWT (JSON Web Token — Stateless):** When Alice logs in, the server creates a small text payload (e.g., `user_id = alice, expires = tomorrow`) and attaches a **cryptographic signature** created with a secret key only the server knows. Alice's phone sends this JWT back on every request. The server checks the math of the signature: if someone tried to tamper with `alice` and change it to `bob`, the signature fails instantly.
  - *Advantage:* **Zero database lookup** on every request—fast and scales effortlessly.
  - *Trade-off:* **Harder to revoke immediately.** Because the server does not check a database, a stolen JWT stays valid until it expires (unless you add a revocation list, which brings a lookup back).
- **Session ID (Stateful):** When Alice logs in, the server generates a random, meaningless string (an *opaque ID*) and stores a row in a database: `session_9f8a -> user_id = alice`. Alice's phone sends `session_9f8a` in a header, and the server looks it up on every call.
  - *Advantage:* **Instant revocation.** If Alice clicks "Log out everywhere" or her phone is stolen, you delete one row and the session dies immediately.
  - *Trade-off:* Requires a **database (or cache) lookup on every request**.

---

## Chapter 2: Data Modeling — Where and How Data Lives

With an API designed, we have the simplest possible architecture: **Phone → Server → Database**. Now we have to decide *how* to store our data inside the database—and *which* kind of database to use.

### First, retire the phrase "SQL vs. NoSQL"
People love to ask *"Should we use SQL or NoSQL?"*, as if the database world were divided into two neat buckets. In reality, "NoSQL" is a sloppy catch-all label containing wildly different tools (key-value stores, document stores, graph databases, time-series engines) that have almost nothing in common except that they are not traditional SQL tables.

A far better question is: **"Why *not* use a relational database (like PostgreSQL or MySQL)?"** Modern relational databases are astonishingly capable, battle-tested Swiss Army knives that solve the vast majority of real-world applications out of the box.

### The Three Superpowers of Relational Databases (Start Here)

1. **ACID Transactions (All-or-Nothing Safety):**
   Suppose Alice sends **$10** to Bob. That requires two separate changes:
   - Subtract `$10` from Alice's balance.
   - Add `$10` to Bob's balance.

   Imagine the power cord gets kicked out right after step 1. Alice lost `$10`, and Bob never received it—the money simply **vanished into thin air**. A **transaction** (often described by the acronym **ACID**: *Atomicity, Consistency, Isolation, Durability*) guarantees that those two updates either **both succeed together** or **both fail together** as if neither ever happened. Trying to coordinate that guarantee manually across multiple different databases is notoriously difficult.

2. **Native Joins (Combining Related Data):**
   The word *relational* comes from the mathematical idea of *relations*, which we represent as tables (`users`, `posts`, `likes`). Relational databases excel at combining tables cleanly at query time using **joins**.

3. **A Huge Ecosystem of Extensions:**
   PostgreSQL in particular lets you add specialized capabilities right inside the same database:
   - `PostGIS` for geographic/map queries.
   - `pg_trgm` for fuzzy text search.
   - `pg_cron` for scheduled background jobs inside the DB.
   - `pgvector` for AI embedding similarity search (if you reach *billions* of vectors, then consider a dedicated vector store like Pinecone or Weaviate).
   - `TimescaleDB` for time-series metrics.
   - `Citus` for distributing Postgres across multiple nodes.

> **The Golden Rule of Data Modeling:** *Keep data that you query together in the same location until you can't.* That is why most successful apps run out of one primary database instead of scattering data across ten different stores on day one.

### Normalization vs. Denormalization (A Fundamental Trade-Off)
Suppose every post in Glimpse needs to display its author's name (for example, `"Stefan"`). There are two canonical ways to lay out those tables:

![Normalized vs. Denormalized Data Modeling](./diagrams/sd-ch17-normalization.svg)

- **Normalized Data (The Default):** Store each author's details **once** in an `authors` table (`author_id = 7, name = "Stefan"`). On every row in the `posts` table, store only the small reference `author_id = 7`. When someone loads a feed, the database **joins** the two tables to fetch the name.
  - *Why it shines:* Single source of truth! If Stefan fixes a typo in his name, you update **one single row**, and every past and future post reflects the change instantly.
- **Denormalized Data (Duplicating for Read Speed):** Copy `author = "Stefan"` directly onto every single row of the `posts` table.
  - *Why people do it:* Reading a post no longer requires a join—everything is sitting right there on one row.
  - *The hidden bill you pay:* If Stefan changes his name and has written thousands (or billions) of posts, **your code has to hunt down and rewrite every single copy**. If the job fails halfway through, half his posts say the old name and half say the new name!

Start normalized. Only denormalize when a specific query becomes measurably too expensive because of joins across very large tables.

### When You Actually *Should* Leave a Relational Database
There are four genuine situations where a specialized database earns its keep:

| Scenario | Why a Single Relational DB Struggles | Specialized Tools |
|---|---|---|
| **Immense read/write scale with tiny latency budgets** | Example: millions of *like* events per second across billions of rows. | **DynamoDB**, **Cassandra** (distributed partitioned stores) |
| **Time-series metrics & monitoring** | Massive append-only streams queried by time windows and rolled up automatically. | **InfluxDB**, **TimescaleDB** |
| **Deep multi-hop graph traversals** | Asking "friends of friends of friends with a shared group" across massive webs. *(Warning: just because data looks like a graph does NOT mean you need a graph DB—even Facebook didn't use Neo4j!)* | **Neo4j** |
| **Huge analytical workloads** | Scanning billions of historical rows for business dashboards would starve live user traffic on Postgres. | **Snowflake**, **ClickHouse**, data lakes on **S3** |

---

## Chapter 3: Networking Essentials — Moving Bytes Across the Earth

Now our API talks cleanly to our database. Next comes the last hop: getting data between our servers and the user's phone. When your friend taps the heart icon on your photo, you want a notification to pop up right away.

Whenever networking comes up, senior engineers test one instinct: **do you pick the simplest, cheapest protocol that solves the job?**

![HTTP vs. Server-Sent Events vs. WebSockets](./diagrams/sd-ch17-protocols.svg)

### Three Ways a Phone and Server Can Communicate

1. **HTTP Request / Response (The Default):**
   The phone sends one request (*"Give me my feed"*), the server sends one response (*"Here are 20 posts"*), and the exchange finishes. Simple, stateless, and effortless to load-balance and cache. Use this for feeds, profiles, and uploads.

2. **Server-Sent Events / SSE (One-Way Live Push):**
   What if the *server* wants to tell the *phone* something the moment it happens—like *"Alice just liked your photo!"* or a live stock price tick—without the phone constantly asking *"Anything new? Anything new?"* (polling)?
   With **SSE**, the phone opens **one single HTTP request**, and the server simply **keeps that response open**, writing new events down the wire whenever they occur. It is simple, runs over plain HTTP, and handles one-way notifications beautifully.

3. **WebSockets (Two-Way Full-Duplex):**
   A WebSocket upgrades a connection into a persistent two-way pipe where *both* the client and server can send arbitrary bytes at any moment without waiting for a request. Use this when you genuinely need **real-time bidirectional** communication—like a live group chat, collaborative document editing, or a multiplayer game.
   - **Common mistake:** Reaching for WebSockets for simple one-way alerts when SSE (or even periodic polling) is far cheaper and simpler to operate.

### Connection Management: Long-Lived Connections Create State
Notice something subtle about both SSE and WebSockets: unlike normal HTTP requests that open and close in milliseconds, these connections **stay open for hours**. Each open connection is **pinned to one specific server**. That means your server now holds **state**.

Now watch what happens when that server crashes:
- **10,000 phones lose their connection at the exact same millisecond.**
- If every phone app is coded to immediately reconnect right away, all 10,000 phones slam the surviving server at once and **knock it over too**—a cascading failure known as a *thundering herd*.
- **The fix:** Clients must reconnect after a small **delay plus random jitter** (so some wait 1.2s, some wait 4.7s, some wait 8.1s), routed evenly through a **load balancer**.

### Distance Is Physics: Regionalization and CDNs
No clever algorithm can beat the speed of light. A single network round trip from **New York to London** takes **tens of milliseconds** just traveling across fiber optic cables beneath the ocean—before your server executes a single line of code.

Two architectural tools solve distance:
- **Regionalization:** Place application servers and databases geographically close to the users they serve.
- **CDN (Content Delivery Network):** A worldwide network of edge servers that cache static and media files (like Glimpse's photos). When someone in Tokyo opens a photo uploaded in Paris, the image bytes are served from a nearby Tokyo edge server instead of flying across the planet every time.

---

## Chapter 4: Indexing — Finding One Row Among Billions

Imagine a phone book with **one billion names** printed in completely random order. If I ask you to find *"Maya Patel,"* you have no choice but to start at page 1 and read every single line until you bump into her name.

That is exactly what a database does **without an index**: it performs a **full table scan**, reading every single row from disk and testing `is user_id == 123?`. On billions of rows, that takes seconds or minutes instead of milliseconds.

An **index** is simply a **sorted copy of one or more columns** stored in a tree structure alongside pointers back to the real rows.

![Full Table Scan vs. Disk-Friendly B-Tree Index](./diagrams/sd-ch17-btree-index.svg)

### Why Databases Use B-Trees (Not Binary Trees)
In school, you learn **binary search trees**, where each node holds one value and has two branches (left/right). Real databases rarely use plain binary trees on disk because a tree holding a billion items would be ~30 levels tall—and reading 30 separate disk locations is slow.

Instead, databases default to a **B-tree**:
- Each node (called a **disk page**) packs **hundreds of sorted keys and branches together** in one chunk.
- Because the tree branches widely, even **billions of rows** sit only **3 or 4 hops** deep!
- Because the keys are kept in sorted order, a B-tree excels at **both**:
  - **Exact lookups:** `WHERE email = 'maya@example.com'`
  - **Range queries:** `WHERE created_at >= 'last week'`

### Two More Index Flavors to Know
- **Hash Index:** Computes a hash of the key and jumps straight to its bucket in O(1) time. Great for exact equality (`email = ...`), **completely useless for ranges** (`>` or `<`) because hashing destroys sort order.
- **Compound Index:** Indexes **two or more columns together** when a query filters on multiple fields at once. For example, *"Give me all posts by `user_id = 123` from this month"* uses a compound index on `(user_id, created_at)`.

> **First instinct whenever something is slow:** Before redesigning your whole architecture, ask *"How is this data indexed?"* In Glimpse, we index `users.email` for login, `posts.user_id` for profile pages, and `(user_id, created_at)` for date-filtered timelines.

---

## Chapter 5: Caching — Millisecond Reads (and How They Fail)

Now Glimpse is well-indexed, yet we have billions of users refreshing their feeds constantly. Every feed load might still require **dozens of joins** (checking usernames, groups, privacy settings, and captions). Even fast indexed queries add up into crushing load on a single database.

**Caching** stores the already-computed result of expensive reads inside fast memory—typically **Redis**—where a lookup takes roughly **1 millisecond** instead of hammering the database over and over.

![Cache-Aside Pattern and Cache Stampede](./diagrams/sd-ch17-cache-stampede.svg)

### The Standard Pattern: Cache-Aside
Nearly every application starts with **cache-aside** (also called *lazy loading*):
1. When a request arrives for Alice's feed, the API **checks Redis first**.
2. **Cache Hit:** The data is already in memory—return it immediately (~1 ms). The database never even hears about the request!
3. **Cache Miss:** The data is not in Redis. The API queries **Postgres**, saves the result into Redis with an expiration timer called a **TTL** (*Time to Live*, say 60 seconds), and returns it to Alice.

### Failure Mode 1: Stale Data
Caching creates a second copy of your data. Whenever data lives in two places, they can disagree:
1. Alice edits her photo caption from `"Beach"` to `"Sunset"`.
2. Our server updates **Postgres**.
3. If Redis still holds `"Beach"`, Bob sees the **stale** old caption until the TTL expires.

The most common fixes are to **delete the cached entry whenever you write**, keep **TTLs short** (accepting a tiny window of staleness), or do **both**. Never assume a cache is strongly consistent.

### Failure Mode 2: Cache Stampede (The Famous Trap!)
Imagine a famous celebrity's profile receives **10,000 requests per second**. Normally Redis absorbs all 10,000 happily while Postgres naps.

Now the key's **TTL hits zero** and Redis deletes it:
- In the exact same second, all **10,000 incoming requests miss Redis simultaneously**.
- All 10,000 rush into **Postgres at once**, querying the exact same celebrity profile.
- Postgres falls over under the sudden tsunami of traffic!

This is a **cache stampede** (or *dogpile*). Two elegant techniques prevent it:
1. **Probabilistic Early Refresh:** As a cached key gets close to its expiration time, every incoming request rolls a tiny weighted die—with a small, growing probability of refreshing the key *before* it actually expires. For a hot celebrity key getting 10,000 RPS, one lucky early request refreshes it seamlessly before TTL zero. For a cold key nobody is reading, no wasted work happens!
2. **Single-Flight (Request Coalescing):** When a key misses or needs refreshing, only **one** request acquires a lock to query Postgres, while the other 9,999 callers wait briefly or keep reading the slightly stale cached value until the fresh one lands.

> **Golden rule of caching:** Avoid adding a cache until you actually need it. Cache things that are **read frequently** and **change rarely**—otherwise you inherit coordination bugs for very little payoff.

---

## Chapter 6: Sharding — Scaling Writes Past One Machine

Caching protects your database from **reads**. What happens when **writes** pile up faster than a single database server can accept them—for example, tens of thousands of new likes and posts every second?

A single well-tuned database can handle far more than most beginners assume (a few terabytes on disk alone does **not** automatically force you to split!). You only shard when you genuinely **exhaust the capacity of one well-tuned instance**.

**Sharding** splits your database horizontally across multiple independent servers (called **shards**), so each shard stores only a slice of the rows and handles only a slice of the traffic.

![Sharding by user_id: Single-Shard Wins vs. Scatter-Gather Pain](./diagrams/sd-ch17-sharding.svg)

### Choosing a Shard Key (The Fundamental Trade-Off)
To know which server owns a piece of data, you pick a **shard key**—a field present on every row that decides its home.

Suppose in Glimpse we shard the `posts` table by `user_id` (`0–10M` on Shard 1, `10–20M` on Shard 2, `20–30M` on Shard 3):
- **What gets super fast:** Loading a user's profile (`GET /users/{id}`). We know the `user_id`, so we jump straight to **one single shard**.
- **What gets painfully slow:** Asking for *"the top 20 trending posts across all users."* Because posts are spread everywhere by `user_id`, the router must query **every single shard** (*scatter-gather*) and merge all the answers together.

### Three Ways to Map Keys to Shards

| Strategy | How It Works | Pros & Cons |
|---|---|---|
| **Hash Sharding** | Run `hash(user_id) % N` to pick a shard number. | Spreads users evenly, **but** adding or removing a server changes `N` and breaks assignments (fixed in Chapter 7!). |
| **Range Sharding** | Assign contiguous blocks (`0–10M`, `10–20M`, ...). | Great for range queries, **but** new signups or popular ranges can overload one shard. |
| **Directory Sharding** | Keep a separate lookup table mapping `key -> shard_id`. | Total freedom over placement, **but** adds an extra lookup hop on every single read and write. |

### Two Big Headaches Sharding Introduces
1. **Cross-Shard Transactions:** Remember our ACID golden rule from Chapter 2? If Alice lives on Shard 1 and Bob lives on Shard 3, doing an atomic transaction across both machines becomes close to impossible.
2. **Hot Shards (The Celebrity Problem):** If Taylor Swift's `user_id` lives on Shard 2, millions of fans slamming her profile send all their traffic to **one burning-hot server** while Shards 1 and 3 sit mostly idle.

Whenever you propose sharding, always state three things clearly: **why one well-tuned DB won't fit**, **what your shard key is**, and **which queries become fast vs. slow**.

---

## Chapter 7: Consistent Hashing — Growing the Cluster Without Breaking Everything

Sharding works great—until your app grows and you need to add a new server.

Imagine you run **8 balanced shards** using modulo hashing: `shard = hash(user_id) % 8`. One day you add a **9th server** to handle growth. The formula becomes `hash(user_id) % 9`.

Think about what `% 8` vs `% 9` does to almost every number:
- `10 % 8 = 2`, but `10 % 9 = 1` (MOVED!)
- `25 % 8 = 1`, but `25 % 9 = 7` (MOVED!)
- `42 % 8 = 2`, but `42 % 9 = 6` (MOVED!)

**Nearly 89% of all your data suddenly maps to a different server!** Trying to copy petabytes of data across the network simultaneously saturates every link and crashes both source and destination databases.

![Modulo Hashing vs. Consistent Hash Ring with Virtual Nodes](./diagrams/sd-ch17-consistent-hashing.svg)

### The Elegant Solution: A Hash Ring
Instead of taking `% N`, imagine bending the number line of all possible hash outputs into a **circle (a hash ring)**:
1. **Place every server on the ring** by hashing its name/address.
2. **Place every key on the ring** by hashing its `user_id`.
3. To find which server owns a key, **walk clockwise around the ring** until you hit the first server.

Now watch what happens when we **add a new server** onto the ring:
- Only the keys sitting on the **single short arc** right before the new server need to move.
- Every other key on the rest of the circle stays completely untouched!

### Virtual Nodes Make the Spread Even
With only 4 servers on a ring, random luck might clump two servers close together, leaving one unlucky server responsible for half the circle. **Virtual nodes** fix this by placing dozens of duplicated markers for each physical server around the ring (`Server A-1`, `Server A-2`, `Server A-3`, ...). That averages out clumps so every machine holds roughly the same share of keys.

*(Bonus: Consistent hashing isn't only for databases—it is also used to assign users evenly to stateful chat or SSE notification servers!)*

---

## Chapter 8: CAP Theorem & PACELC — When the World Splits in Two

So far we have split data across machines for *scale*. We also copy data onto **replicas** in other data centers for *durability*—so if one machine burns down, we do not lose our users' photos.

Now imagine a **deep-sea diver with wire cutters** accidentally severs the undersea fiber cable linking your **US** and **EU** data centers. Both databases are healthy and running, yet they **cannot talk to each other**. In distributed systems, this is called a **network partition**.

While the cable is cut:
1. Alice (in the US) edits her caption from `"Old"` to `"Sunset"`.
2. Bob (in Europe) opens that photo. The EU database does **not** know about `"Sunset"` yet.

Now you face an unavoidable fork in the road—this is the **CAP Theorem** (*Consistency, Availability, Partition Tolerance*):

![CAP Theorem and PACELC Per-Operation Matrix](./diagrams/sd-ch17-cap-pacelc.svg)

- **CP — Choose Consistency (Give up Availability):** Bob's read *must* reflect Alice's latest write. Because Europe cannot confirm with the US right now, Europe **waits or returns an error**. No stale data is ever shown, but that request is unavailable.
- **AP — Choose Availability (Give up Consistency):** Europe **serves the old `"Old"` caption** so the app keeps working smoothly. Later, when the cable is repaired, the US replicates `"Sunset"` to Europe and the two copies eventually agree. That is called **eventual consistency**.

### The Nuance Most People Get Wrong: It Is *Per Operation*, Not Whole-System
Saying *"Instagram is AP"* skips the most interesting engineering reality. Inside **the very same app**, different operations have completely different tolerances for staleness:

| Operation | What Goes Wrong If Stale? | Right Choice |
|---|---|---|
| **Photo caption / social feed** | Bob sees an older caption for a few seconds. Annoying? Barely. | **AP (Eventual Consistency)** |
| **Privacy settings** (*"Make account private"*) | A stranger keeps seeing Alice's private photos after she locked her account! | **CP (Strong Consistency)** |
| **Money / inventory / last concert ticket** | Two replicas both say *"1 seat left!"* and sell the exact same seat to two different people. | **CP (Strong Consistency)** |

*(And this applies to anything with state in two places—not just databases, but also caches and search indexes!)*

### PACELC: The Trade-Off Even When the Network Is *Healthy*
Network partitions are relatively rare, yet the trade-off never truly disappears. **PACELC** reminds us:
- **If (P)artition:** choose **A**vailability or **C**onsistency.
- **(E)lse (network is healthy):** choose **L**atency or **C**onsistency.

Even on a sunny day, if a US write refuses to reply until Europe confirms receipt, every user pays tens of milliseconds of extra **latency** to guarantee strong **consistency**. Always ask: *what needs to agree before we reply, and what breaks if the answer is stale?*

---

## Chapter 9: Numbers to Know — Rough Math That Changes Your Design

Engineers make two opposite mistakes with estimation:
1. Spending ten minutes multiplying exact digits that never influence the architecture.
2. Skipping math entirely and blurting out *"We need 100 database shards!"* purely because an app sounds popular.

Good back-of-the-envelope math is fast, rounded, and **purposeful**: its only job is to compare your expected load against what **one machine** can handle.

### Data Locality: The Latency Ladder
Data closer to the CPU arrives exponentially faster. You do not need to memorize exact textbook microsecond tables—just feel the **orders of magnitude** separating each rung:

![Data Locality Latency Ladder](./diagrams/sd-ch17-latency-ladder.svg)

Look at what that ladder teaches you: if every feed request crosses the Atlantic three times (~300 ms in pure physics), tweaking a B-tree index in Postgres will not save you.

### Throughput Ballparks (Per Well-Tuned Machine)

| Operation Type | Rough Throughput |
|---|---|
| **Large multi-table joins** (hundreds of ms each) | `A few hundred / sec` |
| **Well-tuned DB small indexed queries** | `~10,000 – 50,000 / sec` |
| **In-memory Redis simple operations** | `~100,000+ / sec` |

### Worked Glimpse Calculations (Rounding Is Smart!)
Notice how rounding `86,400` seconds in a day to **`100,000`** keeps mental math effortless without changing any engineering decision:

1. **Feed Read Load:**
   $$100\text{M daily users} \times 20\text{ feed loads/day} = 2\text{B requests/day}$$
   $$2\text{B} \div 100{,}000\text{ sec/day} \approx \mathbf{20{,}000\text{ requests/sec average}}$$
   If each feed request runs `10` database queries, that is **`200,000` queries/sec** *before* even accounting for evening peak traffic!
   - **Design decision unlocked:** One Postgres node handles ~10k–50k small queries/sec. Therefore, we **must** introduce **Redis caching** for hot feeds and **read replicas** to spread the load.

2. **Photo Storage Growth:**
   $$1\text{M photos/day} \times 2\text{ MB/photo} = \mathbf{2\text{ TB/day}}$$
   Over a year, that is nearly **730 TB**—and petabytes quickly!
   - **Design decision unlocked:** Do **not** stuff raw image bytes into Postgres! Store only lightweight metadata + a URL in Postgres, place the heavy photo files in **Object Storage (S3)**, and serve them globally through a **CDN**.

*(By contrast, calculating the exact byte size of a `users` table that fits easily on a USB stick does not change a single box on your diagram—skip it!)*

### The 4-Step Estimation Checklist
1. **Estimate the load** (round numbers!).
2. **Compare it to one machine** (can one well-tuned node handle it?).
3. **Account for traffic peaks** (evenings and viral spikes are far above average).
4. **Leave headroom for failures** (survive losing a machine without collapsing).

---

## One-Page Master Cheat Sheet

| # | Core Concept | Default Starting Choice | Key Failure Mode / Question to Answer |
|---|---|---|---|
| **1** | **API Design** | REST + cursor pagination + JWT / Session header | Offset (`?page=2`) duplicates live feed items; never trust client-supplied user IDs |
| **2** | **Data Modeling** | Normalized PostgreSQL + ACID transactions | Heavy likes → DynamoDB/Cassandra; analytics → warehouse; don't denormalize early |
| **3** | **Networking** | HTTP default; SSE for 1-way push; CDN for media | Stateful SSE/WebSocket drops → reconnect with delay + random jitter |
| **4** | **Indexing** | B-tree (exact + range); compound for 2+ filters | Hash indexes cannot scan ranges; always inspect read patterns first |
| **5** | **Caching** | Redis cache-aside + TTL | Stale writes → delete/short TTL; **stampede** → probabilistic early refresh + single-flight lock |
| **6** | **Sharding** | Shard only after exhausting 1 well-tuned DB | Cross-shard ACID ≈ impossible; hot shards; scatter-gather trending queries |
| **7** | **Consistent Hashing** | Hash ring + virtual nodes | Modulo (`% N`) remaps ~89% of keys when resizing a cluster |
| **8** | **CAP & PACELC** | Decide **per operation**, not per app | Captions/feeds = AP eventual; privacy, money & tickets = CP strong; healthy links trade L vs C |
| **9** | **Numbers to Know** | Round numbers that change an actual decision | RAM `~100 ns`, SSD `~10–100 µs`, intra-DC `~1 ms`, cross-continent `~100 ms` |

---

## Chapter Navigation

- **Previous:** [16. The Shape of a Good System](#docs_system-design_16-The-Shape-of-a-Good-System)
- **Next:** End of Guide
- **Interactive Archify Fullscreen Views:** [Architecture Map](./diagrams/glimpse-system.html) · [Data Flow](./diagrams/glimpse-dataflow.html) · [Request Sequence](./diagrams/glimpse-cache-feed.html)
