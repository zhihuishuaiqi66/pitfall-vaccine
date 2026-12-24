#!/usr/bin/env node
// 踩坑疫苗 CLI — zero third-party dependencies besides the vendored MIT parser.

import fs from 'node:fs';
import path from 'node:path';
import { captureSnapshot, REPO_ROOT, snapshotHash } from '../lib/snapshot.mjs';
import { loadGuards, checkSnapshot, printReport } from '../lib/guards.mjs';
import { loadCases, runCases, printCaseResults } from '../lib/cases.mjs';

function usage() {
  console.log(`踩坑疫苗 pitfall-vaccine — 把 AI 画板的翻车教训变成可执行护栏

用法：
  vaccine snapshot --project <文件夹工程> [--design <design.json>] [--out <file>]
  vaccine check <snapshot.json> [--guard V001] [--json] [--guards-dir <dir>]
  vaccine test [--case 01] [--json] [--guards-dir <dir>]
  vaccine list
  vaccine case <01|02|03>

说明：
  snapshot  从 .eprj3 文件夹工程离线算网表 + DRC，生成疫苗读的快照
  check     对一份快照打疫苗：全过 0 / FAIL 命中 1 / 护栏异常 ERROR 2
  test      跑三个病例的「坏 FAIL → 修复 PASS」回归（同样 0/1/2）
  list      列出已入库的疫苗护栏
  case      打印某个病例的复盘卡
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
      console.log(`已写入 ${opts.out} · sha256 ${snapshotHash(snapshot).slice(0, 12)} · ${snapshot.stats.components} 器件 / ${snapshot.stats.nets} 网络 / DRC ${snapshot.stats.drcErrors} error ${snapshot.stats.drcWarnings} warning`);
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
    for (const g of guards) console.log(`${g.id}  ${g.title}  (${g.learnedFrom})`);
    return;
  }

  if (command === 'case') {
    const id = positional[0];
    if (!id) throw new Error('case 需要病例编号，如 01');
    const found = loadCases(id)[0];
    console.log(fs.readFileSync(path.join(found.dir, 'case.md'), 'utf8'));
    return;
  }

  throw new Error(`未知命令：${command}`);
}

main().catch((err) => {
  console.error(`vaccine: ${err.message}`);
  process.exitCode = 2;
});
