#!/usr/bin/env node
// 踩坑疫苗 self-tests: parser facts, snapshot reproducibility, case protocol, CLI exit codes.
// Run with: node tests/run-tests.mjs   (or npm test)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { captureSnapshot, snapshotHash, REPO_ROOT } from '../lib/snapshot.mjs';
import { checkSnapshot } from '../lib/guards.mjs';
import { runCases } from '../lib/cases.mjs';

const NODE = process.execPath;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

const read = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));

test('重新 capture 的真实 Rev2 与 cases/03 bad 完全一致', () => {
  const fresh = captureSnapshot(
    path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project'),
    { designFile: path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/design.json') },
  );
  const saved = read('cases/03-no-pour/bad.snapshot.json');
  assert.deepEqual(fresh, saved);
  assert.equal(snapshotHash(fresh), snapshotHash(saved));
});

test('Rev2 关键事实：22 器件 / 13 网络 / 445 走线 / 17 过孔', () => {
  const s = read('cases/03-no-pour/bad.snapshot.json');
  assert.equal(s.stats.components, 22);
  assert.equal(s.stats.nets, 13);
  assert.equal(s.stats.pins, 136);
  assert.equal(s.stats.pads, 96);
  assert.equal(s.stats.tracks, 445);
  assert.equal(s.stats.vias, 17);
  assert.equal(s.stats.drcErrors, 0);
  assert.equal(s.stats.drcWarnings, 2);
  assert.equal(s.nets['3V3'].length, 16);
  assert.ok(s.nets['3V3'].includes('U1.44') === false);
  assert.ok(s.nets.BOOT0.includes('U1.44'));
  assert.ok(s.nets.BOOT0.includes('R2.1'));
  assert.ok(s.nets.GND.includes('R2.2'));
  assert.ok(s.drc.findings.some((f) => f.code === 'D006'));
  assert.ok(!s.drc.findings.some((f) => f.code === 'D004'));
});

test('三个病例：坏 FAIL → 修复 PASS，且只命中目标疫苗', async () => {
  const results = await runCases();
  assert.equal(results.length, 3);
  for (const r of results) {
    assert.equal(r.ok, true, `${r.id} problems: ${r.problems.join('; ')}`);
    assert.deepEqual(r.bad.failedIds, [r.vaccine]);
    assert.equal(r.fixed.overall, 'PASS');
  }
});

test('V001 不会把其他网络名字的 D004 当成 3V3', async () => {
  const s = structuredClone(read('cases/00-healthy.snapshot.json'));
  s.drc.findings.push({ code: 'D004', level: 'error', msg: 'net "GND" is not fully routed (2 pads in 2 disconnected groups)', net: 'GND', pads: 2 });
  const r = await checkSnapshot(s, { guard: 'V001' });
  assert.equal(r.overall, 'PASS');
});

test('V002 在 BOOT0 没有下拉电阻时 FAIL', async () => {
  const s = structuredClone(read('cases/00-healthy.snapshot.json'));
  // Move the resistor's ground end away while keeping U1.44 on BOOT0.
  s.nets.GND = s.nets.GND.filter((p) => p !== 'R2.2');
  const r = await checkSnapshot(s, { guard: 'V002' });
  assert.equal(r.overall, 'FAIL');
  assert.match(r.results[0].summary, /R2/);
});

test('CLI：坏快照退出码 1，健康快照退出码 0，test 退出码 0', () => {
  const bin = path.join(REPO_ROOT, 'bin/vaccine.mjs');
  const bad = spawnSync(NODE, [bin, 'check', 'cases/01-3v3-open/bad.snapshot.json', '--json'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 1);
  const report = JSON.parse(bad.stdout);
  assert.equal(report.overall, 'FAIL');
  assert.ok(report.results.some((r) => r.id === 'V001' && r.status === 'FAIL'));

  const good = spawnSync(NODE, [bin, 'check', 'cases/00-healthy.snapshot.json'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(good.status, 0);
  assert.match(good.stdout, /接种结果：PASS/);

  const all = spawnSync(NODE, [bin, 'test'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(all.status, 0);
  assert.match(all.stdout, /3\/3 个病例通过/);
});

let failed = 0;
for (const t of tests) {
  try {
    await t.fn();
    console.log(`PASS  ${t.name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  ${t.name}\n      ${err.stack || err.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} tests passed`);
process.exitCode = failed ? 1 : 0;
