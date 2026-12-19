---
title: "01. One Request: Client, Server, API & Database"
description: "How a single tap travels from client phone to server API and relational database on disk, and how Latency and Throughput measure baseline system health."
keywords: ["client server", "HTTP", "API", "REST", "database", "latency", "throughput", "status codes"]
tags: ["system-design", "chapter-01", "http", "database"]
sidebar_position: 2
---

# 01. One Request: Client, Server, API & Database

## Learning Objectives

By the end of this chapter, you will be able to:
1. Trace the complete round-trip lifecycle of a single user action across **client**, **network**, **application server**, and **relational database**.
2. Explain an **API** as a bounded contract of operations (`GET` vs `POST`) with HTTP status codes.
3. Distinguish **durability** (disk-backed database state) from **ephemeral process memory** (server RAM).
4. Define **Latency** and **Throughput** mathematically, relate them via **Little's Law**, and recognize why degradation surfaces in these two metrics first.

---

## 1. The Origin Story: Ten Users, One Server, One Database

Every day at noon, Sam's 10-person engineering team wastes 20 minutes debating where to eat. Ben claims he is happy with anything, then vetoes every suggestion. Over a weekend, Sam writes **Lunch Roulette**: teammates open a mobile screen, vote on restaurants, and let the app declare the winner.

Sam deploys the entire backend onto **one application server** connected to **one relational database**. For 10 coworkers, it is instantaneous and rock solid.

![Sam's team and the 10-user Lunch Roulette origin architecture](./diagrams/sd-01-lunch-roulette-origin.svg)

Do not underestimate this baseline. Before you can design systems for a million users, you must be able to trace **one single request** with complete mechanical precision.

---

## 2. Client, Server, HTTP, and the API Menu

When Ben taps **Vote** on Pizza Palace, two distinct machines cooperate across the internet:

- **Client**: Ben's phone—the initiator that formats user intent into a request and renders the response.
- **Server**: Sam's remote computer—the always-on process listening on a network port for incoming requests.

The phone sends a structured text message over **HTTP** (Hypertext Transfer Protocol)—the exact same protocol browsers use for web pages. Inside that message are two key parts:
1. **Method + Path**: `POST /votes` (what action is requested).
2. **Body / Payload**: `{ "restaurant": "pizza" }` (the data needed to perform it).

An **API** (Application Programming Interface) is simply **the explicit menu of requests a server knows how to answer**. Anything not on the menu is rejected. Lunch Roulette's initial API has exactly three operations:

| HTTP Endpoint | Verb Semantics | Purpose | Server Action |
|---|---|---|---|
| `GET /restaurants` | Read-only fetch | Load candidate places for the round | Return the list of restaurants |
| `POST /votes` | Create / submit action | Submit a user's restaurant vote | Validate & write row to database; return `200 OK` |
| `GET /results` | Read-only aggregate | View live vote tally | Query/count rows in database; return counts |

![Client and server: HTTP request and three-endpoint API menu](./diagrams/sd-01-client-server-api.svg)

---

## 3. Why the Database Exists: Durability Across Restarts

A crucial question every first-year systems student asks is: *"Why not just keep the vote tally in a JavaScript object or Python dictionary inside the server's memory?"*

The answer is **volatility**. Application server memory (RAM) evaporates the instant the process restarts, deploys new code, or loses power. A vote cast at 11:58 AM must still exist if Sam restarts the server at 11:59 AM.

That is the job of the **Database**—a specialized engine engineered to:
1. **Persist data durably on disk** (surviving crashes and restarts via write-ahead logs and storage pages).
2. **Retrieve and filter structured records quickly** using query plans and indexes.

When the server handles `POST /votes`, it writes one structured row into the `votes` table (`user: "ben"`, `group: 42`, `round: 9`, `restaurant: "pizza"`) and only *after* the database confirms durability does the server return HTTP **`200 OK`** to Ben's phone.

![Database stores Ben's vote as a durable row in the votes table](./diagrams/sd-01-database-votes-table.svg)

### Concrete Implementation (Minimal Node.js / Express + SQL)

```javascript
// Minimal baseline API server illustrating the three endpoints
import express from 'express';
const app = express();
app.use(express.json());

// 1. Menu item: fetch restaurants
app.get('/restaurants', async (_req, res) => {
  const rows = await db.query('SELECT id, name FROM restaurants ORDER BY id');
  res.status(200).json(rows);
});

// 2. Menu item: persist one vote durably before replying 200 OK
app.post('/votes', async (req, res) => {
  const { user, groupId, roundId, restaurant } = req.body;
  await db.query(
    'INSERT INTO votes (user_id, group_id, round_id, restaurant) VALUES ($1, $2, $3, $4)',
    [user, groupId, roundId, restaurant]
  );
  res.status(200).json({ status: 'ok' });
});

// 3. Menu item: count votes from database
app.get('/results', async (req, res) => {
  const { groupId, roundId } = req.query;
  const counts = await db.query(
    'SELECT restaurant, COUNT(*)::int AS votes FROM votes WHERE group_id = $1 AND round_id = $2 GROUP BY restaurant',
    [groupId, roundId]
  );
  res.status(200).json(counts);
});
```

---

## 4. The Two Vital Signs: Latency and Throughput

Every system design problem reduces, at its core, to managing two numbers:

1. **Latency ($L$)**: *How long one request takes from tap to answer.*
   - In Lunch Roulette's baseline, a full round trip (`client → server → database → server → client`) takes **$200\text{ ms}$** (one fifth of a second).
2. **Throughput ($X$)**: *How many requests the server can complete per second.*
   - Our single modest server handles roughly **$500\text{ req/s}$**.

![Latency (200 ms) and Throughput (500 req/s) vital-sign gauges](./diagrams/sd-01-latency-throughput.svg)

### First-Principles Math: Little's Law & Concurrency

Students often confuse Latency and Throughput because improving one sometimes improves the other—until saturation hits. Their exact mathematical relationship for any stable queueing system is **Little's Law**:

$$N = X \times L$$

Where:
- $N$ = average number of concurrent requests in flight inside the system,
- $X$ = throughput (requests completed per second),
- $L$ = average latency (seconds per request).

**Worked Example:** At $X = 500\text{ req/s}$ and $L = 0.2\text{ s}$:
$$N = 500 \times 0.2 = 100\text{ concurrent requests in flight.}$$

Wait—what happens when $1,500$ requests arrive in one second while the server can only finish $500\text{ req/s}$? Excess requests cannot vanish; they accumulate in a **wait queue**. As the queue grows, $L$ climbs from $200\text{ ms}$ to many seconds while $X$ stays pinned at $500\text{ req/s}$. That exact breakdown is where Chapter 02 begins.

---

## 5. Failure Modes & Design Trade-Offs

| Dimension | Baseline Decision | Strength | Failure Mode / Limit |
|---|---|---|---|
| **Single Server** | Run all API code in one process | Zero coordination overhead; trivial deployment | Hard CPU/thread ceiling (`~500 req/s`); single point of failure |
| **Single Database** | One relational instance on one disk | ACID transactions; immediate consistency; simple SQL | Disk crash loses availability; `1M+` rows slow unindexed scans |
| **Synchronous Write** | Server awaits DB commit before `200 OK` | Client knows vote is durable on disk | Round-trip latency includes network + disk fsync (`~200 ms`) |

---

## 6. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why should <code>POST /votes</code> wait for the database write to succeed before returning <code>200 OK</code> rather than replying immediately and saving asynchronously?</summary>

**Answer:** If the server replies `200 OK` before writing to durable storage and crashes 10 milliseconds later, the user believes their vote was counted when it was actually lost. Replying `200 OK` *after* the database commit preserves the durability contract. (We will see in Chapter 06 when async queues *are* appropriate: when the work—like sending 200,000 push notifications—does not need to finish before acknowledging the user's intent.)
</details>

<details>
<summary><strong>Question 2:</strong> Suppose you optimize a database query so Latency drops from $200\text{ ms}$ to $20\text{ ms}$, while CPU work per request drops by $10\times$. What happens to both Latency and Throughput?</summary>

**Answer:** Latency drops by $10\times$ ($200\text{ ms} \to 20\text{ ms}$), and because each request now holds CPU/DB resources for one-tenth the time, maximum Throughput can rise proportionally (up to the next bottleneck, such as network bandwidth or lock contention). Conversely, adding more servers *increases* Throughput without necessarily reducing single-request Latency!
</details>

---

## Chapter Navigation

- **Previous:** [00. Foundations: Why Every Box Exists](#docs_system-design_00-overview)
- **Next:** [02. Scaling Out: Load Balancers, Health Checks & Stateless Servers](#docs_system-design_02-scaling-out)
