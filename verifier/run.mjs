#!/usr/bin/env node
// 巷尾更正台 verifier · 独立黑盒验收器。
// 用法: node verifier/run.mjs --root <工程目录> [--deps-dir <现成 node_modules>] [--json <报告路径>] [--port <端口>] [--keep-temp]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProject, getFreePort, prepareProject, resetDatabase, Site, startServer } from './lib/harness.mjs';
import { createScenarios } from './lib/scenarios.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) { out[key] = true; continue; }
    out[key] = next; i++;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.root || args.help) {
  console.log('用法: node verifier/run.mjs --root <工程目录> [--deps-dir <node_modules>] [--json <报告路径>] [--port <端口>] [--keep-temp]');
  process.exit(args.help ? 0 : 2);
}

const log = (msg) => console.log(msg);
const root = path.resolve(String(args.root));
const rubric = JSON.parse(fs.readFileSync(path.join(HERE, 'rubric.json'), 'utf8'));
const report = {
  tool: 'xiangwei-corrections-verifier',
  rubricVersion: rubric.version,
  startedAt: new Date().toISOString(),
  root,
  passcode: String(args.passcode || 'xiangwei-desk-demo'),
  build: null,
  scenarios: [],
  criteria: [],
  score: 0,
  passed: false,
  error: null
};
let tempDir = null;
let server = null;

try {
  tempDir = await prepareProject({ root, depsDir: args['deps-dir'] ? String(args['deps-dir']) : '', log });
  log('[verifier] temp project: ' + tempDir);
  // 固定运行环境，避免宿主 shell 的 DATABASE_PATH / 口令 / 会话密钥干扰断言。
  process.env.DATABASE_PATH = path.join(tempDir, 'data', 'corrections.db');
  process.env.DESK_PASSCODE = report.passcode;
  process.env.DESK_SESSION_SECRET = 'xiangwei-verifier-session-secret-2026';
  report.environment = { node: process.version, databasePathPinned: 'data/corrections.db', passcodePinned: true };
  const build = buildProject(tempDir, log);
  report.build = { status: build.status, tail: build.output.slice(-1500) };
  if (build.status !== 0) {
    report.scenarios.push({
      id: 'V0-build', title: '生产构建', ok: false,
      checks: [{ name: 'pnpm run build 退出码 0', ok: false, detail: `exit=${build.status}` }]
    });
  } else {
    const reset = resetDatabase(tempDir, log);
    if (reset.status !== 0) throw new Error('pnpm run db:reset 失败: ' + reset.output.slice(-1200));
    const port = args.port ? Number(args.port) : await getFreePort();
    server = await startServer(tempDir, port, log);
    log('[verifier] production server: ' + server.base);
    const site = new Site(server.base);
    const ctx = { site, dir: tempDir, base: server.base, passcode: report.passcode, build, state: {} };
    for (const scenario of createScenarios(ctx)) {
      const checks = [];
      const check = (name, cond, detail = '') => checks.push({ name, ok: !!cond, detail: String(detail || '').slice(0, 400) });
      try {
        await scenario.run(check);
      } catch (error) {
        checks.push({ name: '场景执行异常', ok: false, detail: error && error.stack ? error.stack.split('\n').slice(0, 3).join(' | ') : String(error) });
      }
      const failed = checks.filter((c) => !c.ok);
      const ok = checks.length > 0 && failed.length === 0;
      report.scenarios.push({ id: scenario.id, title: scenario.title, ok, checks });
      log(`${ok ? 'PASS' : 'FAIL'}  ${scenario.id}  ${scenario.title}`);
      for (const f of failed) log(`        - ${f.name}${f.detail ? ' :: ' + f.detail : ''}`);
    }
  }
} catch (error) {
  report.error = error && error.stack ? error.stack : String(error);
  console.error('[verifier] fatal: ' + (error && error.message ? error.message : String(error)));
} finally {
  if (server) server.stop();
  if (tempDir) {
    if (args['keep-temp']) log('[verifier] temp kept: ' + tempDir);
    else { try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {} }
  }
}

const scenarioMap = new Map(report.scenarios.map((s) => [s.id, s]));
let score = 0;
for (const criterion of rubric.criteria) {
  const linked = criterion.scenarios.map((id) => scenarioMap.get(id));
  const ok = linked.length > 0 && linked.every((s) => s && s.ok);
  const earned = ok ? criterion.weight : 0;
  score += earned;
  report.criteria.push({ id: criterion.id, name: criterion.name, weight: criterion.weight, earned, ok, scenarios: criterion.scenarios });
}
const rubricWeightSum = rubric.criteria.reduce((n, c) => n + Number(c.weight || 0), 0);
const mustPassOk = rubric.criteria.filter((c) => c.mustPass).every((c) => {
  const scored = report.criteria.find((x) => x.id === c.id);
  return scored && scored.ok;
});
report.mustPassOk = mustPassOk;
report.rubricWeightSum = rubricWeightSum;
report.score = score;
report.passed =
  !report.error &&
  rubricWeightSum === rubric.total &&
  mustPassOk &&
  report.scenarios.length > 0 &&
  report.scenarios.every((s) => s.ok) &&
  score >= rubric.passThreshold;
report.finishedAt = new Date().toISOString();

console.log('');
console.log('rubric: ' + rubric.title);
for (const c of report.criteria) {
  console.log(`  [${c.ok ? 'x' : ' '}] ${c.id} ${c.name}  ${c.earned}/${c.weight}`);
}
console.log(`score: ${report.score}/${rubric.total}  passed: ${report.passed}`);
if (args.json) {
  const jsonPath = path.resolve(String(args.json));
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n');
  console.log('report: ' + jsonPath);
}
process.exitCode = report.passed ? 0 : 1;