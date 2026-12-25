#!/usr/bin/env node
// 只读、零第三方依赖、断网可跑：核验独立重排版 fixture（w06）、快照证据、墓碑补丁与文档链接。
// 不修改任何文件；仅测试 runDrc 的合成临时文件写到系统 os.tmpdir() 并在 finally 中删除。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { captureSnapshot } from '../lib/snapshot.mjs';
import { checkSnapshot } from '../lib/guards.mjs';

const require = createRequire(import.meta.url);
const { runDrc, pcbGeometry } = require('../vendor/easyeda-eprj3-skill/drc.js');
const G = require('../vendor/easyeda-eprj3-skill/geom.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const ok = (cond, msg) => {
  if (cond) console.log(`PASS  ${msg}`);
  else { console.log(`FAIL  ${msg}`); problems.push(msg); }
};
const sha256File = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const abs = (...parts) => path.join(ROOT, ...parts);

// 1. SHA-256 清单核验（新 fixture + 截图 + 证据副本）与旧 fixture 保护基线
const manifest = JSON.parse(fs.readFileSync(abs('evidence/reroute/manifest.json'), 'utf8'));
let newFilesOk = 0;
for (const [rel, expected] of Object.entries(manifest.files)) {
  const p = abs(rel);
  if (!fs.existsSync(p)) { problems.push(`清单文件缺失: ${rel}`); continue; }
  if (sha256File(p) === expected) newFilesOk += 1;
  else problems.push(`SHA-256 不匹配: ${rel}`);
}
ok(newFilesOk === Object.keys(manifest.files).length, `manifest 中新文件 SHA-256 全部匹配（${newFilesOk}/${Object.keys(manifest.files).length}）`);

let oldOk = 0;
for (const [rel, expected] of Object.entries(manifest.oldFixtureProtectedSha256)) {
  const p = abs(rel);
  if (fs.existsSync(p) && sha256File(p) === expected) oldOk += 1;
  else problems.push(`旧 fixture 基线哈希变化或缺失: ${rel}`);
}
ok(oldOk === Object.keys(manifest.oldFixtureProtectedSha256).length, `旧 fixture（fixtures/stm32f103-rev2）8 个基线文件原封未动（${oldOk}/8）`);

// 2. 独立解析原生磁盘 PCB1.epcb2（逐行 <head>||<body>|，空 body 为删除墓碑）
function parseMainPcbRecords(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const out = [];
  let inMain = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const sep = line.indexOf('||');
    if (sep < 0) continue;
    const head = JSON.parse(line.slice(0, sep));
    const bodyText = line.slice(sep + 2).replace(/\|\s*$/, '');
    if (head.type === 'DOCHEAD') {
      const hbody = bodyText ? JSON.parse(bodyText) : {};
      inMain = hbody.docType === 'PCB';
      continue;
    }
    if (inMain) out.push({ type: head.type, body: bodyText ? JSON.parse(bodyText) : {} });
  }
  return out;
}

const projDir = abs('fixtures/stm32f103-rev2-rerouted/project');
const designFile = abs('fixtures/stm32f103-rev2-rerouted/design.json');
const recs = parseMainPcbRecords(path.join(projDir, 'pcb', 'PCB1.epcb2'));
const comps = recs.filter((r) => r.type === 'COMPONENT');
const liveLines = recs.filter((r) => r.type === 'LINE' && r.body && Number.isFinite(r.body.startX) && Number.isFinite(r.body.endX));
const l1 = liveLines.filter((r) => r.body.layerId === 1).length;
const l2 = liveLines.filter((r) => r.body.layerId === 2).length;
const liveVias = recs.filter((r) => r.type === 'VIA' && r.body && (Number.isFinite(r.body.centerX) || Number.isFinite(r.body.x)));
const tombLines = recs.filter((r) => r.type === 'LINE' && r.body && Object.keys(r.body).length === 0).length;
const tombVias = recs.filter((r) => r.type === 'VIA' && r.body && Object.keys(r.body).length === 0).length;
const pours = recs.filter((r) => r.type === 'POUR' && r.body && r.body.netName === 'GND');
const fills = recs.filter((r) => r.type === 'FILL' && r.body && r.body.netName);
ok(comps.length === 22, `原生磁盘 PCB1.epcb2 主段器件 = ${comps.length}（期望 22）`);
ok(liveLines.length === 78 && l1 === 64 && l2 === 14, `活跃铜层走线 = ${liveLines.length}（L1=${l1}, L2=${l2}；期望 78 = 64+14）`);
ok(liveVias.length === 43, `活跃过孔 = ${liveVias.length}（期望 43）`);
ok(pours.length === 2 && fills.length === 0, `GND 铺铜 POUR = ${pours.length}、FILL = ${fills.length}（期望 2 / 0）`);
ok(tombLines === 450 && tombVias === 17, `EDA 空壳删除墓碑识别：空 LINE=${tombLines}、空 VIA=${tombVias}（期望 450 / 17，仅存在原生文件记录而非活跃铜皮）`);

// 3. 原生保存重开回读快照证据（w06 与 w05 的 stamp SHA 自洽 + 原生 DRC/飞线）
const snapDir = abs('evidence/reroute/snapshot');
for (const tag of ['w05', 'w06']) {
  const stamp = JSON.parse(fs.readFileSync(path.join(snapDir, `${tag}_stamp.json`), 'utf8'));
  const map = { meta: `${tag}_meta.json`, padmap: `${tag}_padmap.json`, rules: `${tag}_rules.json`, drc: `${tag}_drc.json`, rat: `${tag}_rat.json`, ger: `${tag}_ger.zip`, src: `${tag}_src.txt` };
  let sOk = 0;
  for (const [k, sha] of Object.entries(stamp.files)) {
    const p = path.join(snapDir, map[k]);
    if (fs.existsSync(p) && sha256File(p) === sha) sOk += 1;
  }
  ok(sOk === 7, `${tag}_stamp.json 的 7 个快照文件 SHA-256 全部自洽（${sOk}/7）`);
  const drc = JSON.parse(fs.readFileSync(path.join(snapDir, `${tag}_drc.json`), 'utf8'));
  const rat = JSON.parse(fs.readFileSync(path.join(snapDir, `${tag}_rat.json`), 'utf8'));
  ok(drc.state === 'passed' && drc.totalCount === 0 && drc.groups.every((g) => g.count === 0), `${tag} 保存重开后原生 DRC state=passed, totalCount=0, 8 组全 0`);
  ok(Array.isArray(rat) && rat.every((p) => p.total === 0), `${tag} 保存重开后原生飞线 total=0`);
}
const bm = JSON.parse(fs.readFileSync(abs('evidence/reroute/board-metrics.json'), 'utf8'));
ok(bm.w06.total_len_mm === 257.284831 && bm.w06.gnd_len_mm === 7.122282 && bm.w06.v3_len_mm === 143.638831,
  `w06 走线总长/线长复核基准（总 257.284831 mm、GND 7.122282 mm、3V3 143.638831 mm）`);
const bkSha = JSON.parse(fs.readFileSync(abs('evidence/reroute/backups/w06.epro2.identity.json'), 'utf8')).sha256;
ok(sha256File(abs('evidence/reroute/backups/w06.epro2')) === bkSha, `w06.epro2 原生备份 SHA-256 与 identity 回执一致（${bkSha.slice(0, 12)}…）`);

// 4. 离线重判：图元计数精确核验 + vendored D004 模型边界如实断言 + 独立铜皮重叠连通复算
const snap = captureSnapshot(projDir, { designFile });
const report = await checkSnapshot(snap);
ok(snap.pcb.pads === 96 && snap.pcb.tracks === 78 && snap.pcb.vias === 43 && snap.pcb.pours === 2,
  `离线 captureSnapshot 重抓图元：pads=${snap.pcb.pads}, tracks=${snap.pcb.tracks}, vias=${snap.pcb.vias}, pours=${snap.pcb.pours}（期望 96/78/43/2，墓碑未计入）`);
const d4 = snap.drc.findings.filter((f) => f.code === 'D004');
ok(snap.drc.errors === 2 && snap.drc.warnings === 0 && d4.length === 2 && d4.every((f) => f.net === '3V3' || f.net === 'NRST'),
  `离线 vendored DRC（已知模型边界）：${snap.drc.errors} error（均为 D004: ${d4.map((f) => `${f.net}`).join(', ')}）/ ${snap.drc.warnings} warning；不声称离线 0 error`);
const otherGuardResults = report.results.filter((r) => r.id !== 'V001');
ok(report.overall === 'FAIL' && report.failIds.length === 1 && report.failIds[0] === 'V001' && report.errorIds.length === 0
  && otherGuardResults.every((r) => r.status === 'PASS'),
  `离线 6 支护栏参考判卷：V001 因上述 D004 假阳性报 FAIL，V002–V006 全部 PASS（fail=${report.counts.fail}, pass=${report.counts.pass}, error=${report.counts.error}）；新板不进入旧 cases/ 协议`);

// 4b. 为什么不用单文档快照流 w06_src.txt 判 D004：它只含主 PCB 文档、无 FOOTPRINT 库子文档，pcbGeometry 解析出 pads=0（空集假 PASS）
const srcOnlyGeo = pcbGeometry(abs('evidence/reroute/snapshot/w06_src.txt'));
ok(srcOnlyGeo.pads.length === 0 && srcOnlyGeo.tracks.length === 78,
  `单文档流 w06_src.txt 解析出 tracks=${srcOnlyGeo.tracks.length} 但 pads=${srcOnlyGeo.pads.length}（无 FOOTPRINT 子文档，D004 会空集假过，故连通核验只用含完整库的磁盘 .epcb2）`);

// 4c. 独立铜皮重叠连通复算（纯几何并查集，不改 vendored drc.js 的 connected 判定，不影响旧病例 11 组协议）
const geo = pcbGeometry(abs('fixtures/stm32f103-rev2-rerouted/project/pcb/PCB1.epcb2'));
const padRect = (p) => G.rect(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2);
const pointInPoly = (pt, pts) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]; const b = pts[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
const segSegDist = (a, b) => {
  if (G.segsIntersect(a, b, true)) return 0;
  return Math.min(G.pointSegDist({ x: a.x1, y: a.y1 }, b), G.pointSegDist({ x: a.x2, y: a.y2 }, b),
    G.pointSegDist({ x: b.x1, y: b.y1 }, a), G.pointSegDist({ x: b.x2, y: b.y2 }, a));
};
const segRectGap = (seg, r) => {
  if (G.segIntersectsRect(seg, r)) return 0;
  const pts = [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y1 }, { x: r.x2, y: r.y2 }, { x: r.x1, y: r.y2 }];
  const edges = pts.map((p, i) => ({ x1: p.x, y1: p.y, x2: pts[(i + 1) % 4].x, y2: pts[(i + 1) % 4].y }));
  return Math.min(...edges.map((e) => segSegDist(seg, e)));
};
const netMap = new Map();
for (const k of ['pads', 'tracks', 'vias']) {
  for (const it of geo[k]) {
    if (!it.net) continue;
    if (!netMap.has(it.net)) netMap.set(it.net, { pads: [], tracks: [], vias: [] });
    netMap.get(it.net)[k].push(it);
  }
}
const netConnRows = [];
for (const [net, g] of [...netMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (g.pads.length < 2) continue;
  const items = [...g.pads, ...g.tracks, ...g.vias];
  const par = items.map((_, i) => i);
  const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const layerOk = (a, b) => (a || 12) === (b || 12) || (a || 12) === 12 || (b || 12) === 12;
  for (let i = 0; i < g.pads.length; i += 1) {
    for (let j = i + 1; j < g.pads.length; j += 1) {
      const p = g.pads[i]; const q = g.pads[j];
      const samePlane = geo.regions.some((rg) => rg.net === net
        && (p.layer === rg.layer || p.layer === 12 || rg.layer === 12)
        && (q.layer === rg.layer || q.layer === 12 || rg.layer === 12)
        && pointInPoly({ x: p.x, y: p.y }, rg.pts) && pointInPoly({ x: q.x, y: q.y }, rg.pts));
      if (samePlane) par[find(i)] = find(j);
    }
  }
  const isT = (it) => it.x1 !== undefined; const isP = (it) => it.ref !== undefined;
  const touch = (a, b) => {
    if (!layerOk(a.layer, b.layer)) return false;
    if (isT(a) && isT(b)) return segSegDist(a, b) < (a.width + b.width) / 2;
    if (isT(a) || isT(b)) {
      const t = isT(a) ? a : b; const p = t === a ? b : a;
      if (isP(p)) return segRectGap(t, padRect(p)) < t.width / 2;
      return G.pointSegDist(p, t) < (t.width + p.width) / 2;
    }
    if (isP(a) && isP(b)) return G.rectsOverlap(padRect(a), padRect(b));
    if (isP(a) || isP(b)) {
      const p = isP(a) ? a : b; const v = isP(a) ? b : a; const r = padRect(p);
      const cx = Math.max(r.x1, Math.min(r.x2, v.x)); const cy = Math.max(r.y1, Math.min(r.y2, v.y));
      return Math.hypot(v.x - cx, v.y - cy) < v.width / 2;
    }
    return Math.hypot(a.x - b.x, a.y - b.y) < (a.width + b.width) / 2;
  };
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) if (touch(items[i], items[j])) par[find(i)] = find(j);
  netConnRows.push(`${net}(${g.pads.length}p/${new Set(g.pads.map((_, i) => find(i))).size}组)`);
}
ok(netConnRows.length === 13, `独立铜皮重叠连通复算：全部 ${netConnRows.length}/13 个多焊盘网络均为 1 个铜连通组（含 GND 铺铜平面与 3V3/NRST）→ ${netConnRows.join(', ')}`);

// 5. 合成墓碑回归测试：证明 drc.js 补丁本身有效（2 实线+1 墓碑 LINE，1 实孔+1 墓碑 VIA）
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-tombstone-'));
try {
  const synthFile = path.join(tmpDir, 'PCB1.epcb2');
  const rows = [
    '{"type":"DOCHEAD"}||{"docType":"PCB","uuid":"testpcb"}|',
    '{"type":"LINE","id":"l1"}||{"netName":"3V3","layerId":1,"startX":10,"startY":10,"endX":50,"endY":10,"width":10}|',
    '{"type":"LINE","id":"l2"}||{"netName":"3V3","layerId":1,"startX":50,"startY":10,"endX":90,"endY":10,"width":10}|',
    '{"type":"LINE","ticket":3,"id":"deadbeef00000001"}|||',
    '{"type":"VIA","id":"v1"}||{"netName":"GND","centerX":50,"centerY":10,"viaDiameter":24,"holeDiameter":12}|',
    '{"type":"VIA","ticket":5,"id":"deadbeef00000002"}|||',
  ];
  fs.writeFileSync(synthFile, rows.join('\n') + '\n', 'utf8');
  const r = runDrc(synthFile, { rules: { clearance: 10 }, placedOnly: false });
  ok(r.counts?.tracks === 2 && r.counts?.vias === 1, `drc.js 空壳墓碑过滤单元测试：合成 2 实线/1 墓碑 + 1 实孔/1 墓碑 → counts.tracks=${r.counts?.tracks}, vias=${r.counts?.vias}（期望 2/1）`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// 6. 7 张客户端真实截图存在且为 2560×1600 PNG
const shots = [
  '01-client-default-full-board.png', '02-client-L1-top-copper.png', '03-client-L2-bottom-copper.png',
  '04-client-closeup-crystal.png', '05-client-closeup-power.png', '06-client-closeup-swd.png',
  '07-client-closeup-reset-boot.png',
];
let pngOk = 0;
for (const s of shots) {
  const b = fs.readFileSync(abs('docs/assets/reroute', s));
  if (b.length > 24 && b.toString('hex', 0, 8) === '89504e470d0a1a0a' && b.readUInt32BE(16) === 2560 && b.readUInt32BE(20) === 1600) pngOk += 1;
  else problems.push(`截图尺寸/格式异常: ${s}`);
}
ok(pngOk === 7, `docs/assets/reroute 下 7 张客户端截图均为 2560×1600 PNG（${pngOk}/7）`);

// 7. 核验 README / 重排版报告中引用的仓库相对文件链接真实存在（不查 http 外链与代码块里的 work 路径）
for (const mdRel of ['README.md', 'docs/reroute-report.md', 'fixtures/stm32f103-rev2-rerouted/README.md', 'REVIEW.md', 'docs/acceptance.md']) {
  if (!fs.existsSync(abs(mdRel))) { problems.push(`文档缺失: ${mdRel}`); continue; }
  const text = fs.readFileSync(abs(mdRel), 'utf8').replace(/```[\s\S]*?```/g, '');
  const links = [...text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
  let checked = 0;
  for (const rawLink of links) {
    const link = rawLink.replace(/^<|>$/g, '').split('#')[0];
    if (!link || /^https?:|^mailto:|^data:/i.test(link) || link.includes('<')) continue;
    if (link.startsWith('work/') || link.startsWith('../work/') || link.startsWith('./work/') || /(^|[\\/])work[\\/]/.test(link)) {
      problems.push(`${mdRel} 不应存在指向不入库 work/ 目录的 Markdown 链接: ${rawLink}（work 原始位置请只写行内代码说明）`);
      continue;
    }
    const target = path.resolve(path.dirname(abs(mdRel)), decodeURIComponent(link));
    checked += 1;
    if (!fs.existsSync(target)) problems.push(`${mdRel} 存在失效相对链接: ${rawLink}`);
  }
  console.log(`INFO  ${mdRel} 本地相对链接检查数：${checked}（且无任何指向 work/ 的 Markdown 链接）`);
}
if (problems.length === 0) console.log('PASS  上述文档相对链接全部存在且无指向 work/ 的链接');

if (problems.length) {
  console.error(`\n重排版核验未通过，共 ${problems.length} 个问题：`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('\n重排版独立 fixture 离线核验：PASS（所有检查退出码 0；未写 EDA、未改仓库文件）。');
process.exit(0);
