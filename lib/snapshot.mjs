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

const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;
const naturalSort = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

function classifyComponentKind(ref, symbolTitle, value) {
  if (/^R\d+$/i.test(ref)) return 'resistor';
  if (/^C\d+$/i.test(ref)) return 'capacitor';
  if (/^L\d+$/i.test(ref)) return 'inductor';
  if (/^[XY]\d+$/i.test(ref)) return 'crystal';
  if (/^D\d+$/i.test(ref)) {
    return symbolTitle === 'LED' || /LED/i.test(String(value || '')) ? 'led' : 'diode';
  }
  if (/^U\d+$/i.test(ref)) return 'ic';
  if (/^(J|P|CN)\d+$/i.test(ref)) return 'connector';
  if (/^SW\d+$/i.test(ref)) return 'switch';
  return 'other';
}

/**
 * Extract a physical-component BOM (excluding power symbols and 0-pin sheet borders).
 *
 * Honest value provenance: some .esch2 exports (including this fixture's original
 * authoring script) leave instance Name/Value generic ("CAP"/"RES"/null) and keep the
 * parameter value in design.json parts[].value. Precedence is explicit and recorded
 * in each entry's `valueSource`:
 *   schematic.Value > schematic.Name (non-generic) > design.parts > schematic.DeviceName
 */
/**
 * Conservative part-number value inference for real LCEDA-Pro schematics that
 * carry no Value ATTR and no design.json. Only decodes well-defined MPN naming
 * conventions (never guesses generic strings). Returns string value or null.
 */
export function inferValueFromPartNumber(text, kind) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const s = text.trim().toUpperCase();
  if (kind === 'capacitor') {
    let code = null;
    // Samsung MLCC e.g. CL10C220JB8NNNC -> 220 = 22pF; CL21A106KAYNNNE -> 106 = 10uF
    let m = /^CL\d{2}[A-Z](\d{3})[A-Z]/.exec(s);
    if (m) code = m[1];
    // Yageo CC series ending in EIA-3 capacitance code e.g. CC0603KRX7R9BB104
    if (!code) { m = /^CC[A-Z0-9]*(\d{3})$/.exec(s); if (m) code = m[1]; }
    if (!code) return null;
    const pf = Number(code.slice(0, 2)) * Math.pow(10, Number(code[2]));
    if (!(pf > 0) || !Number.isFinite(pf)) return null;
    if (pf >= 1e6) return `${Number((pf / 1e6).toPrecision(6))}uF`;
    if (pf >= 1e3) return `${Number((pf / 1e3).toPrecision(6))}nF`;
    return `${Number(pf.toPrecision(6))}pF`;
  }
  if (kind === 'resistor') {
    // Uniohm thick-film e.g. 0603WAF1002T5E -> 1002 = 10kΩ; 0603WAF1001T5E -> 1001 = 1kΩ
    const m = /WAF(\d{4})T/.exec(s);
    if (!m) return null;
    const code = m[1];
    const ohm = Number(code.slice(0, 3)) * Math.pow(10, Number(code[3]));
    if (!(ohm >= 0) || !Number.isFinite(ohm)) return null;
    if (ohm >= 1e6) return `${Number((ohm / 1e6).toPrecision(6))}M`;
    if (ohm >= 1e3) return `${Number((ohm / 1e3).toPrecision(6))}k`;
    return `${Number(ohm.toPrecision(6))}R`;
  }
  return null;
}

export function readBom(sheets, designFile = null, nets = {}) {
  const designParts = new Map();
  if (designFile) {
    try {
      const d = JSON.parse(fs.readFileSync(path.resolve(designFile), 'utf8'));
      for (const p of (Array.isArray(d.parts) ? d.parts : [])) if (p && p.id) designParts.set(String(p.id), p);
    } catch { /* design parts are optional */ }
  }
  const pinToNet = new Map();
  for (const [net, list] of Object.entries(nets)) {
    for (const p of list) if (!pinToNet.has(p)) pinToNet.set(p, net);
  }
  const byRef = new Map();
  for (const sh of sheets) {
    const docs = readDocs(sh.file);
    const symbolTitleByUuid = new Map();
    const fpNameByUuid = new Map();
    for (const d of docs) {
      const dt = d.head.body?.docType;
      const meta = d.recs.find((r) => r.type === 'META')?.body;
      if (dt === 'SYMBOL' && d.head.body?.uuid && meta?.title) symbolTitleByUuid.set(d.head.body.uuid, meta.title);
      if (dt === 'FOOTPRINT') {
        const name = meta?.title || meta?.attributes?.Name || null;
        if (name) {
          if (d.head.body?.uuid) fpNameByUuid.set(d.head.body.uuid, name);
          if (d.head.id) fpNameByUuid.set(d.head.id, name);
        }
      }
    }
    const refToCid = new Map();
    const directAttrs = new Map();
    const compBodies = new Map();
    for (const doc of docs.filter((d) => d.head.body?.docType === 'SCH_PAGE')) {
      for (const r of doc.recs) {
        if (r.type === 'COMPONENT' && r.id) compBodies.set(r.id, r.body || {});
        if (r.type === 'ATTR' && r.body?.key === 'Designator' && r.body.parentId) {
          refToCid.set(String(r.body.value), String(r.body.parentId));
        }
      }
      for (const r of doc.recs) {
        if (r.type !== 'ATTR' || !r.body) continue;
        const pid = String(r.body.parentId || '');
        if (!directAttrs.has(pid)) directAttrs.set(pid, {});
        directAttrs.get(pid)[r.body.key] = r.body.value;
      }
    }
    for (const c of (sh.netlist.components || [])) {
      if (c.power != null || !c.ref) continue;
      const ref = String(c.ref);
      if (!ref || ref.includes('?')) continue; // skip un-annotated placeholders like '?' / 'R?'
      const pins = (c.pins || [])
        .map((p) => String(p && typeof p === 'object' ? (p.num ?? p.number ?? p) : p))
        .filter(Boolean)
        .sort(naturalSort);
      if (!pins.length) continue;
      if (byRef.has(ref)) continue;
      const cid = refToCid.get(ref);
      const attrs = (cid && directAttrs.get(cid)) || {};
      if (String(attrs['Add into BOM'] || '').toLowerCase() === 'no' || String(attrs['Convert to PCB'] || '').toLowerCase() === 'no') continue;
      const compBody = (cid && compBodies.get(cid)) || {};
      const dp = designParts.get(ref) || null;
      const symbolTitle = symbolTitleByUuid.get(c.symbolUuid) || null;
      let deviceName = null;
      try { if (compBody.attrs?.DeviceName) deviceName = JSON.parse(compBody.attrs.DeviceName).name || null; } catch { /* ignore */ }

      let value = null;
      let valueSource = 'none';
      const kindHint = classifyComponentKind(ref, symbolTitle, null);
      if (isNonEmptyStr(attrs.Value)) {
        value = String(attrs.Value); valueSource = 'schematic.Value';
      } else if (isNonEmptyStr(attrs.Name) && !['CAP', 'RES', 'IND', 'LED'].includes(String(attrs.Name).toUpperCase())) {
        value = String(attrs.Name); valueSource = 'schematic.Name';
      } else if (isNonEmptyStr(dp?.value)) {
        value = String(dp.value); valueSource = 'design.parts';
      } else if (isNonEmptyStr(deviceName) && !['CAP', 'RES'].includes(String(deviceName).toUpperCase())) {
        value = deviceName; valueSource = 'schematic.DeviceName';
      } else {
        const mpnAttr = isNonEmptyStr(attrs['Manufacturer Part']) ? String(attrs['Manufacturer Part']) : null;
        const inferred = inferValueFromPartNumber(mpnAttr || symbolTitle, kindHint);
        if (inferred !== null) { value = inferred; valueSource = 'mpn-pattern'; }
      }

      let footprint = fpNameByUuid.get(attrs.Footprint) || null;
      if (!footprint && isNonEmptyStr(dp?.footprint)) footprint = String(dp.footprint);
      if (!footprint && typeof compBody.attrs?.FootprintName === 'string' && compBody.attrs.FootprintName) {
        try { footprint = JSON.parse(compBody.attrs.FootprintName).name || null; } catch { /* ignore */ }
      }
      const lcsc = isNonEmptyStr(attrs['Supplier Part']) ? String(attrs['Supplier Part']) : (isNonEmptyStr(dp?.lcsc) ? String(dp.lcsc) : null);
      const mpn = isNonEmptyStr(attrs['Manufacturer Part']) ? String(attrs['Manufacturer Part']) : (isNonEmptyStr(dp?.ic) ? String(dp.ic) : null);
      const pinNets = {};
      for (const p of pins) pinNets[p] = pinToNet.get(`${ref}.${p}`) || null;
      byRef.set(ref, {
        ref,
        kind: classifyComponentKind(ref, symbolTitle, value),
        symbol: symbolTitle || (typeof dp?.symbol === 'string' ? dp.symbol : null),
        value,
        valueSource,
        footprint,
        lcsc,
        partNumber: mpn,
        pins,
        pinNets,
      });
    }
  }
  return [...byRef.values()].sort((a, b) => naturalSort(a.ref, b.ref));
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
  const bom = readBom(
    all.perSheet.map((s) => ({ file: s.file, netlist: s.netlist })),
    options.designFile || null,
    nets,
  );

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
      bomValuePolicy: 'bom[].valueSource: schematic.Value > schematic.Name(非泛型) > design.parts > schematic.DeviceName(非泛型) > mpn-pattern(限定料号规则推断)',
    },
    components: [...refs].sort(),
    bom,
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
  if (copy.project && typeof copy.project === 'object') delete copy.project.source;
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
