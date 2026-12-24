// Offline evidence verifier (no network, no LLM calls).
//
// Two layers:
//   1. verifyCaseSnapshots(): every committed case.json expectedFailIds and
//      bad/fixed protocol verdict is recomputed by the live engine; the healthy
//      file-bytes SHA-256 manifest is checked.
//   2. verifyModelEvidence(): for every ACTIVE record in evidence/model-runs/,
//      re-verify prompt / snapshot / guard / engine hashes, ruleCatalog, exact
//      request-body SHA-256, re-parse the stored raw model content with the
//      strict schema, re-run checkSnapshot on each snapshot, and recompute
//      modelMismatch / ok / passed / allPassed and summary.json consistency.
//      This proves stored evidence was neither re-labeled nor hand-edited to pass.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { REPO_ROOT, snapshotHash, contentHash, stableJson } from './snapshot.mjs';
import { loadGuards, checkSnapshot } from './guards.mjs';
import { buildUserPayload, parseAnswer, buildBenchmarkCases } from '../scripts/model-eval.mjs';

const sha256Buf = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sha256File = (p) => sha256Buf(fs.readFileSync(p));

export async function verifyCaseSnapshots(root = REPO_ROOT) {
  const problems = [];
  const checks = { cases: 0, snapshots: 0 };
  const guardsDir = path.join(root, 'guards');
  const casesRoot = path.join(root, 'cases');
  const guards = await loadGuards(guardsDir);

  // Healthy file-bytes SHA-256 manifest (sha256sum -c format).
  const manifestPath = path.join(casesRoot, '00-healthy.sha256.txt');
  const healthyPath = path.join(casesRoot, '00-healthy.snapshot.json');
  if (!fs.existsSync(manifestPath) || !fs.existsSync(healthyPath)) {
    problems.push('缺少 00-healthy.snapshot.json 或 00-healthy.sha256.txt');
  } else {
    const line = fs.readFileSync(manifestPath, 'utf8').trim();
    const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line);
    if (!m || m[2] !== 'cases/00-healthy.snapshot.json') {
      problems.push(`00-healthy.sha256.txt 格式不正确: ${line}`);
    } else if (m[1] !== sha256File(healthyPath)) {
      problems.push('00-healthy.sha256.txt 与实际文件字节 SHA-256 不一致');
    }
  }

  const entries = fs.readdirSync(casesRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(casesRoot, d.name, 'case.json')))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const dir = path.join(casesRoot, entry.name);
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8'));
    for (const k of ['id', 'slug', 'title', 'vaccine', 'bad', 'fixed', 'symptom', 'rootCause', 'fix', 'fixtureNote']) {
      if (typeof c[k] !== 'string' || !c[k].trim()) problems.push(`${entry.name}/case.json 缺少非空字段 ${k}`);
    }
    if (!Array.isArray(c.expectedFailIds) || !c.expectedFailIds.length) {
      problems.push(`${entry.name}/case.json 缺少非空 expectedFailIds 数组`);
      continue;
    }
    if (!c.expectedFailIds.includes(c.vaccine)) problems.push(`${entry.name} expectedFailIds 不含目标疫苗 ${c.vaccine}`);
    const badP = path.resolve(dir, c.bad);
    const fixedP = path.resolve(dir, c.fixed);
    if (!fs.existsSync(badP) || !fs.existsSync(fixedP)) {
      problems.push(`${entry.name} 缺少 bad/fixed 快照文件`);
      continue;
    }
    const bad = JSON.parse(fs.readFileSync(badP, 'utf8'));
    const fixed = JSON.parse(fs.readFileSync(fixedP, 'utf8'));
    for (const [tag, snap] of [['bad', bad], ['fixed', fixed]]) {
      if (!snap.fixture || typeof snap.fixture.kind !== 'string') problems.push(`${entry.name} ${tag} 快照缺 fixture.kind`);
    }
    const badRep = await checkSnapshot(bad, { guards });
    const fixedRep = await checkSnapshot(fixed, { guards });
    checks.cases++;
    checks.snapshots += 2;
    if (badRep.errorIds.length) problems.push(`${entry.name} bad 有护栏 ERROR: ${badRep.errorIds.join(',')}`);
    if (!badRep.failIds.includes(c.vaccine)) problems.push(`${entry.name} bad 未触发目标 ${c.vaccine}`);
    if (stableJson([...badRep.failIds].sort()) !== stableJson([...c.expectedFailIds].sort())) {
      problems.push(`${entry.name} bad 引擎 failIds=${JSON.stringify(badRep.failIds)} 与 case.json expectedFailIds=${JSON.stringify(c.expectedFailIds)} 不一致`);
    }
    if (fixedRep.overall !== 'PASS' || fixedRep.failIds.length || fixedRep.errorIds.length) {
      problems.push(`${entry.name} fixed 未全过: ${JSON.stringify({ overall: fixedRep.overall, failIds: fixedRep.failIds, errorIds: fixedRep.errorIds })}`);
    }
  }
  return { ok: problems.length === 0, problems, checks };
}

export async function verifyModelEvidence({ modelRunsDir = path.join(REPO_ROOT, 'evidence/model-runs'), root = REPO_ROOT, includeArchive = false, requireModelRuns = true } = {}) {
  const problems = [];
  const guards = await loadGuards(path.join(root, 'guards'));
  const validIds = guards.map((g) => g.id).sort();
  const expectedCatalog = buildCatalog(guards);
  const expectedCatalogSha = sha256Buf(Buffer.from(JSON.stringify(expectedCatalog), 'utf8'));
  const expectedGuardHashes = hashesForFiles(path.join(root, 'guards'), (f) => f.endsWith('.mjs') || f.endsWith('.json'));
  const expectedEngineHashes = Object.fromEntries(['lib/guards.mjs', 'lib/rule-dsl.mjs', 'lib/snapshot.mjs']
    .map((rel) => [rel, sha256File(path.join(root, rel))]));

  // Benchmark map from case.json + healthy control (recomputed under root).
  const benchmark = buildBenchmarkCasesForRoot(root);
  const benchById = new Map();
  const expectedSnapshotHashes = {};
  for (const b of benchmark) {
    const filePath = path.resolve(root, b.file);
    const snap = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const rep = await checkSnapshot(snap, { guards });
    const engine = { overall: rep.overall, failedIds: [...rep.failIds].sort() };
    benchById.set(b.id, { ...b, filePath, snap, engine });
    expectedSnapshotHashes[b.id] = snapshotHash(snap);
  }

  const stats = { modelRecordsChecked: 0, caseResultsChecked: 0, archiveFilesChecked: 0, modelRunsDir };
  if (!fs.existsSync(modelRunsDir)) {
    return { ok: false, problems: [`模型证据目录不存在: ${modelRunsDir}`], stats };
  }
  const modelFiles = fs.readdirSync(modelRunsDir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.json') && d.name !== 'summary.json')
    .map((d) => d.name).sort();
  if (requireModelRuns && modelFiles.length === 0) {
    problems.push(`${modelRunsDir} 下没有任何活跃模型评测记录 <model>.json`);
  }

  const byModelName = new Map();
  for (const fname of modelFiles) {
    let rec;
    try {
      rec = JSON.parse(fs.readFileSync(path.join(modelRunsDir, fname), 'utf8'));
    } catch (err) {
      problems.push(`${fname} 不是合法 JSON: ${err.message}`);
      continue;
    }
    stats.modelRecordsChecked++;
    const tag = fname;
    byModelName.set(rec.model || fname.replace(/\.json$/, ''), rec);

    if (rec.promptFile !== 'prompts/review-v2.md' && rec.promptFile !== 'prompts/review-v1.md') {
      // Any other promptFile is still allowed as long as the file exists and hash matches.
    }
    const promptPath = path.resolve(root, rec.promptFile || '');
    if (!rec.promptFile || !fs.existsSync(promptPath)) {
      problems.push(`${tag}: promptFile 不存在 (${rec.promptFile})`);
      continue;
    }
    const promptText = fs.readFileSync(promptPath, 'utf8');
    if (sha256Buf(Buffer.from(promptText, 'utf8')) !== rec.promptSha256) {
      problems.push(`${tag}: promptSha256 与 ${rec.promptFile} 当前内容不匹配（提示词改过但证据未重跑）`);
    }
    if (stableJson(rec.guardHashes) !== stableJson(expectedGuardHashes)) {
      problems.push(`${tag}: guardHashes 与当前 guards/（.mjs+.json）不一致（护栏改过但证据未重跑）`);
    }
    if (stableJson(rec.engineHashes) !== stableJson(expectedEngineHashes)) {
      problems.push(`${tag}: engineHashes 与当前引擎文件不一致（引擎改过但证据未重跑）`);
    }
    if (!Array.isArray(rec.ruleCatalog) && rec.ruleCatalogSha256 !== expectedCatalogSha) {
      problems.push(`${tag}: ruleCatalogSha256 不匹配`);
    } else if (Array.isArray(rec.ruleCatalog) && stableJson(rec.ruleCatalog) !== stableJson(expectedCatalog)) {
      problems.push(`${tag}: 记录的 ruleCatalog 与当前护栏 ruleText 目录不一致`);
    }
    if (stableJson(rec.snapshotHashes) !== stableJson(expectedSnapshotHashes)) {
      problems.push(`${tag}: snapshotHashes 与当前基准快照集合不一致（快照改过但证据未重跑）`);
    }
    if (!Array.isArray(rec.cases)) {
      problems.push(`${tag}: cases 不是数组`);
      continue;
    }
    if (rec.cases.length !== benchmark.length) {
      problems.push(`${tag}: cases 数量 ${rec.cases.length} 与基准用例数 ${benchmark.length} 不一致`);
    }

    for (const c of rec.cases) {
      stats.caseResultsChecked++;
      const b = benchById.get(c.caseId);
      if (!b) { problems.push(`${tag}: 未知 caseId ${c.caseId}`); continue; }
      const ctx = `${tag} [case ${c.caseId}]`;
      if (c.file !== b.file) problems.push(`${ctx}: file 路径被改动`);
      if (c.snapshotSha256 !== snapshotHash(b.snap)) problems.push(`${ctx}: snapshotSha256 不匹配`);
      if (c.snapshotContentHash !== contentHash(b.snap)) problems.push(`${ctx}: snapshotContentHash 不匹配`);
      if (c.snapshotFileSha256 !== sha256File(b.filePath)) problems.push(`${ctx}: snapshotFileSha256 不匹配`);
      if (stableJson(c.engine) !== stableJson(b.engine)) problems.push(`${ctx}: 记录 engine 判定与实际重跑 checkSnapshot 不一致`);
      if (stableJson(c.declaredExpectation) !== stableJson(b.expect)) problems.push(`${ctx}: declaredExpectation 与 case.json 期望不一致`);

      // Exact request body binding (proves which prompt + payload produced this call).
      if (!c.requestBodySha256 || !c.response) {
        problems.push(`${ctx}: 缺少 requestBodySha256 / response 原始响应（非新版可复核证据格式）`);
      } else {
        const messages = [
          { role: 'system', content: promptText },
          { role: 'user', content: JSON.stringify(buildUserPayload(b.snap, expectedCatalog)) },
        ];
        const bodyText = JSON.stringify({
          model: rec.model, messages, temperature: rec.temperature ?? 0, max_tokens: rec.maxTokens,
        });
        if (sha256Buf(Buffer.from(bodyText, 'utf8')) !== c.requestBodySha256) {
          problems.push(`${ctx}: requestBodySha256 重算不一致（prompt 或用户输入被替换）`);
        }
        if (c.response.requestBodySha256 !== c.requestBodySha256) {
          problems.push(`${ctx}: response.requestBodySha256 与外层 requestBodySha256 不一致`);
        }
      }

      // Re-parse raw content and recompute verdict fields — catches hand-edited "ok".
      let reparsed = null;
      let reparseErr = null;
      try { reparsed = parseAnswer(c.response?.content, validIds); } catch (e) { reparseErr = e.message; }
      if (stableJson(reparsed) !== stableJson(c.parsed ?? null)) problems.push(`${ctx}: parsed 与 response.content 重新解析结果不一致`);
      if ((c.parseError ?? null) !== reparseErr) problems.push(`${ctx}: parseError 字段与重新解析结果不一致`);
      const reMismatch = (c.response?.responseModel ?? null) !== rec.model;
      if (c.modelMismatch !== reMismatch) problems.push(`${ctx}: modelMismatch 重算不一致`);
      const aligned = !!reparsed && reparsed.overall === b.engine.overall && stableJson(reparsed.hits) === stableJson(b.engine.failedIds);
      const reOk = !!reparsed && aligned && !reMismatch;
      if (c.ok !== reOk) problems.push(`${ctx}: 记录 ok=${c.ok}，离线重算 ok=${reOk}（疑似人工改判）`);
    }
    const rePassed = (rec.cases || []).filter((x) => x.ok).length;
    if (rec.passed !== rePassed || rec.total !== (rec.cases || []).length || rec.allPassed !== (rec.passed === rec.total)) {
      problems.push(`${tag}: passed/total/allPassed 汇总与实际 cases 不一致`);
    }
  }

  // summary.json consistency with active per-model files.
  const sumFile = path.join(modelRunsDir, 'summary.json');
  if (fs.existsSync(sumFile)) {
    try {
      const sum = JSON.parse(fs.readFileSync(sumFile, 'utf8'));
      if (!Array.isArray(sum.models)) {
        problems.push('summary.json 缺 models 数组');
      } else {
        const sumMap = new Map(sum.models.map((m) => [m.model, m]));
        for (const [modelName, rec] of byModelName) {
          const s = sumMap.get(modelName);
          if (!s) problems.push(`summary.json 缺少活跃模型 ${modelName} 的汇总项`);
          else if (s.passed !== rec.passed || s.total !== rec.total || s.allPassed !== rec.allPassed) {
            problems.push(`summary.json 中 ${modelName} 的计数与 ${modelName}.json 不一致`);
          }
        }
        for (const m of sum.models) {
          if (!byModelName.has(m.model)) problems.push(`summary.json 列出了 ${m.model}，但对应活跃记录文件不存在`);
        }
      }
      if (byModelName.size) {
        const activeShas = new Set([...byModelName.values()].map((r) => r.promptSha256));
        if (!activeShas.has(sum.promptSha256)) problems.push('summary.json 的 promptSha256 与活跃模型记录不一致');
      }
    } catch (err) {
      problems.push(`summary.json 解析失败: ${err.message}`);
    }
  } else if (requireModelRuns) {
    problems.push('缺少 summary.json');
  }

  if (includeArchive) {
    const archRoot = path.join(modelRunsDir, 'archive');
    if (fs.existsSync(archRoot)) {
      for (const dir of fs.readdirSync(archRoot).sort()) {
        const dpath = path.join(archRoot, dir);
        if (!fs.statSync(dpath).isDirectory()) continue;
        for (const fn of fs.readdirSync(dpath).filter((f) => f.endsWith('.json')).sort()) {
          stats.archiveFilesChecked++;
          try {
            const rec = JSON.parse(fs.readFileSync(path.join(dpath, fn), 'utf8'));
            if (Array.isArray(rec.cases) && rec.cases.length) {
              const passed = rec.cases.filter((x) => x.ok).length;
              if (rec.total !== rec.cases.length || rec.passed !== passed) {
                problems.push(`archive/${dir}/${fn}: 历史记录 passed/total 内部不自洽`);
              }
            }
          } catch (err) {
            problems.push(`archive/${dir}/${fn}: JSON 损坏 ${err.message}`);
          }
        }
      }
    }
  }

  return { ok: problems.length === 0, problems, stats };
}

function buildCatalog(guards) {
  return guards.map((g) => ({ id: g.id, title: g.title, kind: g.kind || 'js', rule: g.ruleText || g.title }));
}

function hashesForFiles(dir, filter) {
  return Object.fromEntries(fs.readdirSync(dir).filter(filter).sort()
    .map((f) => [f, sha256File(path.join(dir, f))]));
}

function buildBenchmarkCasesForRoot(root) {
  const out = [{
    id: '00', file: 'cases/00-healthy.snapshot.json',
    expect: { overall: 'PASS', failedIds: [] },
  }];
  const casesRoot = path.join(root, 'cases');
  for (const entry of fs.readdirSync(casesRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const cj = path.join(casesRoot, entry.name, 'case.json');
    if (!fs.existsSync(cj)) continue;
    const c = JSON.parse(fs.readFileSync(cj, 'utf8'));
    const declared = Array.isArray(c.expectedFailIds) && c.expectedFailIds.length ? c.expectedFailIds : [c.vaccine];
    out.push({
      id: c.id,
      file: path.relative(root, path.resolve(path.dirname(cj), c.bad)).split(path.sep).join('/'),
      expect: { overall: 'FAIL', failedIds: [...declared].sort() },
    });
  }
  return out;
}
