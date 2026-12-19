---
title: "06. Message Queues & Background Workers"
description: "Why running 200,000 notifications inline times out HTTP requests, and how decoupling work with a Message Queue, Consumer Workers, at-least-once retries, and Dead Letter Queues keeps endpoints sub-second."
keywords: ["message queue", "async processing", "producer", "consumer", "worker pool", "at-least-once delivery", "dead letter queue", "DLQ"]
tags: ["system-design", "chapter-06", "message-queue", "async"]
sidebar_position: 7
---

# 06. Message Queues & Background Workers

## Learning Objectives

By the end of this chapter, you will be able to:
1. Identify workloads that belong **outside the synchronous HTTP request/response path**.
2. Architect a **Producer → Message Queue → Consumer Worker Pool** pipeline and explain how workers scale independently of web servers.
3. Derive why distributed queues provide **at-least-once delivery** (and can duplicate messages when a worker crashes before acknowledging).
4. Prevent poison messages from stalling a queue using **max-retry thresholds** and a **Dead Letter Queue (DLQ)**.

---

## 1. The Synchronous Trap: 200,000 Notifications Before Answering

Sam ships a requested feature: when a group organizer closes a lunch vote (`POST /close`), notify every member of the winner.

For a 10-person team, sending 10 push notifications inside `POST /close` takes milliseconds. Then the food creator closes **Group 6** with **200,000 members**.

Because the server attempts to dispatch all `200,000` notifications in a synchronous `for` loop *before* replying:
1. The work takes **minutes**, far exceeding HTTP client/load-balancer timeouts (`~30 s`).
2. At notification `1,240`, the creator's phone displays a **timeout error**.
3. Assuming it failed, the creator taps *Close* again—restarting the loop from member `1` and sending duplicate alerts to the early members!

![Synchronous loop sending 200,000 notifications inside POST /close times out and triggers duplicate retries](./diagrams/sd-06-sync-200k-timeout.svg)

---

## 2. Splitting "Now" from "Later"

Look closely at what actually needs to happen while the organizer stares at a spinner:
- **Now (`0.2 s`):** Record that voting is closed and confirm *"Done!"* to the creator.
- **Later (asynchronously):** Fan out `200,000` push notifications across mobile push gateways.

This split requires three cooperating pieces:
1. **A Message Queue:** A durable, shared to-do list between machines.
2. **Workers:** Background processes dedicated to pulling tasks off the queue and executing them.
3. **Retries + Dead Letter Queue (DLQ):** Automatic recovery for transient failures and isolation for permanent failures.

![Splitting synchronous answer from asynchronous 200,000-notification fan-out via Queue, Workers, and DLQ](./diagrams/sd-06-queue-workers-retries-trio.svg)

---

## 3. Producers, Consumers, At-Least-Once Delivery & DLQs

### How the Pipeline Operates
1. **Producer (`Web Server`):** When `POST /close` arrives, the server writes **one tiny message**—`{ event: "voting_ended", groupId: 6 }`—onto the queue and immediately replies `200 OK ("done")` in **`0.2 seconds`**.
2. **Consumer (`Worker Pool`):** Background workers pull that single message, expand it into `200,000` individual notification jobs (or batches), and dispatch them in parallel. If the backlog grows, Sam simply spins up more workers without touching web servers.

### Why Crashes Cause Duplicate Delivery ("At-Least-Once")
Suppose Worker 1 pulls a batch of notifications, delivers the first 500, and crashes before sending an **`ack` (acknowledgement)** back to the queue.

Because the queue never received an `ack`, its visibility timeout expires and it hands the exact same message to Worker 2. Worker 2 re-runs the batch—so those first 500 members can receive the notification **twice**.

That is why distributed queues generally guarantee **at-least-once delivery**, *not* magically-once delivery. (In Chapter 07, we will make workers **idempotent** so duplicate deliveries cause zero duplicate alerts.)

### Poison Messages & the Dead Letter Queue (DLQ)
What if notification #48,210 points to a phone token that was permanently deleted and fails on *every* attempt? Without a retry limit, that single bad message would bounce back to the queue forever, starving healthy work behind it (**head-of-line blocking**).

After $K$ failed attempts (say `3` or `5` retries), the queue moves the message into a separate **Dead Letter Queue (DLQ)** where engineers can inspect, alert on, or replay it later without blocking live traffic.

```javascript
// Producer (HTTP API Server) — fast ~200 ms response
app.post('/close', async (req, res) => {
  const { groupId, roundId } = req.body;
  await db.markRoundClosed(groupId, roundId);
  await queue.enqueue('notifications', { type: 'voting_ended', groupId, roundId });
  res.status(200).json({ status: 'done' });
});

// Consumer (Background Worker) — scales independently
queue.consume('notifications', async (msg) => {
  try {
    await sendPushNotification(msg.memberId, msg.winner);
    await msg.ack(); // Confirm completion ONLY after side effect finishes
  } catch (err) {
    if (msg.attempts >= 3) {
      await dlq.send('notifications-dlq', { msg, error: err.message });
      await msg.ack(); // Remove poison message from main queue
    } else {
      await msg.nack(); // Re-queue for retry
    }
  }
});
```

![Async fan-out architecture with producer, consumer workers, at-least-once retries, and DLQ](./diagrams/sd-06-async-fanout-and-dlq.svg)

---

## 4. Failure Modes & Design Trade-Offs

| Concept | Advantage | Failure Mode / Pitfall | Mitigation |
|---|---|---|---|
| **Async Enqueue** | Drops endpoint latency from minutes to `0.2 s` | Enqueue succeeds, or DB commits & crash happens before enqueue | **Transactional Outbox** pattern if DB + queue must never diverge |
| **At-Least-Once** | Zero silent job loss on worker crashes | Crashed workers trigger redelivery duplicates | Make consumers **idempotent** (Chapter 07) |
| **Dead Letter Queue** | Isolates poison pills from healthy traffic | Silent failures if nobody monitors the DLQ | Alert on DLQ depth $> 0$ and build a replay tool |

---

## 5. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Why must a worker call <code>msg.ack()</code> <em>after</em> finishing the notification work rather than right when it pops the message off the queue?</summary>

**Answer:** If the worker acknowledged on pop and crashed 10 ms later before sending the notification, the queue would think the job succeeded and delete it permanently—violating reliability (`at-most-once` loss). Acking *after* completion guarantees **at-least-once** execution.
</details>

<details>
<summary><strong>Question 2:</strong> Name two user actions in Lunch Roulette that should <em>not</em> be deferred to an async queue.</summary>

**Answer:** (1) `GET /results` (the user needs the live count immediately to decide where to eat), and (2) login / authentication checks. Async queues only help when the caller does not need the slow work's output in the immediate HTTP response.
</details>

---

## Chapter Navigation

- **Previous:** [05. Object Storage & CDNs](#docs_system-design_05-object-storage-and-cdn)
- **Next:** [07. Idempotency & Retry Safety](#docs_system-design_07-idempotency)
