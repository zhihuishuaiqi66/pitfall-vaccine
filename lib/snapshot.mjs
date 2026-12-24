// Build a small, deterministic snapshot of what the project *actually is*.
// The snapshot is the "medical record" the vaccines (guards) read.
//
// Heavy lifting is done by the vendored MIT easyeda-eprj3-skill libraries:
//   - netlist.js : schematic netlist + PCB pad-net netlist
//   - drc.js     : deterministic DRC (D004 unrouted net, D006 missing pour, ...)

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const N = require('../vendor/easyeda-eprj3-skill/netlist.js');
const { runDrc } = require('../vendor/easyeda-eprj3-skill/drc.js');

export const SNAPSHOT_SCHEMA = 'pitfall-vaccine.snapshot.v1';
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkFiles(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, base, out);
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function readRules(designFile) {
  if (!designFile) return { rules: {}, source: null };
  const abs = path.resolve(designFile);
  const design = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const dr = design.pcb?.rules || {};
  const rules = {};
  const map = {
    clearance: 'clearance',
    trackWidth: 'minTrack',
    edgeClearance: 'edge',
    minDrill: 'minDrill',
    minRing: 'minRing',
    minAngle: 'minAngle',
  };
  for (const [from, to] of Object.entries(map)) {
    if (dr[from] !== undefined) rules[to] = dr[from];
  }
  return {
    rules,
    source: {
      path: toPosix(path.relative(REPO_ROOT, abs)),
      sha256: sha256(fs.readFileSync(abs)),
    },
  };
}

/**
 * Capture a pitfall-vaccine.snapshot.v1 from an offline .eprj3 folder project.
 *
 * @param {string} projectDir folder containing <name>.eprj3 plus sch/ and pcb/
 * @param {{designFile?: string|null, pourNet?: string}} [options]
 *
 * designFile is optional. When supplied, its pcb.rules become the DRC rules
 * (the same mapping the eprj3 skill's design-aware DRC uses).
 */
export function captureSnapshot(projectDir, options = {}) {
  const absProject = path.resolve(projectDir);
  const design = readRules(options.designFile || null);
  const pourNet = options.pourNet || 'GND';
  const all = N.projectNetlist(absProject);
  if (!all.perSheet.length) throw new Error(`no schematic pages found in ${absProject}`);
  if (!all.pcb.length) throw new Error(`no PCB found in ${absProject}`);

  // Net name -> sorted ["U1.44", ...]. Merge across sheets if there are several.
  const netMap = new Map();
  const refs = new Set();
  const unconnected = new Set();
  let pinCount = 0;
  for (const sheet of all.perSheet) {
    pinCount += sheet.netlist.pinCount || 0;
    for (const n of sheet.netlist.nets || []) {
      const key = n.name;
      if (!netMap.has(key)) netMap.set(key, new Set());
      for (const p of n.pins || []) {
        netMap.get(key).add(`${p.ref}.${p.num}`);
        refs.add(p.ref);
      }
    }
    for (const p of sheet.netlist.unconnected || []) {
      unconnected.add(`${p.ref}.${p.num}`);
      refs.add(p.ref);
    }
  }
  const nets = {};
  for (const name of [...netMap.keys()].sort()) {
    nets[name] = [...netMap.get(name)].sort();
  }
  const unconnectedPins = [...unconnected].sort();

  const pcb = all.pcb[0];
  const pcbFile = path.join(absProject, 'pcb', `${pcb.pcb}.epcb2`);
  const drc = runDrc(pcbFile, { rules: design.rules, pourNet });
  const findings = (drc.findings || []).map((f) => {
    const out = { code: f.code, level: f.level, msg: f.msg };
    for (const k of ['net', 'pads', 'ref', 'at']) if (f[k] !== undefined) out[k] = f[k];
    return out;
  });

  const files = walkFiles(absProject).map((rel) => ({ path: rel, sha256: sha256(fs.readFileSync(path.join(absProject, rel))) }));

  return {
    schema: SNAPSHOT_SCHEMA,
    project: {
      name: all.project.name || path.basename(absProject),
      source: toPosix(path.relative(REPO_ROOT, absProject)),
    },
    sources: {
      projectFiles: files,
      design: design.source,
      rulesUsed: design.rules,
      pourNet,
      generatedBy: 'pitfall-vaccine snapshot (offline eprj3 parser + DRC)',
    },
    components: [...refs].sort(),
    nets,
    unconnectedPins,
    pcb: {
      count: 1,
      name: pcb.pcb,
      pads: drc.counts?.pads ?? null,
      tracks: drc.counts?.tracks ?? null,
      vias: drc.counts?.vias ?? null,
      pours: drc.counts?.pours ?? null,
      nets: Object.fromEntries((pcb.netlist.nets || []).map((n) => [n.name, (n.pins || []).map((p) => `${p.ref}.${p.num}`).sort()])),
    },
    drc: {
      mode: drc.mode,
      score: drc.score,
      errors: drc.errors,
      warnings: drc.warnings,
      findings,
    },
    stats: {
      components: refs.size,
      nets: Object.keys(nets).length,
      pins: pinCount,
      unconnectedPins: unconnectedPins.length,
      pads: drc.counts?.pads ?? null,
      tracks: drc.counts?.tracks ?? null,
      vias: drc.counts?.vias ?? null,
      pours: drc.counts?.pours ?? null,
      drcErrors: drc.errors,
      drcWarnings: drc.warnings,
      drcScore: drc.score,
    },
  };
}

export function snapshotHash(snapshot) {
  return sha256(Buffer.from(stableJson(snapshot)));
}

// JSON.stringify with object keys sorted recursively (snapshots are data only).
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
