# 06. Gaps, Bottlenecks & Future Evolution

Every production system has two architectures: the one you intended on the whiteboard, and the one currently running in `main`. Chapters [00](#docs_invariant-architecture_00-overview) through [05](#docs_invariant-architecture_05-git-and-repo-topology) documented how Invariant works today. This chapter is the candid audit of what is half-wired, what is drifted, what breaks under security or multi-instance load, and the exact sequence in which to fix it.

Nothing here is speculative refactoring. Every entry in **P0**, **P1**, and **P2** maps directly to verified lines in the repository and includes a concrete fix specification, the alternative I rejected, the trade-off you pay for taking the fix, and the exact command or assertion that proves the defect is closed.

![Invariant P0, P1, and P2 remediation roadmap](./diagrams/ia-06-remediation-roadmap.svg)

> **Creator Talk-Track — how to read this playbook**
> "The core system is sound: static edge delivery, QuickJS WASM isolation, deterministic V9 trace verification, and dual-layer chat rate limiting all run in production. What I owe you next is honesty about the sharp edges: a circuit breaker that is imported and never called, a semantic cache trapped in single-process memory with a hardcoded corpus hash, a judge limiter using a process-local `Map`, a telemetry sink that resolves to a no-op, a Report-Only CSP with a stale hash, and CI/verify script drift. P0 closes outage and security exposure; P1 closes reliability, observability, and drift; P2 unlocks 10× to 100× scale."

---

## Executive Gap Summary (Systems, Distributed, Security, CI/CD & Hygiene)

Before diving into individual runbooks, here is how the open gaps map across all five engineering dimensions covered in [01. System Design](#docs_invariant-architecture_01-system-design) through [05. Git Workflow, Artifacts & Repo Hygiene](#docs_invariant-architecture_05-git-and-repo-topology):

| Priority | Theme | Open Defects & Bottlenecks Covered | Primary Blast Radius |
|---|---|---|---|
| **P0** | Correctness, Security & Outage Exposure | **6 items:** unwired `llm-gateway` circuit breaker + `HALF_OPEN` stampede; in-memory `semantic-cache` + hardcoded `corpusHash` + weak context fingerprint; `api/judge/run.mjs` local `Map` rate limit + missing `maxDuration`; unwired `tracing.mjs` Langfuse sink + missing trace fields; missing `Secure` on clear-cookie helpers; article Mermaid `loose` + unsanitized `marked.parse` + stale `Report-Only` CSP + unpinned Tailwind CDN + single-route CORS | Cascading upstream outages, silent stale cache hits, cross-instance rate-limit bypass, blind cost/latency telemetry, XSS/CSP gaps |
| **P1** | Reliability, Cost Observability, CI & Drift Cleanup | **6 items:** blind `keyPool` rotation + missing jittered exponential backoff + post-parse body cap; local-only circuit/key state + missing Four Golden Signals SLOs; CI vs `npm run verify` drift (`test:ai`, `eval:chat`, `test:gen-traces`, `csp:hash`, implicit `build/blocks.json`, `SKIP_DIRS` excluding `docs/`); stale `175`/`159`/`278`/`k=60` labels + `tests/nav.spec.mjs` drift; synchronous cold-start parsing in `problems.mjs` + preview OAuth failure without `PUBLIC_ORIGIN`; `buildPresetPlayer` duplication + `docs/diagrams/` dual-copy drift | Retry storms on `429`/`5xx`, unalerted `p99` regressions, unexecuted AI/eval suites on PRs, broken E2E assumptions, slow cold starts |
| **P2** | Scale-Out Platform Work (`10× → 100×`) | **6 items:** sharding `docs/curriculum-data.js` (`> 5 MiB`) & `api/_lib/guide-index.json`; offloading `35.21 MiB` (`36,920,149 B`) raw execution traces to Object Storage / CDN; migrating progress sync from `localStorage` ↔ KV set-union to Postgres/Supabase with tombstones/version vectors; expanding Judge from 5 pilot specs to 150 catalog problems; wiring `dryrun-events` (`EVENT_KEEP = 500`) + `/api/judge/trace` + Prediction UI; introducing async queues + DLQ and canary rollouts | Portal load ceiling at `500+` guides, multi-device un-mark resurrection, non-scrubbable dry-run tables, synchronous heavy jobs |

---

## P0 — Correctness, Security & Outage Exposure (Ship First)

P0 items represent active correctness bugs, security policy gaps, or single-instance state assumptions that fail silently in production today.

### P0-1. Wire `llm-gateway` Circuit Breaker + Fix `HALF_OPEN` Canary Stampede + Enable Groq Fallback

- **Problem:** `api/chat.mjs` imports the gateway circuit breaker and fallback resolver, then bypasses both during upstream streaming; meanwhile, the underlying `CircuitBreaker` permits unlimited concurrent canary requests in `HALF_OPEN`.
- **Exact file:**
  - `api/chat.mjs:38-45` (imports `getCircuit`, `getCircuitState`, `resolveCandidateProviders`, `createClient`)
  - `api/chat.mjs:174-208` (`keyPool` / `keyIndex` / `providerClient()`) and `api/chat.mjs:484-550` (`streamTurn()` calls `providerClient()` instead of `resolveCandidateProviders()` / `getCircuit()`)
  - `api/_lib/gateway/llm-gateway.mjs:29-46` (`CircuitBreaker.isAvailable()` returns `true` unconditionally when `this.state === 'HALF_OPEN'` at `:41-44`, ignoring `this.halfOpenInFlight`)
  - `api/_lib/gateway/llm-gateway.mjs:120-164` (`resolveFallbackConfig` for `FALLBACK_AI_API_KEY` / `llama-3.3-70b-versatile` and `resolveCandidateProviders`)
- **Root cause:** The multi-provider gateway module (`llm-gateway.mjs`) and its unit suite (`scripts/test-gateway.mjs`) were built and imported into `api/chat.mjs`, and `resetGateway()` was wired into `resetProviderClient()` (`api/chat.mjs:218-223`), but `streamTurn()` still executes the legacy `providerClient()` loop (`api/chat.mjs:489-550`). Separately, `CircuitBreaker.isAvailable()` sets `this.halfOpenInFlight = true` on the `OPEN → HALF_OPEN` transition (`:34-37`), then ignores that flag in the `if (this.state === 'HALF_OPEN')` branch (`:41-44`), allowing concurrent requests during cooldown expiry to stampede a recovering upstream.
- **Recommended fix:**
  1. Fix `CircuitBreaker.isAvailable()` in `api/_lib/gateway/llm-gateway.mjs:41-44` so `HALF_OPEN` admits at most one in-flight probe:
     ```js
     if (this.state === 'HALF_OPEN') {
       if (this.halfOpenInFlight) return false;
       this.halfOpenInFlight = true;
       return true;
     }
     ```
  2. Replace `providerClient()` inside `streamTurn()` (`api/chat.mjs:484-550`) with a loop over `resolveCandidateProviders(process.env)` gated by `getCircuit(plan.id).isAvailable()`:
     - Use `createClient(plan, { timeout: 30_000, maxRetries: 0 })` (`api/_lib/gateway/llm-gateway.mjs:169`) so retries are controlled explicitly rather than doubled inside the OpenAI SDK.
     - On `401` / `403` / `429` / `5xx` / timeout **before** `released === true` (first content delta forwarded to the client), call `circuit.recordFailure()`, check `deadline - Date.now()`, and advance to the next candidate provider (`fallback` → Groq `llama-3.3-70b-versatile` if `FALLBACK_AI_API_KEY` is configured).
     - Never fail over once `released === true`, preserving the zero post-release duplication invariant (`api/_lib/gateway/llm-gateway.mjs:8`).
     - Call `circuit.recordSuccess()` when a turn completes cleanly (`!cut && !gone`), and pass `fallbackUsed` and `circuitState` into `createTraceRecord()`.
- **Alternative rejected:** Keeping `providerClient()` and adding a simple `try/catch` to call Groq directly inside `api/chat.mjs`. That duplicates endpoint selection, discards `CircuitBreaker` hysteresis (`DEFAULT_FAILURE_THRESHOLD = 3`, `DEFAULT_COOLDOWN_MS = 30_000`), and lets a dead primary soak `30_000 ms` of timeout on every user request instead of failing fast while `OPEN`.
- **Trade-off paid:** Even after wiring `llm-gateway.mjs`, `circuits` (`api/_lib/gateway/llm-gateway.mjs:81`) remains process-local per warm Vercel isolate until P1-2 backs it with shared state, and failing over to `llama-3.3-70b-versatile` shifts tone/tool-calling fidelity slightly compared to `gpt-4o-mini` (see [System Design 09 · Resilience & Monitoring](#docs_system-design_09-resilience-and-monitoring)).
- **Verification test:**
  - Add a unit test in `scripts/test-gateway.mjs` calling `cb.isAvailable()` twice immediately after cooldown expiry and asserting `first === true && second === false` while `halfOpenInFlight === true`.
  - Add a `streamTurn` failover test in `scripts/test-chat.mjs` where primary returns `503` (×3) and fallback (`FALLBACK_AI_API_KEY`) serves `200` SSE pre-release, then run `npm run test:gateway && npm run test:chat`.

---

### P0-2. Fix `semantic-cache.mjs` Hardcoded `corpusHash`, Context Fingerprint, and Process-Local `scopeStore`

- **Problem:** Chat cache keys cannot invalidate when guides change, cannot share hits across Vercel isolates, and simultaneously risk collisions on long guides while shattering multi-turn cache locality.
- **Exact file:**
  - `api/chat.mjs:374-380` (hardcodes `corpusHash: 'invariant-150-v3'`)
  - `api/_lib/cache/semantic-cache.mjs:54-71` (`computeScopeKey` hashes `ctxStr.slice(0, 100) + ':' + ctxStr.length` at `:64` and raw `history.slice(0, -1)` at `:65-66`)
  - `api/_lib/cache/semantic-cache.mjs:74-75,110-222` (`scopeStore = new Map()`, `MAX_ENTRIES_PER_SCOPE = 20`, `MAX_GLOBAL_ENTRIES = 250`, no Upstash KV read/write)
- **Root cause:** `scripts/build-site.mjs:227-235` already computes a real SHA-256 `corpusHash` over all guides and writes it to `api/_lib/guide-index.json` (`d82f70c11668b717` at baseline `c884b5c`, `25d2cff7de08de21` after adding the handbook chapters), yet `api/chat.mjs:375` passes a static string `'invariant-150-v3'`. Inside `computeScopeKey()`, fingerprinting only the first 100 characters plus length (`ctxStr.slice(0, 100) + ':' + ctxStr.length`) means two guides with identical intros and equal byte lengths share a context hash, while raw concatenation of `history.slice(0, -1)` binds every cache entry to the exact wording of prior turns. Finally, `scopeStore` is an in-memory `Map` despite the module header claiming KV resilience (`semantic-cache.mjs:10`), so cold starts and multi-region instances see near-zero hit rates.
- **Recommended fix:**
  1. Export `getCorpusHash()` from `api/_lib/chat-guides.mjs` (reading `ix.corpusHash` from `loadGuideIndex()`, falling back to `'unknown'` only if the index failed to load) and pass it to `computeScopeKey({ corpusHash: await getCorpusHash(), ... })` in `api/chat.mjs:375`.
  2. Replace `ctxStr.slice(0, 100) + ':' + ctxStr.length` in `api/_lib/cache/semantic-cache.mjs:64` with a full SHA-256 digest of the normalized `pageContext` (`crypto.createHash('sha256').update(ctxStr).digest('hex').slice(0, 16)`), and normalize `historyPast` to hash only the last 2 turns' roles + trimmed lowercase content (or skip history partitioning entirely for single-turn `messages.length === 1` questions so follow-up-free queries hit reliably).
  3. Add an Upstash Redis / KV L2 backing layer behind `lookupCache` and `storeCache` keyed by `sc:<scopeKey>` with TTL `86_400 s` (24 hours), keeping `scopeStore` as an L1 per-isolate hot cache and degrading silently to L1-only when `kvConfigured()` is `false` (using the same 5s `AbortController` fail-open discipline as `api/_lib/kv.mjs:20-40`).
- **Alternative rejected:** Putting a 128-dim vector index in Postgres (`pgvector`) for semantic cache lookup right now. At `MAX_ENTRIES_PER_SCOPE = 20`, a single `GET sc:<scopeKey>` from Upstash returns ≤20 entries in ~5–15 ms and runs exact + cosine (`>= 0.94`) + `areVariantTokensCompatible()` in Node without managing a database pool or schema migration (see [Distributed Systems 06 · CAP & PACELC](#docs_distributed-systems_06-cap-and-pacelc)).
- **Trade-off paid:** Adding an Upstash `GET` before `streamTurn()` adds ~5–15 ms to cache-miss TTFB and consumes 1–2 Upstash commands per chat request; keeping `scopeStore` as L1 mitigates repeat reads on warm containers at the cost of bounded staleness until the 24-hour TTL or `corpusHash` rollover.
- **Verification test:**
  - Assert in `scripts/test-semantic-cache.mjs` that two `pageContext` strings sharing the first 100 chars and total length produce **distinct** `scopeKey`s, and that `api/chat.mjs` resolves `corpusHash` from `guide-index.json` rather than `'invariant-150-v3'`.
  - Run `npm run test:semantic-cache && npm run test:chat`.

---

### P0-3. Move `/api/judge/run` Rate Limiter to Upstash KV and Export `maxDuration`

- **Problem:** Authenticated users can bypass the `20 runs / 60s` Judge rate limit across serverless instances or cold starts, and `/api/judge/run` lacks an explicit Vercel `maxDuration` export.
- **Exact file:**
  - `api/judge/run.mjs:9-24` (`rateState = new Map()`, `RATE_WINDOW_MS = 60 * 1000`, `RATE_MAX_RUNS = 20`, `checkRateLimit(githubId)`)
  - `api/judge/run.mjs:53,76-78` (handler calls local `checkRateLimit(session.githubId)`; no `export const maxDuration` anywhere in the file, unlike `api/chat.mjs:49`)
- **Root cause:** `rateState` was shipped as a pilot `Map` (`api/judge/run.mjs:9-13`) with a comment deferring KV limits to the progress phase (`kv.mjs` and `chat-security.mjs` now exist, but `run.mjs` was never updated). Meanwhile, `api/chat.mjs:49` pins `export const maxDuration = 60`, whereas `api/judge/run.mjs` relies on Vercel's project default timeout (`10 s` on Hobby / `15 s` on Pro) while booting QuickJS WASM (`EXEC_TIMEOUT_MS = 3000`, `api/judge/run.mjs:7`) and potentially calling Upstash `recordPass()` (`:130`).
- **Recommended fix:**
  1. Export `export const maxDuration = 15;` (or `30`) in `api/judge/run.mjs` to guarantee QuickJS cold-start WASM instantiation + `3000 ms` execution + Upstash `recordPass()` never race a 10s default function kill.
  2. Replace `checkRateLimit(githubId)` in `api/judge/run.mjs:15-24,76-78` with the shared dual-layer `rateLimit()` helper from `api/_lib/chat-security.mjs` (or a thin wrapper in `api/_lib/rate-limit.mjs`):
     ```js
     const rl = await rateLimit(`judge:u:${session.githubId}`, {
       limit: RATE_MAX_RUNS,
       windowMs: RATE_WINDOW_MS,
       prefix: 'lt150:judge',
     });
     if (!rl.ok) {
       const retryAfter = Math.max(1, Math.ceil((rl.reset - Date.now()) / 1000));
       res.setHeader('Retry-After', String(retryAfter));
       return res.status(429).json({ error: 'Rate limit exceeded' });
     }
     ```
- **Alternative rejected:** Sticky-session routing or an IP-only limit on `/api/judge/run`. Sticky routing is unavailable on Vercel Functions, and IP limits punish shared NATs while `/api/judge/run` already requires a verified `githubId` (`api/judge/run.mjs:58-61`), making `judge:u:<githubId>` exact (see [System Design 08 · Rate Limiting](#docs_system-design_08-rate-limiting)).
- **Trade-off paid:** Adds one Upstash REST round-trip (~5–15 ms) per `POST /api/judge/run`; if Upstash is unreachable, `rateLimit()` falls back to its process-local sliding window (`inMemoryRateLimit`) rather than breaking the Judge for all users.
- **Verification test:**
  - Add an emulator-backed test in `scripts/test-judge.mjs` verifying `21` requests with the same `githubId` return `429` with a numeric `Retry-After` header even after resetting module state between simulated instances, then run `npm run test:judge`.

---

### P0-4. Wire Langfuse HTTP Sink in `tracing.mjs` and Populate All `createTraceRecord()` Fields

- **Problem:** Telemetry looks comprehensive in `tracing.mjs`, but remote flushing is a stub (`Promise.resolve()`) and `api/chat.mjs` hardcodes or omits most trace dimensions.
- **Exact file:**
  - `api/_lib/telemetry/tracing.mjs:44-111` (`createTraceRecord` schema with `cache`, `rag`, `gateway.fallbackUsed`, `gateway.circuitState`, `gateway.ttftMs`, `tools.sandboxRuns`, `tools.duplicateBlocked`, `outputGuard`)
  - `api/_lib/telemetry/tracing.mjs:116-142` (`flushTrace` checks `LANGFUSE_PUBLIC_KEY` at `:123`, then executes `Promise.resolve()` at `:131` when `sinkFn` is `null`)
  - `api/chat.mjs:395-404` (cache-hit trace) and `api/chat.mjs:870-890` (passes `cache: { status: 'MISS' }` at `:877`, omits `rag`, `outputGuard`, `ttftMs`, `fallbackUsed`, `circuitState`, `sandboxRuns`, `duplicateBlocked`, calls `flushTrace(trace)` with no `sinkFn`)
- **Root cause:** `tracing.mjs` was written behind unit tests (`scripts/test-tracing.mjs`) that inject a mock `sinkFn`, while production `api/chat.mjs` calls `flushTrace(trace)` with two-arg defaults and no real Langfuse ingestion transport. Inside `api/chat.mjs`, `turnText`, `outputGuard` repair counters, `firstTokenAt`, `duplicateBlocked`, and `rag` hit metadata are either discarded inside `streamTurn()` or never propagated out of `prepared.meta`.
- **Recommended fix:**
  1. Implement `sendToLangfuse(traceRecord)` in `api/_lib/telemetry/tracing.mjs` when `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set (POSTing `/api/public/ingestion` with `Basic` auth to `process.env.LANGFUSE_BASE_URL || 'https://cloud.langfuse.com'` inside the existing `200 ms` `Promise.race` boundary, and aborting the `fetch` via `AbortController` on timeout so it never leaks an open socket).
  2. Propagate real counters from `api/chat.mjs` into `createTraceRecord()`:
     - Track `ttftMs` (`firstContentAt - startedAt`), `fallbackUsed` and `circuitState` from the `llm-gateway` plan used, `duplicateBlocked` when `servedTools.has(signature)` triggers (`api/chat.mjs:803`), `sandboxRuns` when `verify_js_code` runs, and `cache.latencyMs` around `lookupCache()`.
     - Have `createOutputGuard()` (`api/_lib/chat-output-guard.mjs`) return/expose `{ mermaidRepaired, vizArrayRepaired }` stats so `outputGuard` reflects real repairs, and expose `rag` hit metadata (`queries`, `topHits`, `latencyMs`) from `buildChatRequest()` / `searchGuides()`.
     - Ensure `cache: { status: 'MISS', similarity: cached.similarity ?? 0, latencyMs: cacheLookupMs }` replaces the hardcoded literal at `api/chat.mjs:877`.
- **Alternative rejected:** Blocking the SSE response until Langfuse acknowledges ingestion (`await` without a `200 ms` bound) or shipping the full Langfuse Node SDK. Unbounded awaiting adds tail latency to every chat turn, and the existing `200 ms` `Promise.race` + `AbortController` `fetch` achieves zero bundle bloat.
- **Trade-off paid:** A strict `200 ms` flush cap means remote traces are **at-most-once** during Langfuse slowdowns (dropped silently rather than delaying the user), while Vercel stdout JSON (`chat.trace`) remains the durable fallback.
- **Verification test:**
  - Extend `scripts/test-tracing.mjs` to test the Langfuse `fetch` payload, Basic auth header, `AbortController` cancellation at `200 ms`, and non-zero `ttftMs` / `duplicateBlocked` / `outputGuard` propagation, then run `npm run test:tracing && npm run test:chat`.

---

### P0-5. Add `Secure` to `clearSessionCookieHeader()` and `clearOauthStateCookieHeader()`

- **Problem:** Setting `sid` and `oauth_state` cookies enforces `Secure` in production (`VERCEL_ENV=production` or `COOKIE_SECURE=1`), but clearing those same cookies omits `Secure`.
- **Exact file:**
  - `api/_lib/session.mjs:172-186` (`cookieSecure()`, `sessionCookieHeader()` at `:176-182` adds `Secure`, `clearSessionCookieHeader()` at `:184-186` returns fixed string without `Secure`)
  - `api/_lib/session.mjs:195-210` (`oauthStateCookieHeader()` at `:195-201` adds `Secure`, `clearOauthStateCookieHeader()` at `:208-210` omits `Secure`)
  - Callers: `api/auth/logout.mjs:11` and `api/auth/callback.mjs:7,85`
- **Root cause:** Despite the comment in `api/_lib/session.mjs:164-171` ("ONE rule, for every cookie this app sets"), both clear helpers were written as static template literals instead of invoking `cookieSecure()`. On modern strict browsers or mixed proxy configurations, clearing a `Secure` cookie with a non-`Secure` `Set-Cookie` header violates attribute symmetry and emits non-`Secure` cookie headers over TLS origins.
- **Recommended fix:** Build both clear headers with the exact same `cookieSecure()` helper:
  ```js
  export function clearSessionCookieHeader() {
    const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0', 'SameSite=Lax'];
    if (cookieSecure()) parts.push('Secure');
    return parts.join('; ');
  }

  export function clearOauthStateCookieHeader() {
    const parts = [`${OAUTH_STATE_COOKIE}=`, 'Path=/', 'HttpOnly', 'Max-Age=0', 'SameSite=Lax'];
    if (cookieSecure()) parts.push('Secure');
    return parts.join('; ');
  }
  ```
- **Alternative rejected:** Using a separate `CLEAR_COOKIE_SECURE` env toggle. Cookie attributes on set and clear must match identically; splitting policy creates drift.
- **Trade-off paid:** Zero runtime cost; local plain-HTTP development remains unaffected because `cookieSecure()` is `false` unless `VERCEL_ENV === 'production'` or `COOKIE_SECURE === '1'`.
- **Verification test:**
  - Assert in `scripts/test-judge.mjs` (or a dedicated session unit test) that with `VERCEL_ENV=production` or `COOKIE_SECURE=1`, both `clearSessionCookieHeader()` and `clearOauthStateCookieHeader()` include `; Secure`, and omit it when unset.

---

### P0-6. Harden Article Rendering (`DOMPurify` + Mermaid `'strict'`), Pin Tailwind, Broaden CORS, and Enforce CSP

- **Problem:** The chat widget and article renderer have asymmetric XSS defenses (`strict` + `DOMPurify` in chat vs `loose` + raw `marked.parse` in articles), while `vercel.json` serves an outdated, non-enforcing `Content-Security-Policy-Report-Only` header, loads an unpinned external Tailwind JIT script, and scopes CORS only to `/api/chat`.
- **Exact file:**
  - `docs/index.html:17` (`<script src="https://cdn.tailwindcss.com"></script>` unpinned)
  - `docs/index.html:2788-2794,2803-2809` (`renderArticleMermaid` sets `securityLevel: 'loose'` and `htmlLabels: true`, versus `securityLevel: 'strict'` in `docs/chat-widget.js:724`)
  - `docs/index.html:2865` (`contentArea.innerHTML = marked.parse(entry.item.content)` with no `DOMPurify.sanitize(...)` pass)
  - `vercel.json:14-31` (CORS `Access-Control-Allow-Origin` set only on `/api/chat` at `:14-23`, omitted from `/api/(.*)` at `:25-30`)
  - `vercel.json:35` (`Content-Security-Policy-Report-Only` with pinned `sha256-G2N/neWg/tVC3ohXX0LB2vxQVAk1bLqUQzcBOo8oknE=`, whereas `node scripts/refresh-csp-hash.mjs` currently computes `sha256-qALjenHy/cY176Wd08bIsAq4j/znua9MbGJLy4a3XhE=` from `docs/index.html`)
  - `scripts/refresh-csp-hash.mjs:28-31` (exits `0` without `--write` even when hashes mismatch)
- **Root cause:** Article rendering trusts repo-committed Markdown (`build-site.mjs`), so `marked.parse` and Mermaid `'loose'` were tolerated while the chat widget (`docs/chat-widget.js:685-724`) was hardened against untrusted LLM output. Meanwhile, every edit to `docs/index.html`'s second inline `<script>` (the portal script) silently invalidates the second hash in `vercel.json:35` because `refresh-csp-hash.mjs` has no failing `--check` flag and is absent from CI, masking the mismatch behind `Report-Only`. Finally, `https://cdn.tailwindcss.com` runs unpinned third-party JS in `<head>` with no SRI hash.
- **Recommended fix:**
  1. **Sanitize & tighten article rendering (`docs/index.html`):** Run `marked.parse(...)` through `DOMPurify.sanitize(...)` (already loaded on the page for the chat widget), and switch `renderArticleMermaid()` (`docs/index.html:2791-2792,2806-2807`) to `securityLevel: 'strict'` and `htmlLabels: false` (verifying across `docs/**/diagrams/*.mmd` / inline Mermaid fences that no diagram relies on raw HTML inside labels, rewriting `<br/>` / HTML labels to quoted Mermaid syntax where needed).
  2. **Self-host or compile Tailwind CSS at build time:** Replace `<script src="https://cdn.tailwindcss.com"></script>` (`docs/index.html:17`) with a build-time compiled stylesheet (`docs/assets/tailwind.css`) generated via `@tailwindcss/cli` during `npm run build`, removing `https://cdn.tailwindcss.com` from `script-src` entirely.
  3. **Refresh hashes, add `--check` mode, and enforce CSP:** Add `--check` to `scripts/refresh-csp-hash.mjs` (exit `1` on mismatch), run `npm run csp:hash -- --write`, switch `vercel.json:35` from `Content-Security-Policy-Report-Only` to `Content-Security-Policy`, and verify zero blocked assets in Playwright.
  4. **Align API CORS headers (`vercel.json:14-30`):** Evaluate whether `/api/auth/me` or `/api/judge/run` should mirror explicit `Access-Control-Allow-Origin` policy or remain strictly same-origin, and document/enforce consistent `Vary: Origin` + `Access-Control-*` headers across `/api/(.*)` rather than only `/api/chat`.
- **Alternative rejected:** Adding `'unsafe-inline'` to `script-src` in `vercel.json` to stop hash drift, or pinning `cdn.tailwindcss.com` without SRI. `'unsafe-inline'` defeats XSS mitigation for the entire portal, and an unversioned JIT CDN URL cannot carry a stable `integrity="sha384-..."` hash.
- **Trade-off paid:** Pre-compiling Tailwind adds a devDependency + ~500 ms to `npm run build`; switching article Mermaid to `'strict'` forbids clickable `click` callbacks inside guide diagrams and requires standardizing any HTML node labels in Markdown fences (see [03. Security, Sandboxing & Threat Model](#docs_invariant-architecture_03-security-and-threat-model)).
- **Verification test:**
  - `node scripts/refresh-csp-hash.mjs --check` exits `0`.
  - Run `npx playwright test` against a server emitting the enforcing `Content-Security-Policy` header and assert zero `securitypolicyviolation` events and zero Mermaid parse errors across sampled guides.

---

## P1 — Reliability, Cost Observability, CI & Drift Cleanup

P1 items do not require changing Invariant's serverless architecture, yet they eliminate silent retry storms, blind spots in PR verification, cold-start drag, and documentation/test drift.

### P1-1. Add Per-Key Cooldowns, Jittered Exponential Backoff, and Pre-Parse Request Size Rejection

- **Problem:** `api/chat.mjs` retries `401`/`403`/`429` and slow draws immediately with zero backoff/jitter, rotates unhealthy keys back into rotation on the next request, and enforces its `256 KiB` body cap only *after* JSON parsing.
- **Exact file:**
  - `api/chat.mjs:52,292-296` (`MAX_BODY_BYTES = 256 * 1024`; checked via `Buffer.byteLength(JSON.stringify(raw.value ?? {}), 'utf8')` after framework body parsing)
  - `api/chat.mjs:174-208` (`providerClient()` advances `keyIndex = (keyIndex + 1) % pool.length` blindly with no key health map)
  - `api/chat.mjs:205` (`maxRetries: 1` inside the OpenAI SDK compounds outer retries)
  - `api/chat.mjs:490-531` (`while (attempt < maxAttempts)` retries `401`/`403`/`429` immediately with `continue`)
  - `api/chat.mjs:101-104,723-740` (`slowRetries()` defaults to `1` and re-rolls immediately on `turn.slow`)
- **Root cause:** Key rotation was implemented as pure stateless round-robin, and retry loops rely on switching keys/models rather than spacing retries with full jitter (`random(0, min(cap, base * 2^attempt))`). Because `maxRetries: 1` is also enabled on the `OpenAI` SDK client (`:205`), one logical `streamTurn` attempt can spend up to two SDK tries before `streamTurn`'s own loop or `slowDraws` retries fire. Meanwhile, checking `JSON.stringify` length on `req.body` protects downstream prompt construction (`buildChatRequest`) but does not stop a multi-megabyte JSON payload from being parsed by the runtime beforehand.
- **Recommended fix:**
  1. Track a per-key cooldown map (`Map<keyFingerprint, { until, reason }>`) inside `api/_lib/gateway/llm-gateway.mjs`: `401`/`403` quarantines the key for `300_000 ms` (5 min), `429` honors `Retry-After` or defaults to `60_000 ms`, and `resolveCandidateProviders()` skips cooled-down keys before falling back to Groq.
  2. Set `maxRetries: 0` on the SDK client (`api/_lib/gateway/llm-gateway.mjs:169`) and apply bounded full-jitter backoff (`150–450 ms`, capped against `deadline - Date.now() - toolRoundReserveMs()`) before key/slow retries so synchronized bursts do not amplify `429`s (see [System Design 09 · Resilience & Monitoring](#docs_system-design_09-resilience-and-monitoring)).
  3. Reject oversized payloads before parsing where Node/Vercel exposes `content-length` (`Number(req.headers['content-length']) > MAX_BODY_BYTES` → `413` / `400`), keeping the post-parse check for chunked requests without `Content-Length`.
- **Alternative rejected:** Disabling retries altogether (`maxRetries: 0` with no re-roll). A single transient `429` on one pooled key or a slow upstream draw would fail the reader immediately even when 40+ seconds of `TOTAL_BUDGET_MS` remain.
- **Trade-off paid:** A `150–450 ms` jitter delay slightly increases worst-case TTFB on a retry path, and pre-checking `content-length` relies on honest headers for early rejection (still backed by the exact post-parse byte check).
- **Verification test:**
  - Add a unit test in `scripts/test-gateway.mjs` confirming a key returning `401` is skipped for `cooldownMs` while remaining keys serve requests, and verify retry delays stay bounded inside `TOTAL_BUDGET_MS`.

---

### P1-2. Share Circuit/Limiter State Across Isolates and Define Four Golden Signals SLOs

- **Problem:** Even after wiring `llm-gateway.mjs`, `circuits` (`Map`) and `primaryKeyIndex` stay per-isolate, and telemetry emits raw logs without defined SLOs, `p99` aggregation, or alerts.
- **Exact file:**
  - `api/_lib/gateway/llm-gateway.mjs:81,103` (`const circuits = new Map()`, `let primaryKeyIndex = 0`)
  - `api/chat.mjs:891-904` (logs `chat.completed` with `latencyMs`, `totalTokens` to stdout only; no alerting or threshold checks)
  - `api/_lib/telemetry/tracing.mjs:119-125` (stdout JSON `chat.trace`)
- **Root cause:** Each cold Vercel Function starts with `CLOSED` circuits and `primaryKeyIndex = 0`. Under regional failover or an upstream brownout, 20 concurrent cold isolates each take `DEFAULT_FAILURE_THRESHOLD = 3` failures (60 failed user requests) before independently opening their circuits. Nor are Google SRE's Four Golden Signals (Latency `p50`/`p95`/`p99`, Traffic, Errors `5xx`/`429`/stream cuts, Saturation against `maxDuration = 60` and daily spend) tracked against explicit targets.
- **Recommended fix:**
  1. Mirror `OPEN` transitions (`SET gw:circuit:<providerId> open EX 30 NX`) to Upstash Redis so one isolate tripping a circuit suppresses wasted primary probes across the fleet during the 30s cooldown, keeping local `Map` state as an L1 read-through cache (≤ 1s local stale window) so Upstash outages never block chat.
  2. Define explicit production SLOs and wire a lightweight log/Langfuse monitor:
     - **Chat TTFT `p99`:** `< 3.5 s` (cache hits `< 250 ms`); **Judge verdict `p99`:** `< 1.5 s`.
     - **Error budget:** `< 1%` unrecovered `5xx` / mid-stream `{"error":...}` frames (excluding `400`/`429`).
     - **Cost guardrail:** alert on daily `estimatedCostUsd` anomaly or `> 80%` utilization of `DAILY_RATE_LIMIT = 300`.
- **Alternative rejected:** Putting every request through a distributed lock or Raft/Redis `INCR` on `primaryKeyIndex` for strict global round-robin. Strict cross-region key ordering buys almost nothing over random/local-offset key selection while adding mandatory network latency on every turn (see [Distributed Systems 05 · Consensus & Split Brain](#docs_distributed-systems_05-consensus-raft-and-paxos)).
- **Trade-off paid:** Sharing only the `OPEN` circuit flag via `EX 30` means multiple isolates can still probe concurrently on cold recovery unless paired with a `SET ... NX EX 5` canary lease for `HALF_OPEN` across regions.
- **Verification test:**
  - Simulate two separate gateway instances sharing a mocked KV store in `scripts/test-gateway.mjs`: instance A trips `OPEN` after 3 failures, instance B reads `gw:circuit:primary` and routes immediately to `fallback`.

---

### P1-3. Close CI vs `npm run verify` Drift, Gate `test:ai`/`eval:chat`/`csp:hash`, and Cover `docs/`

- **Problem:** GitHub Actions, `npm run verify`, and `vercel.json` each execute a different subset of checks, leaving `test:ai`, `eval:chat`, `test:gen-traces`, `csp:hash`, and all `docs/**/*.md` manuals unverified on PRs.
- **Exact file:**
  - `.github/workflows/deploy.yml:20-31,59-116` (single monolithic `build-and-deploy` job, `timeout-minutes: 30`, omits `npm run gen:blocks` explicitly — relying on `scripts/test-runner.mjs:1962-1977` — and omits `test:ai`, `eval:chat`, `test:gen-traces`, `csp:hash`, plus 9 `verify` scripts: `test:envelope`, `test:serialize`, `test:validate`, `test:codecs`, `test:instrument`, `test:cases`, `test:doc-traces`, `test:dryrun-player`, `test:dryrun-render`)
  - `package.json:27-31` (`verify` at `:31` omits `test:ai`, `eval:chat`, `test:gen-traces`, `csp:hash`, `test:trace-runner`)
  - `scripts/audit-curriculum.mjs:36`, `scripts/validate-guide.mjs:233`, `scripts/test-runner.mjs:2054` (`SKIP_DIRS` includes `'docs'`, skipping all 4 first-principles manuals and this handbook)
- **Root cause:** Scripts were added incrementally across rows/milestones: `verify` grew locally, `deploy.yml` picked individual steps for speed, and `test:ai` (`test:rag`, `test:agent-tools`, `test:gateway`, `test:semantic-cache`, `test:tracing`) + `eval:chat` (30 offline eval cases) were never added to either pipeline. Meanwhile, keeping `docs` in `SKIP_DIRS` was necessary so guide-quality validators wouldn't reject non-problem manuals, leaving zero automated link/SVG verification for `docs/**/*.md`.
- **Recommended fix:**
  1. **Unify CI and `verify`:** Split `.github/workflows/deploy.yml` into `test` (`pull_request` + `push`) and `deploy` (`needs: test`, `if: github.event_name == 'push' && github.ref == 'refs/heads/main'`) per [CI/CD 03 · Continuous Deployment](#docs_ci-cd_03-continuous-deployment) and [CI/CD 04 · Pull Requests & Checks](#docs_ci-cd_04-pull-requests-and-checks). Call explicit `npm run gen:blocks`, `npm run test:ai`, `npm run eval:chat`, `npm run test:gen-traces`, `npm run csp:hash -- --check`, and the full `verify` parity set (`test:envelope`, `test:serialize`, `test:validate`, `test:codecs`, `test:instrument`, `test:cases`, `test:doc-traces`, `test:dryrun-player`, `test:dryrun-render`, `test:trace-runner`).
  2. **Add a dedicated `docs:check` script:** Validate every `#docs_<dir>_<stem>` anchor and every `./diagrams/*.svg` embed inside `docs/{system-design,distributed-systems,ci-cd,git,invariant-architecture}/*.md` without touching curriculum rules in `validate-guide.mjs`, and add it to both `verify` and CI.
  3. **Enforce branch protection on `main`:** Require `test` status checks + PR review before merge (eliminating unvalidated direct pushes to `main`).
- **Alternative rejected:** Deleting `SKIP_DIRS` entry `'docs'` inside `validate-guide.mjs` and `audit-curriculum.mjs`. Those validators enforce LeetCode problem templates (Difficulty, Brute Force, Level 3, Complexity) that do not apply to systems manuals.
- **Trade-off paid:** Running the full matrix in CI pushes single-job runtime higher unless `test` is split into parallel matrix jobs (`unit-and-ai`, `trace-runner`, `playwright`), and strict branch protection slows solo hotfixes unless an emergency admin bypass is documented alongside `git revert` (see [CI/CD 05 · Rollbacks & E2E Tests](#docs_ci-cd_05-rollbacks-and-e2e-tests)).
- **Verification test:**
  - Trigger a `pull_request` run on `.github/workflows/deploy.yml` and confirm every step in `package.json`'s `verify` + `test:ai` + `eval:chat` + `csp:hash -- --check` + `docs:check` executes and passes, while Pages deploy steps stay skipped on PRs.

---

### P1-4. Eliminate Stale Corpus Counts (`175` / `159` / `278` / `k=60`) and Fix `tests/nav.spec.mjs` Drift

- **Problem:** User-facing UI, LLM prompts, comments, and interactive Archify diagrams advertise stale counts (`175 guides`, `159 Markdown Guides`, `278 Node & WASM tests`, `k=60`), while `tests/nav.spec.mjs` asserts stale category counts (`29`) and outdated collapse defaults.
- **Exact file:**
  - `docs/index.html:2943` (`Search 175 guides (⌘K)`) and `docs/index.html:3009` (`searches all 175 guides in 13ms`)
  - `api/_lib/chat-prompt.mjs:62` (`the manual's own 175 guides`)
  - `api/_lib/chat-tools.mjs:6,37` (`this repo's own 175 guides`, `Search this manual's own 175 study guides`)
  - `api/_lib/chat-guides.mjs:5` (`RRF, k=60` comment, whereas `api/_lib/rag/hybrid-retrieval.mjs:11` sets `const RRF_K = 20`)
  - `docs/architecture/system-architecture.architecture.json:108`, `docs/architecture/system-architecture.html:5244`, `docs/architecture/dryrun-pipeline.workflow.json:30`, `docs/architecture/dryrun-pipeline.html:5060` (`159 Markdown Guides`)
  - `docs/architecture/verification-lifecycle.lifecycle.json:18`, `docs/architecture/verification-lifecycle.html:5087` (`278 Node & WASM tests`)
  - `tests/nav.spec.mjs:102-105` (hardcoded `toBe(29)` — drifted to 33 at baseline `c884b5c` and 34 with `INVARIANT ARCHITECTURE`)
  - `tests/nav.spec.mjs:984-987` (asserts categories from index `5` onward open, conflicting with `DEFAULT_COLLAPSED_CATS` at `docs/index.html:2181`, which collapses `SYSTEM DESIGN`, `DISTRIBUTED SYSTEMS`, `CI/CD`, `GIT`, and `INVARIANT ARCHITECTURE`)
- **Root cause:** Numbers were hardcoded in prose and tests back when the corpus had 159 or 175 guides and 29 categories; as roadmaps and the four first-principles manuals landed, `build-site.mjs` dynamically scaled `guide-index.json` (`217` at baseline `c884b5c`, `225` with the handbook), leaving static strings and Playwright assertions behind.
- **Recommended fix:**
  1. In `docs/index.html:2943,3009`, compute total guide count dynamically (`const totalGuides = DATA.reduce((s, c) => s + c.items.length, 0)`) instead of literal `175`; in `api/_lib/chat-prompt.mjs:62` and `api/_lib/chat-tools.mjs:6,37`, inject the live count from `guide-index.json` (or phrase without a stale hardcoded integer) and fix `chat-guides.mjs:5` to `k=20`.
  2. Regenerate the 4 legacy Archify diagrams (`docs/architecture/{system-architecture,dryrun-pipeline,verification-lifecycle}.*`) with updated counts (`225+` guides / `150` problem guides / `828+` curriculum assertions) once edits stabilize.
  3. Update `tests/nav.spec.mjs:102-105` to derive the expected category count from `window.CURRICULUM_DATA.length` (asserting `> 0` and 1:1 parity across `categories`, `icons`, `drawn`, and `visible`), and update `tests/nav.spec.mjs:984-987` to verify against `DEFAULT_COLLAPSED_CATS` rather than a positional `i >= 5` rule.
- **Alternative rejected:** Silently bumping `toBe(29)` to `toBe(34)` and rewriting `175` → `225`. That merely schedules the exact same drift for the next manual or roadmap addition.
- **Trade-off paid:** Deriving expected category count from `CURRICULUM_DATA.length` means `tests/nav.spec.mjs` still needs an explicit guard (like `categories[categories.length - 1] === 'ADVANCED ALGORITHMS'` at `tests/nav.spec.mjs:337`) if a build accidentally drops a category; checking `DATA.length >= 29` alongside 1:1 icon parity preserves regression safety without brittle exact-count churn.
- **Verification test:**
  - `npx playwright test tests/nav.spec.mjs` passes with zero hardcoded category-count failures; `rg -n "175 guides|159 Markdown Guides|k=60" api/ docs/` returns zero hits.

---

### P1-5. Lazy-Load `catalog/problems.json` Off Cold Start and Document Preview OAuth (`PUBLIC_ORIGIN`)

- **Problem:** Every cold start of `/api/judge/run` (or any caller importing `api/_lib/problems.mjs`) synchronously parses `81,010 B` of `catalog/problems.json` + 5 test files at module load, and Vercel Preview deployments fail GitHub OAuth callbacks unless `PUBLIC_ORIGIN` or a dedicated OAuth app is configured.
- **Exact file:**
  - `api/_lib/problems.mjs:15-54` (synchronously reads `CATALOG_PATH` (`81,010 B`) and loops `fs.readdirSync(TESTS_DIR)` at import time)
  - `api/auth/login.mjs:18-31` (logs `auth.login_preview_origin` warning when `VERCEL_ENV === 'preview' && !process.env.PUBLIC_ORIGIN`)
  - `api/_lib/session.mjs:128-147` (`appBaseUrl(req)` falls back to `x-forwarded-host`, which GitHub rejects if the dynamic preview hostname isn't registered as an OAuth callback URL)
- **Root cause:** `problems.mjs` executes eager `fs.readFileSync` + `JSON.parse` at top-level import (`:19-54`) for convenience, penalizing even `405` / `401` / `400` fast-fail paths on cold start. For OAuth, GitHub OAuth Apps allow only one fixed callback URL per App, so ephemeral `*.vercel.app` preview URLs fail the `redirect_uri` check unless `PUBLIC_ORIGIN` redirects back to production (crossing origin boundaries) or a second staging OAuth App is wired to Preview env vars.
- **Recommended fix:**
  1. **Lazy-init `problems.mjs`:** Move `BY_PATH`, `BY_SLUG`, and `PROBLEMS` loading into a memoized `getProblems()` / `getCatalogEntry(problemId)` loader called *after* `POST`, `getSession()`, body validation, and rate limiting pass — or emit a pre-indexed `api/_lib/judge-pilot.json` (~2 KB for the 5 pilot specs) during `npm run build` so cold starts never parse the entire 150-problem catalog.
  2. **Preview OAuth policy:** Register a second **Invariant Preview** GitHub OAuth App scoped to a stable alias (e.g., `preview-invariant.vercel.app`) with Vercel Preview env vars (`GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, `PUBLIC_ORIGIN=https://preview-invariant.vercel.app`), leaving ephemeral branch URLs cleanly disabled or routed via that single preview alias rather than mutating production OAuth settings.
- **Alternative rejected:** Using `PUBLIC_ORIGIN=https://invariant.mohitdagar.in` on preview deployments. That bounces preview logins back to production after callback, preventing testers from actually holding a session cookie on the preview host.
- **Trade-off paid:** Pre-building `judge-pilot.json` adds one more generated artifact to `build-site.mjs`, while a second GitHub OAuth App adds one extra pair of Preview secrets to rotate if compromised.
- **Verification test:**
  - Verify `api/judge/run.mjs` returns `401` on an unauthenticated request without reading `catalog/problems.json`, and run `npm run test:judge`.
  - Smoke-test `/api/auth/login` on the preview alias and confirm GitHub redirects back with a valid `sid` cookie on the preview host.

---

### P1-6. Deduplicate `buildPresetPlayer` (`docs/dryrun/`) and Stop Tracking `docs/diagrams/` Copies

- **Problem:** `buildPresetPlayer` in `docs/dryrun/render.js` duplicates the player chrome from `docs/dryrun/index.js`, and 124 generated diagram files are tracked twice in Git (`docs/<manual>/diagrams/` and `docs/diagrams/`).
- **Exact file:**
  - `docs/dryrun/render.js:41-49,2393,2549` (explains that `buildPresetPlayer` copies `buildPlayer` because `docs/dryrun/index.js` didn't export it)
  - `docs/dryrun/index.js:305` (private `function buildPlayer(plan, table, onReachEnd = null)`)
  - `scripts/build-site.mjs:139-154` (loops over 6 `sourceRoot`s and `fs.cpSync`s `diagrams/` into `docs/diagrams/`, where `git ls-files docs/diagrams` currently tracks 124 files: 116 SVG + 8 MMD)
- **Root cause:** `render.js` was authored without modifying `index.js` to export `buildPlayer`, forcing an inline duplicate (`buildPresetPlayer`) of the DOM template, SVG buttons, and `data-step` bindings. Similarly, `docs/diagrams/` was committed to Git early so raw GitHub browsing worked without running `npm run build`, but now every diagram edit creates two tracked copies that drift whenever someone edits one without rebuilding (see [05. Git Workflow, Artifacts & Repo Hygiene](#docs_invariant-architecture_05-git-and-repo-topology)).
- **Recommended fix:**
  1. Export `buildPlayer` (parameterized with an optional stage renderer `{ titlePrefix, renderStage }`) from `docs/dryrun/index.js:305`, import it in `docs/dryrun/render.js`, and delete `buildPresetPlayer` (`render.js:2393`).
  2. Either remove `docs/diagrams/` from Git tracking (adding `docs/diagrams/` to `.gitignore` and letting `npm run build` in Vercel + GitHub Actions populate it on every deploy, exactly like `docs/traces/` and `docs/curriculum-data.js`), **or** add a CI drift check (`git diff --exit-code docs/diagrams/` after `npm run build`) if keeping `docs/diagrams/` tracked is desired.
- **Alternative rejected:** Rewriting every manual's Markdown to point to `../<manual>/diagrams/` instead of `./diagrams/`. That breaks the portal's single relative `./diagrams/` asset path resolution when `docs/index.html` renders articles from `CURRICULUM_DATA` at `/`.
- **Trade-off paid:** Untracking `docs/diagrams/` means raw Markdown previews on `github.com` won't render `./diagrams/*.svg` directly (though `docs/<manual>/diagrams/*.svg` remains tracked and browsable), while keeping it tracked requires the CI `git diff` guard to prevent silent two-copy drift.
- **Verification test:**
  - `npm run test:dryrun-player && npm run test:dryrun-render` pass after deleting `buildPresetPlayer`.
  - Run `npm run build` followed by `git status --short docs/diagrams/` and confirm zero unexpected diffs.

---

## P2 — Scale-Out Platform Work (`10× → 100×`)

P2 items are architectural evolutions triggered as Invariant scales from `~225` guides / low pilot traffic to `500–4,000` guides (`10×–100×` content and concurrent learners). Prematurely adopting these today would add operational complexity without payoff; knowing the exact seams keeps the migration clean when triggers fire.

### P2-1. Shard `docs/curriculum-data.js` (`> 5 MiB`) and Move Retrieval Off Cold-Start JSON

- **Problem:** Loading the entire manual as one monolithic JS file (`3.42 MiB` at baseline `c884b5c`, `3,827,303 B` today) and parsing `api/_lib/guide-index.json` (`3.41 MiB` at baseline, `3,819,803 B` today) in serverless memory breaks down beyond ~5 MiB / 500+ guides.
- **Exact file:**
  - `scripts/build-site.mjs:183-185` (writes `window.CURRICULUM_DATA` + `window.ARCHITECTURE_DATA` into `docs/curriculum-data.js`)
  - `scripts/build-site.mjs:204-242` (writes `api/_lib/guide-index.json`)
  - `api/_lib/chat-guides.mjs:14,31-59` (`loadGuideIndex()` synchronously reads & parses `guide-index.json`, then `HybridRetriever.init()` builds BM25 + 128-dim vectors in RAM on every cold start)
- **Root cause:** Single-bundle compilation gives instant offline client search and zero-network RAG at `~225` guides, but `curriculum-data.js` blocks initial render parsing in the browser and `guide-index.json` inflates serverless cold-start latency and heap footprint linearly with corpus size (see [System Design 03 · Indexes & Caching](#docs_system-design_03-indexes-and-caching) and [System Design 04 · Replicas & Sharding](#docs_system-design_04-replicas-and-sharding)).
- **Recommended fix:**
  1. **Frontend sharding (trigger: `docs/curriculum-data.js > 5 MiB`):** Split `build-site.mjs` output into a tiny `docs/curriculum-manifest.json` (`< 80 KB` — IDs, titles, categories, difficulties, headings, and search excerpts for `⌘K`) plus per-category or per-guide chunks (`docs/data/<category>.json` or `docs/data/<id>.json`) fetched lazily on route change and cached in browser `Cache` / `IndexedDB`.
  2. **Backend retrieval (trigger: `guide-index.json > 10 MiB` or cold-start init `> 250 ms`):** Pre-serialize the BM25 inverted index / quantized embeddings at build time, or migrate `searchGuides()` to Postgres (`pgvector` + `tsvector` GIN index) behind the same `searchGuides(query)` interface in `api/_lib/chat-guides.mjs`.
- **Alternative rejected:** Compressing `curriculum-data.js` with client-side JS decompression or switching immediately to a dedicated Elasticsearch/Pinecone cluster. Compression still forces parsing every guide on first paint, and a separate search cluster adds monthly cost and infra before `guide-index.json` crosses `10 MiB`.
- **Trade-off paid:** Lazy per-guide fetching turns offline full-text body search into manifest/heading search (or requires an optional Service Worker prefetch) and adds a loading skeleton on uncached navigation (`~20–50 ms` on edge CDN).
- **Verification test:**
  - Measure first-paint payload (`< 150 KB` JS/JSON before opening a guide), verify `⌘K` fuzzy search works without loading body chunks, and benchmark `searchGuides()` p99 `< 30 ms` against a 10× synthetic corpus.

---

### P2-2. Offload `35.21 MiB` (`36,920,149 B`) Raw Execution Traces to Object Storage / CDN

- **Problem:** The browser dry-run player animates authored markdown tables rather than scrubbing real QuickJS execution steps because `450` raw execution goldens (`36,920,149 B` / `35.21 MiB`, largest single trace `7,456,361 B`) are omitted from static shipping.
- **Exact file:**
  - `docs/traces/index.json` (`counts.rawCorpusBytes: 36920149`, `rawCorpusTraces: 450`, `headBytes: 337972`, `shippedVsRawPercent: 0.92`)
  - `scripts/gen-doc-traces.mjs:10-29` (explicitly omits the raw corpus from `docs/traces/` so portal deploy weight doesn't jump 11×; names `--full` upgrade path)
  - `docs/dryrun/index.js:23-31` and `docs/dryrun/render.js:51-66` (explicitly bound to authored table rows)
- **Root cause:** Bundling `35.21 MiB` of raw traces into Git or GitHub Pages / Vercel static output slows every deploy and bloats clone history. Meanwhile, `docs/traces/heads/` only holds `337,972 B` of summaries (first/last step, step count, verdict), which cannot drive a step-by-step scrubber (see [System Design 05 · Object Storage & CDN](#docs_system-design_05-object-storage-and-cdn)).
- **Recommended fix:**
  1. Upload content-addressed raw traces (`traces/<blockHash>.json.gz`, skipping or paging the `7` traces `> 1 MiB`) from CI (`gen:traces`) to S3 / Cloudflare R2 behind a CDN origin (`https://traces.invariant.mohitdagar.in` or Vercel Blob) with `Cache-Control: public, max-age=31536000, immutable`.
  2. Wire a trace-adapter module into `docs/dryrun/index.js`'s `{level, columns, rows}` seam (`docs/dryrun/index.js:28-30`) that lazily fetches the single trace for the currently open guide when a reader toggles **"Real Execution"** mode.
- **Alternative rejected:** Committing `judge/traces/*.json` into Git or enabling `--full` inside `docs/traces/` on GitHub Pages. That balloons repository clone size (`> 35 MiB` per corpus revision) and exceeds sensible static deploy footprints as problems or test cases grow.
- **Trade-off paid:** Introduces an external object-storage bucket + CORS policy + CI upload credentials (`R2_ACCESS_KEY_ID` / `S3_BUCKET`) and requires handling lazy-fetch failures gracefully (falling back to authored table dry-run).
- **Verification test:**
  - Verify `docs/traces/` remains `< 1 MiB` in deploy artifacts, a content-addressed `.json.gz` fetches with `200` + `immutable` cache headers on toggle, and the dry-run player scrubs real execution frames without breaking authored-table fallback.

---

### P2-3. Migrate Progress Sync to Postgres/Supabase with Tombstones / Version Vectors

- **Problem:** Progress synchronization merges `localStorage` (`lt150-done-v1`) and Upstash KV (`user:<githubId>:progress`) via set-union (`readProgress`/`recordPass`), which cannot represent deletions and silently resurrects un-marked guides across offline devices.
- **Exact file:**
  - `api/_lib/kv.mjs:42-73` (`readProgress` and `recordPass` perform whole-key `GET` → `if (!done.includes(slug)) done.push(slug)` → `SET`, with comment at `:63-64` noting read-modify-write race / set-union semantics)
  - `api/auth/me.mjs:38-44` (returns `done: progress.done`)
- **Root cause:** A flat string array (`done[]`) carries no per-item timestamp, Lamport/version counter, or deletion tombstone (`active: false`). If Device A marks `two-sum` complete offline, then un-marks it, while Device B synced earlier, set-union always prefers presence over absence — resurrecting `two-sum` on next sync (see [Distributed Systems 07 · Logical & Vector Clocks](#docs_distributed-systems_07-logical-clocks)).
- **Recommended fix:**
  1. **Short-term (KV LWW-Element-Set CRDT):** Replace `done: string[]` with a map `{ [slug]: { status: 'done' | 'undone', updatedAt: number, deviceId: string } }` (or versioned rows), merging two states by keeping the higher `(updatedAt, deviceId)` pair per slug (a true Last-Write-Wins Element-Set with tombstones) and replacing whole-key `GET`/`SET` with an atomic Redis `HSET` per slug (`user:<id>:progress:v2`) to eliminate the read-modify-write race.
  2. **Long-term (`10×–100×` Postgres/Supabase):** Store `(user_id, problem_slug, status, version, updated_at)` in Postgres with `INSERT ... ON CONFLICT (user_id, problem_slug) DO UPDATE ... WHERE EXCLUDED.updated_at > progress.updated_at`, enabling cross-problem analytics, streak queries, and partial sync without loading full blobs.
- **Alternative rejected:** Requiring strict synchronous online-only writes with no `localStorage` cache. That breaks offline reading and progress tracking on GitHub Pages and flaky mobile connections.
- **Trade-off paid:** LWW-Element-Set relies on wall-clock timestamps (`updatedAt`) which can skew slightly across devices unless paired with monotonic per-device sequence numbers or server-assigned Lamport timestamps on sync; Postgres adds a connection pooler (PgBouncer / Supabase HTTP) to serverless functions.
- **Verification test:**
  - Write a property test simulating Device A (`mark → unmark` at `t=200`) syncing against Device B (`mark` at `t=100`) and assert `status === 'undone'` wins deterministically without resurrecting the item.

---

### P2-4. Expand Judge from 5 Pilot Problems to All 150 Catalog Specs

- **Problem:** Only 5 problems (`climbing-stairs`, `invert-binary-tree`, `search-insert-position`, `two-sum`, `valid-parentheses`) have `judge/tests/*.json` specs, leaving 145 of the 150 catalog problems unable to run in `/api/judge/run`.
- **Exact file:**
  - `api/_lib/problems.mjs:33-54` (populates `PROBLEMS` exclusively from `judge/tests/*.json`)
  - `judge/tests/` (only 5 `.json` files on disk vs `150` entries in `catalog/problems.json`)
  - `api/judge/run.mjs:66-68` (returns `400 Unknown problemId` for the other 145 slugs)
- **Root cause:** `catalog/problems.json` already defines `fnName`, `codec` (`json`, `tree`, `list`, `ops`, `graph`), `equivalence` (all 6 comparators), and `returnType` for all 150 problems, and `scripts/gen-cases.mjs` / `catalog/cases.json` already exist for V9 trace generation, but `judge/tests/*.json` was intentionally gated to 5 pilot problems until rate limits, sandbox budgets, and UI polish stabilized.
- **Recommended fix:**
  1. Generate validated `judge/tests/<slug>.json` suites (or compile them directly from curated `catalog/cases.json` inputs + expected wire outputs verified against Level 3 canonical solutions via `buildBundle()` + `executeUserCode()`).
  2. Partition test suites into per-slug JSON or compiled modules loaded on demand (`P1-5`) rather than eagerly parsed at cold start, and enforce codec-specific edge cases (empty inputs, cyclic graphs, `ops` sequences, `1e-9` float tolerance) via `scripts/test-judge.mjs`.
- **Alternative rejected:** Exposing all 150 problems using `verify_js_code`'s heuristic `__fnCandidates` regex fallback. Without catalog-pinned `fnName`, `codec`, and `equivalence`, user code mutating arrays or returning unordered sets fails spuriously.
- **Trade-off paid:** Shipping 150 test suites increases total judge test execution time in CI unless `test:judge` shards across workers or runs targeted smoke checks on PRs and full 150-problem sweeps nightly / on `catalog/` changes.
- **Verification test:**
  - Run every Level 3 canonical solution across all 150 `judge/tests/<slug>.json` specs through `buildBundle()` + `executeUserCode()` and assert `150/150` pass with `failed === 0`.

---

### P2-5. Wire `dryrun-events` (`EVENT_KEEP = 500`), `/api/judge/trace`, and Prediction UI

- **Problem:** Client prediction logging (`recordDryRunEvent`) writes only to `localStorage`, while `kv.mjs`'s `readPredictionEvents` / `recordPredictionEvents` (`EVENT_KEEP = 500`) have no HTTP route, and live custom-input trace scrubbing (`/api/judge/trace`) is unbuilt.
- **Exact file:**
  - `api/_lib/kv.mjs:75-123` (`readPredictionEvents`, `recordPredictionEvents`, `EVENT_KEEP = 500` — explicitly noted at `:83-84` as called by zero routes)
  - `docs/dryrun/index.js:282-303` (`recordDryRunEvent` stores events in `localStorage` key `'lt150:dryrun-events'`, `PREDICTION_KEEP = 500`)
- **Root cause:** Prediction telemetry was deliberately decoupled behind trigger T-b (`kv.mjs:77-79` — build the aggregate storage first without exposing speculative UI/routes until guide-repair demand materializes), and `scripts/gen-doc-traces.mjs:5-6` deferred `/api/judge/trace` under trigger T-a.
- **Recommended fix:**
  1. Add `POST /api/dryrun/events` (authenticated or anonymous-opt-in, rate-limited, capped payload) batching unsynced `lt150:dryrun-events` into `recordPredictionEvents(session.githubId, events)` and expose an anonymized aggregate report script highlighting guides/steps with highest reader prediction misses.
  2. When custom-input live stepping ships, add `POST /api/judge/trace` (OAuth-gated, Upstash rate-limited, QuickJS `16 MiB` / `3000 ms` bounded, wrapping `trace-runner.mjs`) returning the chunked trace steps directly to `docs/dryrun/`'s trace adapter.
- **Alternative rejected:** Sending one `fetch('/api/dryrun/events')` per stepper click. That floods serverless invocations and Upstash writes for low-value per-step clicks; batching on guide exit / `visibilitychange` via `navigator.sendBeacon` keeps write volume tiny.
- **Trade-off paid:** Two new authenticated API surfaces increase serverless invocation volume and require origin + schema validation tests; custom-input tracing is the heaviest sandbox workload and needs strict concurrency/rate caps.
- **Verification test:**
  - Batch-POST sample prediction events to `/api/dryrun/events` in `scripts/test-judge.mjs` and assert `readPredictionEvents()` truncates cleanly at `EVENT_KEEP = 500`; test `/api/judge/trace` against `trace-runner.mjs` chunking + deadline invariants.

---

### P2-6. Introduce Async Queues + DLQ and Canary / Automated Rollback Gates

- **Problem:** Heavy batch jobs (`gen:traces`, `eval:chat`) and potential async judge/telemetry workloads run synchronously with no retry queue or Dead-Letter Queue (DLQ), and production deploys have no canary alias or automated rollback script.
- **Exact file:**
  - `scripts/gen-traces.mjs` and `scripts/eval-chat.mjs` (synchronous sequential/local execution)
  - `api/chat.mjs:890` and `api/judge/run.mjs:93` (inline execution within request lifecycle)
  - `.github/workflows/deploy.yml:20-31,103-116` (single `build-and-deploy` job; Pages publishes immediately on `push` to `main`)
  - `vercel.json:4-5` (deploys directly to production on `main` push)
- **Root cause:** At pilot scale, synchronous execution inside Vercel Functions (`maxDuration = 60`) and GitHub Actions (`timeout-minutes: 30`) keeps the operational surface minimal (zero brokers, zero worker fleets). At `10×–100×`, full-corpus trace regeneration (`450+` QuickJS boots), 30-case LLM eval suites, async trace uploads, and multi-problem judge runs outgrow single-request or single-runner timeouts, and direct-to-100% production pushes leave `git revert` and manual Vercel UI rollback as the only safety net (see [System Design 06 · Message Queues](#docs_system-design_06-message-queues) and [Distributed Systems 08 · 2PC vs Sagas](#docs_distributed-systems_08-two-phase-commit-and-sagas)).
- **Recommended fix:**
  1. **Async Queue + DLQ (Upstash QStash / Inngest / SQS):** Offload non-interactive work (prediction-event aggregation, Langfuse retries on 200 ms timeout, batch judge submissions, and future custom-trace generation) onto an HTTP-push queue with idempotency keys, exponential backoff, max-attempt cap (`5`), and a DLQ inspector.
  2. **Canary + Automated Rollback:** Split CI/CD so Vercel deploys to a staged/canary URL first, runs a synthetic smoke check (`test:chat:live` + `/api/auth/me` + `/api/judge/run` health + CSP violation check), and promotes the production alias only on green — automatically reverting the alias on smoke failure.
- **Alternative rejected:** Running a self-hosted BullMQ/Redis worker cluster or 2-Phase Commit across Vercel Functions and Upstash/Langfuse. Self-hosted workers break Invariant's zero-server operational model, and 2PC locks across third-party HTTP APIs turn transient downstream slowness into global outages; Sagas + idempotent queues isolate failures cleanly.
- **Trade-off paid:** Queue-backed endpoints change synchronous UX into `202 Accepted` + polling/SSE completion notifications where interactive, and canary promotion adds ~60–90 seconds to deploy lead time.
- **Verification test:**
  - Inject a failing downstream consumer in queue tests and verify an idempotent retry succeeds on attempt 2, while a permanently failing payload lands in the DLQ after `maxRetries` without dropping data; verify canary smoke failure blocks production alias promotion.

---

> **Creator Talk-Track — what I would fix tomorrow morning**
> "If you hand me this repo on Monday morning and ask for the three highest-leverage commits before touching any new feature, they are all in P0: first, wire `resolveCandidateProviders()` and `getCircuit()` into `api/chat.mjs`'s `streamTurn()` and fix the one-line `halfOpenInFlight` guard in `llm-gateway.mjs`; second, pass the real `corpusHash` from `guide-index.json` into `computeScopeKey()` and back `semantic-cache.mjs` with Upstash KV; third, move `/api/judge/run`'s `rateState` `Map` onto the existing Upstash `rateLimit()` helper and export `maxDuration`. That closes the silent outage, stale-cache, and rate-limit bypass paths in under a day."

<details>
<summary>Hard Grill Q&A — 8 Staff-level questions on Invariant's gaps and remediation trade-offs</summary>

**Q1. If `llm-gateway.mjs` is already written and unit-tested, why wasn't it wired into `api/chat.mjs`?**
**A.** Because `api/chat.mjs` was hardened iteratively around `providerClient()` (`keyPool` + `keyIndex` + `firstTokenMs` slow-draw re-roll), and when `llm-gateway.mjs` was introduced as a clean abstraction with unit tests (`scripts/test-gateway.mjs`), only the imports and `resetGateway()` test seam were hooked up (`api/chat.mjs:38-45,221`). Worse, nobody noticed `streamTurn()` still called `providerClient()` because `test:ai` (which runs `test:gateway`) wasn't wired into `.github/workflows/deploy.yml` or `npm run verify`, and `test:chat` mocked the OpenAI client directly around `providerClient()`. That is why P0-1 and P1-3 belong together: fix the wiring *and* gate the tests in CI.

**Q2. Why did `CircuitBreaker.isAvailable()` have the `HALF_OPEN` canary stampede bug when `this.halfOpenInFlight` already existed on the class?**
**A.** Line 36 sets `this.halfOpenInFlight = true` on the `OPEN → HALF_OPEN` transition, and lines 51, 60, and 67 carefully clear it on `recordSuccess()`, `recordFailure()`, and `reset()`. Someone wrote all the state-clearing machinery and then wrote `return true;` with a comment ("Allow single canary if not already in flight, or allow attempt") at `llm-gateway.mjs:42-43` without checking `if (this.halfOpenInFlight) return false;`. Unit tests only checked the first probe after cooldown, never two concurrent probes while `HALF_OPEN` was in flight.

**Q3. Why not rip out `semantic-cache.mjs` completely until Postgres/`pgvector` is ready?**
**A.** Even as an L1 cache, exact + cosine `0.94` matching with the variant guard (`extractVariantTokens` stopping `3Sum` vs `3Sum Closest` collisions) saves real OpenAI latency and spend on repeated study questions within warm containers. The fix isn't deleting it — it is reading the real `corpusHash` (`api/chat.mjs:375`), hashing full `pageContext` instead of `ctxStr.slice(0, 100) + ':' + ctxStr.length`, and adding an Upstash `sc:<scopeKey>` L2 layer so hits survive cold starts without operating a vector database.

**Q4. Your `api/chat.mjs` body limit (`256 KiB`) checks `Buffer.byteLength(JSON.stringify(raw.value ?? {}))` *after* parsing. Can an attacker OOM the function with a 50 MB JSON body?**
**A.** Vercel's serverless platform enforces its own hard request payload ceiling (4.5 MB on Vercel Functions) before invoking the Node handler, so a 50 MB payload won't reach `handler(req, res)`. Still, anything between `256 KiB` and `4.5 MB` gets JSON-parsed into V8 heap before line 294 rejects it. Checking `req.headers['content-length']` first rejects declared oversized payloads before serialization/allocation, and keeping `MAX_BODY_BYTES` tight protects downstream prompt-building memory.

**Q5. Why keep `docs/index.html` Mermaid on `'loose'` for so long when `docs/chat-widget.js` was already `'strict'`?**
**A.** Because chat renders untrusted LLM + web-tool output, whereas article Markdown comes from the checked-in repository. That distinction explains the history, not an excuse: a contributor PR or compromised third-party dependency shouldn't have an implicit `loose` + unsanitized `marked.parse` path when `DOMPurify` is already loaded on the page and `renderArticleMermaid` is two config lines (`docs/index.html:2791-2792,2806-2807`).

**Q6. Your CSP is `Report-Only`, its second `sha256` hash is stale, and `cdn.tailwindcss.com` is unpinned. If you flip CSP to enforcing today, what breaks first?**
**A.** Every portal visit breaks immediately. Because the second inline `<script>` hash in `vercel.json:35` (`sha256-G2N/neWg/...`) does not match `docs/index.html` (`sha256-qALjenHy/...`), an enforcing CSP would block the entire main portal application script on boot! That is why P0-6 orders the steps strictly: first add `refresh-csp-hash.mjs --check` to CI, pre-compile Tailwind CSS to eliminate `cdn.tailwindcss.com`, run `npm run csp:hash -- --write`, verify Playwright with zero CSP violations, and *then* rename `Content-Security-Policy-Report-Only` to `Content-Security-Policy`.

**Q7. Why is progress sync (`kv.mjs`) acceptable as set-union today, and what exact event forces the P2-3 CRDT/Postgres migration?**
**A.** Today, `done[]` tracks problem completions in a 150-problem manual where users almost exclusively *add* completions (`recordPass`), so set-union converges cleanly across offline `localStorage` and Upstash KV (`api/_lib/kv.mjs:62-73`). The exact failure trigger is multi-device **un-marking** or progress resets: without tombstones (`status: 'undone'`, `updatedAt`), the device that still holds the slug in its array resurrects it on merge. Moving to an LWW-Element-Set hash in Redis (or rows in Postgres) closes that without dropping offline support.

**Q8. Why keep `build-site.mjs` generating `curriculum-data.js` and `guide-index.json` synchronously instead of moving to Next.js / SSR right now?**
**A.** A static `docs/` tree with zero build-framework lock-in deploys identically to Vercel and GitHub Pages, renders articles in `< 5 ms` from memory with instant `⌘K` search, and needs zero database connections to read a guide. Sharding `docs/curriculum-data.js` (`P2-1`) preserves that static-CDN architecture even at 500–4,000 guides by splitting one `3.8 MB` file into a `< 80 KB` manifest plus lazy per-module JSON — without sacrificing dual-hosting or adopting a heavy framework runtime.

</details>

---

## Chapter Navigation

- **Previous:** [05. Git Workflow, Artifacts & Repo Hygiene](#docs_invariant-architecture_05-git-and-repo-topology)
- **Next:** [07. Explaining Invariant: 2-Min, 10-Min & 45-Min Scripts + Grill Q&A](#docs_invariant-architecture_07-interview-and-demo-playbook)
