/**
 * search_guides() — Hybrid RRF retrieval over this repo's own corpus of guides.
 *
 * Combines Okapi BM25 and 128-dim Latent Semantic & Concept Embeddings
 * via Reciprocal Rank Fusion (RRF, k=60).
 */

import fs from 'node:fs';
import { countTokens, truncateRelevant, MAX_TOOL_RESULT_TOKENS } from './chat-tokens.mjs';
import { queryTerms, tokenize } from './rag/tokenizer.mjs';
import { HybridRetriever } from './rag/hybrid-retrieval.mjs';

/** Generated at build time; resolved relative to this module so it ships with it. */
const INDEX_URL = new URL('./guide-index.json', import.meta.url);

/** How many guides a single search may return. */
const MAX_GUIDES = 3;

let indexPromise;
let retrieverPromise;

/** Test seam: drop the memoised index so a suite can re-read it from disk. */
export function resetGuideIndexCache() {
  indexPromise = undefined;
  retrieverPromise = undefined;
}

/**
 * Load the guide index, once per warm instance.
 */
export async function loadGuideIndex() {
  if (indexPromise === undefined) {
    indexPromise = (async () => {
      try {
        const raw = fs.readFileSync(INDEX_URL, 'utf-8');
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.guides)) return { generated: null, guides: [] };
        return parsed;
      } catch {
        return { generated: null, guides: [] };
      }
    })();
  }
  return indexPromise;
}

/**
 * Get or initialize the in-process hybrid retriever.
 */
async function getRetriever() {
  if (retrieverPromise === undefined) {
    retrieverPromise = loadGuideIndex().then((ix) => {
      const retriever = new HybridRetriever();
      retriever.init(ix.guides);
      return retriever;
    });
  }
  return retrieverPromise;
}

/**
 * Retrieve the sections of the best-matching guides using Hybrid RRF.
 *
 * Returns { ok, text, hits, tokens, reason }.
 */
export async function searchGuides(query, { maxTokens = MAX_TOOL_RESULT_TOKENS, maxGuides = MAX_GUIDES } = {}) {
  const terms = queryTerms(query);
  if (terms.size === 0) {
    return {
      ok: false, text: '', hits: [], tokens: 0,
      reason: 'query contained no searchable terms — ask a more specific question',
    };
  }

  const retriever = await getRetriever();
  if (!retriever || retriever.guides.length === 0) {
    return {
      ok: false, text: '', hits: [], tokens: 0,
      reason: 'the guide index is unavailable on this deployment (run `npm run build`)',
    };
  }

  const searchRes = retriever.search(query, { maxGuides });
  if (!searchRes.ok || searchRes.hits.length === 0) {
    return {
      ok: false, text: '', hits: [], tokens: 0,
      reason: searchRes.reason || `no matching guides for "${String(query).slice(0, 120)}" — answer from web_search or your own knowledge instead`,
    };
  }

  const top = searchRes.hits;

  // Allocate token budget across top hits: give the #1 hit up to 60% of maxTokens
  // when multiple guides are returned so its matched Level 3 / technical section
  // fits comfortably without starving hits #2 and #3.
  const evenShare = Math.max(120, Math.floor(maxTokens / top.length));
  const blocks = [];
  const hits = [];

  for (let idx = 0; idx < top.length; idx++) {
    const g = top[idx];
    const share = top.length > 1 && idx === 0
      ? Math.max(evenShare, Math.floor(maxTokens * 0.55))
      : top.length > 1
        ? Math.max(120, Math.floor((maxTokens * 0.45) / (top.length - 1)))
        : maxTokens;
    const body = (g.sections || []).join('\n\n');
    const excerpt = await truncateRelevant(body, share, query);
    if (!excerpt) continue;
    const meta = [
      `GUIDE: ${g.title}`,
      `CATEGORY: ${g.category}`,
      g.difficulty ? `DIFFICULTY: ${g.difficulty}` : '',
      g.leetcodeLink ? `LEETCODE: ${g.leetcodeLink}` : '',
    ].filter(Boolean).join(' · ');
    blocks.push(`${meta}\n\n${excerpt}`);
    hits.push({
      id: g.id,
      title: g.title,
      category: g.category,
      difficulty: g.difficulty,
      leetcodeLink: g.leetcodeLink,
      share,
    });
  }

  if (blocks.length === 0) {
    return { ok: false, text: '', hits: [], tokens: 0, reason: 'matched guides had no usable text' };
  }

  const text = blocks.join('\n\n---\n\n');
  const trimmed = (await countTokens(text)) <= maxTokens ? text : await truncateRelevant(text, maxTokens, query);

  return { ok: true, text: trimmed, hits, tokens: await countTokens(trimmed), shares: hits.map((h) => h.share), reason: '' };
}

export { searchGuides as selectGuides };
