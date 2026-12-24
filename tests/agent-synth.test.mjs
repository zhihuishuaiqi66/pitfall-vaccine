// Offline mock tests for Flow B synthesis experiment & held-out fixture validity.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  HELDOUT_SPECS, buildHeldOutSnapshots, loadHeldOutSnapshots,
  extractRuleJson, scoreCandidate, buildUserMessage, runChain, runExperiment, verifySynthesisRuns,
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
  assert.deepEqual(scBroad.checks, { schemaOk: true, badCaught: true, healthyClean: true, negativeClean: false });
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

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`\n${passed}/${passed + failed} agent-synth tests passed`);
if (failed > 0) process.exit(1);
