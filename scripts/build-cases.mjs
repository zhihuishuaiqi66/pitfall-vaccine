#!/usr/bin/env node
// Rebuild the four snapshot fixtures from the real STM32F103 Rev2 capture.
//
//   node scripts/build-cases.mjs
//
// Provenance (important, honest wording):
//   case 03 bad  = actual capture of the real Rev2 project (0 DRC errors, D006 no pour)
//   00 healthy   = case 03 bad + the "GND pour present" treatment applied at snapshot level
//   case 01 bad  = healthy + the real D004 finding that build.log recorded before the 3V3 fix
//   case 02 bad  = healthy + a minimal fault injection: U1.44 removed from BOOT0
// The transformations are recorded in each snapshot's `fixture` field.

import fs from 'node:fs';
import path from 'node:path';
import { captureSnapshot, REPO_ROOT, snapshotHash } from '../lib/snapshot.mjs';

const sourceProject = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project');
const sourceDesign = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/design.json');
const casesDir = path.join(REPO_ROOT, 'cases');

function writeSnapshot(file, snapshot) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  console.log(`wrote ${path.relative(REPO_ROOT, file)} (sha256 ${snapshotHash(snapshot).slice(0, 12)})`);
}

const actual = captureSnapshot(sourceProject, { designFile: sourceDesign });
console.log('actual capture:', {
  components: actual.stats.components,
  nets: actual.stats.nets,
  pins: actual.stats.pins,
  tracks: actual.stats.tracks,
  vias: actual.stats.vias,
  pours: actual.stats.pours,
  drcErrors: actual.stats.drcErrors,
  drcWarnings: actual.stats.drcWarnings,
  findings: actual.drc.findings.map((f) => f.code),
});

if (actual.stats.components !== 22) throw new Error('expected 22 components');
if (actual.stats.nets !== 13) throw new Error('expected 13 nets');
if (actual.stats.tracks !== 445 || actual.stats.vias !== 17) throw new Error('expected the post-fix copper counts');
if (actual.drc.findings.some((f) => f.code === 'D004')) throw new Error('actual capture must have no D004');
if (!actual.drc.findings.some((f) => f.code === 'D006')) throw new Error('actual capture should record D006 (no pour)');

// --- healthy reference: the repair target for all three vaccines -------------
const healthy = structuredClone(actual);
healthy.fixture = {
  kind: 'derived-treatment',
  derivedFrom: 'case 03 bad (actual capture)',
  treatment: 'GND pour present: D006 removed, pcb.pours=1, score +4 (D006 weight)',
};
healthy.drc.findings = healthy.drc.findings.filter((f) => f.code !== 'D006');
healthy.drc.warnings = healthy.drc.findings.filter((f) => f.level === 'warn').length;
healthy.drc.errors = healthy.drc.findings.filter((f) => f.level === 'error').length;
healthy.drc.score = Math.min(100, actual.drc.score + 4);
healthy.pcb.pours = 1;
healthy.stats.pours = 1;
healthy.stats.drcWarnings = healthy.drc.warnings;
healthy.stats.drcErrors = healthy.drc.errors;
healthy.stats.drcScore = healthy.drc.score;

// --- case 01: the real pre-fix D004 on 3V3 -----------------------------------
const c1 = structuredClone(healthy);
c1.fixture = {
  kind: 'derived-fault',
  derivedFrom: '00-healthy.snapshot.json',
  injectedFault: 'the D004 finding that the 2026-12-23 19:14 build recorded before the 3V3 fix',
};
c1.drc.findings.push({
  code: 'D004',
  level: 'error',
  msg: 'net "3V3" is not fully routed (16 pads in 11 disconnected groups)',
  net: '3V3',
  pads: 16,
});
c1.drc.errors = 1;
c1.drc.warnings = c1.drc.findings.filter((f) => f.level === 'warn').length;
c1.drc.score = Math.max(0, c1.drc.score - 12);
c1.stats.drcErrors = c1.drc.errors;
c1.stats.drcWarnings = c1.drc.warnings;
c1.stats.drcScore = c1.drc.score;

// --- case 02: a minimal BOOT0 fault injection --------------------------------
const c2 = structuredClone(healthy);
c2.fixture = {
  kind: 'derived-fault',
  derivedFrom: '00-healthy.snapshot.json',
  injectedFault: 'removed U1.44 (BOOT0) from the BOOT0 net; it is now listed as unconnected',
};
for (const key of ['nets', 'pcb.nets']) {
  const obj = key === 'nets' ? c2.nets : c2.pcb.nets;
  obj.BOOT0 = (obj.BOOT0 || []).filter((p) => p !== 'U1.44');
}
c2.unconnectedPins = [...new Set([...c2.unconnectedPins, 'U1.44'])].sort();
c2.stats.unconnectedPins = c2.unconnectedPins.length;

// --- write -------------------------------------------------------------------
writeSnapshot(path.join(casesDir, '00-healthy.snapshot.json'), healthy);
writeSnapshot(path.join(casesDir, '01-3v3-open/bad.snapshot.json'), c1);
writeSnapshot(path.join(casesDir, '02-boot0-floating/bad.snapshot.json'), c2);
writeSnapshot(path.join(casesDir, '03-no-pour/bad.snapshot.json'), actual);

fs.writeFileSync(path.join(casesDir, '00-healthy.sha256.txt'), `${snapshotHash(healthy)}\n`, 'utf8');
console.log('cases rebuilt.');
