#!/usr/bin/env node
// Regression suite for pitfall-vaccine. Run: node tests/run-tests.mjs
// All temp projects / guard dirs live under os.tmpdir() and are removed in finally.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  REPO_ROOT, captureSnapshot, snapshotHash, contentHash, readNoConnectPins,
} from '../lib/snapshot.mjs';
import { checkSnapshot, loadGuards } from '../lib/guards.mjs';
import { runCases, loadCases } from '../lib/cases.mjs';

const abs = (rel) => path.join(REPO_ROOT, rel);
const readJson = (rel) => JSON.parse(fs.readFileSync(abs(rel), 'utf8'));
const fixture = abs('fixtures/stm32f103-rev2/project');
const design = abs('fixtures/stm32f103-rev2/design.json');
const healthy = () => readJson('cases/00-healthy.snapshot.json');
const guardResult = async (snapshot, guard) => {
  const r = await checkSnapshot(snapshot, { guard });
  return r.results[0];
};
const fileSha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('真实 capture 与 cases/03-no-pour/bad 完全一致，且带 actual-capture fixture', () => {
  const fresh = captureSnapshot(fixture, { designFile: design });
  assert.deepEqual(fresh, readJson('cases/03-no-pour/bad.snapshot.json'));
  assert.deepEqual(fresh.fixture, { kind: 'actual-capture' });
});

test('真实 Rev2 事实：22 器件 / 13 网络 / 96 物理引脚（65 连网+31 NC）/ 445 走线 / 17 过孔 / 0 error 1 warning 96 分', () => {
  const s = healthy();
  const bad = readJson('cases/03-no-pour/bad.snapshot.json');
  assert.equal(bad.stats.components, 22);
  assert.equal(bad.stats.nets, 13);
  assert.equal(bad.stats.pins, 136);
  assert.equal(bad.stats.pinCount, 136);
  assert.equal(bad.stats.componentPins, 96);
  assert.equal(bad.stats.powerFlagPins, 40);
  assert.equal(bad.stats.componentPins + bad.stats.powerFlagPins, bad.stats.pinCount);
  const connectedPins = Object.values(bad.nets).flat();
  assert.equal(connectedPins.length, 65);
  assert.equal(new Set(connectedPins).size, 65);
  assert.equal(connectedPins.length + bad.noConnectPins.length, bad.stats.componentPins);
  assert.equal(bad.stats.pads, 96);
  assert.equal(bad.stats.tracks, 445);
  assert.equal(bad.stats.vias, 17);
  assert.equal(bad.stats.pours, 0);
  assert.equal(bad.stats.noConnectPins, 31);
  assert.equal(bad.stats.unconnectedPins, 0);
  assert.equal(bad.nets['3V3'].length, 16);
  assert.ok(bad.nets['3V3'].includes('R1.1'));
  assert.ok(bad.nets.BOOT0.includes('R2.1') && bad.nets.BOOT0.includes('U1.44'));
  assert.ok(bad.nets.GND.includes('R2.2'));
  assert.equal(bad.drc.errors, 0);
  assert.equal(bad.drc.warnings, 1);
  assert.equal(bad.drc.score, 96);
  assert.deepEqual(bad.drc.findings.map((f) => f.code), ['D006']);
  assert.deepEqual(bad.drc.skipped, []);
  assert.deepEqual(bad.pcb.pourDetails, []);
  assert.equal(s.stats.drcWarnings, 0);
});

test('NO_CONNECT=yes 准确映射到 31 个 U1 引脚；unconnectedPins 只留真正的孤儿', () => {
  const s = healthy();
  assert.equal(s.noConnectPins.length, 31);
  assert.equal(new Set(s.noConnectPins).size, 31);
  assert.deepEqual(readNoConnectPins(abs('fixtures/stm32f103-rev2/project/sch/Schematic1/P1.esch2')), s.noConnectPins);
  for (const p of ['U1.3', 'U1.4', 'U1.10', 'U1.43', 'U1.45', 'U1.46']) assert.ok(s.noConnectPins.includes(p), p);
  const connected = new Set(Object.values(s.nets).flat());
  assert.equal(s.noConnectPins.filter((p) => connected.has(p)).length, 0);
  assert.deepEqual(s.unconnectedPins, []);
});

test('healthy/fixed 有 1 个有效 GND 铺铜对象、DRC 100 分；每个病例有自己的 fixed 文件', () => {
  const h = healthy();
  assert.equal(h.stats.pours, 1);
  assert.equal(h.stats.tracks, 445);
  assert.equal(h.stats.vias, 17);
  assert.equal(h.drc.errors, 0);
  assert.equal(h.drc.warnings, 0);
  assert.equal(h.drc.score, 100);
  assert.deepEqual(h.drc.findings, []);
  assert.equal(h.pcb.pourDetails.length, 1);
  assert.equal(h.pcb.pourDetails[0].net, 'GND');
  assert.equal(h.pcb.pourDetails[0].hasValidPolygon, true);
  assert.equal(h.pcb.pourDetails[0].pointCount, 4);
  assert.equal(h.fixture.kind, 'derived-treatment');
  for (const id of ['01', '02', '03']) {
    const c = loadCases(id)[0];
    assert.equal(c.fixed, 'fixed.snapshot.json');
    assert.deepEqual(readJson(`cases/${id}-${c.slug}/fixed.snapshot.json`), h);
  }
  const digest = fs.readFileSync(abs('cases/00-healthy.sha256.txt'), 'utf8').trim().split(/\s+/)[0];
  assert.equal(digest, fileSha(abs('cases/00-healthy.snapshot.json')));
  assert.equal(fs.readFileSync(abs('cases/00-healthy.sha256.txt'), 'utf8').trim().split(/\s+/)[1], 'cases/00-healthy.snapshot.json');
});

test('contentHash 忽略 sources/fixture 元数据，snapshotHash 不忽略', () => {
  const a = healthy();
  const b = structuredClone(a);
  b.fixture = { kind: 'something-else' };
  b.sources.projectFiles[0].sha256 = '0'.repeat(64);
  assert.equal(contentHash(a), contentHash(b));
  assert.notEqual(snapshotHash(a), snapshotHash(b));
});

test('三个病例协议：目标疫苗在 bad.failIds；ERROR 为空；fixed 全过；允许同时命中其他真实故障', async () => {
  const rs = await runCases();
  assert.equal(rs.length, 3);
  const expected = { '01': ['V001', 'V003'], '02': ['V002', 'V003'], '03': ['V003'] };
  for (const r of rs) {
    assert.equal(r.ok, true, `${r.id}: ${r.problems.join('; ')}`);
    assert.deepEqual([...r.bad.failIds].sort(), expected[r.id]);
    assert.deepEqual(r.bad.errorIds, []);
    assert.equal(r.hasError, false);
    assert.ok(r.bad.failIds.includes(r.vaccine));
    assert.equal(r.fixed.overall, 'PASS');
    assert.deepEqual(r.fixed.failIds, []);
    assert.deepEqual(r.fixed.errorIds, []);
  }
});

test('guard 抛异常 → ERROR 不算命中；case 判不过；judgeCaseReports 明确报 ERROR', async () => {
  const guards = await loadGuards();
  const bomb = { id: 'X999', title: 'bomb', check() { throw new Error('boom'); } };
  const rep = await checkSnapshot(healthy(), { guards: [...guards, bomb] });
  assert.equal(rep.overall, 'ERROR');
  assert.equal(rep.counts.error, 1);
  assert.deepEqual(rep.errorIds, ['X999']);
  assert.ok(!rep.failIds.includes('X999'));
  assert.deepEqual(rep.failIds, []);
  const rc = await runCases('01', { guards: [...guards, bomb] });
  assert.equal(rc[0].ok, false);
  assert.equal(rc[0].hasError, true);
  assert.ok(rc[0].bad.failIds.includes('V001'));
  assert.ok(rc[0].bad.errorIds.includes('X999'));
  assert.ok(rc[0].problems.some((p) => p.includes('ERROR')));
});

test('CLI 遇到护栏 ERROR 退出码为 2（check 与 test 都是）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-error-guard-'));
  try {
    fs.writeFileSync(path.join(dir, 'X999-boom.mjs'),
      "export default { id: 'X999', title: 'boom', check() { throw new Error('boom'); } };\n", 'utf8');
    let r = spawnSync(process.execPath, [abs('bin/vaccine.mjs'), 'check', abs('cases/00-healthy.snapshot.json'), '--guards-dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 2, `stdout=${r.stdout}\nstderr=${r.stderr}`);
    assert.match(r.stdout, /ERROR/);
    r = spawnSync(process.execPath, [abs('bin/vaccine.mjs'), 'test', '--guards-dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 2, `stdout=${r.stdout}\nstderr=${r.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('V001 保护性 FAIL：tracks 非正整数或 drc.skipped 含 D004', async () => {
  for (const val of [0, -1, 1.5, '445', null, undefined]) {
    const s = healthy();
    s.pcb.tracks = val;
    const r = await guardResult(s, 'V001');
    assert.equal(r.status, 'FAIL', `tracks=${JSON.stringify(val)}`);
  }
  const skipped = healthy();
  skipped.drc.skipped = ['D004'];
  assert.equal((await guardResult(skipped, 'V001')).status, 'FAIL');
});

test('V001 优先使用 f.net；GND/3V3A 不因 msg 提到 3V3 而误报；缺 net 字段才从 msg 精确解析', async () => {
  let s = healthy();
  s.drc.findings = [{ code: 'D004', level: 'error', net: 'GND', pads: 2, msg: 'net "GND" is not fully routed (hint: 3V3 is elsewhere)' }];
  assert.equal((await guardResult(s, 'V001')).status, 'PASS');
  s = healthy();
  s.drc.findings = [{ code: 'D004', level: 'error', net: '3V3A', pads: 2, msg: 'net "3V3" is not fully routed (2 pads in 2 disconnected groups)' }];
  assert.equal((await guardResult(s, 'V001')).status, 'PASS');
  s = healthy();
  s.drc.findings = [{ code: 'D004', level: 'error', msg: 'net "3V3" is not fully routed (3 pads in 2 disconnected groups)' }];
  assert.equal((await guardResult(s, 'V001')).status, 'FAIL');
  s = healthy();
  s.drc.findings = [{ code: 'D004', level: 'error', msg: 'net "3V3A" is not fully routed (3 pads in 2 disconnected groups)' }];
  assert.equal((await guardResult(s, 'V001')).status, 'PASS');
});

test('端到端：临时工程删除全部 445 条 LINE → captureSnapshot(0 tracks) → V001 必须 FAIL', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-no-lines-'));
  try {
    fs.cpSync(fixture, dir, { recursive: true });
    const pcb = path.join(dir, 'pcb', 'PCB1.epcb2');
    const lines = fs.readFileSync(pcb, 'utf8').split(/\r?\n/);
    let removed = 0;
    const kept = lines.filter((line) => {
      const i = line.indexOf('||'); if (i < 0) return true;
      try {
        const head = JSON.parse(line.slice(0, i));
        if (head.type === 'LINE') { removed++; return false; }
      } catch { /* keep malformed line */ }
      return true;
    });
    fs.writeFileSync(pcb, kept.join('\n'), 'utf8');
    assert.equal(removed, 445);
    const s = captureSnapshot(dir, { designFile: design });
    assert.equal(s.stats.tracks, 0);
    const rep = await checkSnapshot(s, { guard: 'V001' });
    assert.equal(rep.overall, 'FAIL');
    assert.equal(rep.results[0].status, 'FAIL');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('V002 R1 上拉 + R2 下拉并存 → PASS（遍历所有候选，不被字母序 R1 带偏）', async () => {
  const s = healthy();
  assert.ok(s.nets['3V3'].includes('R1.1'));
  s.nets.BOOT0 = [...s.nets.BOOT0, 'R1.1'];
  const r = await guardResult(s, 'V002');
  assert.equal(r.status, 'PASS', r.summary);
  assert.match(r.summary, /R2\.1/);
});

test('V002 同脚同时进 BOOT0/GND 算短路（R2.1 接地而 R2.2 不接地）→ FAIL', async () => {
  const s = healthy();
  s.nets.GND = s.nets.GND.filter((p) => p !== 'R2.2');
  s.nets.GND.push('R2.1');
  const r = await guardResult(s, 'V002');
  assert.equal(r.status, 'FAIL');
  assert.match(r.summary, /短路/);
});

test('V002 BOOT0 全部节点都出现在 GND → FAIL（对地短路）', async () => {
  const s = healthy();
  s.nets.GND = [...new Set([...s.nets.GND, ...s.nets.BOOT0])];
  const r = await guardResult(s, 'V002');
  assert.equal(r.status, 'FAIL');
  assert.match(r.summary, /短路/);
});

test('V002 R2.2 离开 GND → FAIL', async () => {
  const s = healthy();
  s.nets.GND = s.nets.GND.filter((p) => p !== 'R2.2');
  const r = await guardResult(s, 'V002');
  assert.equal(r.status, 'FAIL');
  assert.match(r.summary, /没有合格的接地电阻/);
});

test('V002 配置 boot0Pin：U3.5 不在网络 → FAIL；配置并接入 U3.5 → PASS', async () => {
  let s = healthy();
  s.config = { boot0Pin: 'U3.5' };
  let r = await guardResult(s, 'V002');
  assert.equal(r.status, 'FAIL');
  assert.match(r.summary, /U3\.5/);
  s = healthy();
  s.config = { boot0Pin: 'U3.5' };
  s.nets.BOOT0 = [...s.nets.BOOT0, 'U3.5'];
  s.pcb.nets.BOOT0 = [...s.pcb.nets.BOOT0, 'U3.5'];
  r = await guardResult(s, 'V002');
  assert.equal(r.status, 'PASS', r.summary);
  assert.match(r.summary, /U3\.5/);
});

test('V002 PCB 侧缺 U1.44 时不能凭网表 PASS → FAIL', async () => {
  const s = healthy();
  s.pcb.nets.BOOT0 = s.pcb.nets.BOOT0.filter((p) => p !== 'U1.44');
  const r = await guardResult(s, 'V002');
  assert.equal(r.status, 'FAIL');
  assert.match(r.summary, /PCB/);
});

test('V003 真实 D006 快照 FAIL；健康对照 PASS', async () => {
  assert.equal((await guardResult(readJson('cases/03-no-pour/bad.snapshot.json'), 'V003')).status, 'FAIL');
  const r = await guardResult(healthy(), 'V003');
  assert.equal(r.status, 'PASS', r.summary);
  assert.match(r.summary, /GND 铺铜对象存在/);
});

test('V003 pours=undefined/null/-1/0/字符串/小数 全部 FAIL', async () => {
  for (const val of [0, -1, null, '1', 1.5]) {
    const s = healthy();
    s.pcb.pours = val;
    const r = await guardResult(s, 'V003');
    assert.equal(r.status, 'FAIL', `pours=${JSON.stringify(val)}`);
  }
  const s = healthy();
  delete s.pcb.pours;
  assert.equal((await guardResult(s, 'V003')).status, 'FAIL');
});

test('V003 pours>0 但只有别的网络铺铜 → FAIL，且 summary 不声称 GND 铺铜存在', async () => {
  const s = healthy();
  s.pcb.pours = 1;
  s.pcb.pourDetails = [{ kind: 'POUR', net: '3V3', layer: 1, hasValidPolygon: true, pointCount: 4 }];
  const r = await guardResult(s, 'V003');
  assert.equal(r.status, 'FAIL');
  assert.ok(!r.summary.includes('GND 铺铜存在'));
  assert.match(r.summary, /没有有效的 GND 铺铜对象/);
});

test('V003 pourDetails 缺有效多边形 / 空数组 → FAIL', async () => {
  let s = healthy();
  s.pcb.pourDetails[0].hasValidPolygon = false;
  assert.equal((await guardResult(s, 'V003')).status, 'FAIL');
  s = healthy();
  s.pcb.pourDetails = [];
  assert.equal((await guardResult(s, 'V003')).status, 'FAIL');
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
console.log(`\n${passed}/${tests.length} tests passed`);
process.exitCode = failed ? 1 : 0;
