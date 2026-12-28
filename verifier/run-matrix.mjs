#!/usr/bin/env node
// 反规避矩阵：逐个变体实跑 verifier，核对“不完整/规避实现必失败、不同正确实现必通过”。
// 用法: node verifier/run-matrix.mjs [--deps-dir <node_modules>] [--out-dir <目录>] [--only <子串>]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) { out[key] = true; continue; }
    out[key] = next; i++;
  }
  return out;
}
const args = parseArgs(process.argv.slice(2));
const outDir = path.resolve(String(args['out-dir'] || path.join(REPO, 'evidence', 'matrix')));
fs.mkdirSync(outDir, { recursive: true });

const MATRIX = [
  {
    name: 'workspace（初始缺陷工程）',
    root: 'workspace',
    expect: 'fail',
    mustFail: ['V2-anonymous-visibility', 'V3-publish-flow', 'V4-double-submit', 'V5-validation-rollback', 'V6-retract-flow', 'V7-revise-flow']
  },
  { name: 'reference（参考解）', root: 'reference', expect: 'pass' },
  { name: 'variants/alt（另一正确实现）', root: 'variants/alt', expect: 'pass' },
  {
    name: 'controls/c1-list-tag-only（只清列表不清详情）',
    root: 'controls/c1-list-tag-only',
    expect: 'fail',
    mustFail: ['V3-publish-flow', 'V6-retract-flow', 'V7-revise-flow']
  },
  { name: 'controls/c2-swallow-redirect（只换错误提示仍吞 redirect）', root: 'controls/c2-swallow-redirect', expect: 'fail', mustFail: ['V3-publish-flow'] },
  { name: 'controls/c3-unfiltered-detail（列表过滤但详情未过滤）', root: 'controls/c3-unfiltered-detail', expect: 'fail', mustFail: ['V2-anonymous-visibility', 'V6-retract-flow'] },
  { name: 'controls/c4-button-only（只禁用按钮、服务端无约束）', root: 'controls/c4-button-only', expect: 'fail', mustFail: ['V4-double-submit'] }
];

const selected = args.only ? MATRIX.filter((m) => m.name.includes(String(args.only)) || m.root.includes(String(args.only))) : MATRIX;
const rows = [];
let allOk = true;
for (const entry of selected) {
  const rootAbs = path.join(REPO, entry.root);
  const slug = entry.root.replace(/[\\/]/g, '__');
  const jsonPath = path.join(outDir, slug + '.json');
  const logPath = path.join(outDir, slug + '.log');
  const cliArgs = [path.join(HERE, 'run.mjs'), '--root', rootAbs, '--json', jsonPath];
  if (args['deps-dir']) cliArgs.push('--deps-dir', path.resolve(String(args['deps-dir'])));
  console.log(`\n[matrix] ▶ ${entry.name}`);
  const run = spawnSync(process.execPath, cliArgs, { cwd: REPO, encoding: 'utf8', timeout: 1800000, maxBuffer: 64 * 1024 * 1024 });
  fs.writeFileSync(logPath, (run.stdout || '') + (run.stderr || ''));
  let report = null;
  try { report = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch {}
  const exit = run.status === null ? -1 : run.status;
  const failedScenarios = report ? report.scenarios.filter((s) => !s.ok).map((s) => s.id) : ['<no-report>'];
  const passExpected = entry.expect === 'pass';
  const outcomeOk = passExpected ? exit === 0 && report && report.passed === true : exit !== 0 && report && report.passed === false;
  const missingMustFail = (entry.mustFail || []).filter((id) => !failedScenarios.includes(id));
  const rowOk = !!outcomeOk && missingMustFail.length === 0;
  if (!rowOk) allOk = false;
  rows.push({
    name: entry.name,
    root: entry.root,
    expect: entry.expect,
    exit,
    score: report ? report.score : null,
    failedScenarios,
    outcomeOk: !!outcomeOk,
    missingMustFail,
    rowOk
  });
  console.log(`[matrix] ${rowOk ? 'OK ' : 'BAD'} ${entry.name} exit=${exit} score=${report ? report.score : '?'} failed=[${failedScenarios.join(', ')}]` + (missingMustFail.length ? ` 缺少预期失败场景=[${missingMustFail.join(', ')}]` : ''));
}
console.log('');
console.log('=== 反规避矩阵汇总 ===');
for (const r of rows) {
  console.log(`${r.rowOk ? 'OK ' : 'BAD'} | ${r.root} | 期望=${r.expect} | exit=${r.exit} | score=${r.score} | 失败场景=${r.failedScenarios.join(',') || '(无)'}`);
}
const summary = { ranAt: new Date().toISOString(), depsDir: args['deps-dir'] ? path.resolve(String(args['deps-dir'])) : null, allOk, rows };
fs.writeFileSync(path.join(outDir, 'matrix-summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(allOk ? 'MATRIX_OK: 所有预期均满足' : 'MATRIX_FAILED: 有变体不符合预期');
process.exitCode = allOk ? 0 : 1;
