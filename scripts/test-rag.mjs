#!/usr/bin/env node
/**
 * test-rag.mjs — Test Suite for Domain Tokenizer, BM25, Aligned Embeddings, and Hybrid RRF (Suite A)
 */

import { tokenize, queryTerms, stem, PROTECTED_SHORT_TOKENS } from '../api/_lib/rag/tokenizer.mjs';
import { BM25Index } from '../api/_lib/rag/bm25.mjs';
import { embed, cosineSimilarity, DIMENSIONS } from '../api/_lib/rag/embeddings.mjs';
import { HybridRetriever } from '../api/_lib/rag/hybrid-retrieval.mjs';
import { searchGuides, loadGuideIndex, resetGuideIndexCache } from '../api/_lib/chat-guides.mjs';
import { truncateRelevant } from '../api/_lib/chat-tokens.mjs';

let passed = 0;
let failed = 0;

function check(condition, message, detail = '') {
  if (condition) {
    passed++;
    console.log(`✅ [PASS] ${message}`);
  } else {
    failed++;
    console.error(`❌ [FAIL] ${message} ${detail ? `(${detail})` : ''}`);
  }
}

function section(name) {
  console.log(`\n--- ${name} ---`);
}

async function run() {
  section('RAG-01: Domain Tokenizer & Short Token Protections');
  const tokens = tokenize('DP vs BFS time O(1) and O(n log n) in V8 L3');
  check(tokens.includes('dp'), 'preserves short token "dp"');
  check(tokens.includes('bfs'), 'preserves short token "bfs"');
  check(tokens.includes('o_1'), 'canonicalizes Big-O "O(1)" to "o_1"');
  check(tokens.includes('o_n_log_n'), 'canonicalizes Big-O "O(n log n)" to "o_n_log_n"');
  check(tokens.includes('v8'), 'preserves short token "v8"');
  check(tokens.includes('l3') || tokens.includes('level_3'), 'preserves level notation "l3" / "level_3"');

  section('RAG-02: Deep Section-Body Retrieval');
  const cantorRes = await searchGuides('Cantor coordinate hash function for 2D matrix coordinate keys in Set');
  check(cantorRes.ok === true, 'retrieves guide for Cantor coordinate hash');
  check(
    cantorRes.hits[0]?.id === '00-foundations_01-js-interview-runtime-quirks',
    'places Foundations Primer at Rank #1 for Cantor hash query',
    cantorRes.hits[0]?.id
  );

  const smiRes = await searchGuides('V8 hidden classes PACKED_SMI_ELEMENTS transition to HOLEY_DOUBLE');
  check(smiRes.ok === true, 'retrieves guide for PACKED_SMI_ELEMENTS');
  check(
    smiRes.hits[0]?.id === '00-foundations_01-js-interview-runtime-quirks',
    'places Foundations Primer at Rank #1 for PACKED_SMI query',
    smiRes.hits[0]?.id
  );

  section('RAG-03: Zero-Keyword Semantic Concept Match');
  const lcaRes = await searchGuides('Finding nodes shared by two family branches in tree hierarchy');
  check(lcaRes.ok === true, 'retrieves candidates for conceptual LCA query');
  const lcaHitIds = lcaRes.hits.map((h) => h.id);
  check(
    lcaHitIds.includes('09-binary-tree-general_10-lowest-common-ancestor'),
    'retrieves Lowest Common Ancestor in top hits for family branches query',
    JSON.stringify(lcaHitIds)
  );

  const minStackRes = await searchGuides('Stack of plates tracking absolute minimum item in constant time');
  check(minStackRes.ok === true, 'retrieves candidates for Min Stack conceptual query');
  const minStackHitIds = minStackRes.hits.map((h) => h.id);
  check(
    minStackHitIds.includes('07-stack_03-min-stack'),
    'retrieves Min Stack in top hits for stack of plates query',
    JSON.stringify(minStackHitIds)
  );

  section('RAG-04: Dense Vector Embeddings & Unit Sphere Invariants');
  const v1 = embed('Two Sum hash map complement');
  const v2 = embed('Two Sum hash map complement');
  const v3 = embed('Disjoint Set Union rank path compression');
  check(v1.length === DIMENSIONS, `vector dimension is ${DIMENSIONS}`);
  check(Math.abs(cosineSimilarity(v1, v2) - 1.0) < 1e-4, 'identical query embedding has cosine similarity 1.0');
  check(cosineSimilarity(v1, v3) < 0.6, 'distinct concept queries have low similarity');

  section('RAG-05: Out-of-Domain Relevance Floor');
  const oodRes = await searchGuides('Quantum chromodynamics lattice gauge theory Wilson loops SU(3)');
  check(oodRes.ok === false, 'rejects out-of-domain quantum physics query');
  check(/no matching guides/i.test(oodRes.reason || ''), 'out-of-domain rejection provides clean reason');

  const recipeRes = await searchGuides('Write a recipe for chocolate chip cookies with sea salt');
  check(recipeRes.ok === false, 'rejects cookie recipe query');

  section('RAG-07: Level 3 Section Preservation in truncateRelevant');
  const guideIndex = await loadGuideIndex();
  const mergeGuide = guideIndex.guides.find((g) => g.id.includes('merge-sorted-array'));
  if (mergeGuide) {
    const body = mergeGuide.sections.join('\n\n');
    const excerpt = await truncateRelevant(body, 2000, 'Walk me through Level 3 of Merge Sorted Array with a viz-array');
    check(
      /Level 3/i.test(excerpt),
      'retains Level 3 section in Merge Sorted Array under tight context budget',
    );
  }

  section('RAG-08: Primer & Problem Difficulty Parity');
  const primerQuery = await searchGuides('JavaScript Runtime Quirks Memory Mastery for MAANG Interviews');
  check(
    primerQuery.hits[0]?.id === '00-foundations_01-js-interview-runtime-quirks',
    'Foundations Primer ranks #1 on exact topic search without difficulty penalty',
    primerQuery.hits[0]?.id
  );

  console.log('\n========================================');
  console.log(`Assertions: ${passed + failed} | Passed: ${passed} | Failures: ${failed}`);
  console.log('========================================');

  if (failed > 0) process.exit(1);
}

run();
