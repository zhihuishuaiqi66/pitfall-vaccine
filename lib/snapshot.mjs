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
const P = require('../vendor/easyeda-eprj3-skill/parts.js');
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

// Parse an .esch2/.epcb2 record stream into documents. Each record is
// <header JSON>||<body JSON>| (an empty body is allowed). We only use this to
// read metadata that the netlist/DRC library does not expose: NO_CONNECT
// attributes and POUR/FILL records.
function readDocs(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
  const docs = [];
  let cur = null;
  for (const ln of lines) {
    const p = ln.indexOf('||');
    if (p < 0) continue;
    const head = JSON.parse(ln.slice(0, p));
    let text = ln.slice(p + 2);
    if (text.endsWith('|')) text = text.slice(0, -1);
    const body = text.trim() ? JSON.parse(text) : null;
    if (head.type === 'DOCHEAD') {
      cur = { head: { ...head, body }, recs: [] };
      docs.push(cur);
    } else if (cur) {
      cur.recs.push({ ...head, body });
    }
  }
  return docs;
}

/**
 * Return ["U1.3", "U1.4", ...] for every ATTR key=NO_CONNECT value=yes in the
 * SCH_PAGE documents.
 *
 * The NO_CONNECT ATTR's parentId is "<componentId>-<pinElementId>" (e.g.
 * b3b86d73ff9670c1-e13). The pin number lives in the referenced SYMBOL
 * document, as the "Pin Number" ATTR of that PIN element. Mapping is per
 * component's Symbol attribute, not guessed from coordinates.
 */
export function readNoConnectPins(schFile) {
  const docs = readDocs(schFile);
  const out = new Set();
  const pinNumberCache = new Map(); // symbol doc uuid -> Map(pin element id -> pin number)
  function pinNumbersFor(symUuid) {
    if (pinNumberCache.has(symUuid)) return pinNumberCache.get(symUuid);
    const sym = docs.find((d) => d.head.body?.docType === 'SYMBOL' && d.head.body?.uuid === symUuid);
    const map = new Map();
    if (sym) {
      for (const r of sym.recs) {
        if (r.type !== 'ATTR' || !r.body || r.body.key !== 'Pin Number') continue;
        const parent = r.body.parentId;
        if (parent) map.set(parent, r.body.value);
      }
    }
    pinNumberCache.set(symUuid, map);
    return map;
  }
  for (const doc of docs.filter((d) => d.head.body?.docType === 'SCH_PAGE')) {
    const designator = new Map();
    const symbol = new Map();
    for (const r of doc.recs) {
      if (r.type !== 'ATTR' || !r.body) continue;
      if (r.body.key === 'Designator' && r.body.parentId) designator.set(r.body.parentId, r.body.value);
      if (r.body.key === 'Symbol' && r.body.parentId) symbol.set(r.body.parentId, r.body.value);
    }
    for (const r of doc.recs) {
      if (r.type !== 'ATTR' || !r.body || r.body.key !== 'NO_CONNECT') continue;
      if (String(r.body.value).toLowerCase() !== 'yes') continue;
      const parent = String(r.body.parentId || '');
      const cut = parent.lastIndexOf('-');
      if (cut < 0) continue;
      const comp = parent.slice(0, cut);
      const pinEl = parent.slice(cut + 1);
      const ref = designator.get(comp);
      const symUuid = symbol.get(comp);
      if (!ref || !symUuid) continue;
      const pinNum = pinNumbersFor(symUuid).get(pinEl);
      if (pinNum === undefined) continue;
      out.add(`${ref}.${pinNum}`);
    }
  }
  return [...out].sort();
}

function polygonOf(path) {
  if (!Array.isArray(path) || !path.length) return null;
  const sub = Array.isArray(path[0]) ? path[0] : path;
  const pts = P.pathToPoints(sub);
  return pts.length >= 3 ? pts : null;
}

/**
 * Extract the main PCB document's POUR records (net, layer, valid polygon,
 * fill info) and any net-bearing FILL (copper) records. Empty when the board
 * has never had a pour/fill saved (the real Rev2 capture is in that state).
 */
export function readPourDetails(pcbFile) {
  const docs = readDocs(pcbFile);
  const main = docs.find((d) => d.head.body?.docType === 'PCB')
    || docs.find((d) => d.recs.some((r) => r.type === 'PAD_NET'));
  if (!main) return [];
  const out = [];
  for (const r of main.recs) {
    if (!r.body) continue;
    if (r.type === 'POUR') {
      const pts = polygonOf(r.body.path);
      out.push({
        kind: 'POUR',
        net: r.body.netName || '',
        layer: r.body.layerId ?? null,
        name: r.body.name ?? null,
        pourType: r.body.pourType ?? null,
        keepIsland: r.body.keepIsland ?? null,
        hasValidPolygon: !!pts,
        pointCount: pts ? pts.length : 0,
      });
    } else if (r.type === 'FILL' && r.body.netName) {
      const pts = polygonOf(r.body.path);
      out.push({
        kind: 'FILL',
        net: r.body.netName || '',
        layer: r.body.layerId ?? null,
        fillStyle: r.body.fillStyle ?? null,
        hasValidPolygon: !!pts,
        pointCount: pts ? pts.length : 0,
      });
    }
  }
  return out;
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
  const noConnectSet = new Set();
  const rawUnconnected = new Set();
  let pinCount = 0;
  let componentPins = 0;
  let powerFlagPins = 0;
  for (const sheet of all.perSheet) {
    pinCount += sheet.netlist.pinCount || 0;
    for (const c of sheet.netlist.components || []) {
      const n = (c.pins || []).length;
      if (c.power != null) powerFlagPins += n;
      else componentPins += n;
    }
    const nc = readNoConnectPins(sheet.file);
    for (const p of nc) noConnectSet.add(p);
    for (const n of sheet.netlist.nets || []) {
      const key = n.name;
      if (!netMap.has(key)) netMap.set(key, new Set());
      for (const p of n.pins || []) {
        netMap.get(key).add(`${p.ref}.${p.num}`);
        refs.add(p.ref);
      }
    }
    for (const p of sheet.netlist.unconnected || []) {
      rawUnconnected.add(`${p.ref}.${p.num}`);
      unconnected.add(`${p.ref}.${p.num}`);
      refs.add(p.ref);
    }
  }
  // A pin deliberately marked NO_CONNECT is a design decision, not an orphan.
  const noConnectPins = [...noConnectSet].sort();
  for (const p of noConnectSet) unconnected.delete(p);
  const nets = {};
  for (const name of [...netMap.keys()].sort()) {
    nets[name] = [...netMap.get(name)].sort();
  }
  const unconnectedPins = [...unconnected].sort();

  const pcb = all.pcb[0];
  const pcbFile = path.join(absProject, 'pcb', `${pcb.pcb}.epcb2`);
  const drc = runDrc(pcbFile, {
    rules: design.rules,
    pourNet,
    placedOnly: false,
    noConnect: noConnectSet,
  });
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
    noConnectPins,
    pcb: {
      count: 1,
      name: pcb.pcb,
      pads: drc.counts?.pads ?? null,
      tracks: drc.counts?.tracks ?? null,
      vias: drc.counts?.vias ?? null,
      pours: drc.counts?.pours ?? null,
      pourDetails: readPourDetails(pcbFile),
      nets: Object.fromEntries((pcb.netlist.nets || []).map((n) => [n.name, (n.pins || []).map((p) => `${p.ref}.${p.num}`).sort()])),
    },
    drc: {
      mode: drc.mode,
      skipped: drc.skipped || [],
      score: drc.score,
      errors: drc.errors,
      warnings: drc.warnings,
      findings,
    },
    stats: {
      components: refs.size,
      nets: Object.keys(nets).length,
      pins: pinCount,
      pinCount,
      componentPins,
      powerFlagPins,
      noConnectPins: noConnectPins.length,
      unconnectedPins: unconnectedPins.length,
      pads: drc.counts?.pads ?? null,
      tracks: drc.counts?.tracks ?? null,
      vias: drc.counts?.vias ?? null,
      pours: drc.counts?.pours ?? null,
      drcErrors: drc.errors,
      drcWarnings: drc.warnings,
      drcScore: drc.score,
    },
    fixture: { kind: 'actual-capture' },
  };
}

export function snapshotHash(snapshot) {
  return sha256(Buffer.from(stableJson(snapshot)));
}

// Hash of electrical content only: excludes source paths/hashes and fixture
// provenance (which differ when the same project is captured elsewhere).
export function contentHash(snapshot) {
  const copy = structuredClone(snapshot);
  delete copy.sources;
  delete copy.fixture;
  return sha256(Buffer.from(stableJson(copy)));
}

// JSON.stringify with object keys sorted recursively (snapshots are data only).
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
