# Invariant — LeetCode Top Interview 150 Visual JavaScript Manual

Crack MAANG JavaScript interviews with **150 problems, each solved 3 ways** — brute force → optimized → canonical — with diagrams, dry runs, V8 gotchas, and real interview follow-ups. Every solution is executable and CI-tested.

**Live manual:** https://invariant-js.vercel.app/

![150 guides](https://img.shields.io/badge/guides-150-C8FA4B) ![JavaScript](https://img.shields.io/badge/language-JavaScript_ES2024-F7DF1E) ![license](https://img.shields.io/badge/license-MIT-8B94A7)

> Stats provenance: guide count from the curriculum table below (sums to 150); assertion count from `npm test`. Re-run both before editing this file.
> Every curriculum count — guides, fences, dry-run tables, coverage — is measured by `scripts/audit-curriculum.mjs`: run `npm run audit`.

## What's inside

- **5 MAANG interview guides** (`24-maang-guides/`) — roadmap, core CS fundamentals, system design, behavioral & leadership, candidate strategies. Research-backed with top-50 question banks; shown under MAANG GUIDES in the portal sidebar and linked from the homepage.
- **150 problem guides** (`01-array-string/` … `23-kadanes-algorithm/`) — each one a self-contained study session: intuition, flowcharts, pseudocode, step-by-step dry-run tables, commented JS, Big-O, and interviewer-ready explanations.
- **4 foundation primers** (`00-foundations/`) — JS runtime quirks, zero-dependency data-structure polyfills, core algorithmic patterns, explaining complexity to interviewers. Read these first.
- **Executable test suite** (`scripts/test-runner.mjs`) — 1,898 runtime assertions across all 150 guides; solutions are code that runs, not text that rots.
- **Judge subsystem tests** (`scripts/test-judge.mjs`) — 96 assertions over the QuickJS sandbox, verdict driver, session helpers, and `/api/judge/run` guards.
- **Schema validator** (`scripts/validate-guide.mjs`) — rejects truncated or malformed guides in CI.
- **Interactive web portal** (`docs/`) — dark-mode manual with fuzzy search (`⌘K`), difficulty filters, progress tracking, Mermaid diagrams, Prism highlighting, and KaTeX math. Built by `scripts/build-site.mjs`, deployed to Vercel.
- **Study assistant** (`api/chat.mjs`) — streaming chat in the right rail, scoped to the page you have open but not trapped by it. See below.

## Study assistant

The assistant starts from the page you are reading and can reach beyond it. Three
tools, in the order it prefers them:

| Tool | Source | Cost | When it reaches for it |
|---|---|---|---|
| `search_guides` | All 175 guides, via a build-time index | Free, ~13 ms | Anything about a problem, algorithm, data structure, complexity, JS/V8 behaviour, or interview technique. |
| `web_search` | Tavily | 1 credit / 10 results | What the manual does not cover — current events, library versions, interview processes, market data. |
| `fetch_page` | Tavily scrape | 1 credit / page | One specific URL in full, when a snippet is not enough. |

`search_guides` is always available and free, so the web quota is only spent on
questions the manual genuinely cannot answer. The free Tavily tier is 1,000
credits/month with no card; set `TAVILY_API_KEY` to enable the web pair. Without
it the assistant says so plainly instead of guessing, and guide search is
unaffected.

**Everything a tool returns is treated as hostile.** A fetched page is text a
stranger wrote and the model then reads, so tool output is scrubbed and fenced
with its own delimiter exactly like the page context, and a page containing our
own delimiter is redacted so it cannot close the fence early. `fetch_page` takes
a model-chosen URL, so it refuses private, loopback, link-local, CGNAT and
multicast targets after URL normalisation — which also catches decimal-IP and
cloud-metadata forms.

A turn gets at most 4 tool calls across 3 rounds, and the route declines to start
a round it cannot finish inside `maxDuration`, answering in prose from what it
already has rather than timing out mid-answer.

```bash
npm run test:chat   # 395 assertions: tools, fencing, SSRF, token budgets, tool loop, auth, rate limits
npm run test:chat:live  # hits the real provider (spends tokens)
```


```mermaid
flowchart LR
    PreReq["00-foundations: 4 primers"] --> Guides["150 guides: L1 brute → L2 optimized → L3 canonical"]
    Guides --> QA["validate + 828-assertion test suite"]
    QA --> Web["Interactive portal (Vercel)"]
```

Full blueprint: [`MASTER_PLAN.md`](MASTER_PLAN.md).

## Anatomy of a guide

Every guide follows the same 6-section schema (enforced by `validate-guide.mjs` — keep it intact):

1. **Problem Overview & Edge Case Matrix** — statement plus an upfront table of edge cases and their failure modes.
2. **Level 1: Brute Force** — intuition, Mermaid flowchart, pseudocode, dry-run trace table, commented JS, complexity.
3. **Level 2: Optimized** — what redundant work dies, same full treatment.
4. **Level 3: Most Optimal / Canonical** — the interview-winning approach with invariant proof.
5. **JavaScript-Specific Gotchas & V8 Optimizations** — GC pressure, `charCodeAt` vs `parseInt`, bitwise truncation, typed arrays.
6. **MAANG Follow-Ups & Extensions** — streaming inputs, concurrency, scaling, with solution strategies and code.

## Curriculum

| Module | Focus | Guides |
|---|---|---|
| `00-foundations` | Runtime quirks, polyfills, patterns, complexity | 4 primers |
| `01-array-string` | Strings, sorting, greedy, matrices-as-arrays | 24 |
| `02-two-pointers` | Palindromes, containers, 3Sum | 5 |
| `03-sliding-window` | Dynamic windows, concatenation, minimum window | 4 |
| `04-matrix` | Sudoku, spiral, rotate, zeroes, Game of Life | 5 |
| `05-hashmap` | Anagrams, grouping, Two Sum, sequences | 9 |
| `06-intervals` | Merge, insert, arrows | 4 |
| `07-stack` | Parentheses, paths, min-stack, RPN, calculator | 5 |
| `08-linked-list` | Cycle, merge, reverse, rotate, LRU | 11 |
| `09-binary-tree-general` | Depth, symmetry, construction, LCA, path sum | 14 |
| `10-binary-tree-bfs` | Level order, views, zigzag | 4 |
| `11-binary-search-tree` | Validation, kth smallest, min difference | 3 |
| `12-binary-search` | Rotated arrays, peaks, median of medians | 7 |
| `13-heap` | Kth largest, IPO, k pairs, median stream | 4 |
| `14-backtracking` | Combinations, permutations, N-Queens, word search | 7 |
| `15-math` | Palindromes, pow, sqrt, max points | 6 |
| `16-one-dp` | Climbing stairs, robber, word break, LIS | 5 |
| `17-multi-dp` | Paths, palindromes, edit distance, stocks, squares | 9 |
| `18-graph-general` | Islands, clone, division, course schedule | 6 |
| `19-graph-bfs` | Snakes & ladders, mutations, word ladder | 3 |
| `20-trie` | Prefix tree, add/search, word search II | 3 |
| `21-divide-conquer` | BST from array, sort list, quad tree, k-lists | 4 |
| `22-bit-manipulation` | Add/reverse bits, single numbers, AND ranges | 6 |
| `23-kadanes-algorithm` | Max subarray, circular max | 2 |
| `24-maang-guides` | MAANG interview guides: roadmap, core CS, system design, behavioral, candidate strategies | 5 |

## Quickstart

Requires Node 20+ (CI uses Node 20). Install backend dependencies first (the curriculum itself stays dependency-free):

```bash
npm ci                 # install dependencies (quickjs-emscripten, etc.)
npm run build:deploy   # generate block/trace artifacts + build docs/curriculum-data.js
npm run validate       # schema + code-fence integrity for all 150 guides
npm test               # execute every JS solution block (1,898 runtime assertions)
npm run test:judge     # judge sandbox, driver, session + route guards (96 assertions)
npm run eval:chat -- --verbose  # local retrieval evaluation over 22 questions
npm run verify         # full check pipeline, in order
```

## Retrieval evaluation & test notes

- **Hybrid retrieval (`npm run eval:chat -- --verbose`):** Tested locally on 22 retrieval questions (from 30 cases) combining BM25 keyword search with concept-based similarity. An accepted guide ranked **#1 for 21/22** and within the **top 3 for 22/22** (MRR **0.9773**). One query about a tortoise and hare on a circular track ranked *Linked List Cycle* #2 instead of #1 — a reminder that tracking only top-3 hit rate would hide ranking misses. Live model output evaluation is tracked separately from retrieval.
- **Differential runner (`npm test`):** All 1,898 runtime assertions pass with **0 failures**. In the optional V4 differential comparison (87 guides, 426 executions), 36 divergences occur where the unconstrained random fuzz generator supplies inputs that violate problem preconditions (e.g., non-binary strings like `["j","d"]` to `addBinary`, or `[[1,1]]` / `[[0,1]]` lacking a unique element to `singleNumber` / `singleNumberII`). Tightening input generators to problem domains is the right next step before treating differential counts as a correctness metric.

To study: open the live portal, or `npx serve docs` and browse locally.

## How the portal renders

Markdown never ships raw. `scripts/build-site.mjs` bundles all guides into `docs/curriculum-data.js`; `docs/index.html` renders client-side:

`marked` (markdown) → `Prism` (JS highlighting, ligatures off) → `mermaid` (dark-theme flowcharts) → `KaTeX` (all `$…$` math; `pre`/`code` excluded so template literals like `` `r${r}:${val}` `` are never parsed as math) → responsive tables via `.table-scroll` wrappers.

## Repo layout

```
00-foundations/ … 23-kadanes-algorithm/  # 150 guides + 4 primers (the product)
docs/                                    # index.html + generated curriculum-data.js (the portal)
scripts/                                 # validate-guide.mjs, test-runner.mjs, test-judge.mjs, build-site.mjs
api/                                     # Vercel serverless: judge/run + _lib (sandbox, session, problems)
judge/tests/                             # authored per-problem test specs (5-problem pilot)
.github/workflows/deploy.yml            # validate → test → test:judge → build → GitHub Pages
MASTER_PLAN.md                           # full curriculum blueprint + judge-platform plan
vercel.json                              # outputDirectory: docs for git-based deploys
```

## Status & roadmap

- ✅ 150/150 guides complete, validated, tested (`npm test`: 1,898 runtime assertions, 0 failures), deployed.
- ✅ Judge execution routes built + tested (`npm run test:judge`: 96 assertions, 0 failures) — QuickJS sandbox, verdict driver, session helpers, `/api/judge/run` with auth/rate guards.
- ✅ Study assistant with off-page retrieval and web search (`npm run test:chat`: 535 assertions, 0 failures). Needs `OPENAI_API_KEY`; `TAVILY_API_KEY` is optional.
- 🔲 Auth routes + progress store next (needs owner-created GitHub OAuth App) — see `MASTER_PLAN.md` §6.

## Contributing

1. Copy the 6-section schema from any guide in `04-matrix/` (smallest module, easiest to imitate).
2. Keep all fenced blocks balanced and all JS blocks runnable — `npm run verify` must stay green.
3. Math goes in `$…$` (KaTeX renders it); never put `$` math inside code blocks.

## License

MIT — study hard, interview well.
