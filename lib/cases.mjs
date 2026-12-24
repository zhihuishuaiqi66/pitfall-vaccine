// Load the three replays and run the vaccine test protocol:
//   bad snapshot  -> the learned vaccine must FAIL, no other vaccine should fire
//   fixed snapshot -> every vaccine must PASS

import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './snapshot.mjs';
import { loadGuards, checkSnapshot } from './guards.mjs';

export const CASES_DIR = path.join(REPO_ROOT, 'cases');

export function loadCases(filter = null) {
  const out = [];
  for (const entry of fs.readdirSync(CASES_DIR, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const caseJson = path.join(CASES_DIR, entry.name, 'case.json');
    if (!fs.existsSync(caseJson)) continue;
    const c = JSON.parse(fs.readFileSync(caseJson, 'utf8'));
    if (filter && c.id !== filter && c.slug !== filter) continue;
    out.push({
      ...c,
      dir: path.join(CASES_DIR, entry.name),
      badPath: path.resolve(path.dirname(caseJson), c.bad),
      fixedPath: path.resolve(path.dirname(caseJson), c.fixed),
    });
  }
  if (filter && out.length === 0) throw new Error(`no such case: ${filter}`);
  return out;
}

export async function runCases(filter = null) {
  const guards = await loadGuards();
  const cases = loadCases(filter);
  const results = [];
  for (const c of cases) {
    const bad = JSON.parse(fs.readFileSync(c.badPath, 'utf8'));
    const fixed = JSON.parse(fs.readFileSync(c.fixedPath, 'utf8'));
    const badReport = await checkSnapshot(bad, { guards });
    const fixedReport = await checkSnapshot(fixed, { guards });
    const badFailedIds = badReport.results.filter((r) => r.status !== 'PASS').map((r) => r.id);
    const problems = [];
    if (badReport.overall !== 'FAIL') problems.push('坏快照没有 FAIL');
    if (!badFailedIds.includes(c.vaccine)) problems.push(`坏快照没有触发 ${c.vaccine}`);
    const unexpectedly = badFailedIds.filter((id) => id !== c.vaccine);
    if (unexpectedly.length) problems.push(`坏快照还触发了其他疫苗: ${unexpectedly.join(',')}`);
    if (fixedReport.overall !== 'PASS') problems.push(`好快照没有全过: ${fixedReport.results.filter((r) => r.status !== 'PASS').map((r) => r.id).join(',')}`);
    results.push({
      id: c.id,
      title: c.title,
      vaccine: c.vaccine,
      ok: problems.length === 0,
      problems,
      bad: { overall: badReport.overall, failedIds: badFailedIds },
      fixed: { overall: fixedReport.overall, failedIds: fixedReport.results.filter((r) => r.status !== 'PASS').map((r) => r.id) },
      badReport,
      fixedReport,
    });
  }
  return results;
}

export function printCaseResults(results) {
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  病例 ${r.id} · ${r.title}`);
    console.log(`      坏快照 [${r.bad.overall}] 命中 ${r.bad.failedIds.join(', ') || '(无)'}`);
    console.log(`      好快照 [${r.fixed.overall}] 命中 ${r.fixed.failedIds.join(', ') || '(无)'}`);
    for (const p of r.problems) console.log(`      ! ${p}`);
  }
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} 个病例通过「坏 FAIL → 修复 PASS」协议`);
}
