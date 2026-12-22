# 01. System Design of Invariant

> *"A system design is not the boxes you can draw. It is the list of failures you can survive without lying to the user."*

Invariant is a LeetCode interview manual that also happens to be a production web system. That combination is the whole design problem. The product is **150 problem guides**, each solved three ways, with dry-run tables, V8 gotchas, and interview follow-ups. The delivery vehicle is a zero-framework static portal. The assistant is a streaming RAG service over the same corpus. The execution engine is a QuickJS WebAssembly sandbox with a five-codec wire format and six equivalence comparators. None of those pieces were allowed to become a separate platform with its own on-call rotation. The constraint from day one was: **one repository, one deploy, one set of invariants, and no hidden state that a second serverless instance cannot see.**

This chapter walks the nine system-design ideas from the [System Design course](#docs_system-design_index) through that real system. Every practice gets the same three questions:

1. **How does Invariant implement it today?** — named files, constants, and sizes.
2. **What breaks at 10× and 100×?** — the first bottleneck, not a generic warning.
3. **What is the exact gap and fix?** — the file to change and the trade-off paid.

The status vocabulary is deliberately narrow: `Implemented`, `Partial / Unwired`, `Delegated to Managed Infra`, `Not Applicable Yet`, `Missing`. A system that calls an in-memory `Map` a "cache cluster" is not partially implemented; it is lying. I would rather mark it `Partial / Unwired` and show the line.

---

## The System at a Glance

Invariant is three planes sharing one repository and one deployment:

| Plane | Real artifacts | Shape today | Failure it absorbs |
|---|---|---|---|
| **Delivery** | `docs/index.html` (`214,412 B`), `docs/curriculum-data.js` (`3,586,698 B`), `docs/assets/*`, `docs/diagrams/` (`124` tracked files) | Static HTML/CSS/JS, one generated curriculum bundle, CDN-hosted | A reader who only wants to study: no API, no login, no cold start |
| **Assistant** | `api/chat.mjs`, `api/_lib/rag/*`, `api/_lib/chat-*.mjs`, `api/_lib/cache/semantic-cache.mjs` | Streaming SSE over Vercel serverless functions | A reader who wants to ask about the page without leaving it |
| **Execution** | `api/judge/run.mjs`, `api/_lib/sandbox.mjs`, `api/_lib/codecs.mjs`, `api/_lib/problems.mjs` | QuickJS WASM inside the same serverless runtime | Untrusted user code that must never touch the host |
| **Identity & progress** | `api/auth/*`, `api/_lib/session.mjs`, `api/_lib/kv.mjs` | Stateless HMAC session cookie + Upstash REST KV | Multi-device progress without a relational database |
| **Build & verification** | `scripts/gen-blocks.mjs`, `scripts/gen-traces.mjs`, `scripts/gen-doc-traces.mjs`, `scripts/lib/v9.mjs`, `judge/traces/*.head.json` | Build-time AST instrumentation and trace generation | Shipping a dry run that disagrees with the code |

The corpus numbers are concrete:

- **150 problem guides** in `catalog/problems.json` (`81,010 B`): 40 Easy, 92 Medium, 18 Hard.
- **450 solution blocks** — three levels per problem — instrumented and traced.
- **217 indexed guides** across **33 categories** in `docs/curriculum-data.js`, with **2,061 sections** in `api/_lib/guide-index.json`.
- **450** tracked `judge/traces/*.head.json` summaries (`337,972 B`), while the full execution goldens are `36,997,036 B` (`35.28 MiB`) and deliberately not shipped.
- **5 pilot judge problems** today: `climbing-stairs`, `invert-binary-tree`, `search-insert-position`, `two-sum`, `valid-parentheses`.

The rest of this chapter explains why those numbers force the architecture they do.

---

## The Nine Practices at a Glance

| # | Practice | Status | One-line verdict |
|---|---|---|---|
| 1 | Client · Server · API · DB | `Partial / Unwired` | Static client and serverless API are real; the "DB" is Upstash KV plus `localStorage`, not a relational store. |
| 2 | Load Balancers & Stateless Servers | `Partial / Unwired` | Vercel scales horizontally, but four pieces of state still live in process memory. |
| 3 | B-Tree Indexes & Cache-Aside | `Partial / Unwired` | Hybrid BM25 + 128-dim RRF is a real in-process index; the semantic cache is a per-instance `Map` with a hardcoded corpus hash. |
| 4 | Read Replicas, Sharding & Consistent Hashing | `Partial / Unwired` | Replication is delegated to Upstash; app-level sharding does not exist because 3.42 MiB still fits one bundle. |
| 5 | Object Storage & CDNs | `Partial / Unwired` | Static assets ride the Vercel edge; 35.28 MiB of raw traces are neither shipped nor offloaded to object storage. |
| 6 | Message Queues, Workers & DLQs | `Missing` | Every path is synchronous: build, eval, judge, telemetry. |
| 7 | Idempotency | `Partial / Unwired` | Progress is a set-union; judge runs and chat retries are not keyed. |
| 8 | Token Bucket / Sliding-Window Rate Limiting | `Partial / Unwired` | Chat has three Upstash windows; the judge still uses a process-local `Map`. |
| 9 | Timeouts, Backoff, Circuit Breakers & Four Golden Signals | `Partial / Unwired` | Timeouts exist; jittered backoff, the circuit breaker, and real telemetry sinks do not. |

The pattern is not accidental. Invariant is a small system that made deliberate shortcuts, wrote them down, and kept the upgrade path visible. The rest of the chapter takes each row apart.

---

## 1. Client · Server · API · DB — `Partial / Unwired`

**Course link:** [System Design · 01 One Request](#docs_system-design_01-one-request)

A request in Invariant has two possible shapes. A **read** is usually served entirely from the static bundle: the browser loads `docs/index.html`, parses `docs/curriculum-data.js`, and renders a guide without touching `/api/*`. A **write or compute** request goes to a Vercel function: chat, judge, auth, progress.

That split is the most important system-design decision in the repository. The reading product has no server dependency, so it survives API outages, cold starts, and rate limits. The API is additive, not load-bearing for the core manual.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **1. Client · Server · API · DB** — `Partial / Unwired` | Static portal in `docs/index.html` (`214,412 B`); one generated bundle `docs/curriculum-data.js` (`3,586,698 B` = 3.42 MiB); serverless `/api/*`; no relational DB; durable state in Upstash KV (`api/_lib/kv.mjs`) and browser `localStorage` (`lt150-done-v1`). | At 10× the monolithic bundle becomes a 34 MiB parse on every cold page; at 100× it exceeds practical browser memory and blocks the main thread. The API hard-caps a request body at `256 KiB` and the chat function at `60 s`, so a larger page context or a longer history is rejected or cut before the model sees it. | Split `curriculum-data.js` into `docs/data/<module>.json` loaded on demand once it crosses ~5 MiB; move guide bodies behind a CDN-friendly JSON route. Trade-off: more requests and a client-side loading state, in exchange for a bounded first paint. The API cap is `MAX_BODY_BYTES = 256 * 1024` in `api/chat.mjs:52`, checked by `JSON.stringify` after framework parsing (`api/chat.mjs:294`) — a stricter streaming size check would reject earlier but requires a custom body reader. |

The bundle is the system's first scaling wall. `docs/curriculum-data.js` contains the entire curriculum, not a manifest: every guide's content, every dry-run table, every Mermaid source. At 3.42 MiB it is already larger than the JavaScript of most production marketing sites. It is generated by `scripts/build-site.mjs` and intentionally loaded upfront so the portal can render every guide without a network round trip to an API. That is a deliberate trade: **first paint pays the whole corpus so every later navigation is instant.**

The second bundle, `api/_lib/guide-index.json` (`3,575,607 B` = 3.41 MiB), is the server-side mirror used by retrieval. It is not sent to the browser. It carries `217` guides, `2,061` sections, and a `corpusHash` of `d82f70c11668b717`. The two large files are both build artifacts and both gitignored; they are regenerated in CI and by `npm run build`.

![Where Invariant's 3.42 MiB curriculum bundle and 3.41 MiB guide index sit in the transfer and memory budget](./diagrams/ia-01-bundle-memory-budget.svg)

The database answer is the honest one: **there is no relational database.** Progress is a set-union in Upstash KV (`user:<githubId>:progress`) and a mirror in `localStorage`. That is enough for "which guides have I finished?" and not enough for anything that needs joins, transactions, or tombstones. At 10× the read-modify-write union starts resurrecting deleted items across two offline devices; at 100× the absence of a schema and query layer becomes the bottleneck before the data volume does. The fix is not "add Postgres because scale"; it is "add Postgres when a feature needs a transaction or a query that KV cannot answer." The migration path is in Chapter 06.

---

## 2. Load Balancers & Stateless Servers — `Partial / Unwired`

**Course link:** [System Design · 02 Scaling Out](#docs_system-design_02-scaling-out)

Vercel gives Invariant horizontal scaling for free: each `/api/*` invocation is a fresh or warm Node process behind the platform's load balancing, and the static site is served from the edge. The application code is written as if it were stateless. It is not, quite.

Four pieces of state live in module scope:

1. `keyIndex` in `api/chat.mjs:175` — the round-robin index into the API-key pool.
2. `scopeStore` in `api/_lib/cache/semantic-cache.mjs:74` — a `Map` of cached answers.
3. The circuit breaker and `primaryKeyIndex` in `api/_lib/gateway/llm-gateway.mjs`.
4. `rateState` in `api/judge/run.mjs:13` — a `Map` of per-user judge runs.

None of these is shared across instances. A second serverless instance starts with an empty cache, a fresh breaker, and a zeroed rate counter. That is not a theoretical concern: it is the difference between "the circuit is open" and "the circuit is open on one of N warm instances."

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **2. Load Balancers & Stateless Servers** — `Partial / Unwired` | Vercel edge/serverless horizontal scaling; stateless HMAC session cookie; but `keyIndex`, `scopeStore`, `CircuitBreaker`, and judge `rateState` are process-local. | At 10× the semantic cache hit rate collapses because each instance sees a different slice of traffic; the judge limit is bypassed by landing on a different instance; the breaker never trips globally. At 100× the per-instance caches duplicate entries with no shared eviction, and key rotation is blind to a key that is failing on another instance. | Externalize the four states: semantic cache to Upstash with a TTL and a shared `corpusHash`; judge limiter to Upstash sliding window; breaker state to a shared key with a short TTL; key health to a cooldown set. Trade-off: one network hop per check (`~1 ms` in-region) and a new failure mode when KV is down — which `api/_lib/kv.mjs` already handles by returning `{ ok: false }` after a `5,000 ms` `AbortController`. |

The fix is not "make every function stateless" as a slogan. It is "make every piece of state that changes a decision shared or request-scoped." A cache that only saves latency can stay local. A rate limit or a breaker that changes correctness cannot.

---

## 3. B-Tree Indexes & Cache-Aside — `Partial / Unwired`

**Course link:** [System Design · 03 Indexes & Caching](#docs_system-design_03-indexes-and-caching)

Invariant's read index is not a B-tree. It is a hybrid retrieval engine over `guide-index.json`: multi-field Okapi BM25 plus 128-dimensional concept embeddings, fused with reciprocal rank fusion. It runs in-process, with zero network calls, because the corpus is small enough to hold in memory and the latency budget for `search_guides` is tens of milliseconds.

The BM25 constants are in `api/_lib/rag/bm25.mjs`:

- `K1 = 1.2`, `B = 0.75`.
- Field weights: title `4.0`, headings `2.5`, category `2.0`, pattern `2.0`, sections `1.0`.

The dense side is in `api/_lib/rag/embeddings.mjs`: `128` dimensions, with dimensions `0–79` reserved for concept anchors and `80–127` as a hashed fallback. The fusion is in `api/_lib/rag/hybrid-retrieval.mjs`: `RRF_K = 20`, `DENSE_WEIGHT = 0.85`, `RELEVANCE_FLOOR = 0.006`, and a default of `3` guides per search. The tokenizer expands synonyms and produces `queryTerms`; `truncateRelevant()` then scores and trims both the page context (`MAX_CONTEXT_TOKENS = 2000`) and tool output using the last two user turns plus the first 200 characters of the last assistant turn.

That is a real index, but it is an **in-process index**, rebuilt per warm instance from a file. At 10× the 3.41 MiB JSON parse and vector build become a visible cold-start cost; at 100× the per-instance duplication and the `O(corpus)` build stop being acceptable. The answer is not "replace BM25 with pgvector tomorrow"; it is "move the index to a shared service when the cold-start tax exceeds the query tax."

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **3. B-Tree Indexes & Cache-Aside** — `Partial / Unwired` | In-process hybrid BM25 + 128-dim RRF over `guide-index.json` (`3,575,607 B`, 217 guides, 2,061 sections, `corpusHash: d82f70c11668b717`). Semantic cache in `api/_lib/cache/semantic-cache.mjs`: `20` entries per scope, `250` global, in-memory `Map`. | At 10× the cold-start index build and the per-instance cache both miss more often; at 100× the cache is effectively random across instances, and the hardcoded `corpusHash: 'invariant-150-v3'` in `api/chat.mjs:375` can serve an answer from a previous curriculum generation. `computeScopeKey()` fingerprints `pageContext` with only `ctxStr.slice(0, 100) + ':' + ctxStr.length` (`semantic-cache.mjs:64`), so two different pages with the same opening and length collide. | Read the real `corpusHash` from `guide-index.json` instead of hardcoding it; move `scopeStore` to Upstash with a TTL; fingerprint the whole context (or a stable hash of it); exclude the raw `history` from the key or hash only the last user turn. Trade-off: KV reads on every chat turn and a cache that can no longer be reset by restarting a process. The stale comments are also real: `api/_lib/chat-guides.mjs:5` still says `RRF, k=60` while the code uses `RRF_K = 20`, and `chat-prompt.mjs:62`, `chat-tools.mjs:6,37`, and `docs/index.html:2936,3002` still say `175 guides` while the runtime searches `217`. Fix the comments in the same change that fixes the cache. |

![Hybrid retrieval: multi-field BM25 and 128-dimensional embeddings fused by reciprocal rank fusion](./diagrams/ia-01-hybrid-rag-rrf.svg)

The cache is the more urgent problem. A cache that is not shared is not a cache; it is a per-instance lottery. The code is honest about the intent — `semantic-cache.mjs` mentions KV resilience in comments — but the implementation is a `Map`. That is a `Partial / Unwired` in the most literal sense: the interface is right, the backing store is wrong.

---

## 4. Read Replicas, Sharding & Consistent Hashing — `Partial / Unwired`

**Course link:** [System Design · 04 Replicas & Sharding](#docs_system-design_04-replicas-and-sharding)

Invariant does not run a database cluster, so it does not run read replicas or a consistent-hash ring. It delegates replication to Upstash and scaling to Vercel. That is the correct engineering choice at this size, and it is also a gap that becomes visible at 10×.

The app-level data that would need sharding is the curriculum itself. Today it is two monoliths: `docs/curriculum-data.js` (3.42 MiB) and `api/_lib/guide-index.json` (3.41 MiB). Both are generated from the same Markdown corpus. Neither is partitioned by category, module, or hash. At 10× the bundle crosses the practical single-file limit and the guide index becomes a multi-second cold-start parse. At 100× a single index node cannot hold the corpus and a single bundle cannot be shipped.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **4. Read Replicas, Sharding & Consistent Hashing** — `Partial / Unwired` | Replication and durability delegated to Upstash Redis; static delivery delegated to Vercel's edge. No application-level shards, no consistent-hash ring, no read replicas. One curriculum bundle and one guide index. | At 10× the single bundle and single index become the bottleneck before the data volume does; at 100× the build itself becomes a monolith (one `gen:traces` run, one JSON parse) and a hot guide (for example `two-sum`) concentrates retrieval load. Modulo sharding would relocate most keys on a resize; a ring would be needed only after the index is split across nodes. | Shard `curriculum-data.js` into `docs/data/<module>.json` and the guide index by category or hash prefix; load only the shard the reader needs. If the index ever becomes a service, use consistent hashing with virtual nodes so a resize moves ~`1/N` of keys, not most of them. Trade-off: cross-shard search becomes a scatter-gather, and the client needs a manifest and a loading state. At 217 guides the complexity is not justified; at 4,000 it is unavoidable. |

The honest answer to "how do you shard Invariant?" is: **I don't, yet.** The system is intentionally below the threshold. The design note is to shard the read path before the write path, because the read path is what every reader touches and the write path (progress) is already tiny.

---

## 5. Object Storage & CDNs — `Partial / Unwired`

**Course link:** [System Design · 05 Object Storage & CDNs](#docs_system-design_05-object-storage-and-cdn)

The static portal is already a CDN workload: HTML, CSS, JavaScript, fonts, and diagrams are immutable-ish assets served from Vercel's edge (and from GitHub Pages in the read-only mirror). Fonts are self-hosted: `docs/assets/fonts/fonts.css` is `647 B`, and the masters live in the gitignored `docs/assets/fonts/src/` so the repository does not carry binary font weight.

The gap is the trace corpus. Invariant generates `450` full execution goldens totaling `36,997,036 B` (`35.28 MiB`). It ships only the `450` `.head.json` summaries (`337,972 B`) plus `docs/traces/index.json` (`164,656 B`, 150 guides). The full traces stay in `judge/traces/` and are gitignored; `docs/traces/` is also gitignored and rebuilt by `npm run build`. That is a deliberate choice: committing 35 MiB of JSON to git would make every clone and every diff expensive.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **5. Object Storage & CDNs** — `Partial / Unwired` | Vercel edge serves `docs/`; GitHub Pages serves a read-only mirror; fonts self-hosted; `docs/diagrams/` has `124` tracked files. Trace summaries (`337,972 B`) ship; raw goldens (`36,997,036 B`) do not. | At 10× the head summaries and the index grow linearly and the build copies more files into the deploy root; at 100× the raw trace corpus is hundreds of MiB and cannot live in git or in a serverless bundle. A single `docs/traces/` directory also becomes a deploy-time copy bottleneck. | Put raw traces in S3/R2 (or any object store) behind a CDN, keep only the index and heads in the deploy, and fetch a trace by content-addressed key. Trade-off: a network fetch and a cache policy for something that is currently a local file; the browser player must handle a missing or slow object. The alternative — bundling 35 MiB into the static deploy — trades git hygiene for a worse first load and is rejected. |

The `docs/diagrams/` duplication is a smaller version of the same problem: the same SVGs exist under each manual's `diagrams/` directory and are copied into `docs/diagrams/` by `scripts/build-site.mjs`. That keeps relative links working but doubles the tracked bytes and creates drift if one copy is edited without a rebuild. The fix is a single source plus a build-time copy, not a second storage tier.

---

## 6. Message Queues, Workers & DLQs — `Missing`

**Course link:** [System Design · 06 Message Queues](#docs_system-design_06-message-queues)

Invariant has no queue. That is not an oversight; it is a consequence of the product being synchronous by design. A reader asks a question and waits for the stream. A user submits code and waits for a verdict. A build runs `gen:blocks`, `gen:traces`, and `gen:doc-traces` in sequence. The longest asynchronous boundary is the LLM provider's stream.

The cost of that choice is visible in three places:

1. **Build-time trace generation** is a single `npm run gen:traces` pass over 450 blocks. It is CPU-bound, sequential enough to be slow, and has no retry or dead-letter path.
2. **Chat evaluation** (`npm run eval:chat`, 30 cases) is run manually and is not in CI. A failed case is a log line, not a queued job with a retry.
3. **Judge execution** is request-scoped. A cold start or a timeout is returned to the user; there is no background retry.
4. **`dryrun-events`** is implemented in `api/_lib/kv.mjs` (`EVENT_KEEP = 500`) and tested, but **called by zero API routes**. It is a queue-shaped helper with no producer.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **6. Message Queues, Workers & DLQs** — `Missing` | Everything is synchronous: `gen:traces` at build time, `eval:chat` manually, `/api/judge/run` request-scoped, telemetry written to stdout. `dryrun-events` exists in `api/_lib/kv.mjs` but is unwired. | At 10× trace generation and evaluation become the release bottleneck, and a judge timeout is a lost submission; at 100× a synchronous judge cannot absorb bursts, and a failed build has no per-item retry. | Introduce a queue only for work that is already asynchronous in spirit: trace generation, chat evaluation, analytics ingestion, and (if the judge expands) judge runs. Inngest, Upstash QStash, or SQS are all reasonable; the important part is a DLQ and an idempotent consumer. Trade-off: operational surface, eventual consistency, and a new failure mode (the queue is down). Do **not** queue the chat stream itself: the reader is waiting, and a queue adds latency without improving the answer. |

The rule I use: **a queue is for work the user is not waiting on.** Invariant currently has less of that work than it looks like, because most of the "background" work happens at build time. That is why the status is `Missing`, not `Partial`: there is no producer, no consumer, and no DLQ to wire.

---

## 7. Idempotency — `Partial / Unwired`

**Course link:** [System Design · 07 Idempotency](#docs_system-design_07-idempotency)

Invariant's most important idempotent operation is progress tracking. `recordPass()` in `api/_lib/kv.mjs` merges a `done[]` set into `user:<githubId>:progress`. Repeating the same guide is harmless: set-union is idempotent by construction. The same is true of `POST /api/auth/logout`: clearing a cookie twice is the same as clearing it once.

The rest is uneven:

- `POST /api/judge/run` has no idempotency key. A client retry after a dropped response runs the code again, records another pass, and spends another sandbox slot.
- `POST /api/chat` has no idempotency key. A retry after a dropped SSE acknowledgement spends another model call. The semantic cache can absorb an identical follow-up, but it is not a correctness guarantee, and it is per-instance.
- `dryrun-events` appends to a capped list (`EVENT_KEEP = 500`); it is not keyed, so a retry can duplicate an event.
- `storeCache()` is a best-effort cache write, not a side effect that needs exactly-once semantics.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **7. Idempotency** — `Partial / Unwired` | Progress is a set-union (`recordPass()`); logout is naturally idempotent; `dryrun-events` keeps the last `500` events. Judge and chat have no idempotency keys; cache writes are best-effort. | At 10× duplicate judge runs and chat retries become a measurable token and compute cost; at 100× a retry storm after a provider incident doubles spend and can double-record progress events. | Add a client-generated idempotency key to `POST /api/chat` and `POST /api/judge/run`, store the key and result in Upstash with a short TTL, and return the stored result on replay. Keep `recordPass()` as the progress primitive; make `dryrun-events` append a key too. Trade-off: one KV read/write per request and a key-retention policy. Do not add a key to read-only routes; it is pure overhead. |

The distinction that matters is **at-most-once side effects under at-least-once delivery**. The network can duplicate a request; the server must not duplicate the consequence. Set-union gets progress right. The judge and chat paths do not yet.

---

## 8. Token Bucket / Sliding-Window Rate Limiting — `Partial / Unwired`

**Course link:** [System Design · 08 Rate Limiting](#docs_system-design_08-rate-limiting)

Chat has the mature limiter. `api/_lib/chat-security.mjs` defines three Upstash sliding windows:

- `lt150:chat` — `5` requests per `60 s` per IP (`DEFAULT_RATE_LIMIT`).
- `lt150:chat:day` — `300` requests per rolling `24 h` per IP (`DAILY_RATE_LIMIT`).
- `chat:u:<githubId>` — `20` requests per `60 s` per signed-in identity (`SIGNED_IN_RATE_LIMIT`).

There is also a process-local memory floor so a single warm instance can reject obvious floods even if Upstash is slow or unavailable. The 429 path is not just an error: `docs/chat-widget.js` keeps a `lt150-chat-v1:gate` counter and offers a soft login nudge after a streak, because a signed-in session raises the limit rather than gating it.

Judge is the gap. `api/judge/run.mjs:13` keeps `rateState = new Map()` with `RATE_MAX_RUNS = 20` per `RATE_WINDOW_MS = 60 * 1000` per `githubId`. That is a process-local limiter: a second instance starts with an empty map, and a cold start resets the window. At 10× a user can bypass the limit by landing on a different instance; at 100× the limit is effectively advisory.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **8. Token Bucket / Sliding-Window Rate Limiting** — `Partial / Unwired` | Chat: three Upstash sliding windows (`5/min` IP, `300/day` IP, `20/min` user) plus an in-memory floor; 429 with a login nudge (`lt150-chat-v1:gate`). Judge: process-local `Map`, `20/min` per `githubId`. | At 10× the judge limit is bypassed across instances; at 100× the chat daily window is the only thing standing between an abusive IP and the token budget, and a distributed botnet multiplies it linearly. | Move the judge limiter to the same Upstash sliding-window helper used by chat; add a per-route budget (judge runs are more expensive than reads); return `Retry-After` on 429. Trade-off: a KV dependency on the judge path and a slightly slower rejection. Keep the in-memory floor as a fast path, not as the source of truth. |

The daily budget math is in the code comment: at the `4,096`-token completion ceiling, `5/min` could spend roughly `$66/day` from one IP, while `300/day` caps it near `$2.76/day` at the repo's `$0.0092` estimate. That is the kind of number a rate limiter should be designed around, not a vague "prevent abuse."

---

## 9. Timeouts, Backoff, Circuit Breakers & Four Golden Signals — `Partial / Unwired`

**Course link:** [System Design · 09 Resilience & Monitoring](#docs_system-design_09-resilience-and-monitoring)

This is the most important row in the table, because Invariant has good pieces that are not connected.

**Timeouts are real.** `api/chat.mjs` exports `maxDuration = 60`; `TOTAL_BUDGET_MS = (maxDuration - 8) * 1000 = 52,000`; `HEARTBEAT_MS = 10,000`; the tool reserve defaults to `15,000 ms`; the first-token wait defaults to `10,000 ms`; slow retries default to `1`; the OpenAI client uses `maxRetries: 1` and `timeout: 30_000`. The stream emits `: ping\n\n` heartbeats so a proxy does not kill a quiet connection. The client has a `FIRST_TOKEN_TIMEOUT_MS = 25,000` watchdog and a `{"truncated":true}` continuation affordance.

**Backoff is not.** The retry path rotates to the next key on `401`/`403`/`429` and allows at most two attempts (`maxAttempts = pool.length > 1 ? 2 : 1`). There is no exponential backoff and no jitter. The provider SDK's `maxRetries: 1` is a single immediate retry, not a jittered schedule. That is fine for a chat turn with a hard wall-clock budget, but it is not the resilience pattern the course teaches.

**The circuit breaker exists but is unwired.** `api/_lib/gateway/llm-gateway.mjs` implements `CircuitBreaker` with `CLOSED`/`OPEN`/`HALF_OPEN`, `DEFAULT_FAILURE_THRESHOLD = 3`, and `DEFAULT_COOLDOWN_MS = 30_000`, plus a `FALLBACK_AI_API_KEY` path to Groq `llama-3.3-70b-versatile` with `maxRetries: 0`. `api/chat.mjs` imports `getCircuit`, `getCircuitState`, and `resolveCandidateProviders` at lines 39–42 — and never calls them inside `streamTurn()`. The breaker is a library with no caller. Worse, `CircuitBreaker.isAvailable()` (`llm-gateway.mjs:41-44`) unconditionally returns `true` in `HALF_OPEN` instead of gating on `halfOpenInFlight`, so a half-open breaker can be stampeded by every waiting request.

**Telemetry is stdout-only and incomplete.** `api/chat.mjs` calls `flushTrace(trace)` with no `sinkFn` at lines 404 and 890. `flushTrace()` logs structured JSON to stdout and returns immediately when no `LANGFUSE_PUBLIC_KEY` is set; `tracing.mjs` contains no Langfuse HTTP client. The record itself is partly hollow: on the non-cache path, `api/chat.mjs:870-890` hardcodes `cache: { status: 'MISS' }` and leaves `rag`, `outputGuard`, `ttftMs`, `fallbackUsed`, `circuitState`, `sandboxRuns`, and `duplicateBlocked` at their zero values even when the turn used them.

| Practice | How Invariant Implements It Today | What Breaks at 10× / 100× | Exact Gap & Fix (file + trade-off) |
|---|---|---|---|
| **9. Timeouts, Backoff, Circuit Breakers & Four Golden Signals** — `Partial / Unwired` | Chat: `52 s` budget, `10 s` heartbeats, `15 s` tool reserve, `10 s` first-token wait, `1` slow retry, SDK `timeout: 30_000`, `maxRetries: 1`. Client: `25 s` watchdog, truncated frame. Circuit breaker and Groq fallback exist but are unwired; `HALF_OPEN` canary bug. Telemetry to stdout only; several trace fields zeroed. | At 10× one slow provider draw still costs a full turn, and a failing provider is not short-circuited globally; at 100× the missing breaker turns a provider incident into a queue of 52-second waits, and the missing `p99`/error/saturation dashboards make the incident invisible until users complain. | Wire `getCircuit()` and `resolveCandidateProviders()` into `streamTurn()`; gate `HALF_OPEN` on `halfOpenInFlight`; add exponential backoff with jitter for retryable provider errors; populate every `createTraceRecord()` field from the turn's real state; add a Langfuse (or equivalent) sink and map the Four Golden Signals to dashboards and SLOs. Trade-off: a shared breaker adds a KV read and a new failure mode; a real telemetry sink adds a network write to the hot path, which is why `flushTrace()` already bounds it at `200 ms` and never throws. |

The fix order matters. Wiring the breaker without fixing the `HALF_OPEN` bug makes the outage worse, because every request becomes a canary. Fixing the trace fields without a sink gives better logs but no dashboards. The correct sequence is: **breaker correctness → breaker wiring → trace completeness → sink → SLOs.**

---

## The Execution Plane: QuickJS WASM, 5 Codecs, 6 Comparators

The judge is Invariant's most safety-critical subsystem, and it is also the clearest example of "system design inside a single request." User code is untrusted; the host must never execute it directly. The design is a WebAssembly sandbox with a lossless wire format.

`api/_lib/sandbox.mjs` runs QuickJS with:

- `memoryLimitBytes = 16 * 1024 * 1024` (`16 MiB`).
- `timeoutMs = 3000` on `/api/judge/run` and `1500` on `verify_js_code`.
- `maxLogChars = 100000` (`100,000` characters) for stdout.
- `shouldInterruptAfterDeadline(deadline)` so a runaway loop is interrupted, not waited out.
- A dedicated `__VERDICT__` channel (`ENVELOPE_PREFIX`) that survives log truncation, plus a log-scan fallback.

Six DSA polyfills are preloaded so a solution can use the structures the guides teach: `ListNode`, `TreeNode`, `PriorityQueue`, `FastQueue`, `DisjointSetUnion`, and `Trie`/`TrieNode`. That is what lets a guide's code run unchanged in the sandbox.

The wire format is five codecs, matching the five shapes `catalog/problems.json` actually names:

| Codec | Problems | What it carries |
|---|---:|---|
| `json` | 101 | Plain JSON-compatible return values |
| `tree` | 20 | Binary-tree node graphs, including `null` for an empty tree |
| `list` | 13 | Linked-list node graphs |
| `graph` | 9 | Graph adjacency / node structures |
| `ops` | 7 | Operation sequences with terminal state and outputs |

The counts sum to `150`. The serializer (`scripts/lib/serialize.mjs`) is lossless for the values JavaScript usually mangles: `undefined`, `NaN`, `±Infinity`, `-0`, `BigInt`, `Map`, `Set`, typed arrays, and cycles (`{__ref: N}`). The codec layer lifts `Function.prototype.toString()` output into a runnable harness, which is why the judge can compare a target's raw return value rather than a hand-written adapter.

Six equivalence comparators decide whether an answer is correct:

1. `exact`
2. `order-insensitive`
3. `multiset`
4. `shape-only`
5. `int-with-tolerance` (`EPS = 1e-9`, absolute or relative)
6. `ops-terminal-state-and-outputs`

The default is `exact` — the strictest — so a caller that does not choose a comparator cannot accidentally accept a looser answer.

![QuickJS WASM sandbox, five codecs, and six equivalence comparators](./diagrams/ia-01-sandbox-codecs.svg)

The gaps are honest and specific:

- **Five pilot problems, not 150.** The judge only covers `climbing-stairs`, `invert-binary-tree`, `search-insert-position`, `two-sum`, and `valid-parentheses`. The catalog has 150 specs; the judge has 5 test files.
- **No `maxDuration` export on `api/judge/run.mjs`.** Chat declares `maxDuration = 60`; the judge leaves its wall-clock limit to the platform default, separate from the `3,000 ms` execution timeout it does declare.
- **Synchronous catalog parsing on cold start.** `api/_lib/problems.mjs` reads and `JSON.parse`s `catalog/problems.json` (`81,010 B`) plus the five `judge/tests/*.json` files at import time. That is fine at five problems and becomes a cold-start tax at 150.
- **Judge rate limiting is process-local.** Covered in practice 8.
- **OAuth is required.** `api/judge/run.mjs` calls `getSession(req)` and returns `401` without a valid session. That is a deliberate product decision, not an oversight, but it means the judge is unavailable to anonymous readers.

---

## The Build Plane: The V9 Dry-Run Pipeline

Invariant's dry runs are generated, not hand-written. The pipeline is:

1. `scripts/gen-blocks.mjs` uses Acorn to instrument every Level 1–3 solution block. It builds a static `regionTable` with depth-0 gating (`__T__`) and chunked `__TRACE__<seq>` slots.
2. `scripts/gen-traces.mjs` executes the instrumented blocks and writes `450` goldens: `450` `.head.json` summaries (`337,972 B`) and the full `.L*.json` traces (`36,997,036 B`, gitignored).
3. `scripts/gen-doc-traces.mjs` copies the committed heads into the deploy root and builds `docs/traces/index.json` (`164,656 B`, 150 guides), including the V9 verdicts.
4. `scripts/lib/v9.mjs` compares each authored Markdown table against the execution trace and returns one of three verdicts: `agrees`, `disagrees`, or `uncomparable`. `UNCOMPARABLE` is not a disagreement; a trace with fewer than `MIN_STEPS = 3` cannot confirm or contradict the table.
5. `docs/dryrun/{index,render,table}.js` plays the result in the browser: `index.js` mounts a stepper under every `### Step-by-Step Dry Run` table and animates array state, preset codecs handle the matrix/graph rows that exceed the plain array path, and V12 prediction logging writes to `localStorage`.

![V9 dry-run pipeline: 450 instrumented blocks become 450 head summaries and a table-vs-trace verdict](./diagrams/ia-01-v9-pipeline.svg)

The ceiling is deliberate: the browser player animates the **authored Markdown tables**, not the raw execution traces, because shipping 35.28 MiB of goldens would blow the static deploy. The heads and the V9 verdicts are enough to prove the table agrees with the code; the full trace is a CI artifact. That is a good trade at this size and a clear upgrade point at 10×: offload the raw traces to object storage and let the player scrub them on demand.

Two smaller gaps are worth naming:

- `buildPresetPlayer` in `docs/dryrun/render.js` mirrors the private `buildPlayer` in `docs/dryrun/index.js` for rows the main player skips (for example a mutated grid). The comment in `render.js` names the de-duplication path as one `export` keyword plus the deletion of `buildPresetPlayer`. Two copies of the same player is a defect, not a feature.
- The trace build is one monolithic `gen:traces` pass with no queue, no per-block retry, and no DLQ. That is the build-plane version of practice 6.

The build and verification boundaries are documented in [CI/CD · 02 Continuous Integration](#docs_ci-cd_02-continuous-integration) and [CI/CD · 03 Continuous Deployment](#docs_ci-cd_03-continuous-deployment); the artifact split is documented in [Git · 02 Setup, Commits & Staging](#docs_git_02-setup-commits-and-staging).

---

## The Experience Plane: Output Guard, Streaming Reveal & Composer

The reader-facing system is not a thin wrapper around the API. It is a carefully paced streaming UI with its own correctness rules.

**Output guard.** `api/_lib/chat-output-guard.mjs` lets prose stream unbuffered but micro-buffers two structured formats:

- `viz-array`: repairs JSON, caps the array at `40` cells, and emits a valid fence.
- `mermaid`: strips `click`, `callback`, and `linkStyle ... href`, and quotes labels so a diagram cannot inject a link.

The guard's `maxBufferSize` defaults to `2048` characters. That is the compromise between "hold the whole block so it is valid" and "stream it before the reader notices a delay."

**Streaming reveal.** `docs/chat-widget.js` does not paint every token as it arrives. It reveals at `REVEAL_CPS = 200` characters per second via `requestAnimationFrame`, and it only commits a prefix at `stableSplit()` — the last blank line outside a code fence — so a half-written table or fence is never rendered as final. The first-token watchdog is `25,000 ms`; a `{"truncated":true}` frame renders a `ltc-truncated` continuation affordance instead of a silent cut. The rendering stack is `marked@15.0.12` → `DOMPurify@3.4.16` → Prism `1.29.0` → KaTeX `0.16.9` → `mermaid@10.9.8` with `securityLevel: 'strict'` in chat.

**Composer.** The `#ltcInput` card has five panel modes (`docked`, `floating`, `pinned-right`, `snap-bottom`, `fullscreen`), `data-multiline` / `data-expanded` states, an inline formatting toolbar, a `#ltcInputMeta` line/character counter, smart `Shift+Enter` list continuation, and safe `Tab` indentation. The cursor is a `240 Hz` semi-implicit Euler spring (`H = 1 / 240`, scale spring `k = 240`, `c = 20`, dot spring `k = 1400`, `c = 60`, adaptive ring stiffness) with a sleep threshold and hybrid touch suppression.

![The streaming reveal, output guard, and composer experience plane](./diagrams/ia-01-composer-reveal.svg)

The asymmetry to name: the article renderer in `docs/index.html:2788,2803` still initializes Mermaid with `securityLevel: 'loose'` and `htmlLabels: true`, while the chat widget uses `'strict'`. The chat path is the one that renders model output, so it is the more important one to keep strict, but the article path should be aligned. That is a security fix, not a design preference.

---

## Cost, Token & Memory Economics

The system's unit economics are set by a small number of constants. They are worth memorizing because every one of them is a design decision:

| Constant | Value | Where | Consequence |
|---|---:|---|---|
| `MAX_TOTAL_TOKENS` | `12,000` | `api/_lib/chat-tokens.mjs:25` | Total prompt + completion budget per turn |
| `MAX_CONTEXT_TOKENS` | `2,000` | `api/_lib/chat-tokens.mjs:27` | Page context slice ceiling |
| `MAX_HISTORY_MESSAGES` | `10` | `api/_lib/chat-tokens.mjs:105` | Conversation window |
| `MAX_COMPLETION_TOKENS` | `4,096` | `api/_lib/chat-tokens.mjs:47` | Visible answer ceiling |
| `MAX_TOOL_RESULT_TOKENS` | `1,500` | `api/_lib/chat-tokens.mjs:112` | Per-tool output ceiling |
| `MAX_TOOL_CALLS` | `4` | `api/_lib/chat-tokens.mjs:114` | Tool calls per turn |
| `MAX_TOOL_ROUNDS` | `3` | `api/_lib/chat-tokens.mjs:116` | Tool/model rounds per turn |
| `MAX_BODY_BYTES` | `262,144` (`256 KiB`) | `api/chat.mjs:52` | Request body ceiling |
| `TOTAL_BUDGET_MS` | `52,000` | `api/chat.mjs:56` | Wall-clock budget under `maxDuration = 60` |
| `HEARTBEAT_MS` | `10,000` | `api/chat.mjs:58` | SSE keepalive interval |

Token counting uses a WASM `tiktoken` encoder when it loads, with a `Math.ceil(text.length / 4)` fallback (`chat-tokens.mjs:180`). The fallback is deliberately crude: it is better to over-count than to silently exceed the budget when the encoder is unavailable.

Cost attribution lives in `api/_lib/telemetry/tracing.mjs`. `MODEL_PRICING` lists per-1M-token prices (`gpt-4o-mini`: `$0.15` prompt, `$0.60` completion), and `estimateCostUsd()` multiplies them by the turn's token counts. The rate-limit comment in `api/_lib/chat-security.mjs` budgets roughly `$0.0092` per question and `$2.76/day` at the `300/day` IP ceiling. Those are estimates, not invoices, but they are the right order of magnitude for deciding whether a cache or a cheaper model is worth the complexity.

Memory is the other budget. `curriculum-data.js` (3.42 MiB) and `guide-index.json` (3.41 MiB) are each parsed into memory; the sandbox caps a single run at `16 MiB`; the trace heads are `330 KiB`. The browser's `localStorage` holds progress (`lt150-done-v1`) and chat state (`lt150-chat-v1`), both small by design.

The gap is not the constants; it is the observability of the cost. `estimatedCostUsd` is computed, but because the trace is stdout-only and several fields are zeroed, there is no dashboard that answers "what did the last 1,000 turns cost, and which route spent it?" That is the same gap as practice 9, viewed through a finance lens.

---

## Scaling to 10× and 100×

The honest scaling story is a sequence of specific walls, not a generic "add more servers."

![Invariant's scaling inflection points from 1x to 10x to 100x](./diagrams/ia-01-scaling-inflection.svg)

| Subsystem | Today (1×) | 10× | 100× |
|---|---|---|---|
| **Curriculum bundle** | `3.42 MiB` single file; instant navigation | Parse and transfer become the first-paint bottleneck | Must shard by module and lazy-load; a single bundle is no longer viable |
| **Guide index** | `3.41 MiB`, 217 guides, in-process | Cold-start parse and per-instance duplication hurt | Needs a shared retrieval service or a prebuilt vector index |
| **Semantic cache** | `20`/scope, `250` global, per-instance | Hit rate collapses across instances | Must be shared and corpus-hash-correct, or removed |
| **RAG** | BM25 + 128-dim RRF, top 3 | Recall and cost both grow; more guides per query | Needs a real vector store or a two-stage retriever |
| **Judge** | 5 pilot problems, `3,000 ms`, OAuth | Cold-start parse and synchronous execution | Needs a queue, a worker pool, and a DLQ |
| **Rate limiting** | Chat Upstash; judge `Map` | Judge limit bypassed across instances | Every route needs a shared, cost-aware budget |
| **Circuit breaker** | Exists, unwired, `HALF_OPEN` bug | A provider incident becomes a queue of waits | Must be shared, correct, and paired with a fallback |
| **Traces** | `35.28 MiB` raw, `330 KiB` heads | Build and deploy copy costs grow | Object storage + CDN, not git or a serverless bundle |
| **Telemetry** | stdout JSON, zeroed fields | No `p99`, error, or saturation view | SLOs, dashboards, alerting; Four Golden Signals |
| **Progress** | KV set-union + `localStorage` | Multi-device conflicts surface | Postgres/Supabase with versions or tombstones |

The first wall at 10× is the **bundle**, not the API. A reader on a slow connection must download and parse a 3.42 MiB bundle before seeing a single guide. The first wall at 100× is the **index**, because a single process cannot hold and rebuild a corpus that large. The API is actually the most scalable part of the system: Vercel will run as many stateless functions as the traffic needs. The parts that break are the parts that pretend to be stateless and are not.

The order I would fix them:

1. **Correctness before scale:** fix the `corpusHash`, the `HALF_OPEN` bug, and the trace fields. These are cheap and they make every later measurement trustworthy.
2. **Shared state:** move the semantic cache, judge limiter, and breaker state to Upstash.
3. **Shard the read path:** split `curriculum-data.js` and the guide index by module/category.
4. **Offload the traces:** object storage + CDN, keep heads and the index in the deploy.
5. **Queue the async work:** trace generation, eval, analytics, and (if expanded) judge runs.
6. **Only then** consider Postgres and a vector store. Those are migrations, not optimizations; they should be driven by a feature that needs them.

The distributed-systems view of the same decisions is in [Distributed Systems · 06 CAP & PACELC](#docs_distributed-systems_06-cap-and-pacelc) and [Distributed Systems · 09 The Whole Map](#docs_distributed-systems_09-the-whole-map).

---

## Creator Talk-Track

> **Creator Talk-Track — Why Invariant is one repo, not nine services.**
> I could have split this into a static site, a chat service, a judge service, and a build service. I did not, because the product is a study manual, not a platform. One repo means one deploy, one set of tests, one place where a guide and its dry run and its judge case can change together. The cost is that the API inherits the build's constraints. The benefit is that a reader never sees a "service unavailable" page for the core manual. When I say "system design," I mean the discipline of keeping that boundary honest: the static path must stay static, the API must stay additive, and no in-memory shortcut is allowed to become a correctness dependency.

> **Creator Talk-Track — The three shortcuts I would defend in a review.**
> First, the monolithic bundle. It is 3.42 MiB and it is loaded upfront, and that is the right call while the corpus is small: it makes every navigation instant and it lets the site work without an API. Second, the in-process RAG index. It is rebuilt per warm instance, and that is the right call while the index is 3.41 MiB and the query rate is low: it avoids a network hop on the most common question. Third, the stdout-only trace. It is not a real observability stack, but it is honest: it never blocks a response, and it leaves a structured record that a sink can consume later. I would defend all three as **deliberate, reversible shortcuts**, not as finished architecture. The review question is not "why didn't you build the big version?" It is "what metric tells you to replace this, and what breaks if you don't?"

> **Creator Talk-Track — What I would say if you asked me to scale this tomorrow.**
> I would not start with a queue or a shard. I would start by fixing the three things that make the current measurements lie: the hardcoded `corpusHash`, the `HALF_OPEN` canary stampede, and the zeroed trace fields. Then I would move the three pieces of decision state — cache, limiter, breaker — into Upstash. Then I would split the bundle. That order is deliberate: correctness, then shared state, then data size. If you shard first, you get a faster system that still gives wrong answers. If you add a queue first, you get a more complex system with the same bottlenecks. The scaling plan is only credible if the current system is measurable.

---

<details>
<summary><strong>Hard Grill Q&A — 10 brutal Staff-engineer questions</strong></summary>

**Q1. You call the client "zero-framework" but you load `marked`, `DOMPurify`, Prism, KaTeX, and Mermaid from CDNs. Which is it?**
The *curriculum build* is dependency-free: the Markdown-to-JSON pipeline has no runtime framework, and the portal is vanilla DOM. The *renderer* uses CDN libraries because reimplementing Markdown, sanitization, syntax highlighting, math, and diagrams is not the product. The honest phrasing is "zero framework," not "zero dependencies." The CDN choice is also a supply-chain and availability dependency; pinning versions (which the HTML does) and adding SRI would be the next hardening step.

**Q2. Why is `curriculum-data.js` 3.42 MiB when the guide index is 3.41 MiB? Aren't you shipping the same content twice?**
They are different projections of the same corpus. The browser bundle carries every guide's Markdown and dry-run tables so the portal can render without a server. The server index carries titles, headings, categories, patterns, and section text for retrieval. They are generated from the same Markdown, but they are not byte-identical, and neither is sent to the other side. The duplication is real and it is the price of the static/API split. The fix, when it is worth it, is a shared build artifact plus a server-side projection, not a single file used by both.

**Q3. Your semantic cache is a `Map`. Why did you ship a cache that isn't shared?**
Because the first version was an optimization, not a correctness feature, and a per-instance cache still saves latency within a warm instance. The bug is not that it is in-memory; the bug is that the code comments imply KV resilience that does not exist, and the `corpusHash` is hardcoded. I would rather ship a small cache with an honest label than a half-built distributed cache. The upgrade path is clear: same interface, Upstash backing, real corpus hash.

**Q4. You import `getCircuit` and `resolveCandidateProviders` but never call them. Isn't that dead code?**
It is worse than dead code: it is a false signal. A reader sees the imports and assumes the breaker is active. The fix is either to wire them or to remove the imports until they are wired. I prefer to wire them, because the fallback path is genuinely useful and the breaker is already written. The `HALF_OPEN` bug must be fixed first; otherwise wiring it makes outages worse.

**Q5. Why does the judge require GitHub OAuth? That seems like a product decision disguised as security.**
It is both. The judge executes untrusted code, so it needs an identity to rate-limit and to attribute abuse. OAuth is the identity the rest of the app already uses, so it avoids a second account system. The cost is that anonymous readers cannot run code. A future version could allow anonymous runs with a stricter sandbox and a lower limit, but that is a product trade, not a security freebie.

**Q6. You have 150 problem specs but only 5 judge problems. Is the judge a demo?**
It is a pilot, and I should say so plainly. The sandbox, codecs, comparators, and route are real and tested. The coverage is five problems because each judge case needs authored tests and a canonical function signature, and that is a content problem, not a platform problem. The scaling plan is to expand the catalog, not to rewrite the sandbox. Calling it "the judge" without the "pilot" qualifier would be misleading.

**Q7. Why is there no message queue? Isn't that the first thing a Staff engineer adds?**
A queue is for work the user is not waiting on. Invariant's heaviest work is build-time trace generation, which is already outside the request path. The chat stream must stay synchronous because the reader is watching it. The judge is synchronous because the user is waiting for a verdict. The only genuinely queue-shaped work is analytics and evaluation, and neither is on the critical path yet. Adding a queue now would add operational surface without removing a bottleneck.

**Q8. Your trace record hardcodes `cache: { status: 'MISS' }` even on a hit. Why?**
Because the record is built in the non-cache path and the cache-hit path builds a different, smaller record. The field is not "always MISS"; it is "MISS in the path that builds this particular record." The bug is that the non-cache path never consults the cache state and the record does not distinguish "not checked" from "checked and missed." The fix is to pass the real status and populate `rag`, `outputGuard`, `ttftMs`, and the rest from the turn's stats.

**Q9. You have a `MAX_BODY_BYTES` cap, but you check it after parsing the JSON. Isn't that too late?**
Yes, for a hostile body. The check happens after the framework has parsed the request, so a very large body can still consume memory before rejection. The fix is a streaming size check or a platform-level limit. The current check is a correctness guard ("don't send a 10 MiB page context to the model"), not a denial-of-service defense. The platform's own body limit is the real first line.

**Q10. If you had to delete one subsystem to simplify Invariant, what would it be?**
The semantic cache. It is the smallest win, the most misleading state, and the easiest to replace with a plain "no cache" path while the corpus is small. Deleting it would remove the hardcoded `corpusHash`, the per-instance `Map`, and the false sense that caching is solved. The RAG index, the sandbox, and the static bundle all earn their complexity more clearly. A close second is the near-duplicate `buildPresetPlayer`, which is duplication rather than a trade-off.

</details>

---

## Chapter Navigation

- **Previous:** [00. How Invariant Works End to End](#docs_invariant-architecture_00-overview)
- **Next:** [02. Distributed Systems in Invariant](#docs_invariant-architecture_02-distributed-systems)
