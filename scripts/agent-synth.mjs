#!/usr/bin/env node
// Flow B: LLM 生成声明式护栏规则的「首轮（one-shot） vs 测试反馈迭代」对照实验。
//
// 与 Flow A（给人审阅的接线/V001 复盘）不同，Flow B 验证护栏本身能否由模型合成。
// 为防止模型照抄仓库内 V001–V006 的原题答案，选用 4 个【库外新故障家族】：
//  - NRST 上拉电阻区间、NRST 复位电容容值、BOOT1 下拉区间、LED 限流电阻区间。
// 每个任务给模型：故障语义描述 + 正常参考板的 BOM/网络结构摘要 + DSL 语法规范；
// 绝不给模型看仓库 guards/ 源码或参考规则答案。
//
// 判分在本地离线完成（零模型判卷）：
//   1) validateRule 严格模式通过（拼错字段、未知算子一律拒收）；
//   2) 在 bad 快照上 when 求值为 true（抓到目标故障）；
//   3) 在 fixed（健康对照）快照上 when 求值为 false（健康板不误报）；
//   4) 在 negative 快照（把【另一个无关器件】改成同样错误值）上 when 为 false
//      （检验作用域精确度，只查“全局存在某坏阻值”的宽泛规则会在这步被抓包）。
//
// 实验口径：
//   pass@1  = 第 1 轮（无反馈 one-shot）通过率；
//   pass≤3  = 最多 3 轮内通过率，第 2–3 轮允许模型看到上一轮【离线准入测试失败原因】
//             后修改规则（明确披露为 test-feedback 闭环，不冒充盲写一次过）。
// 同一任务-模型的第 1 轮同时计入 pass@1 和迭代过程第 1 轮，起点请求体完全一致。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, captureSnapshot, snapshotHash } from '../lib/snapshot.mjs';
import { validateRule, evaluateNode, DSL_SPEC_TEXT } from '../lib/rule-dsl.mjs';
import { injectSchValue, appendGndPour, copyDirSafe } from './build-cases.mjs';
export const DEFAULT_PROJECT = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project');
export const SYNTH_DIR = path.join(REPO_ROOT, 'evidence/agent-synthesis');
export const SNAP_DIR = path.join(SYNTH_DIR, 'snapshots');
export const RUNS_FILE = path.join(SYNTH_DIR, 'synthesis-runs.json');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export const HELDOUT_SPECS = [
  {
    id: 'T1-nrst-pullup',
    title: 'NRST 上拉电阻区间偏离',
    targetRef: 'R1', badValue: '1M', negRef: 'R4', negValue: '1M',
    description: '复位网络 NRST 与电源网络 3V3 之间应当存在一颗上拉电阻（上拉即接到电源 3V3，不是 GND），其阻值必须在 4.7kΩ 到 47kΩ 之间（含边界值）。当 NRST 与 3V3 之间没有落入该区间的电阻（例如上拉电阻被错焊成了 1MΩ，或阻值过小/过大）时判为异常。注意：判定范围只限 NRST 与 3V3 之间的上拉电阻，其他电阻（如接在 3V3 与 LED_PWR_A 之间的限流电阻 R4）变化不应引起误报。',
  },
  {
    id: 'T2-nrst-cap-value',
    title: 'NRST 复位电容容值异常',
    targetRef: 'C7', badValue: '1uF', negRef: 'C8', negValue: '1uF',
    description: '复位网络 NRST 与 GND 之间的复位电容容值必须在 47nF 到 220nF 之间（含边界值）。当 NRST 与 GND 之间没有落入该区间的电容时判为异常。注意：只针对 NRST 网络与 GND 之间的电容，晶振或其他支路电容容值变化不应误报。',
  },
  {
    id: 'T3-boot1-pulldown',
    title: 'BOOT1 下拉电阻短路/阻值异常',
    targetRef: 'R3', badValue: '0Ω', negRef: 'R5', negValue: '0Ω',
    description: '启动配置引脚 BOOT1 必须有对 GND 的有效下拉电阻，其阻值必须在 1kΩ 到 100kΩ 之间（含边界值）。当 BOOT1 与 GND 之间没有落入该区间内的下拉电阻（例如被错焊成 0Ω 直接拉死，或阻值过大失去下拉作用）时判为异常。注意：只针对 BOOT1 网络，其他网络上的电阻变化（例如 LED 支路）不应误报。',
  },
  {
    id: 'T4-led-current-limit',
    title: 'LED 限流电阻过小导致过流',
    targetRef: 'R4', badValue: '10Ω', negRef: 'R2', negValue: '10Ω',
    description: '电源网络 3V3 到 LED 正极网络 LED_PWR_A 之间的限流电阻阻值必须在 100Ω 到 10kΩ 之间（含边界值）。当 3V3 与 LED_PWR_A 之间没有落入该区间的电阻（例如错焊成 10Ω 小电阻导致 LED 过流）时判为异常。注意：阻值条件必须限定在 3V3–LED_PWR_A 这条支路两端，BOOT0 等其他支路的电阻同样改成小阻值时不能误报。',
  },
];

/**
 * Generate bad & negative snapshots for each held-out spec (fixed = healthy baseline).
 * Every snapshot is captured from a temporary project copy via captureSnapshot.
 */
export function buildHeldOutSnapshots({ projectDir = DEFAULT_PROJECT, snapDir = SNAP_DIR } = {}) {
  fs.mkdirSync(snapDir, { recursive: true });
  const designCandidate = [path.join(projectDir, 'design.json'), path.join(path.dirname(projectDir), 'design.json')].find((p) => fs.existsSync(p)) || null;
  const healthyPath = path.join(REPO_ROOT, 'cases/00-healthy.snapshot.json');
  const manifest = { schema: 'pitfall-vaccine.synth-snapshots.v1', healthyFile: 'cases/00-healthy.snapshot.json', tasks: {} };

  for (const spec of HELDOUT_SPECS) {
    const taskFiles = {};
    for (const [role, ref, value] of [
      ['bad', spec.targetRef, spec.badValue],
      ['negative', spec.negRef, spec.negValue],
    ]) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `pv-synth-${role}-`));
      try {
        const copy = path.join(tmp, 'project');
        copyDirSafe(projectDir, copy);
        appendGndPour(copy);
        injectSchValue(copy, ref, value, `synth${spec.id.slice(0, 2)}${role}attr`, 88001);
        const snap = captureSnapshot(copy, { designFile: designCandidate });
        snap.project.source = 'derived: fixtures/stm32f103-rev2/project (held-out synthesis fixture)';
        snap.fixture = {
          kind: 'derived-fault',
          task: spec.id,
          role: role === 'negative' ? 'negative-control' : 'target-fault',
          method: role === 'negative'
            ? `temp copy + healthy GND POUR + override non-target ${ref} Value="${value}" (off-target perturbation, expected PASS) `
            : `temp copy + healthy GND POUR + override target ${ref} Value="${value}" (expected target rule FAIL)`,
          treatment: 're-captured via captureSnapshot; GND POUR added by script (not EDA GUI pour run)',
        };
        const rel = path.relative(REPO_ROOT, path.join(snapDir, `${spec.id}.${role}.json`)).split(path.sep).join('/');
        const abs = path.resolve(REPO_ROOT, rel);
        if (snap.drc.errors !== 0) throw new Error(`held-out ${spec.id} ${role} 意外产生 ${snap.drc.errors} 个 DRC error（检查是否漏传 designFile 规则）`);
        fs.writeFileSync(abs, `${JSON.stringify(snap, null, 2)}\n`, 'utf8');
        taskFiles[role] = rel;
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
    taskFiles.fixed = manifest.healthyFile;
    manifest.tasks[spec.id] = taskFiles;
  }
  fs.writeFileSync(path.join(snapDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

export function loadHeldOutSnapshots(snapDir = SNAP_DIR) {
  const manifest = JSON.parse(fs.readFileSync(path.join(snapDir, 'manifest.json'), 'utf8'));
  const out = {};
  for (const spec of HELDOUT_SPECS) {
    const entry = manifest.tasks[spec.id];
    if (!entry) throw new Error(`held-out manifest 缺少任务 ${spec.id}`);
    const load = (rel) => JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, rel), 'utf8'));
    out[spec.id] = { bad: load(entry.bad), negative: load(entry.negative), fixed: load(entry.fixed) };
  }
  return out;
}

/**
 * Robustly extract one JSON rule object from model content.
 * Handles bare JSON, ```json fences, or surrounding prose with balanced braces.
 */
export function extractRuleJson(content) {
  if (typeof content !== 'string' || !content.trim()) throw new Error('模型响应 content 为空');
  let s = content.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (fence) s = fence[1].trim();
  try {
    const direct = JSON.parse(s);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
    throw new Error('解析结果不是 JSON 对象');
  } catch (directErr) {
    // Fall through to balanced-brace extraction.
    if (directErr && /解析结果不是/.test(directErr.message)) throw directErr;
  }
  const start = s.indexOf('{');
  if (start < 0) throw new Error('响应中未找到 JSON 对象起始 {');
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const candidate = s.slice(start, i + 1);
        try {
          const parsed = JSON.parse(candidate);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
          throw new Error('解析结果不是 JSON 对象');
        } catch (e) {
          throw new Error(`JSON 解析失败: ${e.message}`);
        }
      }
    }
  }
  throw new Error('JSON 大括号不配对（响应可能被 max_tokens 截断）');
}

/**
 * Offline deterministic admission scoring of one candidate rule.
 */
export function scoreCandidate(rule, snapshots) {
  const checks = { schemaOk: false, badCaught: false, healthyClean: false, negativeClean: false };
  const failures = [];
  const schemaErr = validateRule(rule);
  if (schemaErr) {
    failures.push(`DSL 严格校验拒绝：${schemaErr}`);
    return { pass: false, checks, failures };
  }
  checks.schemaOk = true;
  const badOk = evaluateNode(rule.when, snapshots.bad).ok;
  const fixedOk = evaluateNode(rule.when, snapshots.fixed).ok;
  const negOk = evaluateNode(rule.when, snapshots.negative).ok;
  checks.badCaught = badOk;
  checks.healthyClean = !fixedOk;
  checks.negativeClean = !negOk;
  if (!checks.badCaught) failures.push('漏报：在目标故障快照（bad）上 when 求值为 false，未抓到异常');
  if (!checks.healthyClean) failures.push('误报：在健康对照快照（fixed/healthy）上 when 求值为 true，把正常板判成了故障');
  if (!checks.negativeClean) failures.push('误报：在【非目标网络同类型扰动】负样本（negative，把无关器件改成同样异常值、目标器件保持正常）上 when 求值为 true，说明规则没把条件限定在指定网络/器件范围');
  return { pass: failures.length === 0, checks, failures };
}

export const SYNTH_SYSTEM_PROMPT = `${DSL_SPEC_TEXT}

额外硬性要求：
- 只输出一个 JSON 对象，不要输出 markdown 代码围栏，不要输出任何解释文字。
- 顶层必须带 id（大写字母开头的大写标识，如 "CAND1"）与 title（中文短标题）；schema 写 "pitfall-vaccine.rule.v1"。
- when 描述【故障条件】，when 求值为 true 时判故障（FAIL），false 时判正常（PASS）。务必把语义方向想清楚：正常板 PASS，目标故障板 FAIL，非目标网络的同类参数扰动不误报。
- 阻值/容值区间字符串必须带正确单位（如 "4.7kΩ"、"47kΩ"、"47nF"、"220nF"、"100Ω"、"10kΩ"、"1kΩ"、"100kΩ"）。
- pull_resistor 用 net 与 toNet 指定支路两端网络（方向可互换匹配），cap_between_nets 用 netA 与 netB。`;

/**
 * Build the round-N user message. Round 1 is the pure one-shot prompt;
 * later rounds append ONLY offline test-failure feedback (disclosed test-feedback loop).
 */
export function buildUserMessage(spec, prevRounds = []) {
  const head = [
    `【任务】请编写一条 JSON 规则检出下面的参数故障（库外新场景）：`,
    spec.description,
    '',
    '【正常参考板相关器件参数（健康状态）】',
    `- 目标器件 ${spec.targetRef} 在正常板上的参数属于合格区间；BOM 每项形如 {"ref":"R1","kind":"resistor","value":"10k","pinNets":{"1":"3V3","2":"NRST"}}。`,
    '- 电路拓扑提示：电阻/电容两端引脚分别接在不同网络上时，才能用 pull_resistor / cap_between_nets 命中对应支路。',
  ].join('\n');
  if (prevRounds.length) {
    const hist = prevRounds.map((r, idx) => {
      const candidateText = r.extractedRule ? JSON.stringify(r.extractedRule) : `(解析失败：${r.extractError || '无 JSON'})`;
      return `第 ${idx + 1} 轮候选：${candidateText}\n第 ${idx + 1} 轮离线测试结论：${r.score ? r.score.failures.join('；') : (r.extractError || '候选 JSON 解析失败')}`;
    }).join('\n\n');
    return `${head}\n\n【历史候选与离线准入测试反馈（仅测试结论，不含标准答案）】\n${hist}\n\n请根据上面附带的【离线准入测试失败原因】修正规则，重新只输出完整候选规则 JSON 对象（不要输出解释文字）。`;
  }
  return `${head}\n\n【本次要求】只输出 1 份候选规则 JSON 对象。`;
}

async function defaultCallModel({ model, messages, maxTokens = 6000, endpoint, apiKey, timeoutMs = 240000 }) {
  const t0 = Date.now();
  const body = { model, messages, temperature: 0, max_tokens: maxTokens };
  const bodyText = JSON.stringify(body);
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: bodyText,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const rawText = await resp.text();
  const latencyMs = Date.now() - t0;
  if (!resp.ok) {
    const err = new Error(`HTTP ${resp.status}: ${rawText.slice(0, 300)}`);
    err.httpStatus = resp.status;
    throw err;
  }
  const json = JSON.parse(rawText);
  return {
    bodyText,
    content: json.choices?.[0]?.message?.content ?? '',
    finishReason: json.choices?.[0]?.finish_reason ?? null,
    responseModel: json.model ?? null,
    responseId: json.id ?? null,
    usage: json.usage ?? null,
    latencyMs,
  };
}

/**
 * Run one (model, task) iterative chain of up to maxRounds.
 * Transport errors (HTTP/network) are retried once at the SAME round without prompt feedback;
 * logic failures advance the round with offline test feedback.
 */
export async function runChain({ spec, model, snapshots, maxRounds = 3, callModel, transportRetries = 1, onProgress = null }) {
  const rounds = [];
  for (let r = 1; r <= maxRounds; r++) {
    const messages = [
      { role: 'system', content: SYNTH_SYSTEM_PROMPT },
      { role: 'user', content: buildUserMessage(spec, rounds) },
    ];
    let raw = null, transportErr = null, transportAttempts = 0;
    for (let attempt = 0; attempt <= transportRetries; attempt++) {
      transportAttempts++;
      try {
        raw = await callModel({ model, messages, maxTokens: 6000 });
        transportErr = null;
        break;
      } catch (err) {
        transportErr = err.message;
        if (attempt < transportRetries) await new Promise((res) => setTimeout(res, 3000));
      }
    }
    let extractedRule = null, extractError = null, score = null;
    if (raw) {
      try { extractedRule = extractRuleJson(raw.content); } catch (e) { extractError = e.message; }
      if (extractedRule) score = scoreCandidate(extractedRule, snapshots);
      else score = { pass: false, checks: { schemaOk: false, badCaught: false, healthyClean: false, negativeClean: false }, failures: [`响应无法解析为规则 JSON：${extractError}`] };
    }
    const rec = {
      round: r,
      promptSha256: sha256(messages[0].content + '\n---USER---\n' + messages[1].content),
      requestBodySha256: raw ? sha256(raw.bodyText || JSON.stringify({ model, messages, temperature: 0, max_tokens: 6000 })) : null,
      transportAttempts,
      transportError: transportErr,
      content: raw ? raw.content : null,
      finishReason: raw ? raw.finishReason : null,
      responseModel: raw ? raw.responseModel : null,
      modelMismatch: raw ? raw.responseModel !== model : false,
      usage: raw ? raw.usage : null,
      latencyMs: raw ? raw.latencyMs : null,
      extractedRule,
      extractError,
      score,
      pass: !!(score && score.pass),
    };
    rounds.push(rec);
    if (onProgress) onProgress(spec.id, model, r, rec.pass);
    if (rec.pass) break;
  }
  return {
    taskId: spec.id,
    model,
    rounds,
    oneShotPass: !!(rounds[0] && rounds[0].pass),
    passAtMost3: rounds.some((x) => x.pass),
    firstPassRound: (rounds.find((x) => x.pass) || {}).round || null,
    totalTokens: rounds.reduce((acc, r) => acc + (r.usage?.total_tokens || 0), 0),
    anyModelMismatch: rounds.some((r) => r.modelMismatch),
  };
}

export async function runExperiment({ models, maxRounds = 3, outFile = RUNS_FILE, snapDir = SNAP_DIR, callModel = defaultCallModel, concurrency = 4, rebuildSnapshots = false }) {
  if (rebuildSnapshots || !fs.existsSync(path.join(snapDir, 'manifest.json'))) {
    buildHeldOutSnapshots({ snapDir });
  }
  const allSnapshots = loadHeldOutSnapshots(snapDir);
  const tasks = [];
  for (const model of models) for (const spec of HELDOUT_SPECS) tasks.push({ spec, model });

  const runs = [];
  const doc = {
    schema: 'pitfall-vaccine.synth-runs.v1',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    temperature: 0,
    maxTokens: 6000,
    maxRounds,
    endpoint: process.env.PITFALL_EVAL_ENDPOINT || 'http://127.0.0.1:8790/v1/chat/completions',
    promptSha256: sha256(SYNTH_SYSTEM_PROMPT),
    dslEngineSha256: sha256(fs.readFileSync(path.join(REPO_ROOT, 'lib/rule-dsl.mjs'))),
    taskSpecs: HELDOUT_SPECS,
    snapshotHashes: Object.fromEntries(Object.entries(allSnapshots).map(([k, v]) => [k, {
      bad: snapshotHash(v.bad), negative: snapshotHash(v.negative), fixed: snapshotHash(v.fixed),
    }])),
    models,
    runs,
  };
  const save = () => {
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const tmp = `${outFile}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, outFile);
  };

  // Worker pool with bounded concurrency.
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor++;
      const { spec, model } = tasks[idx];
      const chain = await runChain({
        spec, model, snapshots: allSnapshots[spec.id], maxRounds, callModel,
        onProgress: (t, m, r, pass) => console.log(`[synth] ${m} ${t} round ${r}: ${pass ? 'PASS' : 'fail'}`),
      });
      runs.push(chain);
      save();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()));

  doc.finishedAt = new Date().toISOString();
  runs.sort((a, b) => (a.model + a.taskId).localeCompare(b.model + b.taskId));
  doc.summaryByModel = computeSummary(runs);
  save();
  return doc;
}

export function computeSummary(runs) {
  const byModel = new Map();
  for (const r of runs) {
    if (!byModel.has(r.model)) byModel.set(r.model, []);
    byModel.get(r.model).push(r);
  }
  const summaryByModel = {};
  for (const [model, list] of byModel) {
    const n = list.length;
    const oneShot = list.filter((x) => x.oneShotPass).length;
    const pass3 = list.filter((x) => x.passAtMost3).length;
    const roundsToPass = list.map((x) => x.firstPassRound || maxRoundOf(x));
    summaryByModel[model] = {
      tasks: n,
      oneShotPass: oneShot,
      oneShotRate: n ? Number((oneShot / n).toFixed(3)) : 0,
      passAtMost3: pass3,
      passAtMost3Rate: n ? Number((pass3 / n).toFixed(3)) : 0,
      avgRoundsToOutcome: n ? Number((roundsToPass.reduce((a, b) => a + b, 0) / n).toFixed(2)) : 0,
      totalTokens: list.reduce((a, x) => a + x.totalTokens, 0),
      anyModelMismatch: list.some((x) => x.anyModelMismatch),
    };
  }
  return summaryByModel;
}

function maxRoundOf(run) {
  return run.rounds.length ? run.rounds[run.rounds.length - 1].round : 1;
}

/**
 * Offline verification of a stored synthesis-runs.json: re-extract every stored raw
 * response content, re-score with current rule-dsl on committed snapshots, and
 * confirm stored extractedRule / pass / summaryByModel were not hand-edited.
 */
export function verifySynthesisRuns(outFile = RUNS_FILE, snapDir = SNAP_DIR) {
  const problems = [];
  if (!fs.existsSync(outFile)) return { ok: false, problems: [`文件不存在: ${outFile}`] };
  const doc = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  const snapshots = loadHeldOutSnapshots(snapDir);
  for (const run of (doc.runs || [])) {
    const snaps = snapshots[run.taskId];
    if (!snaps) { problems.push(`未知 taskId ${run.taskId}`); continue; }
    let recomputedOneShot = false, recomputedAtMost3 = false, firstPass = null;
    for (const r of (run.rounds || [])) {
      if (r.content === null) {
        if (r.pass !== false) problems.push(`${run.model}/${run.taskId} r${r.round} transport 失败但记为 pass`);
        continue;
      }
      let rule = null, err = null;
      try { rule = extractRuleJson(r.content); } catch (e) { err = e.message; }
      const score = rule ? scoreCandidate(rule, snaps) : { pass: false, failures: [`响应无法解析为规则 JSON：${err}`] };
      if ((r.score?.pass || false) !== score.pass) problems.push(`${run.model}/${run.taskId} r${r.round} 记录 score.pass=${r.score?.pass} 与离线重判 ${score.pass} 不一致`);
      if (JSON.stringify(r.extractedRule ?? null) !== JSON.stringify(rule)) problems.push(`${run.model}/${run.taskId} r${r.round} extractedRule 与原始响应重解析不一致`);
      if (r.round === 1) recomputedOneShot = score.pass;
      if (score.pass) { recomputedAtMost3 = true; if (firstPass === null) firstPass = r.round; }
    }
    if (!!run.oneShotPass !== recomputedOneShot) problems.push(`${run.model}/${run.taskId} oneShotPass 与重算不一致`);
    if (!!run.passAtMost3 !== recomputedAtMost3) problems.push(`${run.model}/${run.taskId} passAtMost3 与重算不一致`);
    if ((run.firstPassRound ?? null) !== firstPass) problems.push(`${run.model}/${run.taskId} firstPassRound 与重算不一致`);
  }
  if (doc.summaryByModel && JSON.stringify(doc.summaryByModel) !== JSON.stringify(computeSummary(doc.runs || []))) {
    problems.push('summaryByModel 与 runs 重算结果不一致');
  }
  return { ok: problems.length === 0, problems };
}

async function main() {
  const args = process.argv.slice(2);
  const getOpt = (k, def) => {
    const i = args.indexOf(k);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
  };
  if (args.includes('--verify')) {
    const res = verifySynthesisRuns(getOpt('--out', RUNS_FILE));
    if (res.ok) { console.log('Flow B 合成实验离线复核通过：所有候选重新解析与重判均与记录一致。'); return; }
    for (const p of res.problems) console.error(` ! ${p}`);
    process.exitCode = 1;
    return;
  }
  if (args.includes('--rebuild-only')) {
    buildHeldOutSnapshots();
    console.log('已重建 Flow B held-out 快照。');
    return;
  }
  const models = getOpt('--models', 'deepseek-v4.1-flash,kimi-k3,qwen3.8-max').split(',').map((s) => s.trim()).filter(Boolean);
  const maxRounds = Number(getOpt('--rounds', '3')) || 3;
  const out = getOpt('--out', RUNS_FILE);
  const doc = await runExperiment({ models, maxRounds, outFile: out, rebuildSnapshots: args.includes('--rebuild-snapshots') });
  console.log(JSON.stringify(doc.summaryByModel, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`agent-synth 失败: ${err.stack || err.message}`);
    process.exitCode = 2;
  });
}
