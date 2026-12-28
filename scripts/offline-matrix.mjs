#!/usr/bin/env node
// 离线反规避矩阵：只用 Node 内置模块逐个运行 7 个工程的 scripts/offline-selftest.mjs。
// 不访问 npm 网络、不构建、不启动 HTTP 服务；验证存储层核心（src/lib/core.mjs）的区分度：
//   workspace 初始缺陷、c3（详情不过滤）、c4（服务端无幂等约束）必须失败；
//   reference、variants/alt、c1、c2 的存储层必须通过（c1/c2 的缺陷只在 Next 缓存/redirect 层，由 HTTP verifier 覆盖）。
// 用法：node scripts/offline-matrix.mjs [--out-dir evidence/offline]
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
const outDir = path.resolve(REPO, String(args['out-dir'] || 'evidence/offline'));
fs.mkdirSync(outDir, { recursive: true });

const MATRIX = [
  { root: 'workspace', expect: 'fail', note: '初始缺陷工程：公开可见性/来源校验/重复发布事件必须失败' },
  { root: 'reference', expect: 'pass', note: '参考解：存储层全部通过' },
  { root: 'variants/alt', expect: 'pass', note: '另一正确实现（唯一索引冲突幂等）：全部通过' },
  { root: 'controls/c1-list-tag-only', expect: 'pass', note: '只在 Next 缓存 tag 失效处有缺陷，存储层与参考解一致' },
  { root: 'controls/c2-swallow-redirect', expect: 'pass', note: '只在 redirect 被 try/catch 吞掉处有缺陷，存储层与参考解一致' },
  { root: 'controls/c3-unfiltered-detail', expect: 'fail', note: '公开详情查询未过滤 status，O2/O6 必须失败' },
  { root: 'controls/c4-button-only', expect: 'fail', note: '服务端无状态/修订约束与幂等，O3 重复发布必须失败' }
];

const rows = [];
let allOk = true;
for (const entry of MATRIX) {
  const project = path.join(REPO, entry.root);
  const script = path.join(project, 'scripts', 'offline-selftest.mjs');
  const run = spawnSync(process.execPath, [script], { cwd: project, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  const exit = run.status === null ? -1 : run.status;
  const output = (run.stdout || '') + (run.stderr || '');
  const slug = entry.root.replace(/[\\/]/g, '__');
  fs.writeFileSync(path.join(outDir, slug + '.log'), output);
  const ok = entry.expect === 'pass' ? exit === 0 : exit !== 0;
  if (!ok) allOk = false;
  const summaryLine = (output.split(/\r?\n/).filter((l) => l.includes('[offline] scenarios=')).pop() || '').trim();
  rows.push({ root: entry.root, expect: entry.expect, exit, ok, note: entry.note, summaryLine });
  console.log((ok ? 'OK ' : 'BAD') + ' ' + entry.root + ' | 期望=' + entry.expect + ' | exit=' + exit + ' | ' + summaryLine);
}
const summary = { ranAt: new Date().toISOString(), command: 'node scripts/offline-matrix.mjs', allOk, rows };
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log('');
console.log(allOk ? 'OFFLINE_MATRIX_OK: 所有期望均满足' : 'OFFLINE_MATRIX_FAILED: 有工程不符合预期');
console.log('logs: ' + outDir);
process.exitCode = allOk ? 0 : 1;
