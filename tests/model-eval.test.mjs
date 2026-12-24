#!/usr/bin/env node
// Local-only mock HTTP tests for scripts/model-eval.mjs. No paid API is called.
// All output directories are under os.tmpdir() and removed afterwards.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { REPO_ROOT, snapshotHash } from '../lib/snapshot.mjs';
import { checkSnapshot } from '../lib/guards.mjs';
import { buildBenchmarkCases } from '../scripts/model-eval.mjs';

const evalScript = path.join(REPO_ROOT, 'scripts/model-eval.mjs');
const prompt = fs.readFileSync(path.join(REPO_ROOT, 'prompts/review-v2.md'), 'utf8');
const promptSha = crypto.createHash('sha256').update(Buffer.from(prompt, 'utf8')).digest('hex');
const caseFiles = buildBenchmarkCases().map((c) => [c.id, c.file]);
const cases = [];
for (const [id, file] of caseFiles) {
  const snapshot = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'));
  const report = await checkSnapshot(snapshot);
  cases.push({ id, file, snapshot, engine: { overall: report.overall, hits: report.failIds } });
}
const answer = (c, reason = `mock evidence for case ${c.id}`) =>
  JSON.stringify({ overall: c.engine.overall, hits: c.engine.hits, reason });

async function startMock(responder) {
  const state = { count: 0 };
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const i = state.count++;
      const out = responder(body, i);
      const payload = {
        id: `mock-${i + 1}`,
        choices: [{ index: 0, message: { role: 'assistant', content: out.content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      };
      if (!out.omitModel) payload.model = out.model ?? body.model;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    } catch (err) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(String(err && err.stack || err));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
    state,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function runEval(url, outdir, models = 'mock-model') {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [evalScript, '--endpoint', url, '--models', models, '--outdir', outdir], {
      cwd: REPO_ROOT, windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function readRecord(outdir, model = 'mock-model') {
  return JSON.parse(fs.readFileSync(path.join(outdir, `${model}.json`), 'utf8'));
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pv-model-eval-'));
const rm = (dir) => fs.rmSync(dir, { recursive: true, force: true });
const validResponder = (body, i) => ({ content: answer(cases[i % cases.length]) });

test('mock 正常 JSON：退出 0；与确定性引擎逐项一致；证据绑定 prompt/snapshot/guard/git 元数据', async () => {
  const outdir = tmp();
  const mock = await startMock(validResponder);
  try {
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    assert.equal(mock.state.count, cases.length);
    const rec = readRecord(outdir);
    assert.equal(rec.model, 'mock-model');
    assert.equal(rec.passed, cases.length);
    assert.equal(rec.total, cases.length);
    assert.equal(rec.allPassed, true);
    assert.equal(rec.promptSha256, promptSha);
    assert.equal(rec.guardHashes['V001-3v3-fully-connected.mjs'],
      crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO_ROOT, 'guards/V001-3v3-fully-connected.mjs'))).digest('hex'));
    assert.ok(rec.guardHashes['V004-crystal-load-cap.json'], 'guardHashes must include .json DSL rules');
    assert.ok(/^[0-9a-f]{64}$/.test(rec.engineHashes['lib/rule-dsl.mjs']), 'engineHashes includes DSL interpreter');
    assert.ok(/^[0-9a-f]{64}$/.test(rec.ruleCatalogSha256));
    assert.equal(rec.promptFile, 'prompts/review-v2.md');
    assert.ok(rec.gitCommit === null || /^[0-9a-f]{40}$/.test(rec.gitCommit));
    assert.ok(typeof rec.gitDirty === 'boolean' || rec.gitDirty === null);
    rec.cases.forEach((c, i) => {
      assert.equal(c.snapshotSha256, snapshotHash(cases[i].snapshot));
      assert.deepEqual(c.engine, { overall: rec.cases[i].parsed.overall, failedIds: rec.cases[i].parsed.hits });
      assert.deepEqual(c.engine, { overall: cases[i].engine.overall, failedIds: cases[i].engine.hits });
      assert.deepEqual(c.declaredExpectation, { overall: c.engine.overall, failedIds: c.engine.failedIds });
      assert.equal(c.ok, true);
      assert.equal(c.modelMismatch, false);
      assert.equal(c.response.responseModel, 'mock-model');
      assert.equal(c.parseError, null);
      assert.ok(/^[0-9a-f]{64}$/.test(c.requestBodySha256));
    });
    assert.equal(rec.cases[0].snapshotSha256, rec.snapshotHashes['00']);
  } finally {
    await mock.close();
    rm(outdir);
  }
});

test('mock markdown 围栏 JSON 可解析；reason 长度恰好 120 通过', async () => {
  const outdir = tmp();
  const mock = await startMock((body, i) => ({
    content: '```json\n' + answer(cases[i % cases.length], i === 0 ? 'x'.repeat(120) : `mock evidence ${i}`) + '\n```',
  }));
  try {
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const rec = readRecord(outdir);
    assert.equal(rec.allPassed, true);
    assert.equal(rec.cases[0].parsed.reason.length, 120);
  } finally {
    await mock.close();
    rm(outdir);
  }
});

test('mock 空 reason / 121 字 reason：该例 ok=false，有 parseError，退出 1', async () => {
  for (const [label, mutate] of [
    ['empty', (o) => ({ ...o, reason: '' })],
    ['long121', (o) => ({ ...o, reason: 'x'.repeat(121) })],
  ]) {
    const outdir = tmp();
    const mock = await startMock((body, i) => {
      const good = cases[i % cases.length];
      const o = JSON.parse(answer(good));
      return { content: JSON.stringify(i === 0 ? mutate(o) : o) };
    });
    try {
      const r = await runEval(mock.url, outdir);
      assert.equal(r.code, 1, `${label}: ${r.stderr}${r.stdout}`);
      const rec = readRecord(outdir);
      assert.equal(rec.allPassed, false);
      assert.equal(rec.cases[0].parsed, null);
      assert.ok(rec.cases[0].parseError, label);
      if (label === 'empty') assert.match(rec.cases[0].parseError, /non-empty/);
      else assert.match(rec.cases[0].parseError, /<= 120/);
      assert.equal(rec.passed, cases.length - 1);
    } finally {
      await mock.close();
      rm(outdir);
    }
  }
});

test('mock 错 hits（少报/未知 id）：与引擎不一致或 parseError，退出 1', async () => {
  // Missing V003 on case 01 (engine says V001 + V003).
  let outdir = tmp();
  let mock = await startMock((body, i) => {
    if (i !== 0) return validResponder(body, i);
    const good = cases[0];
    return { content: JSON.stringify({ overall: 'FAIL', hits: ['V001'], reason: 'mock missing a real guard hit' }) };
  });
  try {
    let r = await runEval(mock.url, outdir);
    assert.equal(r.code, 1);
    let rec = readRecord(outdir);
    assert.equal(rec.cases[0].ok, false);
    assert.equal(rec.cases[0].parseError, null);
    assert.deepEqual(rec.cases[0].parsed.hits, ['V001']);
    assert.deepEqual(rec.cases[0].engine.failedIds, goodHits(cases[0]));
    assert.equal(rec.passed, cases.length - 1);
  } finally {
    await mock.close(); rm(outdir);
  }
  // Unknown id -> parseError.
  outdir = tmp();
  mock = await startMock((body, i) => {
    if (i !== 0) return validResponder(body, i);
    return { content: JSON.stringify({ overall: 'FAIL', hits: ['V999'], reason: 'unknown id' }) };
  });
  try {
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 1);
    const rec = readRecord(outdir);
    assert.match(rec.cases[0].parseError, /unknown hit/);
    assert.equal(rec.cases[0].ok, false);
  } finally {
    await mock.close(); rm(outdir);
  }
});

function goodHits(c) { return c.engine.hits; }

test('mock 响应 model 与请求不一致：modelMismatch=true，该次验证无效，退出 1', async () => {
  const outdir = tmp();
  const mock = await startMock((body, i) => ({
    ...validResponder(body, i),
    ...(i === 0 ? { model: 'other-model-v0' } : {}),
  }));
  try {
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 1);
    const rec = readRecord(outdir);
    assert.equal(rec.cases[0].modelMismatch, true);
    assert.equal(rec.cases[0].ok, false);
    assert.equal(rec.cases[0].response.responseModel, 'other-model-v0');
    assert.equal(rec.cases[0].parseError, null);
    assert.equal(rec.cases[0].parseError, null);
    assert.equal(rec.passed, cases.length - 1);
    assert.match(r.stdout, /MODEL MISMATCH/);
  } finally {
    await mock.close(); rm(outdir);
  }
});

test('mock 响应缺少 model 字段：严格判 modelMismatch=true，该次无效，退出 1', async () => {
  const outdir = tmp();
  const mock = await startMock((body, i) => ({
    ...validResponder(body, i),
    ...(i === 0 ? { omitModel: true } : {}),
  }));
  try {
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 1, r.stderr + r.stdout);
    const rec = readRecord(outdir);
    assert.equal(rec.cases[0].modelMismatch, true);
    assert.equal(rec.cases[0].ok, false);
    assert.equal(rec.cases[0].response.responseModel, null);
    assert.equal(rec.passed, cases.length - 1);
  } finally {
    await mock.close(); rm(outdir);
  }
});

test('summary.json 按 model 合并：先后单跑 mock-a 与 mock-b 都保留', async () => {
  const outdir = tmp();
  const mock = await startMock(validResponder);
  try {
    let r = await runEval(mock.url, outdir, 'mock-a');
    assert.equal(r.code, 0, r.stderr + r.stdout);
    let sum = JSON.parse(fs.readFileSync(path.join(outdir, 'summary.json'), 'utf8'));
    assert.deepEqual(sum.models.map((m) => m.model), ['mock-a']);
    r = await runEval(mock.url, outdir, 'mock-b');
    assert.equal(r.code, 0, r.stderr + r.stdout);
    sum = JSON.parse(fs.readFileSync(path.join(outdir, 'summary.json'), 'utf8'));
    assert.deepEqual(sum.models.map((m) => m.model).sort(), ['mock-a', 'mock-b']);
    assert.ok(sum.models.every((m) => m.allPassed && m.passed === cases.length));
  } finally {
    await mock.close(); rm(outdir);
  }
});

test('guardHashes 变化时，即使 prompt/snapshot 哈希未变也归档旧模型记录与 summary', async () => {
  const outdir = tmp();
  const mock = await startMock(validResponder);
  try {
    let r = await runEval(mock.url, outdir);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    // Simulate a record produced under a different guard set with fixed timestamp.
    const recFile = path.join(outdir, 'mock-model.json');
    const rec = JSON.parse(fs.readFileSync(recFile, 'utf8'));
    rec.guardHashes = { 'tampered.mjs': '0'.repeat(64) };
    rec.startedAt = '2026-02-03T04:05:06.000Z';
    fs.writeFileSync(recFile, JSON.stringify(rec), 'utf8');
    const sumFile = path.join(outdir, 'summary.json');
    const sum = JSON.parse(fs.readFileSync(sumFile, 'utf8'));
    sum.guardHashes = { 'tampered.mjs': '0'.repeat(64) };
    sum.generatedAt = '2026-02-03T04:05:07.000Z';
    fs.writeFileSync(sumFile, JSON.stringify(sum), 'utf8');

    r = await runEval(mock.url, outdir);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    assert.ok(fs.existsSync(path.join(outdir, 'archive/2026-02-03T04-05-06-000Z/mock-model.json')));
    assert.ok(fs.existsSync(path.join(outdir, 'archive/2026-02-03T04-05-07-000Z/summary.json')));
    const fresh = readRecord(outdir);
    const recAfter = JSON.parse(fs.readFileSync(recFile, 'utf8'));
    assert.equal(fresh.guardHashes['V001-3v3-fully-connected.mjs'], recAfter.guardHashes['V001-3v3-fully-connected.mjs']);
    const freshSum = JSON.parse(fs.readFileSync(sumFile, 'utf8'));
    assert.deepEqual(freshSum.models.map((m) => m.model), ['mock-model']);
  } finally {
    await mock.close(); rm(outdir);
  }
});

test('旧 prompt/snapshot 记录被移到 archive/<旧时间戳>/ 后再写新记录', async () => {
  const outdir = tmp();
  const mock = await startMock(validResponder);
  try {
    const old = { model: 'mock-model', promptSha256: '0'.repeat(64), startedAt: '2026-01-02T03:04:05.000Z', cases: [] };
    const oldSummary = { generatedAt: '2026-01-02T03:04:06.000Z', promptSha256: '0'.repeat(64), models: [{ model: 'old-model', passed: 4, total: 4, allPassed: true }] };
    fs.writeFileSync(path.join(outdir, 'mock-model.json'), JSON.stringify(old), 'utf8');
    fs.writeFileSync(path.join(outdir, 'summary.json'), JSON.stringify(oldSummary), 'utf8');
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const archive = path.join(outdir, 'archive');
    const stamps = fs.readdirSync(archive);
    assert.ok(stamps.includes('2026-01-02T03-04-05-000Z'), `archive dirs: ${stamps.join(', ')}`);
    assert.ok(fs.existsSync(path.join(archive, '2026-01-02T03-04-05-000Z', 'mock-model.json')));
    assert.ok(fs.existsSync(path.join(archive, '2026-01-02T03-04-06-000Z', 'summary.json')));
    const rec = readRecord(outdir);
    assert.equal(rec.promptSha256, promptSha);
    const sum = JSON.parse(fs.readFileSync(path.join(outdir, 'summary.json'), 'utf8'));
    assert.deepEqual(sum.models.map((m) => m.model), ['mock-model']);
    assert.match(r.stdout, /archived stale/);
  } finally {
    await mock.close(); rm(outdir);
  }
});

test('verifyModelEvidence 离线复核 mock 证据通过，并识破篡改响应/改判 ok', async () => {
  const { verifyModelEvidence } = await import('../lib/verify-evidence.mjs');
  const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-verify-mock-'));
  const mock = await startMock((body, i) => ({ content: answer(cases[i]) }));
  try {
    const r = await runEval(mock.url, outdir);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const ok1 = await verifyModelEvidence({ modelRunsDir: outdir });
    assert.equal(ok1.ok, true, ok1.problems.join('; '));
    assert.equal(ok1.stats.modelRecordsChecked, 1);
    assert.equal(ok1.stats.caseResultsChecked, cases.length);

    // Tamper 1: change stored model raw content to wrong answer but keep ok/parsed.
    const rec = readRecord(outdir);
    rec.cases[1].response.content = JSON.stringify({ overall: 'PASS', hits: [], reason: '伪造通过' });
    fs.writeFileSync(path.join(outdir, 'mock-model.json'), JSON.stringify(rec, null, 2), 'utf8');
    const bad1 = await verifyModelEvidence({ modelRunsDir: outdir });
    assert.equal(bad1.ok, false);
    assert.match(bad1.problems.join('\n'), /parsed|ok=/);

    // Tamper 2: restore content, directly flip ok to fake opposite verdict.
    rec.cases[1].response.content = answer(cases[1]);
    rec.cases[0].ok = !rec.cases[0].ok;
    rec.passed = rec.cases.filter((x) => x.ok).length;
    fs.writeFileSync(path.join(outdir, 'mock-model.json'), JSON.stringify(rec, null, 2), 'utf8');
    const bad2 = await verifyModelEvidence({ modelRunsDir: outdir });
    assert.equal(bad2.ok, false);
    assert.match(bad2.problems.join('\n'), /疑似人工改判|ok=/);
  } finally {
    await mock.close(); rm(outdir);
  }
});

let passed = 0;
let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}`);
    console.error(err.stack || err);
  }
}
console.log(`\n${passed}/${tests.length} model-eval mock tests passed`);
process.exitCode = failed ? 1 : 0;
