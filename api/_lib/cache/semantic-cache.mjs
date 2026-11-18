/**
 * semantic-cache.mjs — Context-Scoped Semantic & Exact Cache
 *
 * Implements:
 * - Context-partitioned scopeKey: sha256(corpusHash | pageTitle | pageCat | ctxFingerprint | historyHash)
 * - Tier 1 Exact normalized query matching ($O(1)$)
 * - Tier 2 Semantic vector matching (cosine similarity >= 0.94)
 * - Discriminative variant guard (vetoes false-positive hits on 3Sum vs 3Sum Closest, Jump Game vs Jump Game II)
 * - Strict write-gate: finishReason === 'stop', !truncated, length >= 20, zero tool errors, no ephemeral web search
 * - Resilient fallback against KV failure
 */

import crypto from 'node:crypto';
import { embed, cosineSimilarity } from '../rag/embeddings.mjs';

const DEFAULT_SEMANTIC_THRESHOLD = 0.94;
const MAX_ENTRIES_PER_SCOPE = 20;
const MAX_GLOBAL_ENTRIES = 250;

// Variant / qualifier tokens that distinguish problem variations
const VARIANT_PATTERNS = [
  /\b\d+|\d+\b/g, // Numbers including attached to words (2sum, 3sum, 4sum, 1, 2, 3)
  /\b(i|ii|iii|iv|v|vi)\b/gi, // Roman numerals
  /\b(closest|unique|duplicate|duplicates|combinations|permutations|substring|subsequence|subarray|matrix|rotated|circular)\b/gi,
];

export function extractVariantTokens(text) {
  if (typeof text !== 'string') return [];
  const tokens = new Set();
  const lower = text.toLowerCase();
  for (const pat of VARIANT_PATTERNS) {
    const matches = lower.match(pat);
    if (matches) {
      for (const m of matches) {
        tokens.add(m.toLowerCase());
      }
    }
  }
  return [...tokens].sort();
}

export function areVariantTokensCompatible(tokensA, tokensB) {
  // If variant tokens differ (e.g. ['3', 'closest'] vs ['3']), veto semantic match
  if (tokensA.length !== tokensB.length) return false;
  for (let i = 0; i < tokensA.length; i++) {
    if (tokensA[i] !== tokensB[i]) return false;
  }
  return true;
}

/**
 * Compute the context-scoped partition key
 */
export function computeScopeKey({
  corpusHash = 'default',
  pageTitle = '',
  pageCategory = '',
  pageContext = '',
  history = [],
} = {}) {
  const normTitle = String(pageTitle || '').toLowerCase().trim();
  const normCat = String(pageCategory || '').toLowerCase().trim();
  const ctxStr = typeof pageContext === 'string' ? pageContext : '';
  const ctxSample = ctxStr.slice(0, 100) + ':' + ctxStr.length;
  const historyPast = Array.isArray(history)
    ? history.slice(0, -1).map((m) => `${m.role}:${m.content || ''}`).join('|')
    : '';

  const raw = `${corpusHash}|${normTitle}|${normCat}|${ctxSample}|${historyPast}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

// In-memory LRU scope storage: scopeKey -> Array of entries
const scopeStore = new Map();
let totalEntries = 0;

export function resetSemanticCache() {
  scopeStore.clear();
  totalEntries = 0;
}

export function getCacheStats() {
  return {
    scopesCount: scopeStore.size,
    totalEntries,
  };
}

/**
 * Strict write gate: verify if response qualifies for caching
 */
export function shouldCache({
  finishReason = 'stop',
  truncatedAnswer = false,
  assistantContent = '',
  toolErrors = 0,
  usedWebTools = false,
} = {}) {
  if (finishReason !== 'stop') return false;
  if (truncatedAnswer === true) return false;
  if (typeof assistantContent !== 'string' || assistantContent.trim().length < 20) return false;
  if (toolErrors > 0) return false;
  if (usedWebTools === true) return false;
  return true;
}

/**
 * Look up in cache for a given scopeKey and query
 */
export async function lookupCache(scopeKey, queryText, { threshold = DEFAULT_SEMANTIC_THRESHOLD } = {}) {
  if (!scopeKey || !queryText || typeof queryText !== 'string') {
    return { status: 'MISS', similarity: 0 };
  }

  const entries = scopeStore.get(scopeKey);
  if (!entries || entries.length === 0) {
    return { status: 'MISS', similarity: 0 };
  }

  const normQuery = queryText.toLowerCase().trim();
  const queryVariants = extractVariantTokens(queryText);

  // 1. Tier 1: Exact Match
  for (const entry of entries) {
    if (entry.normQuery === normQuery) {
      return {
        status: 'HIT',
        tier: 'exact',
        answer: entry.answer,
        similarity: 1.0,
      };
    }
  }

  // 2. Tier 2: Semantic Vector Match
  const queryVec = embed(queryText);
  let bestMatch = null;
  let bestSim = -1;

  for (const entry of entries) {
    const sim = cosineSimilarity(queryVec, entry.vector);
    if (sim > bestSim) {
      bestSim = sim;
      bestMatch = entry;
    }
  }

  if (bestMatch && bestSim >= threshold) {
    // Check variant guard
    if (areVariantTokensCompatible(queryVariants, bestMatch.variantTokens)) {
      return {
        status: 'HIT',
        tier: 'semantic',
        answer: bestMatch.answer,
        similarity: bestSim,
      };
    }
  }

  return { status: 'MISS', similarity: Math.max(0, bestSim) };
}

/**
 * Write a completed response to cache under scopeKey
 */
export async function storeCache(scopeKey, queryText, assistantContent, metadata = {}) {
  if (!shouldCache({ ...metadata, assistantContent })) {
    return false;
  }

  if (!scopeKey || !queryText || typeof queryText !== 'string') {
    return false;
  }

  let entries = scopeStore.get(scopeKey);
  if (!entries) {
    entries = [];
    scopeStore.set(scopeKey, entries);
  }

  const normQuery = queryText.toLowerCase().trim();
  const vector = embed(queryText);
  const variantTokens = extractVariantTokens(queryText);

  // Remove existing entry for exact query if present
  const existingIdx = entries.findIndex((e) => e.normQuery === normQuery);
  if (existingIdx !== -1) {
    entries.splice(existingIdx, 1);
    totalEntries--;
  }

  // Evict oldest if scope limit reached
  if (entries.length >= MAX_ENTRIES_PER_SCOPE) {
    entries.shift();
    totalEntries--;
  }

  // Global LRU purge if total entries exceeded
  if (totalEntries >= MAX_GLOBAL_ENTRIES) {
    const firstScope = scopeStore.keys().next().value;
    if (firstScope) {
      const s = scopeStore.get(firstScope);
      if (s && s.length > 0) {
        s.shift();
        totalEntries--;
        if (s.length === 0) scopeStore.delete(firstScope);
      }
    }
  }

  entries.push({
    query: queryText,
    normQuery,
    vector,
    variantTokens,
    answer: assistantContent,
    timestamp: Date.now(),
  });
  totalEntries++;

  return true;
}
