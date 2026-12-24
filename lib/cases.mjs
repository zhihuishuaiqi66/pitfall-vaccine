// Load the case replays and run the vaccine test protocol:
//   bad snapshot   -> the learned vaccine must return FAIL, and no guard may ERROR
//   fixed snapshot -> every vaccine must PASS (no FAIL, no ERROR)
//
// A bad board may legitimately hit additional real vaccines (a real incident
// can have D004 and D006 at once). False-positive control lives on the healthy
// baseline / independent negative tests, not in forbidding other real hits.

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

export function judgeCaseReports(c, badReport, fixedReport) {
  const problems = [];
  if (badReport.errorIds.length) problems.push(`坏快照有护栏异常(ERROR): ${badReport.errorIds.join(', ')}`);
  if (!badReport.failIds.includes(c.vaccine)) problems.push(`坏快照没有触发 ${c.vaccine}（FAIL）`);
  const expected = Array.isArray(c.expectedFailIds) && c.expectedFailIds.length ? c.expectedFailIds : [c.vaccine];
  if (JSON.stringify([...badReport.failIds].sort()) !== JSON.stringify([...expected].sort())) {
    problems.push(`坏快照 failIds=${JSON.stringify([...badReport.failIds].sort())} 与期望 expectedFailIds=${JSON.stringify([...expected].sort())} 不一致（不许出现额外误报或漏报）`);
  }
  if (fixedReport.errorIds.length) problems.push(`好快照有护栏异常(ERROR): ${fixedReport.errorIds.join(', ')}`);
  if (fixedReport.failIds.length) problems.push(`好快照仍有 FAIL: ${fixedReport.failIds.join(', ')}`);
  if (!fixedReport.errorIds.length && !fixedReport.failIds.length && fixedReport.overall !== 'PASS') {
    problems.push(`好快照 overall=${fixedReport.overall}`);
  }
  return problems;
}

export async function runCases(filter = null, options = {}) {
  const guards = options.guards || await loadGuards();
  const cases = loadCases(filter);
  const results = [];
  for (const c of cases) {
    const bad = JSON.parse(fs.readFileSync(c.badPath, 'utf8'));
    const fixed = JSON.parse(fs.readFileSync(c.fixedPath, 'utf8'));
    const badReport = await checkSnapshot(bad, { guards });
    const fixedReport = await checkSnapshot(fixed, { guards });
    const problems = judgeCaseReports(c, badReport, fixedReport);
    results.push({
      id: c.id,
      title: c.title,
      vaccine: c.vaccine,
      ok: problems.length === 0,
      hasError: badReport.errorIds.length + fixedReport.errorIds.length > 0,
      problems,
      bad: { overall: badReport.overall, failIds: badReport.failIds, errorIds: badReport.errorIds },
      fixed: { overall: fixedReport.overall, failIds: fixedReport.failIds, errorIds: fixedReport.errorIds },
      badReport,
      fixedReport,
    });
  }
  return results;
}

export function printCaseResults(results) {
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  病例 ${r.id} · ${r.title}`);
    console.log(`      坏快照 总体=${r.bad.overall} · 命中=${r.bad.failIds.join(', ') || '(无)'} · ERROR=${r.bad.errorIds.join(', ') || '(无)'}`);
    console.log(`      好快照 总体=${r.fixed.overall} · 命中=${r.fixed.failIds.join(', ') || '(无)'} · ERROR=${r.fixed.errorIds.join(', ') || '(无)'}`);
    for (const p of r.problems) console.log(`      ! ${p}`);
  }
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} 个病例通过「坏 FAIL → 修复 PASS」协议`);
}
