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
import { validateRule, evaluateNode, parseUnitValue, describeRule, dslGuardFromRule } from '../lib/rule-dsl.mjs';
import { injectSchValue } from '../scripts/build-cases.mjs';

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
  for (const id of ['01', '02', '03', '04', '05', '06']) {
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

test('六个病例协议：目标疫苗在 bad.failIds；ERROR 为空；fixed 全过；允许同时命中其他真实故障', async () => {
  const rs = await runCases();
  assert.equal(rs.length, 6);
  const expected = {
    '01': ['V001', 'V003'], '02': ['V002', 'V003'], '03': ['V003'],
    '04': ['V004'], '05': ['V005'], '06': ['V006'],
  };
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

test('V003 修复 P2：5V POUR + GND FILL 不算 GND 铺铜（必须 kind === POUR）→ FAIL', async () => {
  const s = healthy();
  s.pcb.pours = 1;
  s.pcb.pourDetails = [
    { kind: 'POUR', net: '5V', layer: 1, hasValidPolygon: true, pointCount: 4 },
    { kind: 'FILL', net: 'GND', layer: 2, hasValidPolygon: true, pointCount: 4 },
  ];
  const r = await guardResult(s, 'V003');
  assert.equal(r.status, 'FAIL');
  assert.ok(!r.summary.includes('GND 铺铜对象存在（'));
  // Missing kind on a hand-crafted detail is also rejected (no silent default to POUR).
  s.pcb.pourDetails = [{ net: 'GND', hasValidPolygon: true }];
  assert.equal((await guardResult(s, 'V003')).status, 'FAIL');
});

test('BOM 提取：22 个物理器件（无电源符号）、阻容值与 valueSource 可追溯、NC 引脚 pinNets 为 null', () => {
  const s = healthy();
  assert.equal(s.bom.length, 22);
  assert.equal(new Set(s.bom.map((b) => b.ref)).size, 22);
  const get = (ref) => s.bom.find((b) => b.ref === ref);
  assert.equal(get('C8').value, '22pF');
  assert.equal(get('C2').value, '10uF');
  assert.equal(get('R2').value, '10k');
  assert.equal(get('C8').valueSource, 'design.parts');
  assert.equal(get('C8').footprint, 'C0603');
  assert.equal(get('R2').kind, 'resistor');
  assert.equal(get('C8').kind, 'capacitor');
  assert.equal(get('D1').kind, 'led');
  assert.equal(get('U1').pinNets['3'], null, 'NC 引脚 U1.3 不在任何网络');
  assert.equal(get('U1').pinNets['44'], 'BOOT0');
  assert.ok(s.bom.every((b) => b.lcsc === null || typeof b.lcsc === 'string'));
});

test('.esch2 Value 注入端到端：优先于 design.parts、两次重抓逐字节一致、原 fixture 不变', () => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-bom-a-'));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-bom-b-'));
  try {
    fs.cpSync(fixture, a, { recursive: true });
    fs.cpSync(fixture, b, { recursive: true });
    const info = injectSchValue(a, 'C8', '22uF', 'pvtestattr000001', 91001);
    injectSchValue(b, 'C8', '22uF', 'pvtestattr000001', 91001);
    assert.equal(info.mode, 'appended');
    const sa = captureSnapshot(a, { designFile: design });
    const sb = captureSnapshot(b, { designFile: design });
    // Same directory re-capture is byte-identical (snapshotHash); different temp paths
    // share identical electrical content (contentHash, which ignores project.source).
    assert.equal(snapshotHash(sa), snapshotHash(captureSnapshot(a, { designFile: design })));
    assert.equal(contentHash(sa), contentHash(sb));
    assert.deepEqual(sa.bom, sb.bom);
    const c8 = sa.bom.find((x) => x.ref === 'C8');
    assert.equal(c8.value, '22uF');
    assert.equal(c8.valueSource, 'schematic.Value');
    assert.equal(sa.noConnectPins.length, 31, '注入 Value 不影响 NC 解析');
    // Updating an existing Value override replaces it rather than duplicating records.
    const upd = injectSchValue(a, 'C8', '15pF', 'pvtestattr000001', 91001);
    assert.equal(upd.mode, 'updated');
    const sa2 = captureSnapshot(a, { designFile: design });
    assert.equal(sa2.bom.find((x) => x.ref === 'C8').value, '15pF');
    assert.equal(sa2.bom.filter((x) => x.ref === 'C8').length, 1);
    // Original fixture was never modified.
    assert.equal(captureSnapshot(fixture, { designFile: design }).bom.find((x) => x.ref === 'C8').value, '22pF');
  } finally {
    fs.rmSync(a, { recursive: true, force: true });
    fs.rmSync(b, { recursive: true, force: true });
  }
});

test('单位解析：电容禁止裸数字字符串，IEEE754 15 位归一化保证 10uF == 10e-6，电阻区分 m/M', () => {
  assert.equal(parseUnitValue('10uF', 'C'), 10e-6);
  assert.equal(parseUnitValue('22pF', 'C'), 22e-12);
  assert.equal(parseUnitValue('22', 'C'), null);
  assert.equal(parseUnitValue('', 'C'), null);
  assert.equal(parseUnitValue('1u', 'C'), null);
  assert.equal(parseUnitValue(0.00001, 'C'), 10e-6);
  assert.equal(parseUnitValue(22, 'C'), null);
  assert.equal(parseUnitValue('10m', 'R'), 0.01);
  assert.equal(parseUnitValue('10M', 'R'), 1e7);
  assert.equal(parseUnitValue('4R7', 'R'), 4.7);
  assert.equal(parseUnitValue('4.7kΩ', 'R'), 4700);
  assert.equal(parseUnitValue('-10k', 'R'), null);
});

test('DSL 严格校验基础样例合法', () => {
  assert.equal(validateRule(dslRuleSafe()), null);
});

function dslRuleSafe() {
  return {
    id: 'S1', title: 'test', when: { op: 'pin_in_net', pin: 'U1.44', net: 'BOOT0' },
  };
}

test('DSL 校验细节全矩阵', () => {
  assert.equal(validateRule(dslRuleSafe()), null);
  assert.equal(typeof validateRule({ ...dslRuleSafe(), when: { op: 'pin_in_net', pin: 'U1.44', net: 'BOOT0', extra: 1 } }), 'string');
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: { op: 'pull_resistor', net: 'BOOT0', toNet: 'GND', mincount: 1 } })), /mincount/);
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: { op: 'eval_js', code: 'globalThis.__pvPwned=1' } })), /未知算子/);
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: { op: 'not', of: [{ op: 'pin_connected', pin: 'U1.1' }] } })), /不能是数组/);
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: { op: 'cap_between_nets', netA: '3V3', netB: 'GND', min: '1uF', max: '100nF' } })), /min 不能大于 max/);
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: { op: 'cap_between_nets', netA: '3V3', netB: 'GND', min: '22' } })), /禁止无单位|带明确单位/);
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: { op: 'bom_count', minCount: 5, maxCount: 2 } })), /minCount 不能大于 maxCount/);
  // >64 nodes nested under combinators must also be caught.
  const wide = { id: 'S1', title: 'x', when: { op: 'all', of: Array.from({ length: 70 }, (_, i) => ({ op: 'pin_connected', pin: `U1.${i + 1}` })) } };
  assert.match(String(validateRule(wide)), /节点总数超过上限/);
  // Deep chain of not > 8 levels.
  let deep = { op: 'pin_connected', pin: 'U1.1' };
  for (let i = 0; i < 9; i++) deep = { op: 'not', of: deep };
  assert.match(String(validateRule({ id: 'S1', title: 'x', when: deep })), /嵌套深度超过上限/);
  assert.equal(globalThis.__pvPwned, undefined);
});

test('DSL 与 .mjs 混合加载：6 支护栏按 id 排序；非法 .json 护栏加载时直接报错（配置错误，不静默跳过）', async () => {
  const guards = await loadGuards();
  assert.deepEqual(guards.map((g) => g.id), ['V001', 'V002', 'V003', 'V004', 'V005', 'V006']);
  assert.equal(guards.find((g) => g.id === 'V004').kind, 'dsl');
  assert.equal(guards.find((g) => g.id === 'V001').kind, 'js');
  assert.ok(guards.filter((g) => g.kind === 'dsl').every((g) => typeof g.ruleText === 'string' && g.ruleText.length > 10));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-bad-dsl-'));
  try {
    fs.writeFileSync(path.join(dir, 'S999-bad.json'), JSON.stringify({ id: 'S999', title: 'bad', when: { op: 'tracks_min', value: -5, typo: 1 } }), 'utf8');
    await assert.rejects(() => loadGuards(dir), /不允许字段/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DSL 原子算子语义：pour_on_net 排除 FILL；pcb_pins_present fail-closed；pull_resistor 短路/阻值/引脚方向', () => {
  let s = healthy();
  s.pcb.pourDetails = [{ kind: 'FILL', net: 'GND', hasValidPolygon: true }];
  assert.equal(evaluateNode({ op: 'pour_on_net', net: 'GND' }, s).ok, false);
  s = healthy();
  delete s.pcb.nets;
  assert.equal(evaluateNode({ op: 'pcb_pins_present', net: 'BOOT0', pins: ['U1.44'] }, s).ok, false);

  // Reversed capacitor orientation (pin1 on GND, pin2 on OSC_IN) still matches.
  s = healthy();
  s.bom.find((c) => c.ref === 'C8').pins = ['2', '1'];
  assert.equal(evaluateNode({ op: 'cap_between_nets', netA: 'OSC_IN', netB: 'GND', min: '5pF', max: '47pF' }, s).ok, true);

  // Short between BOOT0 and GND fails pull_resistor even if R2 is present.
  s = healthy();
  s.nets.GND.push('U1.44');
  assert.equal(evaluateNode({ op: 'pull_resistor', net: 'BOOT0', toNet: 'GND', min: '1k', max: '100k' }, s).ok, false);
  // Missing BOM value fails closed when bounds are specified, passes topology-only when no bounds given.
  s = healthy();
  s.bom.find((c) => c.ref === 'R2').value = null;
  assert.equal(evaluateNode({ op: 'pull_resistor', net: 'BOOT0', toNet: 'GND', min: '1k', max: '100k' }, s).ok, false);
  assert.equal(evaluateNode({ op: 'pull_resistor', net: 'BOOT0', toNet: 'GND' }, s).ok, true);
});

test('病例 04/05/06 是 DRC=0/100 的纯参数坑：bad 只命中目标疫苗，05 bad 仍过 V002，fixed 内容等于健康板', () => {
  const h = healthy();
  const expectMap = { '04': 'V004', '05': 'V005', '06': 'V006' };
  for (const [id, v] of Object.entries(expectMap)) {
    const c = loadCases(id)[0];
    for (const k of ['title', 'vaccine', 'symptom', 'rootCause', 'fix', 'fixtureNote']) {
      assert.ok(typeof c[k] === 'string' && c[k].trim().length > 0, `case ${id} missing ${k}`);
    }
    const bad = JSON.parse(fs.readFileSync(c.badPath, 'utf8'));
    const fixed = JSON.parse(fs.readFileSync(c.fixedPath, 'utf8'));
    assert.equal(bad.drc.errors, 0, `${id} DRC errors`);
    assert.equal(bad.drc.warnings, 0, `${id} DRC warnings`);
    assert.equal(bad.drc.score, 100, `${id} DRC score`);
    assert.deepEqual(bad.drc.findings, []);
    assert.equal(bad.pcb.tracks, 445);
    assert.equal(bad.pcb.pours, 1);
    assert.equal(bad.fixture.kind, 'derived-fault');
    assert.ok(fixed.fixture.kind && bad.fixture.kind, 'snapshot carries fixture provenance');
    assert.equal(contentHash(fixed), contentHash(h));
    assert.deepEqual(bad.drc.findings, []);
    assert.equal(v, c.vaccine);
  }
});

test('新疫苗集成判定：05 bad 上 V002 仍 PASS 而 V005 FAIL（证明参数盲区独立于拓扑盲区）', async () => {
  const b05 = readJson('cases/05-boot0-pull-strength/bad.snapshot.json');
  const rep = await checkSnapshot(b05);
  assert.deepEqual(rep.failIds, ['V005']);
  assert.equal(rep.results.find((r) => r.id === 'V002').status, 'PASS');
});

test('V004/V005/V006 扰动负样本与数值边界：不是只会背 bad/fixed 两个样本', async () => {
  // V004: healthy ranges vs unit mistakes / unparsable / missing value.
  let s = healthy();
  s.bom.find((c) => c.ref === 'C8').value = '15pF';
  s.bom.find((c) => c.ref === 'C9').value = '33pF';
  assert.equal((await guardResult(s, 'V004')).status, 'PASS');
  s.bom.find((c) => c.ref === 'C8').value = '22'; // ambiguous unitless string in snapshot value
  assert.equal((await guardResult(s, 'V004')).status, 'FAIL');
  s = healthy();
  s.bom.find((c) => c.ref === 'C9').value = '1uF';
  assert.equal((await guardResult(s, 'V004')).status, 'FAIL');

  // V005: 1k and 100k boundaries inclusive.
  for (const [val, expected] of [['1k', 'PASS'], ['100kΩ', 'PASS'], ['999', 'FAIL'], ['101k', 'FAIL'], [null, 'FAIL'], ['4.7k', 'PASS']]) {
    s = healthy();
    s.bom.find((c) => c.ref === 'R2').value = val;
    assert.equal((await guardResult(s, 'V005')).status, expected, `V005 R2=${JSON.stringify(val)}`);
  }

  // V006: bulk [1uF,47uF] boundary and HF >=2 count.
  for (const [val, expected] of [['1uF', 'PASS'], ['47uF', 'PASS'], ['0.5uF', 'FAIL'], ['48uF', 'FAIL']]) {
    s = healthy();
    s.bom.find((c) => c.ref === 'C2').value = val;
    assert.equal((await guardResult(s, 'V006')).status, expected, `V006 C2=${val}`);
  }
  s = healthy();
  // Move C4, C5, C6 out of HF band (to 2uF — note 2uF also enters bulk band!) leaving only C3=100nF in HF -> HF count 1 < 2 -> FAIL.
  for (const ref of ['C4', 'C5', 'C6']) s.bom.find((c) => c.ref === ref).value = '2uF';
  assert.equal((await guardResult(s, 'V006')).status, 'FAIL');
  // Move only C4, C5 -> still 2 HF (C3, C6) -> PASS.
  s = healthy();
  for (const ref of ['C4', 'C5']) s.bom.find((c) => c.ref === ref).value = '2uF';
  assert.equal((await guardResult(s, 'V006')).status, 'PASS');
});

test('describeRule 能为三支 .json 护栏生成非空中文规则说明（供模型目录/报告展示）', () => {
  const rules = [
    'guards/V004-crystal-load-cap.json',
    'guards/V005-boot0-pulldown-value.json',
    'guards/V006-3v3-decoupling-bands.json',
  ].map((rel) => readJson(rel));
  for (const r of rules) {
    assert.equal(validateRule(r), null);
    const text = describeRule(r);
    assert.ok(typeof text === 'string' && text.length >= 15, `empty describeRule for ${r.id}`);
    const g = dslGuardFromRule(r);
    assert.equal(typeof g.check(healthy()).status, 'string');
  }
});

test('cap_between_nets 与 bom_count 缺省 minCount=1 与中文描述一致（回归锁定）', () => {
  const s = healthy();
  assert.equal(evaluateNode({ op: 'cap_between_nets', netA: 'BOOT1', netB: '5V' }, s).ok, false, 'BOOT1-5V 间无电容，缺省 minCount=1 必须判 false');
  assert.equal(evaluateNode({ op: 'cap_between_nets', netA: '3V3', netB: 'GND', minCount: 0, maxCount: 0 }, s).ok, false, '显式 minCount:0,maxCount:0 才可表达“不存在”');
  assert.equal(evaluateNode({ op: 'bom_count', kind: 'diode', refPrefix: 'ZZZ' }, s).ok, false, 'bom_count 缺省 minCount=1 不允许 0 匹配');
});

test('离线 HTML/SVG 报告：精确还原 435 条删线几何、来源徽章、BOM 差异且无外部依赖', async () => {
  const { buildReportHtml, resolveTracksForSnapshot } = await import('../lib/report.mjs');
  const proj = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project');
  const bad1 = readJson('cases/01-3v3-open/bad.snapshot.json');
  const tr1 = resolveTracksForSnapshot(bad1, proj);
  assert.equal(tr1.exact, true);
  assert.equal(tr1.tracks.length, 435, `病例 01 bad SVG 应画 435 条走线，实际 ${tr1.tracks.length}`);
  const bad4 = readJson('cases/04-crystal-cap-unit/bad.snapshot.json');
  const fixed4 = readJson('cases/04-crystal-cap-unit/fixed.snapshot.json');
  const html = await buildReportHtml({ snapshot: bad4, compareSnapshot: fixed4, projectDir: proj, title: '<script>alert(1)</script>' });
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), '标题必须 HTML 转义');
  assert.ok(!html.includes('<script>alert(1)</script>'), '禁止未转义脚本注入');
  assert.ok(!/<script\s+src=/i.test(html) && !/<link\s+[^>]*href="http/i.test(html) && !/<img\s+[^>]*src="http/i.test(html), '报告必须零外部资源依赖');
  assert.ok(html.includes('派生故障') && html.includes('派生处理') && html.includes('22uF') && html.includes('22pF'));
  assert.ok(html.includes('不是 lceda-pro') || html.includes('不是 EDA GUI') || html.includes('非 EDA'), '报告必须声明非 GUI 铺铜限制');
});

test('verifyCaseSnapshots 离线复核 6 个病例协议与 00 健康文件哈希', async () => {
tests.push([
  'judgeCaseReports 强制精确匹配 expectedFailIds（多报/少报都判不过）',
  async () => {
    const { judgeCaseReports } = await import('../lib/cases.mjs');
    const c = { vaccine: 'V004', expectedFailIds: ['V004'] };
    const goodFixed = { overall: 'PASS', failIds: [], errorIds: [] };
    const okBad = { overall: 'FAIL', failIds: ['V004'], errorIds: [] };
    assert.equal(judgeCaseReports(c, okBad, goodFixed).length, 0);
    assert(judgeCaseReports(c, { ...okBad, failIds: ['V002', 'V004'] }, goodFixed).length > 0, '多报额外疫苗必须判不过');
    assert(judgeCaseReports(c, { ...okBad, failIds: [], overall: 'PASS' }, goodFixed).length > 0, '漏报目标疫苗必须判不过');
  },
]);

  const { verifyCaseSnapshots } = await import('../lib/verify-evidence.mjs');
  const r = await verifyCaseSnapshots(REPO_ROOT);
  assert.equal(r.ok, true, r.problems.join('; '));
  assert.equal(r.checks.cases, 6);
});

test('料号推断兜底 inferValueFromPartNumber 只解码确定格式且不污染显式 Value', async () => {
  const { inferValueFromPartNumber } = await import('../lib/snapshot.mjs');
  assert.equal(inferValueFromPartNumber('CL10C220JB8NNNC', 'capacitor'), '22pF');
  assert.equal(inferValueFromPartNumber('CC0603KRX7R9BB104', 'capacitor'), '100nF');
  assert.equal(inferValueFromPartNumber('CL21A106KAYNNNE', 'capacitor'), '10uF');
  assert.equal(inferValueFromPartNumber('0603WAF1002T5E', 'resistor'), '10k');
  assert.equal(inferValueFromPartNumber('0603WAF1001T5E', 'resistor'), '1k');
  assert.equal(inferValueFromPartNumber('STM32F103C8T6', 'resistor'), null);
  assert.equal(inferValueFromPartNumber('CL10C220JB8NNNC', 'resistor'), null);
});

test('injectSchValue 跨页查找并把 Value 插入所属 SCH_PAGE 块内（不写死 P1）', async () => {
  const { injectSchValue, copyDirSafe } = await import('../scripts/build-cases.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-multipage-'));
  try {
    const pdir = path.join(tmp, 'project');
    const schDir = path.join(pdir, 'sch', 'S1');
    fs.mkdirSync(schDir, { recursive: true });
    const line = (head, body) => `${JSON.stringify(head)}||${JSON.stringify(body)}|`;
    const file = path.join(schDir, 'P2.esch2');
    const orig = [
      line({ type: 'DOCHEAD', ticket: 1, id: 'p2doc' }, { docType: 'SCH_PAGE' }),
      line({ type: 'COMPONENT', ticket: 2, id: 'c9comp' }, { uuid: 'c9comp', attrs: {} }),
      line({ type: 'ATTR', ticket: 3, id: 'd9attr' }, { key: 'Designator', value: 'R9', parentId: 'c9comp' }),
      line({ type: 'DOCHEAD', ticket: 4, id: 'libdoc' }, { docType: 'SYMBOL', uuid: 'symuuid' }),
      line({ type: 'ATTR', ticket: 5, id: 'symattr' }, { key: 'Symbol', value: 'LIB', parentId: 'other' }),
    ];
    fs.writeFileSync(file, `${orig.join('\n')}\n`);
    // Also place decoy 'U?' style ref in another file to ensure exact ref match
    const r1 = injectSchValue(pdir, 'R9', '22k', 'inj0000000000r9', 50000);
    const after = fs.readFileSync(file, 'utf8').trim().split('\n');
    const idxVal = after.findIndex((l) => l.includes('"key":"Value"'));
    const idxLib = after.findIndex((l) => l.includes('"docType":"SYMBOL"'));
    assert.ok(idxVal > 0 && idxVal < idxLib, `Value 必须插在 P2 所属页末尾、SYMBOL 之前（idxVal=${idxVal}, idxLib=${idxLib}）`);
    assert.equal(r1.mode, 'appended');
    const r2 = injectSchValue(pdir, 'R9', '33k', 'different-id', 60000);
    assert.equal(r2.mode, 'updated', '同器件再次注入必须更新而非重复追加');
    const after2 = fs.readFileSync(file, 'utf8').trim().split('\n');
    assert.equal(after2.filter((l) => l.includes('"key":"Value"')).length, 1);
    assert.throws(() => injectSchValue(pdir, 'R?', '1k', 'x', 1), /not found/);
    const copyDst = path.join(tmp, 'nested-copy');
    copyDirSafe(pdir, copyDst);
    assert.ok(fs.existsSync(path.join(copyDst, 'sch', 'S1', 'P2.esch2')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('domainApplicability 只作透明分层且 raw failIds 不参与过滤', async () => {
  const { domainApplicability } = await import('../scripts/cross-board-eval.mjs');
  const modBoard = { nets: { '3V3': [], GND: [], IO0: [] }, bom: [{ ref: 'U1', kind: 'ic', value: 'ESP32-C3-MINI-1' }] };
  const dom = domainApplicability(modBoard);
  assert.equal(dom.V001.inDomain, true);
  assert.equal(dom.V002.inDomain, false);
  assert.equal(dom.V004.inDomain, false, '模组内置晶振无独立 crystal 器件应判 V004 域外');
  const ledBoard = { nets: { GND: [], VCC: [] }, bom: [] };
  assert.equal(domainApplicability(ledBoard).V001.inDomain, false);
  assert.equal(domainApplicability(ledBoard).V001.reason.length > 5, true);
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
