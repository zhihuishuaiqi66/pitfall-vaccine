#!/usr/bin/env node
// Rebuild all case snapshots deterministically from the real STM32F103 Rev2
// fixture. Every fault / treatment is made on a TEMP COPY of the project; the
// committed fixture itself is never modified. Run: node scripts/build-cases.mjs
//
// Provenance:
//   actual capture = fixtures/stm32f103-rev2/project (final board: 0 error, 1 warning D006)
//   03 bad  = that actual capture (no pour)
//   healthy / every fixed = temp copy + one GND POUR record appended to .epcb2,
//                           re-captured. It is a derived treatment, not an EDA pour run.
//   01 bad  = temp copy with 10 real 3V3 LINE records deleted; DRC then really
//             reports 16 pads / 11 groups. (The historical 19:14 incident in
//             fixtures/.../incident-2026-12-23-1914.md is a session excerpt;
//             its original build.log was overwritten by the 19:28 final log.)
//   02 bad  = temp copy with all 4 BOOT0 LINE records deleted; DRC then really
//             reports D004 BOOT0 (2 pads / 2 groups).
//
// All snapshots get their `fixture` field and a source-independent `project.source`.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { captureSnapshot, REPO_ROOT, snapshotHash, contentHash } from '../lib/snapshot.mjs';

const sourceProject = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project');
const sourceDesign = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/design.json');
const casesDir = path.join(REPO_ROOT, 'cases');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pitfall-vaccine-cases-'));

// Selected by a deterministic greedy deletion on the final Rev2 board: walk
// the 3V3 LINE records in file order, remove the first whose deletion raises
// the D004 pad-group count by one, repeat 1->2->...->11 groups. Stored ids make
// rebuilds fast and byte-reproducible.
const THREE_V3_FAULT_LINE_IDS = [
  '6073b761ac1eb85c', '77831028054e310c', '287007d25e9a3706', 'ca2ceb5096f9fd33',
  '7d1567ec5b4e0245', '3c66a7cd447ed9cd', 'd8fb2b29c0a749d2', '621b15394e50bd43',
  '662145e36118b1fc', '045c33202b73613e',
];

function parseLine(line) {
  const p = line.indexOf('||');
  if (p < 0) return null;
  try {
    const head = JSON.parse(line.slice(0, p));
    let text = line.slice(p + 2);
    if (text.endsWith('|')) text = text.slice(0, -1);
    const body = text.trim() ? JSON.parse(text) : null;
    return { head, body };
  } catch {
    return null;
  }
}

function copyProject(label) {
  const dir = path.join(tmpRoot, label);
  fs.cpSync(sourceProject, dir, { recursive: true });
  return dir;
}

function pcbFileOf(projectDir) {
  return path.join(projectDir, 'pcb', 'PCB1.epcb2');
}

function filterPcbLines(projectDir, predicate) {
  const file = pcbFileOf(projectDir);
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const removed = [];
  const kept = lines.filter((line) => {
    const rec = parseLine(line);
    if (rec && predicate(rec)) {
      removed.push(rec.head.id);
      return false;
    }
    return true;
  });
  fs.writeFileSync(file, kept.join('\n'), 'utf8');
  return removed;
}

function appendGndPour(projectDir) {
  const file = pcbFileOf(projectDir);
  const head = { type: 'POUR', ticket: 99999, id: 'pvtreatmentgnd01' };
  const body = {
    partitionId: '', groupId: 0, netName: 'GND', layerId: 2, width: 0.2,
    name: 'GND_TREATMENT_POUR', order: 0,
    path: [['R', 20, 20, 2360, 1460, 0, 0]],
    pourType: { pourType: 'SOLID', fineness: 8 },
    keepIsland: false, locked: false, zIndex: -1,
  };
  const text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, `${text.endsWith('\n') ? text : `${text}\n`}${JSON.stringify(head)}||${JSON.stringify(body)}|\n`, 'utf8');
}

function writeSnapshot(file, snapshot) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  console.log(`wrote ${path.relative(REPO_ROOT, file)} (snapshotHash ${snapshotHash(snapshot).slice(0, 12)}, contentHash ${contentHash(snapshot).slice(0, 12)})`);
}

function expect(cond, message) {
  if (!cond) throw new Error(message);
}

try {
  // --- real capture ----------------------------------------------------------
  const actual = captureSnapshot(sourceProject, { designFile: sourceDesign });
  expect(actual.stats.components === 22, 'expected 22 components');
  expect(actual.stats.nets === 13, 'expected 13 nets');
  expect(actual.stats.componentPins === 96, 'expected 96 physical component pins');
  expect(actual.stats.powerFlagPins === 40, 'expected 40 power-flag pins');
  expect(actual.stats.noConnectPins === 31, 'expected 31 NO_CONNECT pins');
  expect(actual.stats.unconnectedPins === 0, 'expected 0 non-NC unconnected pins');
  expect(actual.stats.tracks === 445 && actual.stats.vias === 17, 'expected final copper counts');
  expect(actual.drc.errors === 0 && actual.drc.warnings === 1 && actual.drc.score === 96, 'expected real DRC 0/1/96');
  expect(actual.drc.findings.length === 1 && actual.drc.findings[0].code === 'D006', 'expected only D006 on the real board');
  expect(actual.fixture?.kind === 'actual-capture', 'real capture must carry fixture actual-capture');
  console.log('actual:', {
    components: actual.stats.components, componentPins: actual.stats.componentPins,
    powerFlagPins: actual.stats.powerFlagPins, noConnectPins: actual.stats.noConnectPins,
    tracks: actual.stats.tracks, vias: actual.stats.vias, score: actual.drc.score,
    findings: actual.drc.findings.map((f) => f.code),
  });

  // --- healthy / fixed: temp copy + one real GND POUR record ---------------
  const healthyDir = copyProject('healthy');
  appendGndPour(healthyDir);
  const healthy = captureSnapshot(healthyDir, { designFile: sourceDesign });
  healthy.project.source = 'derived: fixtures/stm32f103-rev2/project + GND POUR record';
  healthy.fixture = {
    kind: 'derived-treatment',
    derivedFrom: 'fixtures/stm32f103-rev2/project',
    treatment: 'temp copy + one GND POUR record appended to .epcb2 (layer 2, R rectangle), re-captured; not an EDA GUI pour run',
  };
  expect(healthy.stats.pours === 1 && healthy.pcb.pourDetails.length === 1, 'healthy must have one pour record');
  expect(healthy.pcb.pourDetails[0].net === 'GND' && healthy.pcb.pourDetails[0].hasValidPolygon, 'healthy pour must be GND with polygon');
  expect(healthy.drc.errors === 0 && healthy.drc.warnings === 0 && healthy.drc.score === 100, 'healthy must be DRC clean');

  // --- case 01: real 3V3 copper open, D004 16/11 ----------------------------
  const c1Dir = copyProject('case01');
  const removedC1 = filterPcbLines(c1Dir, (r) => r.head.type === 'LINE' && THREE_V3_FAULT_LINE_IDS.includes(r.head.id));
  expect(removedC1.length === 10, `case01 expected to remove 10 3V3 LINEs, got ${removedC1.length}`);
  const c1 = captureSnapshot(c1Dir, { designFile: sourceDesign });
  c1.project.source = 'derived: fixtures/stm32f103-rev2/project - 10 3V3 tracks';
  c1.fixture = {
    kind: 'derived-fault',
    derivedFrom: 'fixtures/stm32f103-rev2/project',
    method: 'temp copy: delete 10 3V3 LINE records from .epcb2 (greedy group-count search), re-captured',
    deletedLineIds: removedC1,
  };
  const d4 = c1.drc.findings.find((f) => f.code === 'D004' && f.net === '3V3');
  expect(d4 && d4.msg.includes('16 pads in 11 disconnected groups'), `case01 D004 text: ${d4 && d4.msg}`);
  expect(c1.stats.tracks === 435 && c1.drc.errors === 1 && c1.drc.warnings === 1 && c1.drc.score === 84, 'case01 self-consistent counts');
  expect(c1.pcb.pourDetails.length === 0, 'case01 has no pour (real eprj3 has no POUR record)');

  // --- case 02: real BOOT0 copper open, D004 2 pads / 2 groups --------------
  const c2Dir = copyProject('case02');
  const removedC2 = filterPcbLines(c2Dir, (r) => r.head.type === 'LINE' && r.body?.netName === 'BOOT0');
  expect(removedC2.length === 4, `case02 expected to remove 4 BOOT0 LINEs, got ${removedC2.length}`);
  const c2 = captureSnapshot(c2Dir, { designFile: sourceDesign });
  c2.project.source = 'derived: fixtures/stm32f103-rev2/project - 4 BOOT0 tracks';
  c2.fixture = {
    kind: 'derived-fault',
    derivedFrom: 'fixtures/stm32f103-rev2/project',
    method: 'temp copy: delete all BOOT0 LINE records from .epcb2, re-captured',
    deletedLineIds: removedC2,
  };
  const d4b = c2.drc.findings.find((f) => f.code === 'D004' && f.net === 'BOOT0');
  expect(d4b && d4b.msg.includes('2 pads in 2 disconnected groups'), `case02 D004 text: ${d4b && d4b.msg}`);
  expect(c2.stats.tracks === 441 && c2.drc.errors === 1 && c2.drc.warnings === 1 && c2.drc.score === 84, 'case02 self-consistent counts');

  // --- write -----------------------------------------------------------------
  writeSnapshot(path.join(casesDir, '00-healthy.snapshot.json'), healthy);
  writeSnapshot(path.join(casesDir, '01-3v3-open/bad.snapshot.json'), c1);
  writeSnapshot(path.join(casesDir, '01-3v3-open/fixed.snapshot.json'), healthy);
  writeSnapshot(path.join(casesDir, '02-boot0-floating/bad.snapshot.json'), c2);
  writeSnapshot(path.join(casesDir, '02-boot0-floating/fixed.snapshot.json'), healthy);
  writeSnapshot(path.join(casesDir, '03-no-pour/bad.snapshot.json'), actual);
  writeSnapshot(path.join(casesDir, '03-no-pour/fixed.snapshot.json'), healthy);

  // Standard file-bytes SHA-256 (sha256sum -c compatible), not the canonical JSON hash.
  const hbytes = fs.readFileSync(path.join(casesDir, '00-healthy.snapshot.json'));
  fs.writeFileSync(path.join(casesDir, '00-healthy.sha256.txt'), `${crypto.createHash('sha256').update(hbytes).digest('hex')}  cases/00-healthy.snapshot.json\n`, 'utf8');
  console.log('cases rebuilt in', tmpRoot);
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
