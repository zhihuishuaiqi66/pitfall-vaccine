// Minimal guard engine: run the deterministic "vaccines" on a snapshot.
// Supports both human/JS guards (*.mjs) and declarative JSON DSL rules (*.json).

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { snapshotHash, REPO_ROOT } from './snapshot.mjs';
import { dslGuardFromRule } from './rule-dsl.mjs';

export const GUARDS_DIR = path.join(REPO_ROOT, 'guards');
export const REPORT_SCHEMA = 'pitfall-vaccine.report.v1';

export async function loadGuards(dir = GUARDS_DIR) {
  const files = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.mjs') || f.endsWith('.json'))
    .sort();
  const guards = [];
  for (const file of files) {
    const full = path.join(dir, file);
    if (file.endsWith('.json')) {
      let rule;
      try {
        rule = JSON.parse(fs.readFileSync(full, 'utf8'));
      } catch (err) {
        throw new Error(`invalid JSON guard ${file}: ${err.message}`);
      }
      try {
        guards.push(dslGuardFromRule(rule, file));
      } catch (err) {
        throw new Error(`${file}: ${err.message}`);
      }
    } else {
      const mod = await import(`${pathToFileURL(full).href}?t=${fs.statSync(full).mtimeMs}`);
      const guard = mod.default;
      if (!guard || !guard.id || typeof guard.check !== 'function') {
        throw new Error(`invalid guard module: ${file}`);
      }
      guards.push({ ...guard, kind: 'js', file });
    }
  }
  guards.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return guards;
}

/**
 * Run all (or one) vaccines against a snapshot.
 * Verdicts are three-valued: ERROR (a guard crashed — exit code 2, never
 * countable as a hit), FAIL (a guard returned FAIL — exit code 1), PASS.
 */
export async function checkSnapshot(snapshot, options = {}) {
  const guards = (options.guards || (await loadGuards())).filter((g) => !options.guard || g.id === options.guard);
  if (options.guard && guards.length === 0) throw new Error(`unknown guard: ${options.guard}`);

  const results = [];
  for (const g of guards) {
    let r;
    try {
      r = await g.check(snapshot);
      if (!r || !['PASS', 'FAIL'].includes(r.status)) throw new Error('guard.check must return {status: PASS|FAIL, ...}');
    } catch (err) {
      r = { status: 'ERROR', summary: `guard crashed: ${err.message}`, evidence: [] };
    }
    results.push({
      id: g.id,
      title: g.title,
      status: r.status,
      summary: r.summary || '',
      evidence: r.evidence || [],
      detail: r.detail,
    });
  }

  const failIds = results.filter((r) => r.status === 'FAIL').map((r) => r.id);
  const errorIds = results.filter((r) => r.status === 'ERROR').map((r) => r.id);
  return {
    schema: REPORT_SCHEMA,
    snapshot: {
      project: snapshot.project?.name || null,
      sha256: snapshotHash(snapshot),
    },
    overall: errorIds.length ? 'ERROR' : failIds.length ? 'FAIL' : 'PASS',
    failIds,
    errorIds,
    counts: {
      pass: results.filter((r) => r.status === 'PASS').length,
      fail: results.filter((r) => r.status === 'FAIL').length,
      error: results.filter((r) => r.status === 'ERROR').length,
    },
    results,
  };
}

export function printReport(report) {
  console.log(`踩坑疫苗 · 接种结果：${report.overall}`);
  console.log(`快照 ${report.snapshot.project || '(unknown)'} · ${String(report.snapshot.sha256).slice(0, 12)}`);
  for (const r of report.results) {
    const mark = r.status === 'PASS' ? 'PASS' : r.status;
    console.log(`  [${mark}] ${r.id} ${r.title}`);
    if (r.summary) console.log(`         ${r.summary}`);
    for (const e of r.evidence) console.log(`         - ${e}`);
  }
  console.log(`合计：${report.counts.pass} 通过，${report.counts.fail} 命中，${report.counts.error} 异常`);
}
