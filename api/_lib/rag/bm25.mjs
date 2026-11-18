/**
 * bm25.mjs — Multi-Field Okapi BM25 Index with Field-Aware Weighting
 *
 * Implements weighted BM25 scoring across Title, Headings, Category/Pattern, and Section Bodies.
 */

import { tokenize } from './tokenizer.mjs';

const K1 = 1.2;
const B = 0.75;

export const FIELD_WEIGHTS = {
  title: 4.0,
  headings: 2.5,
  category: 2.0,
  pattern: 2.0,
  sections: 1.0,
};

export class BM25Index {
  constructor() {
    this.docs = [];
    this.docLengths = [];
    this.avgDocLength = 0;
    this.docFreqs = new Map(); // term -> count of docs containing term
    this.termFreqs = [];       // docIndex -> Map(term -> weighted frequency)
    this.totalDocs = 0;
  }

  /**
   * Build the BM25 index from an array of guide objects
   */
  build(guides) {
    this.docs = guides;
    this.totalDocs = guides.length;
    this.docLengths = new Array(this.totalDocs);
    this.termFreqs = new Array(this.totalDocs);
    this.docFreqs = new Map();

    let totalLength = 0;

    for (let i = 0; i < guides.length; i++) {
      const g = guides[i];
      const tfMap = new Map();
      let docLen = 0;

      // 1. Title tokens (weight: 4.0)
      const titleTokens = tokenize(g.title || '', { expand: false });
      for (const t of titleTokens) {
        tfMap.set(t, (tfMap.get(t) || 0) + FIELD_WEIGHTS.title);
        docLen += FIELD_WEIGHTS.title;
      }

      // 2. Headings tokens (weight: 2.5)
      const headingsTokens = tokenize((g.headings || []).join(' '), { expand: false });
      for (const t of headingsTokens) {
        tfMap.set(t, (tfMap.get(t) || 0) + FIELD_WEIGHTS.headings);
        docLen += FIELD_WEIGHTS.headings;
      }

      // 3. Category & Pattern tokens (weight: 2.0)
      const catTokens = tokenize(`${g.category || ''} ${g.pattern || ''}`, { expand: false });
      for (const t of catTokens) {
        tfMap.set(t, (tfMap.get(t) || 0) + FIELD_WEIGHTS.category);
        docLen += FIELD_WEIGHTS.category;
      }

      // 4. Section bodies tokens (weight: 1.0)
      const secTokens = tokenize((g.sections || []).join(' '), { expand: false });
      for (const t of secTokens) {
        tfMap.set(t, (tfMap.get(t) || 0) + FIELD_WEIGHTS.sections);
        docLen += FIELD_WEIGHTS.sections;
      }

      this.docLengths[i] = docLen;
      this.termFreqs[i] = tfMap;
      totalLength += docLen;

      // Update document frequencies
      for (const t of tfMap.keys()) {
        this.docFreqs.set(t, (this.docFreqs.get(t) || 0) + 1);
      }
    }

    this.avgDocLength = this.totalDocs > 0 ? totalLength / this.totalDocs : 1;
  }

  /**
   * Compute IDF for a term
   */
  idf(term) {
    const df = this.docFreqs.get(term) || 0;
    if (df === 0) return 0;
    return Math.log(1 + (this.totalDocs - df + 0.5) / (df + 0.5));
  }

  /**
   * Score all documents against a query string
   * Returns array of { index, guide, score } sorted descending
   */
  search(query, { maxResults = 10 } = {}) {
    const queryTokens = tokenize(query, { expand: true });
    if (queryTokens.length === 0 || this.totalDocs === 0) return [];

    const scores = new Array(this.totalDocs).fill(0);
    const queryTf = new Map();
    for (const t of queryTokens) {
      queryTf.set(t, (queryTf.get(t) || 0) + 1);
    }

    for (const [t, qf] of queryTf.entries()) {
      const idfScore = this.idf(t);
      if (idfScore <= 0) continue;

      for (let i = 0; i < this.totalDocs; i++) {
        const tf = this.termFreqs[i].get(t) || 0;
        if (tf === 0) continue;

        const docLen = this.docLengths[i];
        const numerator = tf * (K1 + 1);
        const denominator = tf + K1 * (1 - B + B * (docLen / this.avgDocLength));
        scores[i] += idfScore * (numerator / denominator);
      }
    }

    const results = [];
    for (let i = 0; i < this.totalDocs; i++) {
      if (scores[i] > 0) {
        results.push({
          index: i,
          guide: this.docs[i],
          score: scores[i],
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, maxResults);
  }
}
