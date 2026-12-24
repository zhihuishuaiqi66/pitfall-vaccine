#!/usr/bin/env node
// Multi-vendor validation: ask the same host-model prompt over the same frozen
// snapshots, parse the JSON answer, and score against the deterministic vaccine test.
//
// Default endpoint is the local OpenAI-compatible bridge at 127.0.0.1:8790.
// Nothing about keys is written: the bridge ignores the bearer value.
//
//   node scripts/model-eval.mjs
//   node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
//
// Results are written to evidence/model-runs/<model>.json and the command exits
// non-zero when any model misses any of the four expectations.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { REPO_ROOT } from '../lib/snapshot.mjs';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const ENDPOINT = arg('endpoint', process.env.PITFALL_EVAL_ENDPOINT || 'http://127.0.0.1:8790/v1/chat/completions');
const API_KEY = process.env.PITFALL_EVAL_API_KEY || 'local-bridge';
const MODELS = arg('models', 'deepseek-v4.1-flash,kimi-k3').split(',').map((s) => s.trim()).filter(Boolean);
const OUTDIR = path.join(REPO_ROOT, 'evidence/model-runs');
const PROMPT = fs.readFileSync(path.join(REPO_ROOT, 'prompts/review-v1.md'), 'utf8');
const PROMPT_SHA = crypto.createHash('sha256').update(PROMPT).digest('hex');

const CASES = [
  { id: '01', name: '3V3-open', file: 'cases/01-3v3-open/bad.snapshot.json', expect: { overall: 'FAIL', hits: ['V001'] } },
  { id: '02', name: 'BOOT0-floating', file: 'cases/02-boot0-floating/bad.snapshot.json', expect: { overall: 'FAIL', hits: ['V002'] } },
  { id: '03', name: 'no-pour', file: 'cases/03-no-pour/bad.snapshot.json', expect: { overall: 'FAIL', hits: ['V003'] } },
  { id: '00', name: 'healthy-control', file: 'cases/00-healthy.snapshot.json', expect: { overall: 'PASS', hits: [] } },
];

function summaryOf(snapshot) {
  return {
    project: snapshot.project?.name,
    stats: snapshot.stats,
    nets: snapshot.nets,
    unconnectedPins: snapshot.unconnectedPins,
    pcb: { pours: snapshot.pcb?.pours, tracks: snapshot.pcb?.tracks, vias: snapshot.pcb?.vias, pads: snapshot.pcb?.pads },
    drc: snapshot.drc,
  };
}

function parseAnswer(text) {
  let t = String(text || '').trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no JSON object in answer');
  const o = JSON.parse(t.slice(a, b + 1));
  if (!['PASS', 'FAIL'].includes(o.overall)) throw new Error('bad overall');
  if (!Array.isArray(o.hits)) throw new Error('bad hits');
  return { overall: o.overall, hits: [...new Set(o.hits.map((x) => String(x).toUpperCase()))].sort(), reason: String(o.reason ?? '') };
}

async function ask(model, snapshot) {
  const messages = [
    { role: 'system', content: PROMPT },
    { role: 'user', content: JSON.stringify(summaryOf(snapshot)) },
  ];
  const started = Date.now();
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({ model, messages, temperature: 0, max_tokens: 2500 }),
    signal: AbortSignal.timeout(240000),
  });
  const rawText = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 400)}`);
  const raw = JSON.parse(rawText);
  const content = raw.choices?.[0]?.message?.content ?? '';
  return {
    elapsedMs: Date.now() - started,
    httpStatus: res.status,
    responseModel: raw.model || model,
    responseId: raw.id || null,
    finishReason: raw.choices?.[0]?.finish_reason ?? null,
    usage: raw.usage ?? null,
    content,
    reasoningChars: raw.choices?.[0]?.message?.reasoning_content?.length ?? null,
  };
}

const runs = [];
for (const model of MODELS) {
  const modelRun = {
    model,
    endpoint: ENDPOINT,
    promptFile: 'prompts/review-v1.md',
    promptSha256: PROMPT_SHA,
    temperature: 0,
    maxTokens: 2500,
    startedAt: new Date().toISOString(),
    cases: [],
  };
  for (const c of CASES) {
    const snapshot = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, c.file), 'utf8'));
    const r = await ask(model, snapshot);
    let parsed = null;
    let parseError = null;
    try { parsed = parseAnswer(r.content); } catch (e) { parseError = e.message; }
    const ok = parsed && parsed.overall === c.expect.overall && JSON.stringify(parsed.hits) === JSON.stringify(c.expect.hits);
    modelRun.cases.push({ caseId: c.id, name: c.name, expected: c.expect, parsed, parseError, ok, response: r });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${model} · ${c.id} ${c.name} → ${parsed ? `${parsed.overall} ${parsed.hits.join(',') || '-'}` : `parse error: ${parseError}`} (${r.elapsedMs}ms)`);
  }
  modelRun.passed = modelRun.cases.filter((x) => x.ok).length;
  modelRun.total = modelRun.cases.length;
  modelRun.allPassed = modelRun.passed === modelRun.total;
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.writeFileSync(path.join(OUTDIR, `${model}.json`), JSON.stringify(modelRun, null, 2) + '\n', 'utf8');
  runs.push(modelRun);
}

fs.writeFileSync(path.join(OUTDIR, 'summary.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  promptSha256: PROMPT_SHA,
  models: runs.map((r) => ({ model: r.model, passed: r.passed, total: r.total, allPassed: r.allPassed })),
}, null, 2) + '\n', 'utf8');
process.exitCode = runs.every((r) => r.allPassed) ? 0 : 1;
