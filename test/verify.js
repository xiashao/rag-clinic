#!/usr/bin/env node
/**
 * Automated Regression & Calibration Test Suite for RAG Clinic
 * Verifies all 5 cases (badParams -> FAIL, REFERENCE_FIXES -> PASS),
 * Agentic multi-hop Retrieve #2 trigger, Case 05 Refusal semantics,
 * borderless Markdown tables, export overlap=0, and Safari-safe workshop synthesis.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const appDir = path.resolve(__dirname, '..');
global.window = {};
eval(fs.readFileSync(path.join(appDir, 'js/engine.js'), 'utf8'));
eval(fs.readFileSync(path.join(appDir, 'js/cases.js'), 'utf8'));

const Engine = global.window.RAGClinicEngine;
const Data = global.window.RAGClinicCases;

const REFERENCE_FIXES = {
  'case-01': { strategy: 'markdown', chunkSize: 320, overlap: 40, hybridAlpha: 0.45, useRerank: true, topK: 3, minScore: 0.15, useQueryRewrite: false, useAgentic: false, refusalGate: false },
  'case-02': { strategy: 'markdown', chunkSize: 280, overlap: 30, hybridAlpha: 0.60, useRerank: true, topK: 2, minScore: 0.15, useQueryRewrite: false, useAgentic: false, refusalGate: false },
  'case-03': { strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45, useRerank: true, topK: 2, minScore: 0.20, useQueryRewrite: false, useAgentic: false, refusalGate: false },
  'case-04': { strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45, useRerank: true, topK: 2, minScore: 0.15, useQueryRewrite: true, useAgentic: true, refusalGate: false },
  'case-05': { strategy: 'markdown', chunkSize: 280, overlap: 20, hybridAlpha: 0.45, useRerank: true, topK: 3, minScore: 0.55, useQueryRewrite: false, useAgentic: false, refusalGate: true }
};

let passedChecks = 0;

// 1. All 5 cases: badParams must FAIL, REFERENCE_FIXES must PASS
for (const c of Data.CASES) {
  const ctx = {
    conversationContext: c.conversationContext,
    rewriteHint: c.rewriteHint,
    agentSubQueries: c.agentSubQueries
  };
  const badRes = Engine.runPipeline(c.docs, c.userQuery, { ...c.badParams, ...ctx });
  const badEval = Engine.evaluateCase(c, badRes, c.badParams);
  assert.strictEqual(badEval.passed, false, `${c.id} badParams should FAIL`);
  assert.strictEqual(badEval.hallucination, true, `${c.id} badParams should flag hallucination`);

  const fixOpts = { ...REFERENCE_FIXES[c.id], ...ctx };
  const fixRes = Engine.runPipeline(c.docs, c.userQuery, fixOpts);
  const fixEval = Engine.evaluateCase(c, fixRes, fixOpts);
  assert.strictEqual(fixEval.passed, true, `${c.id} REFERENCE_FIXES should PASS`);
  assert.strictEqual(fixEval.hallucination, false, `${c.id} REFERENCE_FIXES should have zero hallucination`);

  if (c.id === 'case-04') {
    const stages = fixRes.trace.map(t => t.stage);
    assert.ok(stages.includes('Query Rewrite'), 'case-04 should include Query Rewrite');
    assert.ok(stages.includes('Evidence Grade'), 'case-04 should include Evidence Grade');
    assert.ok(stages.includes('Retrieve #2'), 'case-04 should trigger Retrieve #2');
  }
  if (c.id === 'case-05') {
    assert.strictEqual(fixEval.isRefusalCase, true, 'case-05 must mark refusal case');
    assert.strictEqual(fixEval.recall, null, 'case-05 refusal must not report numeric recall');
    assert.ok(fixEval.recallDisplay.includes('N/A'), 'case-05 recallDisplay must show N/A');
  }
  passedChecks++;
}

// 2. Borderless Markdown pipe table integrity
const tblChunks = Engine.chunkCorpus(
  [{ id: 't', title: 't', text: '## 表格\n城市 | 限额\n--- | ---\n北京 | 120\n上海 | 120' }],
  { strategy: 'markdown', chunkSize: 200, overlap: 0 }
);
assert.notStrictEqual(tblChunks[0].health.level, 'error', 'Borderless pipe table must not fail audit');
passedChecks++;

// 3. Export overlap=0 preserves explicit 0
const code0 = Engine.generateExportCode(
  { strategy: 'fixed', chunkSize: 120, overlap: 0, hybridAlpha: 0, topK: 2, minScore: 0 },
  'langchain'
);
assert.ok(code0.includes('chunk_overlap=0'), 'Exported LangChain code must preserve chunk_overlap=0');
passedChecks++;

// 4. Workshop extractive synthesis works across all 3 templates (Safari-safe, no lookbehind)
for (const tpl of Data.WORKSHOP_TEMPLATES) {
  const wsRes = Engine.runPipeline(
    [{ id: 'w', title: tpl.name, text: tpl.text }],
    tpl.sampleQuery,
    { strategy: 'markdown', chunkSize: 280, overlap: 40, hybridAlpha: 0.5, useRerank: true, topK: 3, minScore: 0.25, refusalGate: true }
  );
  const wsAns = Engine.synthesizeWorkshopAnswer(wsRes, tpl.sampleQuery);
  assert.ok(wsAns.sentences.length > 0, `Workshop template ${tpl.id} must produce sentences`);
  passedChecks++;
}

console.log(`ALL ${passedChecks} REGRESSION ASSERTIONS PASSED.`);
