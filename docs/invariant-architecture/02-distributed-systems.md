# 02. Distributed Systems in Invariant

Invariant is a serverless app, which is a polite way of saying it is a distributed system that mostly refuses to admit it. Vercel runs stateless functions that come and go, GitHub Pages serves a frozen copy of the same `docs/` tree, Upstash holds the little state we actually persist, and OpenAI / Groq / Tavily / GitHub sit on the other side of a network that drops packets. Every interesting failure in this product is a failure of *distance*: a request in one process, a cache in another, a clock that only ticks locally.

This chapter is my honest map of that distance. I took the seven mechanisms from [DS · The Whole Map](#docs_distributed-systems_09-the-whole-map) and asked, for each one, the same three questions: how does Invariant implement it *today*, what snaps at 10× and 100×, and what is the exact file and trade-off for the gap? Where a mechanism is genuinely delegated to managed infrastructure I say so — hiding behind "the platform handles it" is how people get paged by their own design. Where we wired something but never called it, I say that too.

Two shapes recur. First, **statelessness is a choice we pay for twice**: sessions and progress are cheap because we pushed state outward, but every in-process `Map` we kept (rate limits, circuit breakers, semantic cache) is a little island of consistency that dies at cold start and disagrees with its siblings. Second, **the network is not the enemy; unbounded state on a forgetful process is**. Bump `SESSION_EPOCH` and a month-old cookie stops working instantly, with no database and no user list — that is the model to aspire to. A semantic cache living only in one invocation's memory is the model to escape.

> **Creator Talk-Track — the one sentence to hold onto**
> "Invariant does not run a consensus cluster. We rent consensus from Upstash, GitHub, and Vercel, and the only times we get burned are the places where we quietly kept state in a process that the platform can delete without asking us."

Cross-links to the four courses: [System Design](#docs_system-design), [Distributed Systems](#docs_distributed-systems), [CI/CD](#docs_ci-cd), [Git](#docs_git).

---

## 0. The deployment shape: one codebase, two hosts

Before any mechanism matters, you have to know where the code runs. The portal is a static bundle — `docs/index.html` plus `docs/curriculum-data.js` — served two ways:

- **Vercel** (`invariant-manual.vercel.app`): the full product. Same-origin relative `/api/*` routes reach the serverless functions for chat, judge, auth, and progress.
- **GitHub Pages** (`./docs`): the same static tree, read-only. There is no `/api/*` here, so the client degrades gracefully when a call fails — reading still works, chatting and judging do not.

![Invariant dual-hosting split: Vercel full API vs GitHub Pages read-only static with graceful degradation](./diagrams/ia-02-dual-hosting.svg)

That split is the cheapest availability trick in the building: content is a CDN object, not a function call. It also creates the preview-deployment OAuth gap — a preview URL needs a registered `PUBLIC_ORIGIN` (or a second GitHub OAuth app) or the login callback bounces. Same-origin relative URLs mean we never hardcode a host in the browser; the flip side is that a preview without origin configuration looks broken in exactly the one flow users notice.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Dual hosting & same-origin API | **Implemented** — static `docs/` on Vercel (full `/api/*`) and GitHub Pages (read-only, graceful degradation); relative `/api/*` URLs in the client | More read-only mirror hosts multiply the places a stale bundle can live; more preview URLs multiply OAuth-origin mistakes | `api/_lib/session.mjs:appBaseUrl()` prefers `PUBLIC_ORIGIN`, else forwarded headers. Fix: always set `PUBLIC_ORIGIN` per preview + register a preview OAuth app. Trade-off: extra config vs. preview login that actually works. |

---

## 1. Partial Failure & the Four Cases of Silence

The distributed-systems canon (see [DS 01 · Partial Failure](#docs_distributed-systems_01-partial-failure)) says there are four ways a component can fail silently: it **crashes**, its **reply is dropped**, it is **alive but slow**, or the **network between you and it is partitioned**. Invariant sees all four on every chat turn, because a chat turn fans out to OpenAI, possibly Tavily, and Upstash rate limits — all through a network we do not control.

- **Crash:** a Vercel invocation dies mid-stream. The client's `25,000 ms` first-token watchdog (`FIRST_TOKEN_TIMEOUT_MS`) fires and shows a recovery affordance; a `{"truncated":true}` frame lets the user continue rather than lose the whole answer.
- **Dropped reply:** an SSE ACK or the stream tail vanishes after the server wrote it. The server believes the turn completed; the client only saw a partial reveal. This is the true at-least-once seam — a client retry can spend tokens on a turn the user already saw.
- **Alive but slow:** OpenAI stalls past the retry threshold. We allow exactly one slow retry (`CHAT_SLOW_RETRIES = 1`) and guard the whole turn with a wall-clock budget so we can still write a tail frame instead of being killed by the platform.
- **Partitioned:** Upstash is unreachable. `kv.mjs` and the rate limiter fail *open* to explicit `{ ok: false }` / a local floor, so a KV outage never 500s a study session — we trade strict quotas for a working reader.

The judge has its own, simpler failure surface: a 3-second `shouldInterruptAfterDeadline` kills runaway user code inside QuickJS, and the verdict channel is written to a dedicated `__VERDICT__` slot that survives log truncation. A crashed sandbox yields a structured failure verdict, not a 500.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Partial failure / four silences | **Implemented** — client watchdog, `{"truncated":true}` continuation, 1 slow retry, KV fail-open, judge interrupt + dedicated verdict channel | Dropped SSE ACKs become duplicate billable turns; more concurrent invocations mean more partial reveals per minute | `api/chat.mjs` (watchdog, retry) + `api/_lib/kv.mjs` (degrade). Fix: idempotency key per turn (see §3). Trade-off: a small key store vs. double spend on flaky links. |

---

## 2. Timeouts & Heartbeats

A timeout is the only honest statement a distributed system can make about time: "I will not wait longer than this." Invariant sets them deliberately, because the platform's own limit is the hardest one of all.

- `api/chat.mjs:49` exports `maxDuration = 60` — the serverless hard ceiling, exported from code rather than declared in `vercel.json`.
- `TOTAL_BUDGET_MS = (maxDuration - 8) * 1000` = **52 s** of usable wall clock; the 8-second reserve exists so we can still emit a tail frame instead of being cut off mid-write.
- `HEARTBEAT_MS = 10_000`: while the first token is pending we write `: ping\n\n` every **10 s** so proxies and the browser do not declare the connection dead. Once streaming starts, the heartbeat budget is recomputed against the first-token deadline.
- Client side: `FIRST_TOKEN_TIMEOUT_MS = 25_000` watchdog, reset on any `{"status":"..."}` frame.
- Upstash: `kvCommand()` wraps every call in a `5,000 ms` `AbortController`.
- Judge: `3,000 ms` sandbox interrupt on `/api/judge/run`; `1,500 ms` on `verify_js_code`. Tavily web calls get `8 s`.

> **Creator Talk-Track — why 52, not 60**
> "Every one of those numbers is a subtraction from a ceiling I do not control. I keep 8 seconds back on purpose: a response that dies silently at exactly 60 s is worse than one that ends early with a 'continue' button, because the first looks like a bug and the second looks like a feature."

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Timeouts & heartbeats | **Implemented** — 60 s platform cap, 52 s budget, 10 s SSE ping, 25 s client watchdog, 5 s KV, 3 s/1.5 s sandbox, 8 s Tavily | Under load, provider latency eats the 52 s budget before any content streams; more users mean more heartbeat frames and longer idle streams | `api/chat.mjs:56,58` + `api/_lib/kv.mjs:20`. Fix: latency-aware provider selection and a tighter first-token SLO; trade-off: lower creative ceiling for predictable TTFT. |

---

## 3. Idempotency Keys & Delivery Guarantees

"Idempotent" means doing it twice equals doing it once. Invariant is a mix:

- **Effectively once by construction:** `recordPass()` is a set-union — adding the same slug again is a no-op, so a retried "mark done" is harmless. `recordPredictionEvents()` appends and trims to the most recent `EVENT_KEEP = 500` entries; repeated identical events still grow the key, so it is *not* truly idempotent (it is bounded).
- **At-most-once intent, at-least-once risk:** `POST /api/chat` spends tokens. A client that retries after a dropped ACK can pay twice for one answer. There is no turn idempotency key today.
- **Safe to repeat:** `POST /api/judge/run` (20 runs/min per user, process-local — see §5) produces a deterministic verdict for deterministic code; `POST /api/auth/logout` simply clears a cookie.

The `dryrun-events` functions (`readPredictionEvents` / `recordPredictionEvents` in `api/_lib/kv.mjs`) are fully written and unit-tested against the KV emulator — and **called by zero API routes**. The code even says so: "Nothing calls them from a route yet." That is an important kind of gap: not missing, not broken, just *unwired*. Do not mistake an implemented helper for a shipped feature.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Idempotency & delivery | **Partial / Unwired** — `recordPass` set-union is idempotent; `dryrun-events` (`EVENT_KEEP = 500`) implemented but called by zero routes; chat has no turn key | Duplicate token spend on retry grows linearly with flaky-link rate; capped event keys silently drop older predictions at scale | `api/_lib/kv.mjs:66,112` + `api/chat.mjs`. Fix: a `turnId` hashed into the cache scope and rate key; wire a `/api/dryrun/events` route. Trade-off: one more KV round trip vs. no double billing. |

---

## 4. Replication, Quorums & Consistency

We deliberately do not run our own database. Replication and quorum are rented:

- **Sessions:** stateless HMAC-SHA256 `sid` cookie, 30-day expiry, signature compared with `crypto.timingSafeEqual`. The payload is `{ githubId, login, epoch, iat, exp }`, and `epoch` is stamped *after* the caller spread so it cannot be forged through the API.
- **`SESSION_EPOCH`:** the global kill-switch. `sessionEpoch()` reads the env var per call and falls back to `1` on any non-integer — a typo must never log everyone out. `verifySession()` invalidates any cookie whose epoch differs; an *absent* epoch means "minted before epochs existed" and is treated as the default so the deploy that introduces the switch does not mass-logout readers. Bump it, and a month-old leaked cookie dies with no storage, no migration, no user list.

![SESSION_EPOCH global revocation switch: stateless HMAC cookies invalidated by an epoch bump, no database](./diagrams/ia-02-session-epoch.svg)

- **Upstash KV:** managed replication/quorum. `readProgress` / `recordPass` use `user:<githubId>:progress`; a missing key returns `{ ok: true, done: [] }`, a transport failure returns `{ ok: false }`. The client merges the server `done[]` set with `localStorage`'s `lt150-done-v1`.
- **GitHub OAuth:** `oauth_state` cookie (10-minute TTL) is the entire CSRF defense for an OAuth app with no PKCE; `PUBLIC_ORIGIN` overrides forwarded headers so a hostile `x-forwarded-host` cannot choose where users log in.
- **`api/auth/me.mjs`:** browser probes carrying `sec-fetch-mode` or `x-soft-auth: 1` get HTTP `200` with an unauthenticated payload instead of `401`, to keep the console clean.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Replication, quorum, consistency | **Delegated to Managed Infra** — HMAC sessions + `SESSION_EPOCH`; Upstash KV; GitHub OAuth; probe-aware `me.mjs` | Set-union merge has no tombstones or versions, so a deletion on one device resurrects on the next sync (see §7); more auth traffic concentrates on one GitHub OAuth app | `api/_lib/session.mjs:40,68` + `api/_lib/kv.mjs:48`. Fix: versioned progress records; trade-off: a few bytes per record for correct deletes. |
| Clear-cookie consistency | **Missing** — `sessionCookieHeader()` and `oauthStateCookieHeader()` add `Secure` via `cookieSecure()`, but `clearSessionCookieHeader()` and `clearOauthStateCookieHeader()` omit it | Logout on a TLS host expires a cookie without the `Secure` attribute; a mismatch can leave a stale secure cookie behind at scale | `api/_lib/session.mjs:184,208`. Fix: append the same `Secure` predicate to both clear headers. Trade-off: none — it is a one-line correctness fix. |

---

## 5. Consensus, Split Brain & the In-Memory Islands

We explicitly do **not** run Raft. Running your own consensus cluster to store session or progress state would be self-inflicted operational debt when Upstash and GitHub already provide durable, replicated state with real quorums. That is a feature, not a shortcut.

But "we don't run Raft" does not mean "no split brain." Split brain here means two stateless invocations holding different answers to the same question, because each keeps state only in its own process:

- **`judge rateState`** (`api/judge/run.mjs:13`): a process-local `Map`, `RATE_WINDOW_MS = 60 * 1000`, `RATE_MAX_RUNS = 20`, keyed by `githubId`. Across regions or cold starts, the 20-run cap is per-instance, not per-user — a determined user rotates instances to bypass it.
- **`semantic-cache.mjs`**: `scopeStore` is a plain in-process `Map` (`20` entries per scope, `250` global, cosine threshold `0.94`). It is **not** shared across serverless instances or cold starts, despite comments that talk about KV resilience. Worse, `api/chat.mjs:375` hardcodes `corpusHash: 'invariant-150-v3'` instead of the real `guide-index.json` value `d82f70c11668b717`, so a curriculum rebuild can serve a stale cache hit under an unchanged key. `computeScopeKey()` fingerprints `pageContext` as `slice(0, 100) + ':' + length` and includes raw prior turns (`history.slice(0, -1)`), so a differing follow-up misses multi-turn cache hits.
- **`llm-gateway.mjs` circuit breaker**: a `CircuitBreaker` with `CLOSED`/`OPEN`/`HALF_OPEN`, failure threshold `3`, cooldown `30 s`, plus a Groq fallback (`llama-3.3-70b-versatile`, `maxRetries: 0`). `api/chat.mjs` **imports** `getCircuit`, `getCircuitState`, and `resolveCandidateProviders` — and never calls them inside `streamTurn()`. The breaker and `primaryKeyIndex` are process-local too. And `isAvailable()` returns `true` unconditionally in `HALF_OPEN` instead of gating on `halfOpenInFlight`, so the "single canary" can become a stampede of simultaneous probes.

![In-memory semantic cache and unwired circuit breaker as per-instance split-brain islands](./diagrams/ia-02-cache-circuit.svg)

> **Creator Talk-Track — the most expensive bug in this chapter**
> "I wrote a good circuit breaker and a good semantic cache, then forgot to call one and hardcoded the other's invalidation key. An unwired safety component is worse than none: it passes its unit tests, it looks in the architecture diagram, and it does nothing when the provider actually goes sideways."

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Consensus / split brain | **Delegated to Managed Infra** for durable state; **Partial / Unwired** for in-process islands (judge `rateState`, `semantic-cache`, circuit breaker) | Each cold start is a fresh island: quotas reset, caches miss, breakers forget; the `HALF_OPEN` canary stampedes on a flaky provider | `api/judge/run.mjs:13`, `api/_lib/cache/semantic-cache.mjs:74`, `api/_lib/gateway/llm-gateway.mjs:41`. Fix: Upstash-backed rate/limit keys, real `corpusHash`, call the breaker in `streamTurn()`, gate `HALF_OPEN` on `halfOpenInFlight`. Trade-off: network round trips on the hot path. |
| Semantic cache invalidation | **Missing** — hardcoded `corpusHash: 'invariant-150-v3'` vs. real `d82f70c11668b717`; in-memory only; coarse context fingerprint | After a curriculum rebuild, stale answers are served under an unchanged key; a cache hit in one region is invisible in another | `api/chat.mjs:375` + `api/_lib/cache/semantic-cache.mjs:54,74`. Fix: read `guide-index.json`'s `corpusHash`, back the store in KV, hash full context. Trade-off: a KV lookup per turn vs. correctness across rebuilds. |

---

## 6. CAP & PACELC, classified per feature

CAP is not a label for a whole product; PACELC (see [DS 06 · CAP & PACELC](#docs_distributed-systems_06-cap-and-pacelc)) adds the normal-day latency/consistency trade-off. Here is every Invariant subsystem, classified honestly:

![CAP/PACELC classification of every Invariant subsystem: guides AP/EL, chat PA/EL, judge PC/EC, auth PC/EC, progress PA/EL](./diagrams/ia-02-cap-pacelc.svg)

| Subsystem | CAP under partition | PACELC else (normal day) | Why |
|---|---|---|---|
| Reading guides / static portal | **AP** | **EL** | A CDN object is available everywhere; no coordination, lowest latency. Staleness is a build-time concern, not a runtime one. |
| AI Chat (`/api/chat`) | **PA** (with Groq fallback) | **EL** | We answer rather than block; the fallback provider is the availability lever. Normal days optimize for local, low-latency streaming, not cross-region consistency. |
| Judge (`/api/judge/run`) | **PC** when gated | **EC** | With auth + rate limiting, a rejected request is better than an ungated one; correctness of verdict dominates. |
| Auth / sessions (`SESSION_EPOCH` + HMAC) | **PC** | **EC** | A cookie either verifies under the current epoch or does not — no availability given to a stale token. Consistent revocation beats "let them in." |
| Progress sync (`localStorage` ↔ KV) | **PA** | **EL** | Set-union merges are available offline on both sides; normal days favor instant local writes, accepting that conflicts need repair (§7). |

The uncomfortable truth: the row that looks best on paper — progress sync, `PA / EL` — is the one with a real correctness bug (resurrection), because we chose availability without a conflict-resolution protocol. CAP classification tells you what you gave up; it does not tell you that you gave it up *wrong*.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| CAP / PACELC per feature | **Implemented** as a design reality — the five classifications above hold in code today | Judge's PC guarantee rests on a process-local rate Map, so "PC" is only true on one instance; chat's PA rests on an unwired fallback | `api/judge/run.mjs:13`, `api/chat.mjs:39-45`. Fix: make the gating state shared so PC is real cluster-wide. Trade-off: latency on the judge hot path. |

---

## 7. Logical / Vector Clocks & 2PC vs Sagas

The deepest consistency problem in Invariant is not in the cloud — it is between a browser's `localStorage` (`lt150-done-v1`) and Upstash KV (`user:<githubId>:progress`). Both sides merge by **set union**: `done[]` on the server ∪ `done[]` on the device. That is idempotent and offline-friendly, which is why we chose it. It is also wrong for deletions with no extra metadata:

- Device A marks problem 42 done and syncs. Device B, offline, still has 42 undone, marks nothing, then syncs. Set union keeps 42 done — fine.
- Now invert it: the user "un-marks" 42 on Device B (or an admin removes it from the set). Set union on the next sync **resurrects 42**, because Device A still holds it and there is no tombstone, version, or vector clock to say which write is newer.

Without a version or a tombstone, "absent" and "deleted" are indistinguishable. This is the classic case for a version counter per item or a vector clock per device; see [DS 07 · Logical Clocks](#docs_distributed-systems_07-logical-clocks) and [DS 04 · Replication & Consistency](#docs_distributed-systems_04-replication-and-consistency). We have not paid that cost yet — at pilot scale a resurrected checkmark is an annoyance, not an outage. At 100× it becomes a support queue.

For cross-service work we deliberately avoid two-phase commit. A judge run → `recordPass()` → `dryrun-events` chain (and a future credits/billing flow) cannot hold a distributed lock across a serverless boundary. We use idempotent, compensable steps instead — a Saga shape: see [DS 08 · Two-Phase Commit & Sagas](#docs_distributed-systems_08-two-phase-commit-and-sagas). Each step is safe to retry (set-union writes, capped event appends), so the "compensation" is usually a no-op rather than an undo. That is the whole reason idempotency from §3 matters here.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| Logical / vector clocks & conflict resolution | **Missing** — set-union merge has no tombstone/version; deletions resurrect across devices | Multi-device use multiplies resurrection events; a vector clock per device would grow with device count | `api/_lib/kv.mjs:66` + client `lt150-done-v1`. Fix: per-item `version` + tombstone (or a small device vector clock). Trade-off: extra bytes and a merge function vs. correct deletes. |
| 2PC vs Sagas | **Implemented by design** — no distributed locks; idempotent, retry-safe steps across judge → progress → events | A future billing step needs real compensation logic, not just idempotent no-ops | `api/judge/run.mjs` + `api/_lib/kv.mjs`. Fix: explicit Saga step log when money enters the picture. Trade-off: more code now vs. a consistent billing story later. |

---

## Creator Talk-Track Callouts

> **Creator Talk-Track — on the unwired breaker**
> "When an interviewer asks 'what happens when OpenAI goes down?', the honest answer is: the platform timeout fires, one slow retry happens, and the user gets a partial answer with a continue button. The Groq fallback exists in code and is not called in the stream path. I would rather say that out loud than draw a green box on a diagram."

> **Creator Talk-Track — on the kill-switch**
> "If I had to keep exactly one distributed-systems trick from this whole system, it is `SESSION_EPOCH`. One integer, read per call, stamped into an HMAC cookie, compared in constant time. Change it and every session everywhere is invalid in the same instant — no revocation list, no batch job, no 'are we sure the write propagated?' That is what good stateless design buys you."

> **Creator Talk-Track — on what we rent**
> "We do not run Raft, we do not run Postgres, we do not run a queue. Upstash, GitHub, and Vercel own those problems. The price of renting is that our own state islands — a `Map` here, a hardcoded key there — sit outside the safety those platforms provide. Find the islands; that is where the next incident comes from."

<details>
<summary><strong>Hard Grill Q&amp;A — 12 brutal Staff-engineer questions</strong></summary>

**Q1. Your circuit breaker has a `HALF_OPEN` state. Walk me through what actually happens during recovery.**
**A.** Honestly, not what the textbook says. `isAvailable()` in `llm-gateway.mjs` returns `true` unconditionally in `HALF_OPEN`, so instead of one canary we can admit a stampede of concurrent probes the instant cooldown elapses. The `halfOpenInFlight` flag is set but never used to gate. The fix is a single-in-flight check — and, because the breaker is process-local, a distributed one via KV.

**Q2. You import `getCircuit` in `api/chat.mjs`. Where is it called in `streamTurn()`?**
**A.** It is not. That is the central wiring gap in this chapter: the breaker and `resolveCandidateProviders` are imported at lines 39–45 and never invoked in the stream path. The unit tests pass because they call the helpers directly. An import is not a feature.

**Q3. Your semantic cache hardcodes a corpus hash. What is the real value, and what breaks?**
**A.** The real `guide-index.json` `corpusHash` is `d82f70c11668b717`; the cache hardcodes `invariant-150-v3` at `api/chat.mjs:375`. A curriculum rebuild changes the real hash but not the hardcoded one, so stale answers can be served as fresh hits. The cache is also an in-process `Map`, so it is not even shared across instances.

**Q4. Is your judge rate limiter correct across regions?**
**A.** No. `rateState` in `api/judge/run.mjs` is a `Map` with a 60-second window and a 20-run cap, held in one invocation. Two regions or two cold starts mean two independent buckets. Chat does this correctly with Upstash sliding windows (5/min, 300/day, 20/min signed-in); the judge path was left on the older in-memory model.

**Q5. `recordPass()` is idempotent. Is `recordPredictionEvents()`?**
**A.** No — it appends and trims to the last 500 events. Replaying the same event grows the key until eviction. It is bounded, not idempotent. It is also called by zero routes today, so the bug is latent, not live. Wire it with a dedupe key before exposing an endpoint.

**Q6. Why is reading guides `AP / EL` while auth is `PC / EC`?**
**A.** A static guide is a CDN object: no coordination, maximum availability, lowest latency — classic AP/EL. A session cookie must be verifiable against one current epoch; letting a stale token in would be a security regression, so we sacrifice availability for consistency — PC/EC. Same product, opposite choices, and that is the point of per-feature PACELC.

**Q7. Your progress sync is set-union. What happens when a user un-marks a problem on one device?**
**A.** It resurrects on the next sync, because union has no notion of deletion — an absent item and a deleted item are identical. Fix is a version or tombstone per slug. I have not paid that cost yet because the pilot's damage is a stray checkmark, but it is a real gap and I call it one.

**Q8. Do you use vector clocks anywhere?**
**A.** No, and I would resist adding them until multi-device deletion is a real requirement. A per-item version is simpler and cheaper for our single-writer reality; vector clocks are justified when you have many concurrent writers each with a distinct identity. I would reach for them only if the number of devices per account grows unbounded.

**Q9. Why no two-phase commit for judge run → recordPass → events?**
**A.** You cannot hold a distributed lock across serverless invocations without building a coordinator, and 2PC's blocking failure mode is exactly wrong for a read-heavy study app. I use a Saga: each step is idempotent and safe to retry, so compensation is usually a no-op. If credits and billing arrive, I will add an explicit step log and real compensation then.

**Q10. `api/auth/me.mjs` returns 200 for browser probes. Is that a security hole?**
**A.** No. It returns an *unauthenticated payload* (empty `done`) to probes carrying `sec-fetch-mode` or `x-soft-auth: 1`, purely to stop console noise. Real authorization still happens at the mutating routes via the verified `sid` cookie. Hiding a 401 from the console is not the same as hiding an auth decision from the server.

**Q11. You say `PUBLIC_ORIGIN` defends against phishing. From what, exactly?**
**A.** From a hostile `x-forwarded-host` choosing the OAuth `redirect_uri`. `appBaseUrl()` prefers the operator-set `PUBLIC_ORIGIN` and ignores forwarded headers when it is a valid http(s) URL; a malformed value is ignored rather than thrown, so a typo degrades to old behavior instead of a 500 on login. The GitHub callback allowlist is the second line of defense.

**Q12. Name the one in-memory island you would migrate first, and why.**
**A.** The judge rate `Map` — it is the only place where a security guarantee (the 20-run gate) is silently per-instance. The chat limiter already uses Upstash; moving the judge onto the same sliding-window primitive is a small, well-trodden change with an immediate correctness payoff. The semantic cache is more painful (KV lookup on the hot path), so it comes second.

</details>

---

## Chapter Navigation

- **Previous:** [01. System Design in Invariant](#docs_invariant-architecture_01-system-design)
- **Next:** [03. Security, Sandboxing & Threat Model in Invariant](#docs_invariant-architecture_03-security-and-threat-model)
