#!/usr/bin/env node
// 踩坑疫苗 CLI — zero third-party dependencies besides the vendored MIT parser.

import fs from 'node:fs';
import path from 'node:path';
import { captureSnapshot, REPO_ROOT, snapshotHash } from '../lib/snapshot.mjs';
import { loadGuards, checkSnapshot, printReport } from '../lib/guards.mjs';
import { loadCases, runCases, printCaseResults } from '../lib/cases.mjs';
import { verifyCaseSnapshots, verifyModelEvidence } from '../lib/verify-evidence.mjs';
import { verifySynthesisRuns } from '../scripts/agent-synth.mjs';
import { buildReportHtml } from '../lib/report.mjs';

function usage() {
  console.log(`踩坑疫苗 pitfall-vaccine — 把 AI 画板的翻车教训变成可执行护栏

用法：
  vaccine snapshot --project <文件夹工程> [--design <design.json>] [--out <file>]
  vaccine check <snapshot.json> [--guard V001] [--json] [--guards-dir <dir>]
  vaccine test [--case 01] [--json] [--guards-dir <dir>]
  vaccine list
  vaccine case <编号，如 01 或 04>
  vaccine report <bad快照.json> [--compare <fixed快照.json>] --project <工程目录> --out <报告.html>
  vaccine verify-evidence [--include-archive] [--json] [--model-dir <目录>]

说明：
  snapshot         从 .eprj3 文件夹工程离线算网表 + DRC + BOM，生成疫苗读的快照
  check            对一份快照打疫苗：全过 0 / FAIL 命中 1 / 护栏异常或运行错误 2
  test             跑全部病例（当前 6 个）的「坏 FAIL → 修复 PASS」回归（同样 0/1/2）
  list             列出已入库的疫苗护栏（支持 .mjs 与声明式 .json 规则混装）
  case             打印某个病例的复盘卡
  report           生成零外部依赖的单文件 HTML+SVG 对比报告（标注实际/派生来源徽章）
  verify-evidence  离线核验 case 期望、文件 SHA-256、模型证据的请求/提示词/护栏哈希与重判结果
  --guards-dir <dir>  测试用：临时替换护栏目录（正常使用不需要）`);
}

function parseArgs(argv) {
  const opts = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { opts[key] = next; i++; }
      else opts[key] = true;
    } else positional.push(a);
  }
  return { opts, positional };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || ['-h', '--help', 'help'].includes(command)) return usage();
  const { opts, positional } = parseArgs(rest);
  const guardsDir = opts['guards-dir'] ? path.resolve(opts['guards-dir']) : undefined;

  if (command === 'snapshot') {
    if (!opts.project) throw new Error('snapshot 需要 --project <文件夹工程>');
    const snapshot = captureSnapshot(opts.project, { designFile: opts.design, pourNet: opts['pour-net'] });
    const json = `${JSON.stringify(snapshot, null, 2)}\n`;
    if (opts.out) {
      fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
      fs.writeFileSync(opts.out, json, 'utf8');
      console.log(`已写入 ${opts.out} · sha256 ${snapshotHash(snapshot).slice(0, 12)} · ${snapshot.stats.components} 器件 / ${snapshot.stats.nets} 网络 / BOM ${snapshot.bom.length} / DRC ${snapshot.stats.drcErrors} error ${snapshot.stats.drcWarnings} warning`);
    } else process.stdout.write(json);
    return;
  }

  if (command === 'check') {
    const file = positional[0];
    if (!file) throw new Error('check 需要 <snapshot.json>');
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
    const report = await checkSnapshot(snapshot, {
      guard: opts.guard,
      guards: guardsDir ? await loadGuards(guardsDir) : undefined,
    });
    if (opts.json) console.log(JSON.stringify(report, null, 2));
    else printReport(report);
    process.exitCode = report.counts.error > 0 ? 2 : report.overall === 'PASS' ? 0 : 1;
    return;
  }

  if (command === 'test') {
    const results = await runCases(opts.case, {
      guards: guardsDir ? await loadGuards(guardsDir) : undefined,
    });
    const failures = results.filter((r) => !r.ok);
    const hasError = results.some((r) => r.hasError);
    if (opts.json) console.log(JSON.stringify({ ok: failures.length === 0, results }, null, 2));
    else printCaseResults(results);
    process.exitCode = hasError ? 2 : failures.length === 0 ? 0 : 1;
    return;
  }

  if (command === 'list') {
    const guards = await loadGuards(guardsDir);
    for (const g of guards) console.log(`${g.id}  [${g.kind || 'js'}]  ${g.title}  (${g.learnedFrom})`);
    return;
  }

  if (command === 'case') {
    const id = positional[0];
    if (!id) throw new Error('case 需要病例编号，如 01 或 04');
    const found = loadCases(id)[0];
    console.log(fs.readFileSync(path.join(found.dir, 'case.md'), 'utf8'));
    return;
  }

  if (command === 'report') {
    const file = positional[0];
    if (!file) throw new Error('report 需要 <快照.json>');
    if (!opts.project) throw new Error('report 需要 --project <工程目录>（用于绘制真实几何底图）');
    const out = opts.out || '.tmp/report.html';
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
    const matchedCase = loadCases().find((c) => path.resolve(c.badPath) === path.resolve(file));
    const compareFile = typeof opts.compare === 'string' ? opts.compare : (matchedCase ? matchedCase.fixedPath : path.join(REPO_ROOT, 'cases/00-healthy.snapshot.json'));
    const compareSnapshot = compareFile && fs.existsSync(compareFile) ? JSON.parse(fs.readFileSync(compareFile, 'utf8')) : null;
    const html = await buildReportHtml({
      snapshot, compareSnapshot, projectDir: path.resolve(opts.project),
      title: opts.title || (matchedCase ? `病例 ${matchedCase.id} · ${matchedCase.title}` : `踩坑疫苗 · ${snapshot.fixture?.kind || '快照'} 接种体检报告`),
    });
    const absOut = path.resolve(out);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, html, 'utf8');
    console.log(`已生成离线报告：${absOut}`);
    return;
  }

  if (command === 'verify-evidence') {
    const casesRes = await verifyCaseSnapshots(REPO_ROOT);
    const modelRes = await verifyModelEvidence({
      modelRunsDir: opts['model-dir'] ? path.resolve(opts['model-dir']) : path.join(REPO_ROOT, 'evidence/model-runs'),
      includeArchive: Boolean(opts['include-archive']),
    });
    const synthFiles = [
      path.join(REPO_ROOT, 'evidence/agent-synthesis/synthesis-runs.json'),
      path.join(REPO_ROOT, 'evidence/agent-synthesis/synthesis-evidence-runs.json'),
    ].filter((f) => fs.existsSync(f));
    const synthList = synthFiles.map((f) => ({ file: path.relative(REPO_ROOT, f), ...verifySynthesisRuns(f) }));
    const synthRes = synthList.length ? { ok: synthList.every((x) => x.ok), files: synthList } : null;
    const ok = casesRes.ok && modelRes.ok && (synthRes ? synthRes.ok : true);
    const result = { ok, cases: casesRes, modelEvidence: modelRes, synthesisEvidence: synthRes };
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`病例快照与期望核验：${casesRes.ok ? 'PASS' : 'FAIL'}（${casesRes.checks.cases} 个病例 / ${casesRes.checks.snapshots} 份快照）`);
      for (const p of casesRes.problems) console.log(`  ! ${p}`);
      console.log(`模型实测证据离线核验：${modelRes.ok ? 'PASS' : 'FAIL'}（活跃模型记录 ${modelRes.stats.modelRecordsChecked} 份，用例判定 ${modelRes.stats.caseResultsChecked} 条${opts['include-archive'] ? `，归档文件内部一致性 ${modelRes.stats.archiveFilesChecked} 份` : ''}）`);
      for (const p of modelRes.problems) console.log(`  ! ${p}`);
      if (synthRes) {
        console.log(`Flow B 合成实验离线重判：${synthRes.ok ? 'PASS' : 'FAIL'}（${synthRes.files.length} 个证据文件）`);
        for (const f of synthRes.files) for (const p of (f.problems || [])) console.log(`  ! ${f.file}: ${p}`);
      }
      console.log('说明：模型证据核验重算了 prompt/snapshot/guard/engine 哈希、请求体哈希、严格 parseAnswer、重跑 checkSnapshot 与 ok/passed 计数；不联网、不调模型。');
    }
    process.exitCode = ok ? 0 : 1;
    return;
  }

  throw new Error(`未知命令：${command}`);
}

main().catch((err) => {
  console.error(`vaccine: ${err.message}`);
  process.exitCode = 2;
});
