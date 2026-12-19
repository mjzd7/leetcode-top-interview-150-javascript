---
title: "02. Scaling Out: Load Balancers, Health Checks & Stateless Servers"
description: "What happens when 10,000 users arrive at noon, why vertical scaling hits cost and availability ceilings, and how load balancers, health checks, and externalized sessions scale compute horizontally."
keywords: ["vertical scaling", "horizontal scaling", "load balancer", "round robin", "health check", "redundancy", "stateless server", "session store", "503"]
tags: ["system-design", "chapter-02", "load-balancer", "stateless"]
sidebar_position: 3
---

# 02. Scaling Out: Load Balancers, Health Checks & Stateless Servers

## Learning Objectives

By the end of this chapter, you will be able to:
1. Diagnose **CPU saturation**, **queueing delay**, and **HTTP `503 Service Unavailable`** during traffic spikes.
2. Contrast **vertical scaling (scale up)** against **horizontal scaling (scale out)** across cost, physical ceilings, and fault tolerance.
3. Explain **Round Robin load balancing**, active **health checks**, and **redundancy**.
4. Identify why **in-memory server sessions** break under horizontal scaling and resolve the bug using **stateless servers + a shared session store**.

---

## 1. The Noon Rush: 10 Users Become 10,000

Growth rarely arrives smoothly. Sam shares Lunch Roulette with the wider office (`500` users by Wednesday). On Thursday, a popular food creator posts a video about it and launches **Group 6**, inviting followers to vote on lunch. By Friday, **10,000 users** have signed up—and because it is a lunch app, **everyone opens it simultaneously at 12:00 PM**.

Sam's single server can complete roughly `500 req/s`. When thousands of requests arrive each second:
1. Incoming requests **queue up** waiting for CPU turns.
2. Server **CPU pins at `100%`**.
3. Page latency explodes from **`200 ms` to `8.0 s`** (`40×` slower).
4. Once the server's accept queue overflows, requests are rejected immediately with **`503 Service Unavailable`**—HTTP's way of saying *"I am alive, but overwhelmed."*

![Noon rush: 10,000 users saturate one server at 100% CPU, 8s latency, and 503 errors](./diagrams/sd-02-growth-and-noon-rush.svg)

---

## 2. Two Ways Out: Scale Up vs. Scale Out

Faced with a saturated server, engineering teams have two fundamental options:

![Comparison: Scale Up (vertical) vs Scale Out (horizontal)](./diagrams/sd-02-scale-up-vs-scale-out.svg)

### Option A: Vertical Scaling ("Scale Up")
Buy a bigger machine with more CPU cores and more RAM.
- **Appeal:** Zero code changes. Sam upgrades the instance and buys roughly three days of relief.
- **Why it inevitably fails at `100,000` users:**
  1. **Super-linear Cost:** Doubling performance at the high end does not double the cloud bill—it multiplies it (`$0.10/h → $0.81/h → $9.68/h`).
  2. **Hardware Ceiling:** Even the largest machine any cloud vendor sells has a finite limit of cores and memory channels.
  3. **Single Point of Failure (SPOF):** Putting `100%` of traffic onto one machine means a single kernel panic, power supply fault, or reboot takes the entire company offline.

![Vertical scaling hits three hard limits: cost, hardware ceiling, and single point of failure](./diagrams/sd-02-vertical-scaling-limits.svg)

### Option B: Horizontal Scaling ("Scale Out")
Run identical copies of the application on multiple commodity servers (`3 × 500 req/s = 1,500 req/s`), adding servers as noon traffic grows.

Horizontal scaling solves cost, ceilings, and single-machine failure—**at the price of two new requirements**:
1. A **Load Balancer** to distribute requests across the fleet.
2. **Stateless Servers** so *any* server can handle *any* user's request.

---

## 3. The Load Balancer: Round Robin & Health Checks

A **Load Balancer (LB)** sits directly in front of the server fleet and presents one public address to clients.

### Traffic Distribution: Round Robin
With three healthy servers, the simplest fair strategy is **Round Robin**:
$$\text{Request } k \longrightarrow \text{Server } (k \bmod 3)$$
Request 1 goes to Server 1, Request 2 to Server 2, Request 3 to Server 3, and Request 4 wraps back to Server 1. Total fleet throughput rises cleanly from `500 req/s` to **`1,500 req/s`**, bringing latency right back down to **`200 ms`**.

![Load balancer distributing 100,000 users via Round Robin across 3 servers](./diagrams/sd-02-horizontal-load-balancer.svg)

### Health Checks & Redundancy
Blind Round Robin has a fatal flaw: if **Server 2 crashes**, blind rotation still sends every third request to a dead socket—failing `33%` of users!

To prevent this, every server exposes a lightweight endpoint—`GET /health` returning `200 OK`—and the Load Balancer polls each server every few seconds: *"Are you alive?"*

When Server 2 stops answering, the Load Balancer removes it from the active pool and splits traffic across Servers 1 and 3 (`1,000 req/s` combined). Keeping spare capacity so one machine's failure causes zero user-visible downtime is called **redundancy**.

![Health checks detect Server 2 failure and route traffic around it for zero downtime](./diagrams/sd-02-health-checks-redundancy.svg)

---

## 4. The Hidden Bug: In-Memory Sessions vs. Stateless Servers

The moment Sam deploys three servers behind a Load Balancer, Ben reports a baffling bug: *"Every few taps, the app logs me out!"*

Here is why:
1. Ben logs in. The Load Balancer sends his login request to **Server 1**.
2. Server 1 issues a session ticket to Ben's phone and writes a note in **its own RAM**: `memory["ticket_99"] = "ben"`.
3. Seconds later, Ben taps *Vote*. Round Robin sends his request to **Server 2**.
4. Server 2 checks its own RAM for `"ticket_99"`—and finds nothing! It rejects Ben as unauthenticated.

### The Fix: Externalize State into a Shared Store

A **stateless server** stores *zero* user-specific state in local RAM between requests. Instead, sessions move into a dedicated, fast **Shared Store** (such as Redis or a lightweight session store) sitting outside the web servers:

```javascript
// BEFORE (Stateful — breaks behind a Load Balancer)
const localSessions = new Map(); // Lives only in Server 1's RAM!
app.post('/votes', (req, res) => {
  const user = localSessions.get(req.cookies.ticket); // undefined on Server 2!
  if (!user) return res.status(401).json({ error: 'Log in again' });
  // ...
});

// AFTER (Stateless — any server can answer any user)
app.post('/votes', async (req, res) => {
  const user = await sharedStore.get(`session:${req.cookies.ticket}`);
  if (!user) return res.status(401).json({ error: 'Log in again' });
  // Save vote in database...
  res.status(200).json({ status: 'ok' });
});
```

Now Ben's ticket resolves identically whether Round Robin lands him on Server 1, Server 2, or Server 3—and if Server 2 crashes mid-lunch, nobody loses their session.

![Stateless servers read session tickets from a shared store so any server can serve Ben](./diagrams/sd-02-sessions-vs-stateless.svg)

---

## 5. Failure Modes & Design Trade-Offs

| Mechanism | What It Solves | Subtle Failure Mode | Production Mitigation |
|---|---|---|---|
| **Round Robin** | Uneven load on server fleet | Sends heavy requests to an already slow server | Use *Least Connections* when request costs vary wildly |
| **Health Checks** | Routing into crashed machines | *Shallow* `/health` returns `200` even when DB is unreachable | Include dependency checks or separate `/live` vs `/ready` probes |
| **Sticky Sessions (Alternative)** | Keeps sessions in server RAM | Breaks if that server crashes; creates uneven load skew | Avoid sticky sessions; prefer **stateless servers + shared store** |
| **Shared Session Store** | Enables true statelessness | Becomes a shared dependency on every authenticated request | Keep session payloads tiny and replicate the shared store |

---

## 6. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose you have 3 servers, each handling $500\text{ req/s}$, serving $1,200\text{ req/s}$ at noon. Server 2 crashes and health checks remove it. What happens next?</summary>

**Answer:** Remaining fleet capacity drops from $1,500\text{ req/s}$ to $1,000\text{ req/s}$, which is below the $1,200\text{ req/s}$ arrival rate! Queues build up on Servers 1 and 3 and `503` errors begin. This is why production capacity planning uses **N + 1 (or N + 2) redundancy**: you must provision enough servers that the fleet *still* handles peak load after losing a machine.
</details>

<details>
<summary><strong>Question 2:</strong> Why is a shared session store kept separate from the main relational `votes` database?</summary>

**Answer:** Every authenticated API call reads the session first. Mixing high-frequency session lookups with heavy transactional queries creates contention on the main database—and keeping sessions in a fast in-memory store like Redis keeps authentication overhead under a millisecond.
</details>

---

## Chapter Navigation

- **Previous:** [01. One Request: Client, Server, API & Database](#docs_system-design_01-one-request)
- **Next:** [03. Indexes & Caching](#docs_system-design_03-indexes-and-caching)
