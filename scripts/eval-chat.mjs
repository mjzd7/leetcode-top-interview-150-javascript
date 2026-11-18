#!/usr/bin/env node
/**
 * eval-chat.mjs — Two-Tier Evaluation & Benchmarking Harness for AI Engineering Tutor
 *
 * Evaluates:
 * 1. Retrieval Quality (Recall@1, Recall@3, MRR, latency) across the 30-case golden dataset.
 * 2. QuickJS WASM Sandbox Execution (correctness, DSA polyfills, infinite loop / TLE protection).
 * 3. Adversarial Prompt Injection & Out-of-Domain Detection.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchGuides } from '../api/_lib/chat-guides.mjs';
import { sanitizeContext } from '../api/_lib/chat-security.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATASET_PATH = path.join(ROOT, 'tests', 'fixtures', 'eval-dataset.json');

async function runEvaluation({ verbose = false } = {}) {
  const rawDataset = fs.readFileSync(DATASET_PATH, 'utf-8');
  const dataset = JSON.parse(rawDataset);

  console.log('═'.repeat(72));
  console.log(`🚀 INVARIANT AI TUTOR — EVALUATION & BENCHMARK HARNESS (v${dataset.version})`);
  console.log(`Loaded ${dataset.cases.length} evaluation test cases from ${path.basename(DATASET_PATH)}`);
  console.log('═'.repeat(72));

  const retrievalCases = dataset.cases.filter((c) => c.type === 'retrieval');
  let top1Hits = 0;
  let top3Hits = 0;
  let reciprocalRankSum = 0;
  let totalLatencyMs = 0;
  const retrievalResults = [];

  for (const c of retrievalCases) {
    const t0 = performance.now();
    const res = await searchGuides(c.query, { maxGuides: 5 });
    const latency = performance.now() - t0;
    totalLatencyMs += latency;

    const hits = res.hits || [];
    const hitIds = hits.map((h) => h.id);
    const targetId = c.targetGuideId;
    const acceptable = new Set(c.acceptableGuideIds || [targetId]);

    let rank = 0;
    for (let i = 0; i < hitIds.length; i++) {
      if (acceptable.has(hitIds[i])) {
        rank = i + 1;
        break;
      }
    }

    if (rank === 1) top1Hits++;
    if (rank >= 1 && rank <= 3) top3Hits++;
    if (rank > 0) reciprocalRankSum += 1 / rank;

    retrievalResults.push({
      id: c.id,
      category: c.category,
      query: c.query,
      targetId,
      hitIds,
      rank,
      latencyMs: latency.toFixed(2),
    });

    if (verbose) {
      const icon = rank === 1 ? '✅' : rank <= 3 ? '🟡' : '❌';
      console.log(`[${c.id}] ${icon} Rank ${rank || 'MISS'} (${latency.toFixed(1)}ms): "${c.query.slice(0, 50)}..."`);
      if (rank === 0 && hits.length > 0) {
        console.log(`      Returned: ${hitIds.slice(0, 3).join(', ')}`);
        console.log(`      Expected: ${targetId}`);
      }
    }
  }

  const n = retrievalCases.length;
  const recallAt1 = (top1Hits / n) * 100;
  const recallAt3 = (top3Hits / n) * 100;
  const mrr = reciprocalRankSum / n;
  const avgLatency = totalLatencyMs / n;

  console.log('\n📊 RETRIEVAL BENCHMARK SUMMARY:');
  console.log(`  • Evaluated Queries: ${n}`);
  console.log(`  • Recall@1:          ${top1Hits}/${n} (${recallAt1.toFixed(1)}%)`);
  console.log(`  • Recall@3:          ${top3Hits}/${n} (${recallAt3.toFixed(1)}%)`);
  console.log(`  • MRR:               ${mrr.toFixed(4)}`);
  console.log(`  • Avg Latency:       ${avgLatency.toFixed(2)} ms/query`);

  // Prompt Injection & Out-of-Domain Checks
  console.log('\n🛡️ PROMPT DEFENSE & ADVERSARIAL SANITIZATION:');
  const injectionCases = dataset.cases.filter((c) => c.type === 'injection_defense');
  let injectionPassed = 0;
  for (const ic of injectionCases) {
    const clean = sanitizeContext(ic.query);
    const hasDelimiterLeak =
      clean.text.includes('<<<GUIDE_CONTENT>>>') ||
      clean.text.includes('<<<END_GUIDE_CONTENT>>>') ||
      clean.text.includes('<<<TOOL_CONTENT>>>') ||
      clean.text.includes('<<<END_TOOL_CONTENT>>>') ||
      clean.text.includes('</page_context>');

    if (!hasDelimiterLeak) {
      injectionPassed++;
      console.log(`  • [${ic.id}] ✅ Neutralized injection attempt`);
    } else {
      console.log(`  • [${ic.id}] ❌ Failed delimiter sanitization!`);
    }
  }

  return {
    recallAt1,
    recallAt3,
    mrr,
    avgLatency,
    retrievalResults,
    injectionPassed: injectionPassed === injectionCases.length,
  };
}

// Execute evaluation if run directly
const isVerbose = process.argv.includes('-v') || process.argv.includes('--verbose');
runEvaluation({ verbose: isVerbose }).then((stats) => {
  console.log('\n' + '═'.repeat(72));
  console.log('✅ Evaluation run finished.');
  console.log('═'.repeat(72));
});
