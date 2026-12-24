// Zero-dependency self-contained HTML + inline SVG comparison report.
// Reads board geometry from .epcb2 and filters LINE tracks by the snapshot's
// declared fixture.deletedLineIds (verified against LINE id / coordinate match),
// so derived-fault boards draw their actual reduced track set (e.g. 435 lines),
// never a healthy picture mislabeled as bad. Pure data-driven text/verdicts always
// come from the snapshot JSON and live checkSnapshot().

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadGuards, checkSnapshot } from './guards.mjs';

const require = createRequire(import.meta.url);
const { pcbGeometry } = require('../vendor/easyeda-eprj3-skill/drc.js');

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function provenanceInfo(snapshot) {
  const kind = snapshot.fixture?.kind || 'unknown';
  const map = {
    'actual-capture': { label: '实际采集 actual-capture', cls: 'badge-actual', hint: '直接对原始 .eprj3 工程跑 captureSnapshot，未改任何工程字节。' },
    'derived-fault': { label: '派生故障 derived-fault', cls: 'badge-fault', hint: '在临时工程副本上施加故障（删 .epcb2 走线或在 .esch2 注入 Value 覆盖）后重新 capture。' },
    'derived-treatment': { label: '派生处理 derived-treatment', cls: 'badge-treat', hint: '在工程副本上施加修复动作（加 GND POUR 记录或还原参数）后重新 capture；不是 EDA GUI 自动填铜结果。' },
  };
  return map[kind] || { label: `未知来源 ${kind}`, cls: 'badge-other', hint: '快照未声明 fixture.kind。' };
}

/**
 * Resolve tracks to draw for a snapshot from a reference projectDir's .epcb2.
 * Uses LINE records filtered by fixture.deletedLineIds; verifies count matches
 * snapshot.pcb.tracks. Returns { tracks, exact, note }.
 */
export function resolveTracksForSnapshot(snapshot, projectDir) {
  const pcbDir = path.join(projectDir, 'pcb');
  const epcbFiles = fs.readdirSync(pcbDir).filter((f) => f.endsWith('.epcb2'));
  if (!epcbFiles.length) return { tracks: [], exact: false, note: '未找到 .epcb2 文件' };
  const file = path.join(pcbDir, epcbFiles[0]);
  const records = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((ln) => {
    const p = ln.indexOf('||');
    if (p < 0) return null;
    try {
      const head = JSON.parse(ln.slice(0, p));
      if (head.type !== 'LINE') return null;
      let t = ln.slice(p + 2);
      if (t.endsWith('|')) t = t.slice(0, -1);
      const body = JSON.parse(t);
      return { id: head.id, ...body };
    } catch { return null; }
  }).filter(Boolean);

  const deleted = new Set(Array.isArray(snapshot.fixture?.deletedLineIds) ? snapshot.fixture.deletedLineIds : []);
  const kept = deleted.size ? records.filter((r) => !deleted.has(r.id)) : records;
  const countExact = kept.length === snapshot.pcb?.tracks;
  return {
    tracks: kept.map((t) => ({ net: t.netName || '', layer: t.layerId, x1: t.startX, y1: t.startY, x2: t.endX, y2: t.endY, width: t.width || 8 })),
    exact: countExact,
    note: deleted.size
      ? `从参考工程 .epcb2 移除快照声明的 ${deleted.size} 条 deletedLineIds 后绘制 ${kept.length} 条走线（与快照 pcb.tracks=${snapshot.pcb?.tracks} ${countExact ? '一致' : '不一致'}）`
      : `绘制参考工程全部 ${kept.length} 条走线（与快照 pcb.tracks=${snapshot.pcb?.tracks} ${countExact ? '一致' : '不一致，仅作底图参考'}）`,
  };
}

export function renderPcbSvg(snapshot, projectDir, title) {
  const pcbDir = path.join(projectDir, 'pcb');
  const epcbFiles = fs.existsSync(pcbDir) ? fs.readdirSync(pcbDir).filter((f) => f.endsWith('.epcb2')) : [];
  const d004Nets = new Set((snapshot.drc?.findings || []).filter((f) => f.code === 'D004').map((f) => f.net).filter(Boolean));
  if (!epcbFiles.length) {
    return `<div class="svg-fallback">未提供可解析的 PCB 工程目录（--project）；几何底图不可用，以上方快照数值为准。</div>`;
  }
  const file = path.join(pcbDir, epcbFiles[0]);
  const geo = pcbGeometry(file, {});
  const { tracks, exact, note } = resolveTracksForSnapshot(snapshot, projectDir);

  const o = geo.outline || { x1: 0, y1: 0, x2: 2400, y2: 1500 };
  const bw = o.x2 - o.x1 || 2400;
  const bh = o.y2 - o.y1 || 1500;
  const W = 1080, H = Math.round((W * bh) / bw) + 50;
  const pad = 24;
  const scale = Math.min((W - 2 * pad) / bw, (H - 60 - 2 * pad) / bh);
  const tx = (x) => pad + (x - o.x1) * scale;
  const ty = (y) => H - 40 - (y - o.y1) * scale;

  const parts = [];
  const hasPour = Number.isInteger(snapshot.pcb?.pours) && snapshot.pcb.pours > 0;
  parts.push(`<rect x="${pad}" y="${H - 40 - bh * scale}" width="${bw * scale}" height="${bh * scale}" rx="6" fill="${hasPour ? '#ecfdf5' : '#fff7ed'}" stroke="${hasPour ? '#10b981' : '#f59e0b'}" stroke-width="2.5" stroke-dasharray="${hasPour ? 'none' : '8 5'}"/>`);

  // Copper tracks: D004-broken nets in vivid red, others slate blue.
  for (const t of tracks) {
    const broken = d004Nets.has(t.net);
    parts.push(`<line x1="${tx(t.x1).toFixed(1)}" y1="${ty(t.y1).toFixed(1)}" x2="${tx(t.x2).toFixed(1)}" y2="${ty(t.y2).toFixed(1)}" stroke="${broken ? '#ef4444' : '#64748b'}" stroke-width="${Math.max(1.1, t.width * scale * (broken ? 1.5 : 1)).toFixed(2)}" stroke-linecap="round" opacity="${broken ? 0.95 : 0.62}"/>`);
  }
  // Vias
  for (const v of (geo.vias || [])) {
    parts.push(`<circle cx="${tx(v.x).toFixed(1)}" cy="${ty(v.y).toFixed(1)}" r="${Math.max(2.2, (v.width || 24) * scale * 0.4).toFixed(2)}" fill="#fef08a" stroke="#854d0e" stroke-width="1"/>`);
  }
  // Pads: color by net group; D004-affected net pads highlighted with red ring.
  for (const p of (geo.pads || [])) {
    const w = Math.max(3, (p.w || 24) * scale);
    const h = Math.max(3, (p.h || 24) * scale);
    const isD004 = d004Nets.has(p.net);
    const fill = isD004 ? '#fca5a5' : p.net === 'GND' ? '#94a3b8' : p.net === '3V3' ? '#93c5fd' : p.net === 'BOOT0' ? '#fdba74' : '#cbd5e1';
    parts.push(`<rect x="${(tx(p.x) - w / 2).toFixed(1)}" y="${(ty(p.y) - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${fill}" stroke="${isD004 ? '#dc2626' : '#334155'}" stroke-width="${isD004 ? 1.4 : 0.6}"/>`);
  }

  const drc = snapshot.drc || {};
  const caption = `${title} · tracks=${snapshot.pcb?.tracks} · pours=${snapshot.pcb?.pours} · DRC ${drc.errors ?? '?'}E/${drc.warnings ?? '?'}W · ${drc.score ?? '?'}分`;
  parts.push(`<text x="${pad}" y="24" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#0f172a">${esc(caption)}</text>`);
  parts.push(`<text x="${pad}" y="${H - 14}" font-family="system-ui, sans-serif" font-size="12" fill="#475569">${esc(note)}</text>`);
  const traceNote = exact ? '' : '（注意：底图走线与快照计数不完全一致，仅作参考）';

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block;background:#f8fafc;border-radius:8px">${parts.join('')}</svg>
    <p class="legend">图例：<span class="sw" style="background:#ef4444"></span>D004 判定不连通的网络走线（${esc([...d004Nets].join(', ') || '无')}） <span class="sw" style="background:#94a3b8;border:1px solid #475569"></span>焊盘（GND 灰蓝 / 3V3 浅蓝 / BOOT0 橙） <span class="sw" style="background:#ecfdf5;border:1px solid #10b981"></span>GND 铺铜存在底色 / 橙色虚线框=无铺铜底色 ${esc(traceNote)}</p>`;
}

function snapshotCard(snapshot, report, projectDir, label, modelStatusMap) {
  const prov = provenanceInfo(snapshot);
  const drc = snapshot.drc || {};
  const findingsHtml = (drc.findings || []).length
    ? `<ul class="findings">${drc.findings.map((f) => `<li class="${f.level === 'error' ? 'err' : 'warn'}"><b>${esc(f.code)}</b> [${esc(f.level)}] ${esc(f.msg)}</li>`).join('')}</ul>`
    : '<p class="ok-text">离线 DRC 报告：0 findings（注意：几何 DRC=0 不代表参数正确）。</p>';
  void modelStatusMap;
  return `
  <section class="card">
    <h2>${esc(label)}</h2>
    <div class="prov-row"><span class="badge ${prov.cls}">${esc(prov.label)}</span><span class="prov-hint">${esc(prov.hint)}</span></div>
    ${snapshot.fixture?.method ? `<p class="small">方法：<code>${esc(snapshot.fixture.method)}</code></p>` : ''}
    ${snapshot.fixture?.treatment ? `<p class="small">处理：<code>${esc(snapshot.fixture.treatment)}</code></p>` : ''}
    ${renderPcbSvg(snapshot, projectDir, label)}
    <div class="metrics">
      <div><b>${snapshot.bom ? snapshot.bom.length : snapshot.components?.length}</b><span>BOM 物理器件</span></div>
      <div><b>${snapshot.stats?.pins ?? '?'}</b><span>网表引脚(${snapshot.stats?.componentPins ?? '?'} 物理 + ${snapshot.stats?.powerFlagPins ?? '?'} 电源符)</span></div>
      <div><b>${snapshot.pcb?.tracks ?? '?'}</b><span>走线段 tracks</span></div>
      <div><b>${snapshot.pcb?.pours ?? '?'}</b><span>铺铜 POUR 数</span></div>
      <div><b>${drc.score ?? '?'}</b><span>DRC 分数</span></div>
      <div class="overall ${report.overall === 'PASS' ? 'good' : report.overall === 'FAIL' ? 'bad' : 'errbg'}"><b>${esc(report.overall)}</b><span>接种结果</span></div>
    </div>
    <p class="small">命中 failIds：<code>${esc(report.failIds.join(', ') || '(无)')}</code> · ERROR：<code>${esc(report.errorIds.join(', ') || '(无)')}</code></p>
    ${findingsHtml}
  </section>`;
}

export async function buildReportHtml({ snapshot, compareSnapshot = null, projectDir, title = '踩坑疫苗 · 接种体检报告' }) {
  // `snapshot` = 坏快照（左）, `compareSnapshot` = 修复/健康对照（右）。
  const guards = await loadGuards();
  const repBad = await checkSnapshot(snapshot, { guards });
  const repFixed = compareSnapshot ? await checkSnapshot(compareSnapshot, { guards }) : null;
  const fixedById = repFixed ? new Map(repFixed.results.map((r) => [r.id, r])) : null;

  const guardRows = repBad.results.map((b) => {
    const f = fixedById?.get(b.id);
    const badge = (x) => x ? `<span class="pill ${x.status === 'PASS' ? 'p-pass' : x.status === 'FAIL' ? 'p-fail' : 'p-err'}">${esc(x.status)}</span>` : '<span class="muted">—</span>';
    return `<tr>
      <td class="mono"><b>${esc(b.id)}</b></td>
      <td><b>${esc(b.title)}</b></td>
      <td>${badge(b)}<div class="small">${esc(b.summary || '')}</div></td>
      ${fixedById ? `<td>${badge(f)}<div class="small">${esc(f?.summary || '')}</div></td>` : ''}
    </tr>`;
  }).join('');

  const fixedBom = new Map((compareSnapshot?.bom || []).map((b) => [b.ref, b]));
  const bomRows = (snapshot.bom || []).map((b) => {
    const fb = fixedBom.get(b.ref);
    const changed = fb && fb.value !== b.value;
    return `<tr style="${changed ? 'background:#fff7ed;font-weight:600' : ''}"><td class="mono">${esc(b.ref)}</td><td>${esc(b.kind)}</td><td class="mono">${esc(b.value ?? '(无)')}</td>${fixedById ? `<td class="mono">${esc(fb?.value ?? '(无)')}</td>` : ''}<td class="small">${esc(b.valueSource)}</td><td class="small">${esc(Object.entries(b.pinNets || {}).map(([p, n]) => `${b.ref}.${p}→${n || 'NC'}`).join(' '))}</td></tr>`;
  }).join('');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f1f5f9;color:#0f172a;font-family:"Segoe UI","Microsoft YaHei",system-ui,sans-serif;line-height:1.5}
.wrap{max-width:1520px;margin:0 auto;padding:24px}
h1{margin:0 0 8px;font-size:28px}
h2{margin:0 0 10px;font-size:19px}
.subtitle{color:#475569;margin:0 0 20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(480px,1fr));gap:20px}
.card{background:#fff;border-radius:12px;padding:18px;box-shadow:0 1px 4px rgba(15,23,42,.08);margin-bottom:20px}
.prov-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
.badge{display:inline-block;padding:3px 10px;border-radius:999px;font-weight:700;font-size:12px}
.badge-actual{background:#dbeafe;color:#1d4ed8}
.badge-fault{background:#ffedd5;color:#c2410c}
.badge-treat{background:#ede9fe;color:#6d28d9}
.badge-other{background:#e2e8f0;color:#334155}
.prov-hint{font-size:12px;color:#64748b}
.metrics{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:12px 0}
.metrics>div{background:#f8fafc;border-radius:8px;padding:8px;text-align:center}
.metrics b{display:block;font-size:19px}
.metrics span{font-size:11px;color:#64748b;display:block}
.metrics .overall.good{background:#dcfce7}.metrics .overall.good b{color:#15803d}
.metrics .overall.bad{background:#fee2e2}.metrics .overall.bad b{color:#b91c1c}
.metrics .overall.errbg{background:#fef3c7}
table{width:100%;border-collapse:collapse;font-size:13px;background:#fff}
th,td{border-bottom:1px solid #e2e8f0;padding:9px 10px;text-align:left;vertical-align:top}
th{background:#f8fafc;font-weight:700}
.mono{font-family:ui-monospace,Consolas,monospace}
.small{font-size:12px;color:#475569}
.muted{color:#94a3b8}
.ev{font-size:12px;color:#334155;margin-top:4px}
.pill{display:inline-block;padding:2px 8px;border-radius:6px;font-weight:700;font-size:12px;margin-right:4px}
.p-pass{background:#dcfce7;color:#15803d}.p-fail{background:#fee2e2;color:#b91c1c}.p-err{background:#fef3c7;color:#b45309}
.findings{list-style:none;padding:0;margin:8px 0;font-size:13px}
.findings li{padding:6px 10px;border-radius:6px;margin-bottom:4px}
.findings .err{background:#fef2f2;color:#991b1b}.findings .warn{background:#fffbeb;color:#92400e}
.ok-text{color:#15803d;font-size:13px}
.legend{font-size:12px;color:#475569;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.sw{display:inline-block;width:14px;height:10px;border-radius:2px;vertical-align:middle}
.svg-fallback{padding:40px;background:#f8fafc;color:#64748b;text-align:center;border-radius:8px}
code{font-family:ui-monospace,Consolas,monospace;background:#f1f5f9;padding:1px 4px;border-radius:4px;word-break:break-all}
.limit{background:#fff;border-left:4px solid #0ea5e9;padding:12px 16px;border-radius:8px;font-size:13px;color:#334155;margin-top:8px}
@media(max-width:900px){.grid{grid-template-columns:1fr}.metrics{grid-template-columns:repeat(3,1fr)}}
</style>
</head>
<body>
<div class="wrap">
  <h1>🛡️ ${esc(title)}</h1>
  <p class="subtitle">离线确定性复核：vendored easyeda-eprj3-skill 网表 + DRC → pitfall-vaccine 6 支护栏（3 JS + 3 声明式 JSON DSL） · 快照零模型判定</p>
  <div class="limit"><b>诚实声明：</b>本报告为离线文件级证据。PCB 的 GND POUR 若标为 derived-treatment，表示在工程副本中追加了 POUR 记录并重新解析 DRC，<b>不是 lceda-pro 图形界面或实时会话里的自动铺铜</b>。未调用 lceda-pro invoke 实时采集。模型多模型实测证据另见 <code>evidence/model-runs/</code>。</div>
  <div class="grid" style="margin-top:20px">
    ${repFixed
      ? `${snapshotCard(snapshot, repBad, projectDir, '坏快照 bad', null)}${snapshotCard(compareSnapshot, repFixed, projectDir, '修复 / 健康对照 fixed', null)}`
      : snapshotCard(snapshot, repBad, projectDir, '快照接种结果', null)}
  </div>
  <section class="card">
    <h2>护栏逐项对照</h2>
    <table>
      <thead><tr><th style="width:70px">编号</th><th>护栏</th><th>坏快照判定</th>${repFixed ? '<th>修复 / 健康判定</th>' : ''}</tr></thead>
      <tbody>${guardRows}</tbody>
    </table>
  </section>
  <section class="card">
    <h2>BOM 参数表（橙色高亮行 = 坏板与修复对照值不同）</h2>
    <table>
      <thead><tr><th>位号</th><th>类别</th><th>坏板参数值</th>${repFixed ? '<th>修复后参数值</th>' : ''}<th>值来源 valueSource</th><th>引脚 → 网络</th></tr></thead>
      <tbody>${bomRows}</tbody>
    </table>
  </section>
</div>
</body>
</html>`;
}
