/**
 * hybrid-retrieval.mjs — Reciprocal Rank Fusion (RRF) Hybrid Retriever
 *
 * Combines Multi-Field Okapi BM25 and 128-dim Latent Semantic Concept Vectors.
 */

import { BM25Index } from './bm25.mjs';
import { embed, cosineSimilarity } from './embeddings.mjs';
import { tokenize, queryTerms } from './tokenizer.mjs';

const RRF_K = 20;
const DENSE_WEIGHT = 0.85;
const RELEVANCE_FLOOR = 0.006;

export class HybridRetriever {
  constructor() {
    this.bm25 = new BM25Index();
    this.docVectors = [];
    this.guides = [];
    this.initialized = false;
  }

  /**
   * Build both BM25 and Dense vector indexes from the corpus
   */
  init(guides) {
    if (!Array.isArray(guides) || guides.length === 0) return;
    this.guides = guides;
    this.bm25.build(guides);

    this.docVectors = new Array(guides.length);
    for (let i = 0; i < guides.length; i++) {
      const g = guides[i];
      const textToEmbed = `${g.title || ''} ${(g.headings || []).join(' ')} ${g.category || ''} ${g.pattern || ''} ${(g.sections || []).join(' ').slice(0, 30000)}`;
      this.docVectors[i] = embed(textToEmbed);
    }
    this.initialized = true;
  }

  /**
   * Execute Hybrid RRF search
   */
  search(query, { maxGuides = 3, relevanceFloor = RELEVANCE_FLOOR } = {}) {
    if (!this.initialized || this.guides.length === 0) {
      return { ok: false, hits: [], reason: 'Index not initialized' };
    }

    const qTokens = tokenize(query, { expand: true });
    if (qTokens.length === 0) {
      return { ok: false, hits: [], reason: 'Query contained no searchable terms' };
    }

    // 1. BM25 Search
    const bm25Results = this.bm25.search(query, { maxResults: 30 });
    const bm25Ranks = new Map();
    for (let rank = 0; rank < bm25Results.length; rank++) {
      bm25Ranks.set(bm25Results[rank].index, rank + 1);
    }

    // 2. Dense Vector Cosine Similarity Search
    const qVec = embed(query);
    let activeConceptCount = 0;
    for (let d = 0; d < 80; d++) {
      if (qVec[d] > 0) activeConceptCount++;
    }
    const hasConceptActivation = activeConceptCount > 0;

    // If zero BM25 matches, query is strictly out-of-domain
    if (bm25Results.length === 0 && !hasConceptActivation) {
      return {
        ok: false,
        hits: [],
        reason: `no matching guides for "${String(query).slice(0, 100)}" — answer from web_search or general knowledge`,
      };
    }

    // Check term match ratio and score on top BM25 candidate to guard against random isolated word hits
    if (bm25Results.length > 0) {
      const topDoc = bm25Results[0].guide;
      const topDocTerms = this.bm25.termFreqs[bm25Results[0].index];
      let matchedCount = 0;
      const uniqueQueryTokens = new Set(qTokens);
      for (const t of uniqueQueryTokens) {
        if (topDocTerms.has(t)) matchedCount++;
      }
      const matchRatio = matchedCount / uniqueQueryTokens.size;
      if (!hasConceptActivation && (bm25Results[0].score < 14.0 || matchRatio < 0.60)) {
        return {
          ok: false,
          hits: [],
          reason: `no matching guides for "${String(query).slice(0, 100)}" — answer from web_search or general knowledge`,
        };
      }
      if (matchRatio < 0.35 && bm25Results[0].score < 18.0 && activeConceptCount <= 1) {
        return {
          ok: false,
          hits: [],
          reason: `no matching guides for "${String(query).slice(0, 100)}" — answer from web_search or general knowledge`,
        };
      }
    }

    const denseScores = [];
    for (let i = 0; i < this.guides.length; i++) {
      const sim = cosineSimilarity(qVec, this.docVectors[i]);
      if (sim > 0.15) {
        denseScores.push({ index: i, sim });
      }
    }
    denseScores.sort((a, b) => b.sim - a.sim);
    const denseRanks = new Map();
    for (let rank = 0; rank < Math.min(30, denseScores.length); rank++) {
      denseRanks.set(denseScores[rank].index, rank + 1);
    }

    // 3. Reciprocal Rank Fusion (RRF)
    const candidateIndices = new Set([...bm25Ranks.keys(), ...denseRanks.keys()]);
    if (candidateIndices.size === 0) {
      return {
        ok: false,
        hits: [],
        reason: `no matching guides for "${String(query).slice(0, 100)}" — answer from web_search or general knowledge`,
      };
    }

    const lowerQuery = query.toLowerCase();
    const scoredCandidates = [];

    for (const idx of candidateIndices) {
      const g = this.guides[idx];
      let rrfScore = 0;

      if (bm25Ranks.has(idx)) {
        const bRank = bm25Ranks.get(idx);
        rrfScore += 1.0 / (RRF_K + bRank);
        if (bRank === 1) rrfScore += 0.02;
      }
      if (denseRanks.has(idx)) {
        const dRank = denseRanks.get(idx);
        rrfScore += DENSE_WEIGHT / (RRF_K + dRank);
        if (dRank === 1) rrfScore += 0.015;
      }

      // Exact title substring boost
      const cleanTitle = (g.title || '').toLowerCase();
      if (cleanTitle && lowerQuery.includes(cleanTitle.replace(/^\d+\.\s*/, ''))) {
        rrfScore += 0.05;
      }

      scoredCandidates.push({
        index: idx,
        guide: g,
        score: rrfScore,
        bm25Rank: bm25Ranks.get(idx) || null,
        denseRank: denseRanks.get(idx) || null,
      });
    }

    scoredCandidates.sort((a, b) => b.score - a.score);

    // Apply relevance floor
    if (scoredCandidates.length === 0 || scoredCandidates[0].score < relevanceFloor) {
      return {
        ok: false,
        hits: [],
        reason: `no high-confidence matching guides for "${String(query).slice(0, 100)}"`,
      };
    }

    const topHits = scoredCandidates.slice(0, maxGuides).map((c) => ({
      id: c.guide.id,
      title: c.guide.title,
      category: c.guide.category,
      difficulty: c.guide.difficulty,
      pattern: c.guide.pattern,
      sections: c.guide.sections || [],
      headings: c.guide.headings || [],
      score: c.score,
    }));

    return {
      ok: true,
      hits: topHits,
      reason: null,
    };
  }
}
