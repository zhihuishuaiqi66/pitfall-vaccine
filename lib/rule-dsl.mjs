// Declarative JSON rule DSL ("vaccine rules") — safe alternative to running
// model-authored JavaScript directly.
//
// Guarantees:
//   - No eval / Function / import. Pure interpretation over a snapshot.
//   - Strict schema whitelist on rule fields AND every AST node field: a typo
//     like "mincount" is rejected at load/admission time instead of being
//     silently ignored.
//   - Bounded complexity (max depth 8, max 64 nodes) so rules always terminate.
//   - Explicit units: capacitance strings MUST carry a unit ("22pF", "10uF");
//     bare strings like "22" are rejected as ambiguous (anti-unit-mistake).
//
// Protocol: `when` is the FAULT condition. `when === true` -> vaccine FAIL.

export const RULE_DSL_SCHEMA = 'pitfall-vaccine.rule.v1';

const CAP_UNITS = { F: 1, pF: 1e-12, nF: 1e-9, uF: 1e-6, 'µF': 1e-6, mF: 1e-3 };
const R_MULTIPLIERS = { '': 1, p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/**
 * Parse an engineering value into base SI units (Ohm for 'R', Farad for 'C').
 * Returns null when unparseable or negative. Never guesses a unitless cap string.
 */
export function parseUnitValue(raw, kind) {
  if (kind !== 'R' && kind !== 'C') throw new Error(`parseUnitValue kind must be R or C, got ${kind}`);
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    if (kind === 'C' && raw > 1) return null; // a bare numeric cap >1 F is almost certainly a unit mistake
    return raw;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const num = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?';
  const clean = (x) => (Number.isFinite(x) && x >= 0 ? Number(x.toPrecision(15)) : null);
  if (kind === 'C') {
    const m = new RegExp(`^(${num})\\s*(pF|nF|uF|µF|mF|F)$`).exec(s);
    if (!m) return null;
    return clean(Number(m[1]) * CAP_UNITS[m[2]]);
  }
  // Resistance: allow trailing ohm symbols, "10R" / "4R7", or engineering prefix.
  let r = s.replace(/(Ω|ohms?)\s*$/i, '').trim();
  if (/^\d+(?:\.\d+)?R\d+$/i.test(r)) {
    r = r.replace(/R/i, '.');
    return clean(Number(r));
  }
  r = r.replace(/R$/i, '').trim();
  const m = new RegExp(`^(${num})\\s*([pnuµmkKMG]?)$`).exec(r);
  if (!m) return null;
  return clean(Number(m[1]) * R_MULTIPLIERS[m[2]]);
}

export function formatOhm(ohms) {
  if (ohms === null || ohms === undefined) return '?';
  if (ohms === 0) return '0Ω';
  if (ohms >= 1e6) return `${Number((ohms / 1e6).toPrecision(4))}MΩ`;
  if (ohms >= 1e3) return `${Number((ohms / 1e3).toPrecision(4))}kΩ`;
  return `${Number(ohms.toPrecision(4))}Ω`;
}

export function formatFarad(farads) {
  if (farads === null || farads === undefined) return '?';
  if (farads === 0) return '0F';
  if (farads >= 1e-3) return `${Number((farads * 1e3).toPrecision(4))}mF`;
  if (farads >= 1e-6) return `${Number((farads * 1e6).toPrecision(4))}µF`;
  if (farads >= 1e-9) return `${Number((farads * 1e9).toPrecision(4))}nF`;
  return `${Number((farads * 1e12).toPrecision(4))}pF`;
}

function findingNetExact(f) {
  if (f && Object.prototype.hasOwnProperty.call(f, 'net') && f.net !== undefined) return f.net;
  const m = /net\s+(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_+\-]+))/.exec(String(f?.msg || ''));
  return m ? (m[1] || m[2] || m[3]) : null;
}

function matchDrc(snapshot, code, net) {
  const findings = Array.isArray(snapshot?.drc?.findings) ? snapshot.drc.findings : [];
  return findings.filter((f) => f && f.code === code && (net === undefined || findingNetExact(f) === net));
}

function cmpNumber(actual, min, max) {
  if (min !== undefined && actual < min) return false;
  if (max !== undefined && actual > max) return false;
  return true;
}

function countOk(n, minCount, maxCount) {
  const lo = minCount === undefined ? 0 : minCount;
  if (n < lo) return false;
  if (maxCount !== undefined && n > maxCount) return false;
  return true;
}

function countRangeText(minCount, maxCount) {
  return `数量 ∈ [${minCount === undefined ? 0 : minCount}, ${maxCount === undefined ? '∞' : maxCount}]`;
}

// Build pin-pairs for a component ref from snapshot.nets (the connectivity source
// of truth), using bom[].pins as an optional pin-number hint.
function netPinsForRef(snapshot, ref, targetNet) {
  const list = Array.isArray(snapshot?.nets?.[targetNet]) ? snapshot.nets[targetNet] : [];
  const prefix = `${ref}.`;
  const out = new Set();
  for (const p of list) {
    if (typeof p === 'string' && p.startsWith(prefix)) out.add(p.slice(prefix.length));
  }
  return [...out].sort();
}

function bomItems(snapshot) {
  return Array.isArray(snapshot?.bom) ? snapshot.bom : null;
}

// Match passive components bridging netA and netB; check value bounds when given.
function passiveBetween(snapshot, a, refPrefix, kindLabel, unitKind, fmt, args) {
  const { netA, netB, min, max, minCount, maxCount } = args;
  const minV = min !== undefined ? parseUnitValue(min, unitKind) : undefined;
  const maxV = max !== undefined ? parseUnitValue(max, unitKind) : undefined;
  const bom = bomItems(snapshot);
  const refs = new Set();
  const byRef = new Map();
  if (bom) {
    for (const c of bom) {
      if (!c || typeof c.ref !== 'string') continue;
      const isKind = kindLabel === 'capacitor' ? c.kind === 'capacitor' : c.kind === 'resistor';
      const isPrefix = typeof c.ref === 'string' && c.ref.startsWith(refPrefix);
      if (isKind || (c.kind === undefined && isPrefix)) {
        refs.add(c.ref);
        byRef.set(c.ref, c);
      }
    }
  }
  // Legacy snapshot fallback (no bom array): discover refs from net pins.
  if (!bom) {
    for (const net of [netA, netB]) {
      for (const pin of (Array.isArray(snapshot?.nets?.[net]) ? snapshot.nets[net] : [])) {
        const m = new RegExp(`^(${refPrefix}\\d+)\\.(.+)$`).exec(String(pin));
        if (m) refs.add(m[1]);
      }
    }
  }
  const good = [];
  const badNotes = [];
  let candidatePairs = 0;
  for (const ref of [...refs].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))) {
    const comp = byRef.get(ref);
    const pins1 = comp && Array.isArray(comp.pins) && comp.pins.length
      ? comp.pins.map(String).filter((p) => netPinsForRef(snapshot, ref, netA).includes(p))
      : netPinsForRef(snapshot, ref, netA);
    const pins2Set = new Set(netPinsForRef(snapshot, ref, netB));
    for (const p1 of pins1) {
      for (const p2 of pins2Set) {
        if (p1 === p2) continue;
        candidatePairs++;
        const rawVal = comp ? comp.value : undefined;
        const v = (minV !== undefined || maxV !== undefined) ? parseUnitValue(rawVal, unitKind) : null;
        if ((minV !== undefined || maxV !== undefined) && v === null) {
          badNotes.push(`${ref}（${p1}–${p2}）数值无法解析或单位不明：value=${JSON.stringify(rawVal ?? null)}`);
        } else if (!cmpNumber(v, minV, maxV)) {
          badNotes.push(`${ref}（${p1}–${p2}）值 ${fmt(v)} 超出要求区间 [${min !== undefined ? fmt(minV) : '-∞'}, ${max !== undefined ? fmt(maxV) : '+∞'}]（原始值 ${JSON.stringify(rawVal)}）`);
        } else {
          good.push(`${ref}(${v !== null ? fmt(v) : (rawVal ?? '?')}) ${p1}–${p2}`);
        }
      }
    }
  }
  // Each (p1, p2) pair with p1 in netA and p2 in netB is generated once; group by
  // resistor ref so a 2-pin component counts as one component, not pin-pair permutations.
  const uniqueGood = [...new Map(good.map((g) => [g.split(' ')[0], g])).values()];
  const uniqueBad = [...new Set(badNotes)];
  const nGood = uniqueGood.length;
  const ok = countOk(nGood, minCount, maxCount);
  const head = `${netA} ↔ ${netB} 合格${kindLabel === 'capacitor' ? '电容' : '电阻'} ${nGood} 个（${countRangeText(minCount, maxCount)}）`;
  const notes = [head + (uniqueGood.length ? `：${uniqueGood.join('、')}` : ''), ...uniqueBad.slice(0, 6)];
  if (candidatePairs === 0) notes.push(`${netA} 与 ${netB} 之间没有两不同引脚分别落网的${kindLabel === 'capacitor' ? '电容' : '电阻'}候选`);
  return { ok, notes, matched: uniqueGood.map((s) => s.split('(')[0]) };
}

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isPinList = (v) => Array.isArray(v) && v.length > 0 && v.every(isStr) && new Set(v).size === v.length;
const isNonNegInt = (v) => Number.isInteger(v) && v >= 0;

const F = {
  str: (optional = false) => ({ optional, check: (v) => (isStr(v) && v.length <= 200 ? null : '必须是非空字符串（<=200 字符）') }),
  pinList: () => ({ optional: false, check: (v) => (isPinList(v) ? null : '必须是非空且不重复的引脚字符串数组，如 ["U1.44"]') }),
  code: () => ({ optional: false, check: (v) => (/^[A-Z]\d{3,4}$/.test(v) ? null : '必须形如 D004 / D006') }),
  posInt: (optional = false) => ({ optional, check: (v) => (Number.isInteger(v) && v >= 1 ? null : '必须是 >=1 的整数') }),
  count: (optional = true) => ({ optional, check: (v) => (isNonNegInt(v) ? null : '必须是 >=0 的整数') }),
  unit: (kind) => ({
    optional: true,
    check: (v) => {
      if (parseUnitValue(v, kind) === null) {
        return kind === 'C'
          ? '电容值须带明确单位（如 "5pF"、"100nF"、"10uF"）或 0..1 的法拉数字；禁止无单位裸字符串'
          : '电阻值须可解析（如 1000、"1k"、"4.7kΩ"、"10R"）';
      }
      return null;
    },
  }),
  minMaxOrder: (obj, kind) => {
    const lo = obj.min !== undefined ? parseUnitValue(obj.min, kind) : undefined;
    const hi = obj.max !== undefined ? parseUnitValue(obj.max, kind) : undefined;
    if (lo !== undefined && hi !== undefined && lo > hi) return `min 不能大于 max（解析后 ${lo} > ${hi}）`;
    return null;
  },
};

const OP_SPECS = {
  all: {
    fields: { of: { combinator: 'array' } },
    desc: (n) => `同时满足（${n.of.map(describeNode).join('；')}）`,
    eval: (snapshot, n) => {
      const r = n.of.map((c) => evaluateNode(c, snapshot));
      const fails = r.filter((x) => !x.ok);
      return fails.length === 0
        ? { ok: true, notes: r.flatMap((x) => x.notes).slice(0, 8) }
        : { ok: false, notes: [`all 仅 ${r.length - fails.length}/${r.length} 个子条件成立`, ...fails.flatMap((x) => x.notes)] };
    },
  },
  any: {
    fields: { of: { combinator: 'array' } },
    desc: (n) => `满足任一（${n.of.map(describeNode).join('；')}）`,
    eval: (snapshot, n) => {
      const r = n.of.map((c) => evaluateNode(c, snapshot));
      const oks = r.filter((x) => x.ok);
      return oks.length > 0
        ? { ok: true, notes: oks.flatMap((x) => x.notes) }
        : { ok: false, notes: [`any 没有任何子条件成立`, ...r.flatMap((x) => x.notes)] };
    },
  },
  not: {
    fields: { of: { combinator: 'single' } },
    desc: (n) => `不满足（${describeNode(n.of)}）`,
    eval: (snapshot, n) => {
      const r = evaluateNode(n.of, snapshot);
      return r.ok
        ? { ok: false, notes: [`子条件成立，取反后 not 条件不成立（该分支不判异常）`, ...r.notes] }
        : { ok: true, notes: r.notes.length ? r.notes : ['被否定的子条件不成立，not 条件成立'] };
    },
  },
  drc_has: {
    fields: { code: F.code(), net: F.str(true) },
    desc: (n) => `DRC 报告 ${n.code}${n.net ? `（网络 ${n.net}）` : ''}`,
    eval: (snapshot, n) => {
      const hits = matchDrc(snapshot, n.code, n.net);
      const ok = hits.length > 0;
      return {
        ok,
        notes: [ok
          ? `DRC ${n.code}${n.net ? `(${n.net})` : ''} 命中 ${hits.length} 条：${hits.slice(0, 3).map((f) => f.msg).join(' | ')}`
          : `DRC 无 ${n.code}${n.net ? `（网络 ${n.net}）` : ''} 报告`],
      };
    },
  },
  drc_clean: {
    fields: { code: F.code(), net: F.str(true) },
    desc: (n) => `DRC 未跳过 ${n.code} 且无 ${n.code}${n.net ? `（网络 ${n.net}）` : ''} 报告`,
    eval: (snapshot, n) => {
      const skipped = Array.isArray(snapshot?.drc?.skipped) ? snapshot.drc.skipped : [];
      const isSkipped = skipped.includes(n.code);
      const hits = matchDrc(snapshot, n.code, n.net);
      const ok = !isSkipped && hits.length === 0;
      return {
        ok,
        notes: [isSkipped
          ? `DRC 跳过了 ${n.code}（drc.skipped=${JSON.stringify(skipped)}），不能视为检查通过`
          : ok
            ? `DRC ${n.code} 已执行且 0 命中`
            : `DRC ${n.code}${n.net ? `(${n.net})` : ''} 有 ${hits.length} 条：${hits.slice(0, 2).map((f) => f.msg).join(' | ')}`],
      };
    },
  },
  tracks_min: {
    fields: { value: F.posInt() },
    desc: (n) => `PCB 走线段数 ≥ ${n.value}`,
    eval: (snapshot, n) => {
      const t = snapshot?.pcb?.tracks;
      const ok = Number.isInteger(t) && t >= n.value;
      return { ok, notes: [`pcb.tracks=${JSON.stringify(t)}（要求正整数且 ≥ ${n.value}）`] };
    },
  },
  pour_on_net: {
    fields: { net: F.str() },
    desc: (n) => `存在网络为 ${n.net} 且多边形有效的 POUR 铺铜记录（不计 FILL）`,
    eval: (snapshot, n) => {
      const pours = snapshot?.pcb?.pours;
      const details = snapshot?.pcb?.pourDetails;
      const target = Array.isArray(details) ? details.filter((p) => p && p.kind === 'POUR' && p.net === n.net && p.hasValidPolygon === true) : [];
      const ok = Number.isInteger(pours) && pours > 0 && target.length > 0;
      const nets = Array.isArray(details) ? [...new Set(details.map((d) => d?.net).filter(Boolean))] : [];
      return {
        ok,
        notes: [`${n.net} 有效 POUR=${target.length} 条（pcb.pours=${JSON.stringify(pours)}，pourDetails 内网络=${nets.join(',') || '无'}；FILL 不计入）`],
      };
    },
  },
  pin_in_net: {
    fields: { pin: F.str(), net: F.str() },
    desc: (n) => `引脚 ${n.pin} 在网络 ${n.net} 中`,
    eval: (snapshot, n) => {
      const arr = Array.isArray(snapshot?.nets?.[n.net]) ? snapshot.nets[n.net] : [];
      const ok = arr.includes(n.pin);
      return { ok, notes: [`${n.pin} ${ok ? '属于' : '不属于'}网络 ${n.net}（该网 ${arr.length} 脚）`] };
    },
  },
  pin_connected: {
    fields: { pin: F.str() },
    desc: (n) => `引脚 ${n.pin} 连在至少一个网络上`,
    eval: (snapshot, n) => {
      const nets = snapshot?.nets && typeof snapshot.nets === 'object' ? snapshot.nets : {};
      const on = Object.keys(nets).filter((k) => Array.isArray(nets[k]) && nets[k].includes(n.pin));
      return { ok: on.length > 0, notes: [`${n.pin} 所在网络：${on.join(', ') || '（未连任何网络）'}`] };
    },
  },
  nets_disjoint: {
    fields: { netA: F.str(), netB: F.str() },
    desc: (n) => `网络 ${n.netA} 与 ${n.netB} 没有公共节点（不相短路）`,
    eval: (snapshot, n) => {
      const a = Array.isArray(snapshot?.nets?.[n.netA]) ? snapshot.nets[n.netA] : [];
      const b = new Set(Array.isArray(snapshot?.nets?.[n.netB]) ? snapshot.nets[n.netB] : []);
      const common = a.filter((p) => b.has(p));
      return { ok: common.length === 0, notes: [`${n.netA} ∩ ${n.netB} 公共节点 = ${common.length ? common.join(',') : '无'}（共 ${common.length} 个）`] };
    },
  },
  pcb_pins_present: {
    fields: { net: F.str(), pins: F.pinList() },
    desc: (n) => `PCB 焊盘网表 pcb.nets.${n.net} 包含 ${n.pins.join('、')}`,
    eval: (snapshot, n) => {
      const pn = snapshot?.pcb?.nets;
      const arr = pn && typeof pn === 'object' && Array.isArray(pn[n.net]) ? pn[n.net] : null;
      const missing = arr ? n.pins.filter((p) => !arr.includes(p)) : n.pins;
      const ok = arr !== null && missing.length === 0;
      return { ok, notes: [arr ? `pcb.nets.${n.net}（${arr.length} 脚）缺：${missing.join(', ') || '无'}` : `快照缺少 pcb.nets.${n.net} 数组，无法核对 PCB 侧焊盘`] };
    },
  },
  pull_resistor: {
    fields: {
      net: F.str(), toNet: F.str(), min: F.unit('R'), max: F.unit('R'),
      minCount: F.count(), maxCount: F.count(), targetPin: F.str(true),
    },
    desc: (n) => {
      const lo = n.min !== undefined ? fmtBound(n.min, 'R') : '-∞';
      const hi = n.max !== undefined ? fmtBound(n.max, 'R') : '+∞';
      return `${n.net} 到 ${n.toNet} 之间阻值在 [${lo}, ${hi}] 的接地/偏置电阻${countRangeText(n.minCount === undefined ? 1 : n.minCount, n.maxCount)}${n.targetPin ? `，且 ${n.targetPin} 在 ${n.net} 且不直连 ${n.toNet}` : ''}，且 ${n.net} 与 ${n.toNet} 无直接公共短路节点`;
    },
    eval: (snapshot, n) => {
      const merged = { ...n, minCount: n.minCount === undefined ? 1 : n.minCount };
      const r = passiveBetween(snapshot, n.net, 'R', 'resistor', 'R', formatOhm, { ...merged, netA: n.net, netB: n.toNet });
      const a = Array.isArray(snapshot?.nets?.[n.net]) ? snapshot.nets[n.net] : [];
      const b = new Set(Array.isArray(snapshot?.nets?.[n.toNet]) ? snapshot.nets[n.toNet] : []);
      const common = a.filter((p) => b.has(p));
      const notes = [...r.notes];
      let ok = r.ok;
      if (common.length) { ok = false; notes.push(`直接短路：${n.net} ∩ ${n.toNet} = ${common.join(',')}`); }
      if (n.targetPin) {
        const pinOk = a.includes(n.targetPin) && !b.has(n.targetPin);
        notes.push(`${n.targetPin} ${pinOk ? '已在目标网络且未直连对端网络' : `不在 ${n.net} 或直连 ${n.toNet}`}`);
        if (!pinOk) ok = false;
      }
      return { ok, notes };
    },
  },
  cap_between_nets: {
    fields: {
      netA: F.str(), netB: F.str(), min: F.unit('C'), max: F.unit('C'),
      minCount: F.count(), maxCount: F.count(),
    },
    desc: (n) => {
      const lo = n.min !== undefined ? fmtBound(n.min, 'C') : '-∞';
      const hi = n.max !== undefined ? fmtBound(n.max, 'C') : '+∞';
      return `${n.netA} 与 ${n.netB} 之间容值在 [${lo}, ${hi}] 的电容${countRangeText(n.minCount === undefined ? 1 : n.minCount, n.maxCount)}（缺省 minCount=1）`;
    },
    eval: (snapshot, n) => passiveBetween(snapshot, n.netA, 'C', 'capacitor', 'C', formatFarad, { ...n, minCount: n.minCount === undefined ? 1 : n.minCount }),
  },
  bom_count: {
    fields: { kind: F.str(true), refPrefix: F.str(true), net: F.str(true), minCount: F.count(), maxCount: F.count() },
    desc: (n) => {
      const cond = [n.kind ? `kind=${n.kind}` : '', n.refPrefix ? `位号前缀 ${n.refPrefix}` : '', n.net ? `有引脚在网络 ${n.net}` : ''].filter(Boolean).join('，') || '所有 BOM 器件';
      return `满足 ${cond} 的器件数${countRangeText(n.minCount === undefined ? 1 : n.minCount, n.maxCount)}`;
    },
    eval: (snapshot, n) => {
      const bom = bomItems(snapshot);
      if (!bom) return { ok: false, notes: ['快照缺少 bom 数组，无法执行 bom_count'] };
      const matched = bom.filter((c) => {
        if (!c || typeof c.ref !== 'string') return false;
        if (n.kind && c.kind !== n.kind) return false;
        if (n.refPrefix && !c.ref.startsWith(n.refPrefix)) return false;
        if (n.net) {
          const netArr = Array.isArray(snapshot?.nets?.[n.net]) ? snapshot.nets[n.net] : [];
          if (!netArr.some((p) => typeof p === 'string' && p.startsWith(`${c.ref}.`))) return false;
        }
        return true;
      });
      const ok = countOk(matched.length, n.minCount === undefined ? 1 : n.minCount, n.maxCount);
      return { ok, notes: [`匹配器件 ${matched.length} 个（${countRangeText(n.minCount, n.maxCount)}）：${matched.slice(0, 12).map((c) => c.ref).join(', ')}`] };
    },
  },
};

function fmtBound(v, kind) {
  return typeof v === 'string' ? v : formatUnitShort(v, kind);
}
function formatUnitShort(v, kind) {
  return kind === 'C' ? formatFarad(v) : formatOhm(v);
}

export function describeNode(node) {
  return OP_SPECS[node.op]?.desc(node) || `未知算子 ${node.op}`;
}

export function describeRule(rule) {
  return describeNode(rule.when || rule);
}

export function validateNode(node, depth = 1, ctx = { nodes: 0, depth: 1 }) {
  ctx.nodes += 1;
  if (depth > 8) return `规则嵌套深度超过上限 8（第 ${depth} 层）`;
  if (ctx.nodes > 64) return `规则节点总数超过上限 64`;
  if (!node || typeof node !== 'object' || Array.isArray(node)) return 'AST 节点必须是对象';
  if (typeof node.op !== 'string' || !OP_SPECS[node.op]) {
    return `未知算子 ${JSON.stringify(node.op)}（合法算子：${Object.keys(OP_SPECS).join(', ')}）`;
  }
  const spec = OP_SPECS[node.op];
  const allowed = new Set(['op', ...Object.keys(spec.fields)]);
  for (const k of Object.keys(node)) {
    if (!allowed.has(k)) return `算子 ${node.op} 不允许字段 "${k}"（允许的字段：${[...allowed].join(', ')}）`;
  }
  for (const [k, rule] of Object.entries(spec.fields)) {
    if (node[k] === undefined) {
      if (rule.optional) continue;
      return `算子 ${node.op} 缺少必填字段 "${k}"`;
    }
    if (rule.combinator === 'array') {
      if (!Array.isArray(node[k]) || node[k].length === 0) return `算子 ${node.op}：of 必须是非空节点数组`;
      for (let i = 0; i < node[k].length; i++) {
        const childErr = validateNode(node[k][i], depth + 1, ctx);
        if (childErr) return `算子 ${node.op} of[${i}]：${childErr}`;
      }
      continue;
    }
    if (rule.combinator === 'single') {
      if (!node[k] || typeof node[k] !== 'object' || Array.isArray(node[k])) return `算子 ${node.op}：not 的 of 必须是单个节点对象（不能是数组）`;
      const childErr = validateNode(node[k], depth + 1, ctx);
      if (childErr) return `算子 ${node.op} of：${childErr}`;
      continue;
    }
    const err = rule.check(node[k], { depth, ctx });
    if (err) return `算子 ${node.op}：${err}`;
  }
  if ((node.op === 'pull_resistor' || node.op === 'cap_between_nets')) {
    const kind = node.op === 'pull_resistor' ? 'R' : 'C';
    const mm = F.minMaxOrder(node, kind);
    if (mm) return `算子 ${node.op}：${mm}`;
    if (node.minCount !== undefined && node.maxCount !== undefined && node.minCount > node.maxCount) {
      return `算子 ${node.op}：minCount 不能大于 maxCount`;
    }
  }
  if (node.op === 'bom_count' && node.minCount !== undefined && node.maxCount !== undefined && node.minCount > node.maxCount) {
    return '算子 bom_count：minCount 不能大于 maxCount';
  }
  return null;
}

const RULE_FIELDS = new Set(['schema', 'id', 'title', 'severity', 'learnedFrom', 'when', 'failMessage', 'description', 'tags']);

export function validateRule(rule) {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return '规则必须是 JSON 对象';
  for (const k of Object.keys(rule)) if (!RULE_FIELDS.has(k)) return `规则顶层不允许字段 "${k}"（允许：${[...RULE_FIELDS].join(', ')}）`;
  if (rule.schema !== undefined && rule.schema !== RULE_DSL_SCHEMA) return `schema 必须为 ${RULE_DSL_SCHEMA}`;
  if (typeof rule.id !== 'string' || !/^[A-Z][A-Z0-9_-]{0,31}$/.test(rule.id)) return 'id 必须是大写字母开头的大写标识（如 V004）';
  if (typeof rule.title !== 'string' || !rule.title.trim() || rule.title.length > 120) return 'title 必须是非空且长度 ≤120 的字符串';
  if (rule.severity !== undefined && !['error', 'warning'].includes(rule.severity)) return 'severity 只能是 error 或 warning';
  if (rule.failMessage !== undefined && (typeof rule.failMessage !== 'string' || !rule.failMessage.trim() || rule.failMessage.length > 200)) return 'failMessage 必须是 1..200 字符的非空字符串';
  if (rule.tags !== undefined && (!Array.isArray(rule.tags) || rule.tags.length > 10 || !rule.tags.every((t) => typeof t === 'string'))) return 'tags 必须是字符串数组（≤10 项）';
  return validateNode(rule.when, 1, { nodes: 0, depth: 1 });
}

export function assertValidRule(rule) {
  const err = validateRule(rule);
  if (err) throw new Error(`invalid DSL rule${rule?.id ? ` ${rule.id}` : ''}: ${err}`);
  return rule;
}

export function evaluateNode(node, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('evaluateNode requires a snapshot object');
  const spec = OP_SPECS[node.op];
  if (!spec) throw new Error(`unknown DSL op ${node.op}`);
  return spec.eval(snapshot, node);
}

export function dslGuardFromRule(rule, file = `${rule?.id || 'rule'}.json`) {
  assertValidRule(rule);
  const description = describeRule(rule);
  return {
    id: rule.id,
    title: rule.title,
    severity: rule.severity || 'error',
    learnedFrom: rule.learnedFrom || null,
    kind: 'dsl',
    rule,
    file,
    ruleText: description,
    check(snapshot) {
      const r = evaluateNode(rule.when, snapshot);
      return {
        status: r.ok ? 'FAIL' : 'PASS',
        summary: r.ok ? (rule.failMessage || rule.title) : `${rule.title}：通过（未命中异常条件）`,
        evidence: r.notes.slice(0, 12),
        detail: { ruleWhen: rule.when, conditionMatched: r.ok },
      };
    },
  };
}

// Single source of truth for prompting an LLM to author DSL rules in Flow B.
export const DSL_SPEC_TEXT = `规则 JSON 格式（只输出一个 JSON 对象，禁止 markdown 围栏和解释文字）：
{"schema":"pitfall-vaccine.rule.v1","id":"S001","title":"简短中文标题","failMessage":"命中 FAIL 时显示的一句话","tags":["可选标签"],"when": <条件AST>}

重要语义：when 描述的是【故障条件】，when 求值为 true 时该疫苗判 FAIL（抓到了坑），false 时判 PASS。
只能使用以下字段与算子，多写一个拼错的字段都会被直接拒绝；最多嵌套 8 层、共 64 个节点：
- 组合子：
  {"op":"all","of":[节点, 节点, ...]}  全部成立（of 为非空数组）
  {"op":"any","of":[节点, 节点, ...]}  任一成立（of 为非空数组）
  {"op":"not","of": 节点}              取反（注意：not 的 of 是单个对象，不是数组！）
- 原子判定：
  {"op":"drc_has","code":"D004","net":"可选网络名"}         DRC 出现指定 code（可限定精确网络 net）的 finding
  {"op":"drc_clean","code":"D004","net":"可选网络名"}       DRC 未跳过该 code 且没有对应 finding（用于健康侧/组合条件）
  {"op":"tracks_min","value":1}                              pcb.tracks 是正整数且 >= value
  {"op":"pour_on_net","net":"GND"}                           pourDetails 中有该网络的 kind=="POUR" 且 hasValidPolygon==true（FILL 不算），且 pours 为正整数
  {"op":"pin_in_net","pin":"U1.44","net":"BOOT0"}            引脚在 nets[net] 中
  {"op":"pin_connected","pin":"U1.44"}                       引脚出现在任意一个网络中
  {"op":"nets_disjoint","netA":"BOOT0","netB":"GND"}         两网络无公共节点（不相短路）
  {"op":"pcb_pins_present","net":"BOOT0","pins":["U1.44"]}   PCB 侧 pcb.nets[net] 包含全部指定引脚（区分原理图与铜）
  {"op":"pull_resistor","net":"BOOT0","toNet":"GND","min":"1kΩ","max":"100kΩ","minCount":1,"maxCount":2,"targetPin":"U1.44"}
      检查 net 到 toNet 之间的电阻：两不同引脚分别落在两网络；min/max 可选（支持 "1k"、"4.7kΩ"、"100R"、"10R" 等写法）；
      指定 min/max 时 value 无法解析或超范围即不计入合格；还检查 net∩toNet 无直接短路节点；targetPin 可选。
      minCount 默认 1（要求至少 1 颗合格电阻）；上拉电阻的 toNet 是电源网络（如 3V3），下拉电阻的 toNet 才是 GND，切勿写反！
  {"op":"cap_between_nets","netA":"3V3","netB":"GND","min":"10nF","max":"1uF","minCount":2,"maxCount":5}
      检查 netA 与 netB 之间的电容：两不同引脚分别落在两网络；min/max 可选，但字符串必须带单位（如 "22pF"、"100nF"、"10uF"、"1mF"），禁止无单位字符串 "22"！数值单位阈值会严格比对。
      minCount 默认 1（要求至少 1 颗合格电容）。做“存在区间外的异常电容”等价于 not(cap_between_nets(minCount:1, 合格区间))。
  {"op":"bom_count","kind":"capacitor","refPrefix":"C","net":"3V3","minCount":1,"maxCount":20}
      统计 BOM 中满足 kind（可选：resistor/capacitor/led/diode/ic/crystal/connector/switch/other）、refPrefix（可选）、net（可选，有引脚在该网络）的器件数量范围；minCount 默认 1。
`;
