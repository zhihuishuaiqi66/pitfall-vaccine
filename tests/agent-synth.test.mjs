// Offline mock tests for Flow B synthesis experiment & held-out fixture validity.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  HELDOUT_SPECS, buildHeldOutSnapshots, loadHeldOutSnapshots, extractRuleJson, scoreCandidate, buildUserMessage, runChain, runExperiment, verifySynthesisRuns, computeSummary, defaultCallModel, synthSystemPromptForMode,
} from '../scripts/agent-synth.mjs';
import { validateRule } from '../lib/rule-dsl.mjs';

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.error(`  ✗ ${name}\n    ${err.stack || err.message}`); }
}

// Reference answers used ONLY in tests to prove fixture construction is solvable.
const REF_RULES = {
  'T1-nrst-pullup': { schema: 'pitfall-vaccine.rule.v1', id: 'CAND1', title: 'NRST上拉区间', when: { op: 'not', of: { op: 'pull_resistor', net: 'NRST', toNet: '3V3', min: '4.7kΩ', max: '47kΩ' } } },
  'T2-nrst-cap-value': { schema: 'pitfall-vaccine.rule.v1', id: 'CAND2', title: 'NRST电容区间', when: { op: 'not', of: { op: 'cap_between_nets', netA: 'NRST', netB: 'GND', min: '47nF', max: '220nF', minCount: 1 } } },
  'T3-boot1-pulldown': { schema: 'pitfall-vaccine.rule.v1', id: 'CAND3', title: 'BOOT1下拉区间', when: { op: 'not', of: { op: 'pull_resistor', net: 'BOOT1', toNet: 'GND', min: '1kΩ', max: '100kΩ' } } },
  'T4-led-current-limit': { schema: 'pitfall-vaccine.rule.v1', id: 'CAND4', title: 'LED限流区间', when: { op: 'not', of: { op: 'pull_resistor', net: '3V3', toNet: 'LED_PWR_A', min: '100Ω', max: '10kΩ' } } },
};

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-synth-test-'));
const snapDir = path.join(tmpRoot, 'snapshots');
let snapshots;

await test('held-out fixtures: 4 任务各自参考规则在 bad 命中、fixed/negative 不误报', () => {
  buildHeldOutSnapshots({ snapDir });
  snapshots = loadHeldOutSnapshots(snapDir);
  for (const spec of HELDOUT_SPECS) {
    const s = snapshots[spec.id];
    assert.equal(s.bad.drc.errors, 0, `${spec.id} bad DRC 应无 error`);
    assert.equal(s.bad.pcb.pours, 1);
    assert.equal(s.negative.drc.score, 100, `${spec.id} negative 离线 DRC 仍是满分`);
    assert.equal(validateRule(REF_RULES[spec.id]), null);
    const sc = scoreCandidate(REF_RULES[spec.id], s);
    assert.equal(sc.pass, true, `${spec.id} 参考规则未通过准入: ${sc.failures.join('; ')}`);
  }
});

await test('extractRuleJson 支持纯 JSON、代码围栏、带嵌套花括号字符串的前后散文', () => {
  const ref = REF_RULES['T1-nrst-pullup'];
  assert.deepEqual(extractRuleJson(JSON.stringify(ref)), ref);
  assert.deepEqual(extractRuleJson(`\`\`\`json\n${JSON.stringify(ref)}\n\`\`\``), ref);
  const tricky = { ...ref, failMessage: '异常 } 大括号 { 嵌套 "引号" 测试' };
  assert.deepEqual(extractRuleJson(`这是分析过程。\n${JSON.stringify(tricky)}\n希望对你有帮助`), tricky);
  assert.throws(() => extractRuleJson('没有任何JSON'), /未找到 JSON/);
  assert.throws(() => extractRuleJson('{"a": 1'), /大括号不配对/);
  assert.throws(() => extractRuleJson(''), /content 为空/);
});

await test('scoreCandidate 拦截“只查有无器件不限值”漏报、负样本误报与拼写错误', () => {
  const s = snapshots['T2-nrst-cap-value'];
  // 只查 NRST-GND 有无电容（不限容值），C7 容值错焊成 1uF 但仍在原位 -> 抓不到 bad
  const wideCap = { schema: 'pitfall-vaccine.rule.v1', id: 'WIDECAP', title: '不限容值', when: { op: 'not', of: { op: 'cap_between_nets', netA: 'NRST', netB: 'GND', minCount: 1 } } };
  const scWide = scoreCandidate(wideCap, s);
  assert.equal(scWide.pass, false);
  assert.equal(scWide.checks.badCaught, false, '不限容值的 not(cap) 抓不到“换了坏容值但位置还在”');
  assert.equal(scWide.checks.healthyClean, true, 'minCount 缺省应为 1，健康板上 cap_between_nets 为 true 故 not 为 false');

  // 只在 negativeClean 上失败的宽泛多分支规则（健康板过、bad 也抓到、唯独负样本误报）
  const t1s = snapshots['T1-nrst-pullup'];
  const broadOr = {
    schema: 'pitfall-vaccine.rule.v1', id: 'BROADOR', title: '多加了无关支路',
    when: {
      op: 'any',
      of: [
        { op: 'not', of: { op: 'pull_resistor', net: 'NRST', toNet: '3V3', min: '4.7kΩ', max: '47kΩ' } },
        { op: 'not', of: { op: 'pull_resistor', net: '3V3', toNet: 'LED_PWR_A', min: '100Ω', max: '10kΩ' } },
      ],
    },
  };
  const scBroad = scoreCandidate(broadOr, t1s);
  assert.deepEqual(scBroad.checks, { schemaOk: true, badCaught: true, healthyClean: true, negativeClean: false, probesPass: true });
  assert.match(scBroad.failures.join(''), /负样本/);

  const typo = JSON.parse(JSON.stringify(REF_RULES['T1-nrst-pullup']));
  typo.when.of.mincount = 1;
  const scT = scoreCandidate(typo, t1s);
  assert.equal(scT.checks.schemaOk, false);
  assert.match(scT.failures[0], /mincount|不允许字段/);
});

await test('runChain：首轮误报负样本后，收到离线测试反馈在第 2 轮自纠成功', async () => {
  const specT1 = HELDOUT_SPECS[0];
  const broadOr = {
    schema: 'pitfall-vaccine.rule.v1', id: 'BROADOR', title: '多加了无关支路',
    when: {
      op: 'any',
      of: [
        { op: 'not', of: { op: 'pull_resistor', net: 'NRST', toNet: '3V3', min: '4.7kΩ', max: '47kΩ' } },
        { op: 'not', of: { op: 'pull_resistor', net: '3V3', toNet: 'LED_PWR_A', min: '100Ω', max: '10kΩ' } },
      ],
    },
  };
  let callIdx = 0;
  const seenUserMessages = [];
  const fakeModel = async ({ messages }) => {
    callIdx++;
    seenUserMessages.push(messages[1].content);
    const bodyText = JSON.stringify({ model: 'mock', messages, temperature: 0, max_tokens: 6000 });
    const payload = callIdx === 1 ? broadOr : REF_RULES['T1-nrst-pullup'];
    return { bodyText, content: JSON.stringify(payload), finishReason: 'stop', responseModel: 'mock', responseId: `mock-${callIdx}`, usage: { total_tokens: 100 }, latencyMs: 5 };
  };
  const chain = await runChain({ spec: specT1, model: 'mock', snapshots: snapshots[specT1.id], maxRounds: 3, callModel: fakeModel });
  assert.equal(chain.oneShotPass, false);
  assert.equal(chain.passAtMost3, true);
  assert.equal(chain.firstPassRound, 2);
  assert.equal(chain.rounds.length, 2);
  assert.match(seenUserMessages[0], /只输出 1 份候选规则/);
  assert.doesNotMatch(seenUserMessages[0], /离线准入测试失败原因/);
  assert.match(seenUserMessages[1], /离线测试结论/);
  assert.match(seenUserMessages[1], /非目标网络/);
});

await test('runChain：传输层错误在轮内重试且不消耗逻辑修正轮次', async () => {
  let calls = 0;
  const fakeModel = async ({ messages }) => {
    calls++;
    if (calls === 1) throw new Error('network socket hang up');
    const bodyText = JSON.stringify({ model: 'mock', messages, temperature: 0, max_tokens: 6000 });
    return { bodyText, content: JSON.stringify(REF_RULES['T3-boot1-pulldown']), finishReason: 'stop', responseModel: 'mock', usage: { total_tokens: 50 }, latencyMs: 3 };
  };
  const chain = await runChain({ spec: HELDOUT_SPECS[2], model: 'mock', snapshots: snapshots['T3-boot1-pulldown'], maxRounds: 3, transportRetries: 1, callModel: fakeModel });
  assert.equal(chain.oneShotPass, true);
  assert.equal(chain.rounds.length, 1);
  assert.equal(chain.rounds[0].transportAttempts, 2);
});

await test('runExperiment + verifySynthesisRuns：端到端落盘与离线复核（含篡改检测）', async () => {
  let n = 0;
  const fakeModel = async ({ model, messages }) => {
    n++;
    const spec = HELDOUT_SPECS.find((s) => messages[1].content.includes(`目标器件 ${s.targetRef} 在正常板`));
    const rule = REF_RULES[spec.id];
    const bodyText = JSON.stringify({ model, messages, temperature: 0, max_tokens: 6000 });
    return { bodyText, content: JSON.stringify(rule), finishReason: 'stop', responseModel: model, usage: { total_tokens: 80 }, latencyMs: 2 };
  };
  const outFile = path.join(tmpRoot, 'runs.json');
  const doc = await runExperiment({ models: ['mock-a', 'mock-b'], snapDir, outFile, callModel: fakeModel, concurrency: 3 });
  assert.equal(doc.runs.length, 8);
  assert.equal(doc.summaryByModel['mock-a'].oneShotPass, 4);
  assert.equal(doc.summaryByModel['mock-a'].passAtMost3, 4);
  const v1 = verifySynthesisRuns(outFile, snapDir);
  assert.equal(v1.ok, true, v1.problems.join('; '));

  // Tamper: flip one round's raw content to a wrong rule while keeping pass=true.
  const tampered = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  tampered.runs[0].rounds[0].content = JSON.stringify({ id: 'WRONG', title: 'x', when: { op: 'drc_clean', code: 'D004' } });
  fs.writeFileSync(outFile, JSON.stringify(tampered));
  const v2 = verifySynthesisRuns(outFile, snapDir);
  assert.equal(v2.ok, false);
  assert.match(v2.problems.join('\n'), /不一致/);
  void buildUserMessage;
});


await test('defaultCallModel 未显式传 endpoint/apiKey 时使用正确默认桥地址与 Key（回归 Failed to parse URL from undefined）', async () => {
  const oldFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ url, init });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ model: 'mock', choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { total_tokens: 10 } }),
    };
  };
  try {
    const out = await defaultCallModel({ model: 'mock', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, process.env.PITFALL_EVAL_ENDPOINT || 'http://127.0.0.1:8790/v1/chat/completions');
    assert.match(String(seen[0].init.headers.Authorization), /^Bearer /);
    assert.equal(out.responseModel, 'mock');
  } finally {
    globalThis.fetch = oldFetch;
  }
});

await test('持续传输失败立即中止链并标 transportAborted，不烧 2/3 轮且不进模型通过率分母', async () => {
  let calls = 0;
  const alwaysFail = async () => { calls++; throw new Error('network down'); };
  const chain = await runChain({ spec: HELDOUT_SPECS[0], model: 'mock', snapshots: snapshots['T1-nrst-pullup'], maxRounds: 3, transportRetries: 1, callModel: alwaysFail });
  assert.equal(calls, 2, '应在第 1 轮做 1 次重试后停止');
  assert.equal(chain.rounds.length, 1);
  assert.equal(chain.abortedByTransport, true);
  assert.equal(chain.oneShotPass, false);
  assert.equal(chain.passAtMost3, false);
  const sum = computeSummary([chain]);
  assert.equal(sum.mock.completedTasks, 0);
  assert.equal(sum.mock.transportAborted, 1);
  assert.equal(sum.mock.oneShotRate, null, '分母为 0 时比率应为 null 而不是伪装成 0% 模型失败');
});

await test('响应 responseModel 与请求模型不一致时判 pass=false，且离线复核识破翻转', async () => {
  const rule = REF_RULES['T1-nrst-pullup'];
  const wrongModel = async ({ messages }) => ({
    bodyText: JSON.stringify({ model: 'other-model', messages }),
    content: JSON.stringify(rule), finishReason: 'stop', responseModel: 'other-model', usage: { total_tokens: 10 }, latencyMs: 1,
  });
  const chain = await runChain({ spec: HELDOUT_SPECS[0], model: 'mock', snapshots: snapshots['T1-nrst-pullup'], maxRounds: 2, callModel: wrongModel });
  assert.equal(chain.oneShotPass, false);
  assert.equal(chain.anyModelMismatch, true);
  const outFile = path.join(tmpRoot, 'mm-runs.json');
  const doc = {
    schema: 'pitfall-vaccine.synth-runs.v1',
    runs: [chain],
  };
  doc.summaryByModel = computeSummary(doc.runs);
  fs.writeFileSync(outFile, JSON.stringify(doc));
  assert.equal(verifySynthesisRuns(outFile, snapDir).ok, true);
  const tampered = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  tampered.runs[0].oneShotPass = true;
  fs.writeFileSync(outFile, JSON.stringify(tampered));
  assert.equal(verifySynthesisRuns(outFile, snapDir).ok, false);
  void defaultCallModel;
});


await test('Level-2 evidence 盲证据模式：提示词不含 spec.description/目标网络文字，且每块 bad 仅 1 个器件差异', () => {
  const evSys = synthSystemPromptForMode('evidence');
  assert.doesNotMatch(evSys, /4\.7kΩ|47kΩ|47nF|220nF/);
  for (const spec of HELDOUT_SPECS) {
    const s = snapshots[spec.id];
    const fMap = Object.fromEntries(s.fixed.bom.map((x) => [x.ref, x.value]));
    const bDiff = s.bad.bom.filter((x) => fMap[x.ref] !== x.value).map((x) => x.ref);
    const nDiff = s.negative.bom.filter((x) => fMap[x.ref] !== x.value).map((x) => x.ref);
    assert.deepEqual(bDiff, [spec.targetRef], spec.id + ' bad 应只改目标器件');
    assert.deepEqual(nDiff, [spec.negRef], spec.id + ' negative 应只改干扰器件');
    const msg = buildUserMessage(spec, [], { mode: 'evidence', snapshots: s });
    assert.ok(!msg.includes(spec.description), '不能泄露 spec.description');
    assert.ok(!msg.includes(spec.title), '不能泄露 spec.title');
    assert.ok(!msg.includes('4.7kΩ 到 47kΩ') && !msg.includes('47nF 到 220nF') && !msg.includes('1kΩ 到 100kΩ') && !msg.includes('100Ω 到 10kΩ'));
    assert.match(msg, /正常参考板 BOM/);
    assert.match(msg, /待检板 BOM/);
  }
});

await test('Level-2 evidence 模式 runExperiment + verifySynthesisRuns：两轮自纠链离线复核与反馈链篡改检测', async () => {
  const broad = { schema: 'pitfall-vaccine.rule.v1', id: 'BROAD', title: '过宽', when: { op: 'not', of: { op: 'cap_between_nets', netA: 'NRST', netB: 'GND' } } };
  const fake = async ({ model, messages }) => {
    const spec = HELDOUT_SPECS.find((sp) => {
      const bomLines = messages[1].content.split('\n').filter((l) => l.startsWith('[{"ref":'));
      if (bomLines.length < 2) return false;
      const badBom = JSON.parse(bomLines[1]);
      return badBom.find((x) => x.ref === sp.targetRef)?.value === sp.badValue;
    });
    const isRound2 = messages[1].content.includes('离线准入测试失败原因');
    const payload = isRound2 ? REF_RULES[spec.id] : broad;
    return { bodyText: JSON.stringify({ model, messages, temperature: 0, max_tokens: 6000 }), content: JSON.stringify(payload), finishReason: 'stop', responseModel: model, usage: { total_tokens: 120 }, latencyMs: 3 };
  };
  const outFile = path.join(tmpRoot, 'ev-runs.json');
  const doc = await runExperiment({ models: ['mock-ev'], mode: 'evidence', snapDir, outFile, callModel: fake, concurrency: 2 });
  assert.equal(doc.mode, 'evidence');
  assert.ok(doc.runs.some((r) => r.passAtMost3 && !r.oneShotPass), '至少有一条第 2 轮才通过的链以检验反馈绑定');
  const v = verifySynthesisRuns(outFile, snapDir);
  assert.equal(v.ok, true, v.problems.join('; '));
  const t = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  const multi = t.runs.find((r) => r.rounds.length >= 2);
  multi.rounds[0].content = JSON.stringify({ schema: 'pitfall-vaccine.rule.v1', id: 'EVIL', title: '改过的首轮', when: { op: 'not', of: { op: 'tracks_min', value: 1 } } });
  fs.writeFileSync(outFile, JSON.stringify(t));
  const v2 = verifySynthesisRuns(outFile, snapDir);
  assert.equal(v2.ok, false);
  assert.match(v2.problems.join('\n'), /promptSha256/);
});

await test('边界探针准入：旧评分下能蒙混过关的过宽区间规则（如 10nF–470nF、1k–100kΩ 配 100kΩ 探针）被正确拦截', () => {
  const kimiT2 = { schema: 'pitfall-vaccine.rule.v1', id: 'WIDE', title: '过宽电容区间', when: { op: 'not', of: { op: 'cap_between_nets', netA: 'NRST', netB: 'GND', min: '10nF', max: '470nF', minCount: 1 } } };
  const sc2 = scoreCandidate(kimiT2, snapshots['T2-nrst-cap-value'], HELDOUT_SPECS[1].probes);
  assert.equal(sc2.checks.badCaught && sc2.checks.healthyClean && sc2.checks.negativeClean, true, '旧三快照口径它确实全过');
  assert.equal(sc2.checks.probesPass, false);
  assert.equal(sc2.pass, false);
  const kimiT1 = { schema: 'pitfall-vaccine.rule.v1', id: 'WIDE1', title: '过宽上拉区间', when: { op: 'not', of: { op: 'pull_resistor', net: 'NRST', toNet: '3V3', min: '1kΩ', max: '100kΩ', minCount: 1 } } };
  const sc1 = scoreCandidate(kimiT1, snapshots['T1-nrst-pullup'], HELDOUT_SPECS[0].probes);
  assert.equal(sc1.checks.probesPass, false, '100kΩ 上界探针应抓住 max=100kΩ 过宽上界');
  assert.equal(sc1.pass, false);
  // 参考区间规则应全过探针
  assert.equal(scoreCandidate(REF_RULES['T2-nrst-cap-value'], snapshots['T2-nrst-cap-value'], HELDOUT_SPECS[1].probes).pass, true);
});

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`\n${passed}/${passed + failed} agent-synth tests passed`);
if (failed > 0) process.exit(1);
