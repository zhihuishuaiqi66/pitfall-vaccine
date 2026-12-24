#!/usr/bin/env node
// Multi-vendor validation: ask the same frozen prompt over the same snapshots,
// validate the answer schema, then score it against the DETERMINISTIC engine
// (checkSnapshot), never against a hand-written guess.
//
//   node scripts/model-eval.mjs --models deepseek-v4.1-flash,kimi-k3
//   node scripts/model-eval.mjs --endpoint http://127.0.0.1:<port>/... --outdir <tmpdir>
//
// Default endpoint is the local OpenAI-compatible bridge at 127.0.0.1:8790.
// No key is written to disk; the bridge ignores the bearer value.
//
// Output: <outdir>/<model>.json + <outdir>/summary.json. Before overwriting an
// old record whose prompt/snapshot hashes differ, it is moved to
// <outdir>/archive/<old timestamp>/. summary.json is merged by model name.
// Exit: 0 all cases pass every model; 1 any model miss/parse error; 2 definition error.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, snapshotHash, contentHash } from '../lib/snapshot.mjs';
import { checkSnapshot, loadGuards } from '../lib/guards.mjs';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const ENDPOINT = arg('endpoint', process.env.PITFALL_EVAL_ENDPOINT || 'http://127.0.0.1:8790/v1/chat/completions');
const API_KEY = process.env.PITFALL_EVAL_API_KEY || 'local-bridge';
const MODELS = arg('models', 'deepseek-v4.1-flash,kimi-k3').split(',').map((s) => s.trim()).filter(Boolean);
const OUTDIR = path.resolve(arg('outdir', path.join(REPO_ROOT, 'evidence/model-runs')));
const PROMPT_FILE = path.join(REPO_ROOT, 'prompts/review-v1.md');
const PROMPT = fs.readFileSync(PROMPT_FILE, 'utf8');
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const PROMPT_SHA = sha(PROMPT);

// Declared expectations are checked against the deterministic engine BEFORE
// any model is called. A disagreement is a regression in guards/tests, so it
// must fail loudly (exit 2) instead of being silently scored.
const CASES = [
  { id: '01', name: '3V3-open', file: 'cases/01-3v3-open/bad.snapshot.json', expect: { overall: 'FAIL', failedIds: ['V001', 'V003'] } },
  { id: '02', name: 'BOOT0-floating', file: 'cases/02-boot0-floating/bad.snapshot.json', expect: { overall: 'FAIL', failedIds: ['V002', 'V003'] } },
  { id: '03', name: 'no-pour', file: 'cases/03-no-pour/bad.snapshot.json', expect: { overall: 'FAIL', failedIds: ['V003'] } },
  { id: '00', name: 'healthy-control', file: 'cases/00-healthy.snapshot.json', expect: { overall: 'PASS', failedIds: [] } },
];

function summaryOf(snapshot) {
  return {
    project: snapshot.project?.name,
    fixture: snapshot.fixture,
    stats: snapshot.stats,
    nets: snapshot.nets,
    noConnectPins: snapshot.noConnectPins,
    unconnectedPins: snapshot.unconnectedPins,
    pcb: {
      pours: snapshot.pcb?.pours,
      tracks: snapshot.pcb?.tracks,
      vias: snapshot.pcb?.vias,
      pads: snapshot.pcb?.pads,
      pourDetails: snapshot.pcb?.pourDetails,
      nets: snapshot.pcb?.nets,
    },
    drc: snapshot.drc,
  };
}

// Strict schema: returns a normalized answer or throws (which the caller
// records as parseError). No silent de-duping, uppercase coercion or defaults.
export function parseAnswer(text, validIds) {
  let t = String(text ?? '').trim();
  if (t.startsWith('```')) t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no JSON object in answer');
  let o;
  try { o = JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new Error(`invalid JSON: ${e.message}`); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('answer must be a JSON object');
  if (!['PASS', 'FAIL'].includes(o.overall)) throw new Error("'overall' must be PASS or FAIL");
  if (!Array.isArray(o.hits)) throw new Error("'hits' must be an array");
  for (const h of o.hits) {
    if (typeof h !== 'string' || !validIds.includes(h)) throw new Error(`unknown hit: ${JSON.stringify(h)}`);
  }
  if (new Set(o.hits).size !== o.hits.length) throw new Error("'hits' must not contain duplicates");
  const sorted = [...o.hits].sort();
  if (JSON.stringify(o.hits) !== JSON.stringify(sorted)) throw new Error("'hits' must be sorted V001..V003");
  if ((o.hits.length > 0) !== (o.overall === 'FAIL')) throw new Error("'overall' is inconsistent with 'hits'");
  if (typeof o.reason !== 'string') throw new Error("'reason' must be a string");
  const reason = o.reason.trim();
  if (!reason) throw new Error("'reason' must be non-empty");
  if (reason.length > 120) throw new Error(`'reason' is ${reason.length} JS chars, must be <= 120`);
  return { overall: o.overall, hits: o.hits, reason };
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
    responseModel: raw.model ?? null,
    responseId: raw.id ?? null,
    finishReason: raw.choices?.[0]?.finish_reason ?? null,
    usage: raw.usage ?? null,
    content,
    reasoningChars: raw.choices?.[0]?.message?.reasoning_content?.length ?? null,
  };
}

function gitOutput(args) {
  try {
    return execFileSync('git', ['-C', REPO_ROOT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function oldTimestamp(record, file) {
  let t = record?.startedAt || record?.generatedAt;
  if (!t) {
    try { t = fs.statSync(file).mtime.toISOString(); } catch { t = new Date().toISOString(); }
  }
  return String(t).replace(/[^0-9A-Za-z]+/g, '-').replace(/-+$/g, '');
}

// Move a stale record to archive/<old timestamp>/ before the new run overwrites
// it. "Stale" means the prompt or the set of snapshot hashes changed, or the old
// record predates these fields.
function archiveIfStale(filename, currentSnapshotHashes) {
  const file = path.join(OUTDIR, filename);
  if (!fs.existsSync(file)) return;
  let old = null;
  try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* invalid old file */ }
  const stale = !old || old.promptSha256 !== PROMPT_SHA || !sameJson(old.snapshotHashes, currentSnapshotHashes);
  if (!stale) return;
  const dir = path.join(OUTDIR, 'archive', oldTimestamp(old, file));
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, filename);
  fs.renameSync(file, dest);
  console.log(`archived stale ${filename} -> archive/${path.basename(dir)}/${filename}`);
}

async function main() {
  const guards = await loadGuards();
  const validIds = guards.map((g) => g.id).sort();
  const prepared = [];
  for (const c of CASES) {
    const snapshot = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, c.file), 'utf8'));
    const report = await checkSnapshot(snapshot, { guards });
    const engine = { overall: report.overall, failedIds: [...report.failIds].sort() };
    if (engine.overall !== c.expect.overall || !sameJson(engine.failedIds, [...c.expect.failedIds].sort())) {
      throw new Error(`declared expectation disagrees with deterministic engine for case ${c.id}: declared ${JSON.stringify(c.expect)} vs engine ${JSON.stringify(engine)}`);
    }
    if (engine.overall === 'ERROR') throw new Error(`deterministic engine returned ERROR for case ${c.id}: ${report.errorIds.join(', ')}`);
    prepared.push({
      ...c, snapshot, engine,
      snapshotSha256: snapshotHash(snapshot),
      snapshotContentHash: contentHash(snapshot),
      snapshotFileSha256: sha(fs.readFileSync(path.join(REPO_ROOT, c.file))),
    });
  }
  const snapshotHashes = Object.fromEntries(prepared.map((p) => [p.id, p.snapshotSha256]));
  const guardHashes = Object.fromEntries(
    fs.readdirSync(path.join(REPO_ROOT, 'guards')).filter((f) => f.endsWith('.mjs')).sort()
      .map((f) => [f, sha(fs.readFileSync(path.join(REPO_ROOT, 'guards', f)))]),
  );
  const gitCommit = gitOutput(['rev-parse', 'HEAD']);
  const porcelain = gitOutput(['status', '--porcelain']);
  const gitDirty = porcelain === null ? null : porcelain.length > 0;

  fs.mkdirSync(OUTDIR, { recursive: true });
  archiveIfStale('summary.json', snapshotHashes);
  for (const model of MODELS) archiveIfStale(`${model}.json`, snapshotHashes);

  const runs = [];
  for (const model of MODELS) {
    const modelRun = {
      model,
      endpoint: ENDPOINT,
      promptFile: 'prompts/review-v1.md',
      promptSha256: PROMPT_SHA,
      promptLength: PROMPT.length,
      temperature: 0,
      maxTokens: 2500,
      startedAt: new Date().toISOString(),
      gitCommit,
      gitDirty,
      guardHashes,
      snapshotHashes,
      cases: [],
    };
    for (const c of prepared) {
      const r = await ask(model, c.snapshot);
      const responseModel = r.responseModel;
      const modelMismatch = responseModel !== null && responseModel !== model;
      let parsed = null;
      let parseError = null;
      try { parsed = parseAnswer(r.content, validIds); } catch (e) { parseError = e.message; }
      const aligned = !!parsed && parsed.overall === c.engine.overall && sameJson(parsed.hits, c.engine.failedIds);
      const ok = !!parsed && aligned && !modelMismatch;
      modelRun.cases.push({
        caseId: c.id, name: c.name, file: c.file,
        snapshotSha256: c.snapshotSha256,
        snapshotContentHash: c.snapshotContentHash,
        snapshotFileSha256: c.snapshotFileSha256,
        declaredExpectation: c.expect,
        engine: c.engine,
        parsed, parseError, modelMismatch, ok,
        response: r,
      });
      const detail = parsed ? `${parsed.overall} ${parsed.hits.join(',') || '-'}` : `parse error: ${parseError}`;
      const mismatchNote = modelMismatch ? ` [MODEL MISMATCH: requested ${model}, response ${responseModel}]` : '';
      console.log(`${ok ? 'PASS' : 'FAIL'} ${model} · ${c.id} ${c.name} ${detail}${mismatchNote} (${r.elapsedMs}ms)`);
    }
    modelRun.passed = modelRun.cases.filter((x) => x.ok).length;
    modelRun.total = modelRun.cases.length;
    modelRun.allPassed = modelRun.passed === modelRun.total;
    modelRun.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(OUTDIR, `${model}.json`), `${JSON.stringify(modelRun, null, 2)}\n`, 'utf8');
    runs.push(modelRun);
  }

  // Merge with the existing summary only if it is valid and belongs to this
  // same prompt + snapshot set. Stale summaries were archived above.
  const summaryFile = path.join(OUTDIR, 'summary.json');
  let oldSummary = null;
  if (fs.existsSync(summaryFile)) {
    try {
      const x = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
      if (x && Array.isArray(x.models)) oldSummary = x;
    } catch { /* ignore malformed */ }
  }
  const merged = new Map((oldSummary?.models || []).map((m) => [m.model, m]));
  for (const r of runs) merged.set(r.model, { model: r.model, passed: r.passed, total: r.total, allPassed: r.allPassed });
  fs.writeFileSync(summaryFile, `${JSON.stringify({
    generatedAt: new Date().toISOString(),
    promptSha256: PROMPT_SHA,
    snapshotHashes,
    models: [...merged.values()],
  }, null, 2)}\n`, 'utf8');
  process.exitCode = runs.every((r) => r.allPassed) ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`model-eval: ${err.message}`);
    process.exitCode = 2;
  });
}
