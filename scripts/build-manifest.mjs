#!/usr/bin/env node
// 重新生成 PROVENANCE.csv 与 manifest.json（逐文件 SHA-256）。
// 用法：node scripts/build-manifest.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.turbo', 'out', 'coverage']);
function skipFile(rel, name) {
  if (/\.(db|sqlite|sqlite3)$/i.test(name) || /-(wal|shm)$/i.test(name)) return true;
  if (rel.startsWith('evidence/')) return false;
  return /\.tsbuildinfo$/i.test(name) || /^(server\.(out|err)\.log|build\.log|repro.*\.log|install\.log)$/i.test(name);
}
function walk(rel = '') {
  const out = [];
  const abs = path.join(REPO, rel);
  let entries = [];
  try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    const r = rel ? rel + '/' + ent.name : ent.name;
    if (ent.isDirectory()) { if (!SKIP_DIRS.has(ent.name)) out.push(...walk(r)); }
    else if (ent.isFile() && !skipFile(r, ent.name)) out.push(r);
  }
  return out;
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, file))).digest('hex');
}
function top(rel) { return rel.split('/')[0]; }
function roleOf(rel) {
  if (rel.startsWith('workspace/')) return 'initial-buggy-workspace';
  if (rel.startsWith('reference/')) return 'reference-solution';
  if (rel.startsWith('variants/alt/')) return 'alternate-correct-implementation';
  if (rel.startsWith('controls/')) return 'control-' + rel.split('/')[1];
  if (rel.startsWith('verifier/')) return 'verifier';
  if (rel.startsWith('evidence/')) return 'evidence';
  if (rel.startsWith('scripts/')) return 'repo-tooling';
  if (rel.startsWith('workspace/REPORTS/') || rel.includes('/REPORTS/')) return 'defect-report';
  return 'package-doc-or-meta';
}
function methodOf(rel) {
  if (rel.endsWith('/scripts/offline-selftest.mjs') || rel === 'scripts/offline-selftest.mjs') return '原创离线自测脚本（仅 Node 22 内置模块，零第三方依赖）';
  if (rel.endsWith('/scripts/offline-matrix.mjs') || rel === 'scripts/offline-matrix.mjs') return '原创离线矩阵脚本（逐个运行 7 个工程的离线自测）';
  if (rel.endsWith('/src/lib/core.mjs')) return '零第三方依赖存储层核心（ES 模块，Server Actions 与离线自测共用）';
  if (rel.endsWith('seed.json')) return '原创虚构合成数据（手写 JSON）';
  if (rel.endsWith('schema.sql')) return '手写 SQL 结构';
  if (rel.startsWith('workspace/src/')) return '手写 TypeScript/TSX（Next.js 15 App Router）';
  if (rel.startsWith('reference/src/')) return '在初始工程上手写修复（与 workspace 同路径文件为修复后版本）';
  if (rel.startsWith('variants/alt/src/')) return '另一正确实现（共享失效 tag + 唯一索引冲突幂等）';
  if (rel.startsWith('controls/')) return '在参考解上回退/篡改单点形成的对照实现';
  if (rel.startsWith('verifier/')) return '原创黑盒验收脚本/评分表/文档';
  if (rel.startsWith('evidence/')) return '真实命令实跑输出（未改写）';
  if (rel.startsWith('workspace/TASK.md') || rel.endsWith('/TASK.md')) return '手写任务说明与公开契约';
  if (rel.includes('/REPORTS/')) return '手写缺陷反馈（虚构角色）';
  if (rel === 'LICENSE' || rel === 'LICENSE-DOCS.md') return '标准许可文本';
  if (rel === 'PROVENANCE.csv' || rel === 'manifest.json') return '脚本生成';
  return '手写文档/脚本';
}
function licenseOf(rel) {
  if (rel.startsWith('evidence/')) return 'CC BY 4.0';
  if (rel.startsWith('verifier/') && rel.endsWith('.mjs')) return 'MIT';
  if (rel.startsWith('verifier/')) return 'CC BY 4.0';
  if (rel.startsWith('scripts/')) return 'MIT';
  if (/\/src\//.test(rel) || /\/scripts\//.test(rel) || /\/tests\//.test(rel)) return 'MIT';
  if (rel.endsWith('.ts') || rel.endsWith('.tsx') || rel.endsWith('.css') || rel.endsWith('.mjs')) return 'MIT';
  return 'CC BY 4.0';
}

const EXCLUDE_FROM_BOTH = new Set(['PROVENANCE.csv', 'manifest.json']);
const all = walk('').sort();
const provRows = ['path,role,author,source,method,license,modifiable,sha256'];
for (const rel of all) {
  if (EXCLUDE_FROM_BOTH.has(rel)) continue;
  const author = rel.startsWith('workspace/') || rel.startsWith('reference/') || rel.startsWith('variants/') || rel.startsWith('controls/') || rel.startsWith('verifier/') ? 'AsterCode delivery (AI agent)' : 'AsterCode delivery (AI agent)';
  const source = rel.includes('THIRD_PARTY') ? '原创整理；依赖元数据来自各依赖包 package.json' : 'original (fictional/synthetic)';
  provRows.push([rel, roleOf(rel), author, source, methodOf(rel), licenseOf(rel), 'yes', sha256(rel)].map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','));
}
fs.writeFileSync(path.join(REPO, 'PROVENANCE.csv'), provRows.join('\n') + '\n');

// PROVENANCE.csv 是刚写出的，重新遍历后再生成 manifest，保证 manifest 覆盖它。
const allForManifest = walk('').sort();
const files = [];
let bytes = 0;
for (const rel of allForManifest) {
  if (rel === 'manifest.json') continue;
  const stat = fs.statSync(path.join(REPO, rel));
  bytes += stat.size;
  files.push({ path: rel, role: roleOf(rel), license: licenseOf(rel), size: stat.size, sha256: sha256(rel) });
}
const manifest = {
  name: 'xiangwei-corrections-task-package',
  order: 'ClawHunt 19454',
  title: '巷尾更正台 · Next.js 全栈缺陷修复题包',
  version: '1.0.0',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-manifest.mjs',
  note: '逐文件 SHA-256；不含 manifest.json 自身，也不含 node_modules/.next/本地数据库/临时日志。',
  totals: { files: files.length, bytes },
  files
};
fs.writeFileSync(path.join(REPO, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`[manifest] files=${files.length} bytes=${bytes} sha256=逐文件`);