// 巷尾更正台 verifier · 黑盒 harness（无第三方依赖，使用 Node 22 内置 node:sqlite）。
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const COPY_SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.turbo', 'coverage', 'out']);
function skipFile(name) {
  return (
    /\.(db|sqlite|sqlite3)$/i.test(name) ||
    /-(wal|shm)$/i.test(name) ||
    /\.tsbuildinfo$/i.test(name) ||
    /^(server\.(out|err)\.log|build\.log|repro.*\.log)$/i.test(name)
  );
}

export function copyProject(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  (function rec(rel) {
    const from = path.join(src, rel);
    const to = path.join(dest, rel);
    let entries = [];
    try {
      entries = fs.readdirSync(from, { withFileTypes: true });
    } catch {
      return;
    }
    fs.mkdirSync(to, { recursive: true });
    for (const ent of entries) {
      if (ent.isDirectory()) {
        if (!COPY_SKIP_DIRS.has(ent.name)) rec(path.join(rel, ent.name));
      } else if (ent.isFile() && !skipFile(ent.name)) {
        fs.copyFileSync(path.join(from, ent.name), path.join(to, ent.name));
      }
    }
  })('');
}

export function runCommand(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: opts.cwd,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', CI: '1', ...(opts.env || {}) },
    encoding: 'utf8',
    timeout: opts.timeout || 600000,
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
    windowsHide: true
  });
  return {
    status: result.status === null ? -1 : result.status,
    timedOut: !!result.error && result.error.code === 'ETIMEDOUT',
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    output: (result.stdout || '') + (result.stderr || '')
  };
}

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

export async function prepareProject({ root, depsDir, log }) {
  if (!fs.existsSync(path.join(root, 'package.json'))) {
    throw new Error(`--root 不是工程目录（缺少 package.json）: ${root}`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiangwei-verify-'));
  copyProject(root, dir);
  if (depsDir) {
    const target = path.resolve(depsDir);
    if (!fs.existsSync(target)) throw new Error(`--deps-dir 不存在: ${target}`);
    fs.symlinkSync(target, path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    log(`[harness] 复用依赖: ${target}`);
  } else {
    log('[harness] pnpm install --frozen-lockfile --prefer-offline ...');
    const inst = runCommand('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: dir, timeout: 600000 });
    if (inst.status !== 0) {
      throw new Error(`依赖安装失败（exit ${inst.status}）:\n${inst.output.slice(-2500)}`);
    }
  }
  return dir;
}

export function buildProject(dir, log) {
  log('[harness] pnpm run build ...');
  const build = runCommand('pnpm', ['run', 'build'], { cwd: dir, timeout: 900000 });
  return build;
}

export function resetDatabase(dir, log) {
  log('[harness] pnpm run db:reset ...');
  return runCommand('pnpm', ['run', 'db:reset'], { cwd: dir, timeout: 120000 });
}

export async function startServer(dir, port, log) {
  const runId = randomUUID();
  const child = spawn('pnpm', ['run', 'start'], {
    cwd: dir,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production', PORT: String(port), XIANGWEI_RUN_ID: runId },
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => { out += String(chunk); });
  child.stderr.on('data', (chunk) => { err += String(chunk); });
  const base = `http://127.0.0.1:${port}`;
  const stop = () => {
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGTERM');
    } catch {}
  };
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`生产服务提前退出（exit ${child.exitCode}）: ${(err || out).slice(-1500)}`);
    }
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) {
        const payload = await res.json().catch(() => null);
        if (payload && payload.ok === true && payload.service === 'xiangwei-corrections' && payload.runId === runId) {
          return { base, port, stop, logs: () => ({ out, err }) };
        }
      }
    } catch {}
    await sleep(250);
  }
  stop();
  throw new Error('生产服务 90s 内未通过 /api/health: ' + (err || out).slice(-1500));
}

export function decodeHtml(text) {
  return String(text)
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function parseForms(html) {
  const forms = [];
  const formRe = /<form([^>]*)>([\s\S]*?)<\/form>/g;
  let m;
  while ((m = formRe.exec(html))) {
    const attrs = m[1];
    const inner = m[2];
    const fields = [];
    const inputRe = /<input([^>]*)\/?>/g;
    let im;
    while ((im = inputRe.exec(inner))) {
      const a = im[1];
      const type = (a.match(/\stype="([^"]*)"/) || [])[1] || 'text';
      if (['submit', 'button', 'image', 'file', 'reset'].includes(type)) continue;
      const name = (a.match(/\sname="([^"]*)"/) || [])[1];
      if (!name) continue;
      const value = (a.match(/\svalue="([^"]*)"/) || [])[1] || '';
      fields.push([decodeHtml(name), decodeHtml(value)]);
    }
    const taRe = /<textarea([^>]*)>([\s\S]*?)<\/textarea>/g;
    let tm;
    while ((tm = taRe.exec(inner))) {
      const name = (tm[1].match(/\sname="([^"]*)"/) || [])[1];
      if (name) fields.push([decodeHtml(name), decodeHtml(tm[2])]);
    }
    forms.push({
      testid: (attrs.match(/data-testid="([^"]*)"/) || [])[1] || null,
      action: (attrs.match(/\saction="([^"]*)"/) || [])[1] || '',
      method: ((attrs.match(/\smethod="([^"]*)"/) || [])[1] || 'get').toLowerCase(),
      fields,
      innerHtml: inner
    });
  }
  return forms;
}

export function formByTestId(html, testid) {
  return parseForms(html).find((f) => f.testid === testid) || null;
}

export function withFields(form, overrides = {}) {
  const resulting = form.fields.map(([n, v]) => [n, Object.prototype.hasOwnProperty.call(overrides, n) ? String(overrides[n]) : v]);
  for (const [n, v] of Object.entries(overrides)) {
    if (!resulting.some(([rn]) => rn === n)) resulting.push([n, String(v)]);
  }
  return resulting;
}

export class Site {
  constructor(base) {
    this.base = base;
    this.cookie = '';
  }

  async get(pathname, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    const cookie = Object.prototype.hasOwnProperty.call(opts, 'cookie') ? opts.cookie : this.cookie;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(this.base + pathname, { redirect: 'manual', headers });
    return { status: res.status, location: res.headers.get('location') || '', body: await res.text(), headers: res.headers };
  }

  async submitForm(form, opts = {}) {
    const fd = new FormData();
    for (const [name, value] of opts.fields || form.fields) fd.append(name, value);
    const headers = { origin: this.base };
    const cookie = Object.prototype.hasOwnProperty.call(opts, 'cookie') ? opts.cookie : this.cookie;
    if (cookie) headers.cookie = cookie;
    const url = new URL(form.action || opts.pageUrl, this.base).toString();
    const res = await fetch(url, { method: 'POST', body: fd, headers, redirect: 'manual' });
    return { status: res.status, location: res.headers.get('location') || '', body: await res.text() };
  }

  async postForm(pathname, data, opts = {}) {
    const headers = { 'content-type': 'application/x-www-form-urlencoded', origin: this.base };
    const res = await fetch(this.base + pathname, {
      method: 'POST',
      headers,
      body: new URLSearchParams(data).toString(),
      redirect: 'manual'
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
    if (opts.storeSession) {
      const raw = setCookies.find((c) => c.startsWith('desk_session=') && !c.startsWith('desk_session=;'));
      if (raw) this.cookie = raw.split(';')[0];
    }
    return { status: res.status, location: res.headers.get('location') || '', setCookies, body: await res.text() };
  }

  async login(passcode) {
    return this.postForm('/api/desk/session', { passcode }, { storeSession: true });
  }
}

export function openDb(dir) {
  return new DatabaseSync(path.join(dir, 'data', 'corrections.db'));
}
export function dbAll(dir, sql, params = []) {
  const db = openDb(dir);
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}
export function dbGet(dir, sql, params = []) {
  return dbAll(dir, sql, params)[0] || null;
}
export function correctionBySlug(dir, slug) {
  return dbGet(dir, 'SELECT * FROM corrections WHERE slug = ?', [slug]);
}
export function countEvents(dir, correctionId, kind, revision) {
  if (revision === undefined) {
    const row = dbGet(dir, 'SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ? AND kind = ?', [correctionId, kind]);
    return Number(row ? row.n : 0);
  }
  const row = dbGet(dir, 'SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ? AND kind = ? AND revision = ?', [
    correctionId,
    kind,
    revision
  ]);
  return Number(row ? row.n : 0);
}