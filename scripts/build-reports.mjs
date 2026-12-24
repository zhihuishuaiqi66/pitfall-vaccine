#!/usr/bin/env node
// Deterministically generate the 6 case comparison HTML reports under docs/reports/.
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../lib/snapshot.mjs';
import { buildReportHtml } from '../lib/report.mjs';
import { loadCases } from '../lib/cases.mjs';

const projectDir = path.join(REPO_ROOT, 'fixtures/stm32f103-rev2/project');
const outDir = path.join(REPO_ROOT, 'docs/reports');
fs.mkdirSync(outDir, { recursive: true });

for (const c of loadCases()) {
  const bad = JSON.parse(fs.readFileSync(c.badPath, 'utf8'));
  const fixed = JSON.parse(fs.readFileSync(path.join(c.dir, c.fixed), 'utf8'));
  const html = await buildReportHtml({
    snapshot: bad,
    compareSnapshot: fixed,
    projectDir,
    title: `病例 ${c.id} · ${c.title}`,
  });
  const out = path.join(outDir, `case-${c.id}.html`);
  fs.writeFileSync(out, html, 'utf8');
  console.log(`wrote ${path.relative(REPO_ROOT, out)}`);
}
