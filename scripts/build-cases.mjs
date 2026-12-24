#!/usr/bin/env node
// Rebuild all case snapshots deterministically from the real STM32F103 Rev2
// fixture. Every fault / treatment is made on a TEMP COPY of the project; the
// committed fixture itself is never modified. Run: node scripts/build-cases.mjs
//
// Fault sources (all re-captured from edited .epcb2 / .esch2, never hand-edited snapshots):
//   01 bad: delete 10 3V3 LINE records (.epcb2) -> D004 3V3 (16 pads / 11 groups) + D006
//   02 bad: delete 4 BOOT0 LINE records (.epcb2) -> D004 BOOT0 (2 pads / 2 groups) + D006
//   03 bad: untouched actual capture of fixtures/stm32f103-rev2/project -> D006 only
//   04 bad: .esch2 C8 parameter Value = "22uF" (pF/uF unit mistake) -> DRC 0/0/100, V004 only
//   05 bad: .esch2 R2 parameter Value = "10M" (weak pulldown)      -> DRC 0/0/100, V005 only
//   06 bad: .esch2 C2 parameter Value = "1nF" (bulk gone)          -> DRC 0/0/100, V006 only
// Healthy / fixed: same temp project copies with fault source reverted + one GND
// POUR record appended to .epcb2 (derived-treatment, not an EDA GUI pour run).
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
import { fileURLToPath } from 'node:url';
import { captureSnapshot, REPO_ROOT, snapshotHash, contentHash } from '../lib/snapshot.mjs';
import { checkSnapshot } from '../lib/guards.mjs';

const sourceProject = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project');
const sourceDesign = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/design.json');
const casesDir = path.join(REPO_ROOT, 'cases');
let tmpRoot = null;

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

export function appendGndPour(projectDir) {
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

const SCH_REL = path.join('sch', 'Schematic1', 'P1.esch2');

// Iterative (non-recursive) directory copy — avoids Node cpSync native recursion
// issues on certain LCEDA-Pro folder layouts and handles deep trees safely.
export function copyDirSafe(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const queue = [['', src, dest]];
  while (queue.length) {
    const [rel, s, d] = queue.shift();
    for (const e of fs.readdirSync(s, { withFileTypes: true })) {
      const sp = path.join(s, e.name);
      const dp = path.join(d, e.name);
      if (e.isDirectory()) {
        fs.mkdirSync(dp, { recursive: true });
        queue.push([path.join(rel, e.name), sp, dp]);
      } else if (e.isFile()) {
        fs.copyFileSync(sp, dp);
      }
    }
  }
}

function listEschFiles(projectDir) {
  const root = path.join(projectDir, 'sch');
  const out = [];
  const stack = [root];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile() && e.name.endsWith('.esch2')) out.push(p);
    }
  }
  return out.sort();
}

// Inject (or update) an instance-level Value ATTR on a component in a .esch2
// TEMP COPY, mirroring editing the component's "Value" field in the EDA properties
// panel. Searches all schematic pages under sch/, locates the enclosing SCH_PAGE
// block, and inserts the record inside that block (before the next DOCHEAD).
// Deterministic ticket/id so rebuilds are byte-identical.
export function injectSchValue(projectDir, ref, value, attrId, ticket) {
  const files = listEschFiles(projectDir);
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
    const parsed = lines.map(parseLine);
    let curDocType = null, curDocStart = 0, maxTicket = 0;
    const blocks = [];
    parsed.forEach((rec, i) => {
      if (!rec) return;
      if (rec.head.type === 'DOCHEAD') {
        if (curDocType !== null) blocks[blocks.length - 1].end = i;
        curDocType = rec.body?.docType || null;
        curDocStart = i;
        blocks.push({ start: i, end: lines.length, docType: curDocType });
      }
      if (rec.head.ticket > maxTicket) maxTicket = rec.head.ticket;
    });
    for (const blk of blocks) {
      if (blk.docType !== 'SCH_PAGE') continue;
      let cid = null, templateBody = null, foundLineIndex = -1, foundHead = null;
      for (let i = blk.start; i < blk.end; i++) {
        const rec = parsed[i];
        if (!rec || rec.head.type !== 'ATTR' || !rec.body) continue;
        if (rec.body.key === 'Designator' && rec.body.value === ref) {
          cid = String(rec.body.parentId);
          templateBody = rec.body;
        }
      }
      if (!cid || !templateBody) continue;
      for (let i = blk.start; i < blk.end; i++) {
        const rec = parsed[i];
        if (rec?.head.type === 'ATTR' && rec.body?.key === 'Value' && String(rec.body.parentId) === cid) {
          foundLineIndex = i; foundHead = rec.head;
        }
      }
      let mode = 'appended';
      const finalId = foundLineIndex >= 0 ? foundHead.id : attrId;
      const finalTicket = foundLineIndex >= 0 ? foundHead.ticket : Math.max(maxTicket + 1, ticket);
      if (foundLineIndex >= 0) {
        mode = 'updated';
        const body = { ...templateBody, ...parsed[foundLineIndex].body, key: 'Value', value: String(value), parentId: cid, valueVisible: true };
        lines[foundLineIndex] = `${JSON.stringify(foundHead)}||${JSON.stringify(body)}|`;
      } else {
        const body = { ...templateBody, key: 'Value', value: String(value), parentId: cid, valueVisible: true };
        lines.splice(blk.end, 0, `${JSON.stringify({ type: 'ATTR', ticket: finalTicket, id: attrId })}||${JSON.stringify(body)}|`);
      }
      fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8');
      return { ref, cid, value: String(value), attrId: finalId, ticket: finalTicket, mode, file: path.relative(projectDir, file).split(path.sep).join('/') };
    }
  }
  throw new Error(`component ${ref} Designator ATTR not found in any SCH_PAGE under ${projectDir}/sch`);
}

function restoreOriginalSchematic(projectDir) {
  fs.copyFileSync(path.join(sourceProject, SCH_REL), path.join(projectDir, SCH_REL));
}

export async function main() {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pitfall-vaccine-cases-'));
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
  expect(Array.isArray(actual.bom) && actual.bom.length === 22, 'expected bom to have 22 physical components');
  expect(actual.bom.find((b) => b.ref === 'C8')?.value === '22pF', 'C8 baseline value 22pF');
  expect(actual.bom.find((b) => b.ref === 'C2')?.value === '10uF', 'C2 baseline value 10uF');
  expect(actual.bom.find((b) => b.ref === 'R2')?.value === '10k', 'R2 baseline value 10k');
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

  // --- cases 04 / 05 / 06: BOM parameter faults that DRC=0 cannot see ---------
  const paramCases = [
    {
      num: '04', dirName: '04-crystal-cap-unit', slugLabel: 'crystal-cap-unit', vaccine: 'V004',
      ref: 'C8', value: '22uF', attrId: 'pvvaluec8fault1', ticket: 90004,
      originValue: '22pF', label: 'C8 Value 22pF→22uF（pF 误写成 uF）',
      why: 'OSC_IN↔GND 负载电容从 22pF 被覆盖为 22uF（容值放大 1000 倍）',
    },
    {
      num: '05', dirName: '05-boot0-pull-strength', slugLabel: 'boot0-pull-strength', vaccine: 'V005',
      ref: 'R2', value: '10M', attrId: 'pvvaluer2fault02', ticket: 90005,
      originValue: '10k', label: 'R2 Value 10k→10M（下拉弱到 10MΩ）',
      why: 'BOOT0 下拉电阻从 10kΩ 被覆盖为 10MΩ（拓扑上仍是电阻接 GND，阻值却失去抗干扰能力）',
    },
    {
      num: '06', dirName: '06-decoupling-bulk-value', slugLabel: 'decoupling-bulk-value', vaccine: 'V006',
      ref: 'C2', value: '1nF', attrId: 'pvvaluec2fault03', ticket: 90006,
      originValue: '10uF', label: 'C2 Value 10uF→1nF（3V3 储能电容被换小）',
      why: '3V3 主储能电容 C2 从 10uF 被覆盖为 1nF（高频 100nF 仍在，但 1uF–47uF 储能段消失）',
    },
  ];
  const built = { healthy, '01': c1, '02': c2, '03': actual };
  for (const pc of paramCases) {
    const dir = copyProject(`case${pc.num}`);
    const inj = injectSchValue(dir, pc.ref, pc.value, pc.attrId, pc.ticket);
    // Give the fault copy the same GND pour as healthy so D006/pour does not
    // co-fire and we isolate the parameter-level fault (DRC stays 0/0/100).
    appendGndPour(dir);
    const badWithPour = captureSnapshot(dir, { designFile: sourceDesign });
    badWithPour.project.source = `derived: fixtures/stm32f103-rev2/project with .esch2 ${pc.ref} Value=${pc.value}`;
    badWithPour.fixture = {
      kind: 'derived-fault',
      derivedFrom: 'fixtures/stm32f103-rev2/project',
      method: `temp copy: append/update .esch2 ATTR Value on ${pc.ref} to "${pc.value}" (EDA property-panel value override equivalent) and add the same healthy GND POUR record, re-captured`,
      valueOverride: inj,
      why: pc.why,
    };

    // Treatment on that SAME bad project copy: restore original schematic .esch2
    // (removes the Value override) while keeping the GND pour, then re-capture.
    restoreOriginalSchematic(dir);
    const fixed = captureSnapshot(dir, { designFile: sourceDesign });
    fixed.project.source = healthy.project.source;
    fixed.fixture = healthy.fixture;
    expect(JSON.stringify(fixed) === JSON.stringify(healthy), `case ${pc.num} fixed after schematic revert must equal healthy`);

    expect(badWithPour.drc.errors === 0 && badWithPour.drc.warnings === 0 && badWithPour.drc.score === 100, `${pc.num} bad DRC must stay 0/0/100`);
    expect(badWithPour.drc.findings.length === 0 && badWithPour.pcb.pours === 1 && badWithPour.pcb.tracks === 445, `${pc.num} bad has clean copper/pour`);
    const bVal = badWithPour.bom.find((b) => b.ref === pc.ref);
    expect(bVal && bVal.value === pc.value && bVal.valueSource === 'schematic.Value', `${pc.num} bad bom override read from schematic.Value`);

    writeSnapshot(path.join(casesDir, pc.dirName, 'bad.snapshot.json'), badWithPour);
    writeSnapshot(path.join(casesDir, pc.dirName, 'fixed.snapshot.json'), fixed);
    built[pc.num] = badWithPour;
  }

  // --- write -----------------------------------------------------------------
  writeSnapshot(path.join(casesDir, '00-healthy.snapshot.json'), healthy);
  writeSnapshot(path.join(casesDir, '01-3v3-open/bad.snapshot.json'), c1);
  writeSnapshot(path.join(casesDir, '01-3v3-open/fixed.snapshot.json'), healthy);
  writeSnapshot(path.join(casesDir, '02-boot0-floating/bad.snapshot.json'), c2);
  writeSnapshot(path.join(casesDir, '02-boot0-floating/fixed.snapshot.json'), healthy);
  writeSnapshot(path.join(casesDir, '03-no-pour/bad.snapshot.json'), actual);
  writeSnapshot(path.join(casesDir, '03-no-pour/fixed.snapshot.json'), healthy);

  // Machine-check engine verdicts for every snapshot right after building.
  const expectedFails = {
    healthy: [], '01': ['V001', 'V003'], '02': ['V002', 'V003'], '03': ['V003'],
    '04': ['V004'], '05': ['V005'], '06': ['V006'],
  };
  for (const [key, expFail] of Object.entries(expectedFails)) {
    const snap = key === 'healthy' ? built.healthy : built[key];
    const rep = await checkSnapshot(snap);
    expect(rep.overall === (expFail.length ? 'FAIL' : 'PASS') && rep.errorIds.length === 0,
      `engine overall mismatch for ${key}: ${rep.overall} ${JSON.stringify(rep.results)}`);
    expect(JSON.stringify([...rep.failIds].sort()) === JSON.stringify(expFail),
      `engine failIds mismatch for ${key}: got ${JSON.stringify(rep.failIds)} expected ${JSON.stringify(expFail)}`);
  }
  console.log('engine verdict self-check passed for healthy + all 6 bad cases');

  // Standard file-bytes SHA-256 (sha256sum -c compatible), not the canonical JSON hash.
  const hbytes = fs.readFileSync(path.join(casesDir, '00-healthy.snapshot.json'));
  fs.writeFileSync(path.join(casesDir, '00-healthy.sha256.txt'), `${crypto.createHash('sha256').update(hbytes).digest('hex')}  cases/00-healthy.snapshot.json\n`, 'utf8');
    console.log('cases rebuilt in', tmpRoot);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    tmpRoot = null;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`build-cases: ${err.stack || err.message}`);
    process.exitCode = 1;
  });
}
