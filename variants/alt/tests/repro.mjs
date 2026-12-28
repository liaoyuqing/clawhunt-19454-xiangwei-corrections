#!/usr/bin/env node
// 巷尾更正台 · 生产模式黑盒复现测试（初始工程应失败，修复后应全部通过）。
// 用法：node tests/repro.mjs [--no-build]；环境变量 REPRO_PORT 可指定端口。
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NO_BUILD = process.argv.includes('--no-build');
let PORT = 0;
let BASE = '';
let RUN_ID = '';

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const picked = srv.address().port;
      srv.close(() => resolve(picked));
    });
  });
}
const PASSCODE = process.env.DESK_PASSCODE || 'xiangwei-desk-demo';
const DB_FILE = process.env.DATABASE_PATH || path.join(ROOT, 'data', 'corrections.db');
const SEED_DRAFT_SLUG = '2026-12-20-river-fog';
const SEED_DOUBLE_SLUG = '2026-12-22-lunar-calendar';
const SEED_NO_SOURCE_SLUG = '2026-12-21-crossword-answer';
const SEED_RETRACT_SLUG = '2026-12-18-lane-bus';
const SEED_REVISE_SLUG = '2026-12-19-harbor-market';

function decodeHtml(text) {
  return String(text)
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseForms(html) {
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
      fields,
      innerHtml: inner
    });
  }
  return forms;
}

function formByTestId(html, testid) {
  return parseForms(html).find((f) => f.testid === testid) || null;
}

async function httpGet(pathname, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.cookie) headers.cookie = opts.cookie;
  const res = await fetch(BASE + pathname, { redirect: 'manual', headers });
  return { status: res.status, location: res.headers.get('location') || '', body: await res.text() };
}

async function submitForm(form, opts = {}) {
  const fd = new FormData();
  const fields = opts.fields || form.fields;
  for (const [name, value] of fields) fd.append(name, value);
  const headers = { origin: BASE };
  if (opts.cookie) headers.cookie = opts.cookie;
  const url = new URL(form.action || opts.pageUrl, BASE).toString();
  const res = await fetch(url, { method: 'POST', body: fd, headers, redirect: 'manual' });
  return { status: res.status, location: res.headers.get('location') || '', body: await res.text() };
}

function withFields(form, overrides) {
  const resulting = form.fields.map(([n, v]) => [n, Object.prototype.hasOwnProperty.call(overrides, n) ? String(overrides[n]) : v]);
  for (const [n, v] of Object.entries(overrides)) {
    if (!resulting.some(([rn]) => rn === n)) resulting.push([n, String(v)]);
  }
  return resulting;
}

async function login() {
  const res = await fetch(BASE + '/api/desk/session', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE },
    body: new URLSearchParams({ passcode: PASSCODE }).toString(),
    redirect: 'manual'
  });
  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  const raw = setCookies.find((c) => c.startsWith('desk_session=')) || '';
  return { status: res.status, location: res.headers.get('location') || '', cookie: raw.split(';')[0] };
}

function queryAll(sql, params = []) {
  const db = new DatabaseSync(DB_FILE);
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

function correctionBySlug(slug) {
  return queryAll('SELECT * FROM corrections WHERE slug = ?', [slug])[0] || null;
}

function eventCount(correctionId, kind) {
  const row = queryAll("SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ? AND kind = ?", [correctionId, kind])[0];
  return Number(row ? row.n : 0);
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitForHealth(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + '/api/health');
      if (res.ok) {
        const payload = await res.json().catch(() => null);
        if (payload && payload.ok === true && payload.service === 'xiangwei-corrections' && payload.runId === RUN_ID) return true;
      }
    } catch {}
    await sleep(250);
  }
  return false;
}

async function main() {
  PORT = process.env.REPRO_PORT ? Number(process.env.REPRO_PORT) : await getFreePort();
  BASE = `http://127.0.0.1:${PORT}`;
  console.log(`[repro] root=${ROOT} port=${PORT} production-mode=true`);
  RUN_ID = randomUUID();
  const env = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: '1',
    NODE_ENV: 'production',
    DATABASE_PATH: DB_FILE,
    DESK_PASSCODE: PASSCODE,
    XIANGWEI_RUN_ID: RUN_ID
  };
  if (!NO_BUILD) {
    console.log('[repro] next build ...');
    const build = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { cwd: ROOT, env, stdio: 'inherit' });
    if (build.status !== 0) {
      console.error(`[repro] build failed (exit ${build.status})`);
      process.exit(2);
    }
  }
  const reset = spawnSync(process.execPath, ['scripts/db-reset.mjs'], { cwd: ROOT, env, stdio: 'inherit' });
  if (reset.status !== 0) {
    console.error(`[repro] db reset failed (exit ${reset.status})`);
    process.exit(2);
  }
  // Next 的数据缓存落盘在 .next/cache，跨重启保留；每次运行前清掉，保证 db:reset 后结果可复现。
  try { fs.rmSync(path.join(ROOT, '.next', 'cache'), { recursive: true, force: true }); } catch {}
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
    cwd: ROOT,
    env: { ...env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  let serverErr = '';
  server.stderr.on('data', (chunk) => { serverErr += String(chunk); });
  let serverOut = '';
  server.stdout.on('data', (chunk) => { serverOut += String(chunk); });
  const stopServer = () => {
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      else server.kill('SIGTERM');
    } catch {}
  };
  try {
    if (!(await waitForHealth())) {
      console.error('[repro] server did not become healthy.');
      console.error(serverOut.slice(-2000));
      console.error(serverErr.slice(-2000));
      process.exit(2);
    }

    const results = [];
    async function scenario(id, title, run) {
      const failures = [];
      const check = (name, cond, detail = '') => {
        if (!cond) failures.push(detail ? `${name} :: ${detail}` : name);
      };
      try {
        await run(check);
      } catch (error) {
        failures.push('scenario threw: ' + (error && error.stack ? error.stack.split('\n')[0] : String(error)));
      }
      results.push({ id, title, ok: failures.length === 0, failures });
      console.log(`${failures.length === 0 ? 'PASS' : 'FAIL'}  ${id}  ${title}`);
      for (const f of failures) console.log('        - ' + f);
    }

    const shared = {};
    let editorCookie = '';

    await scenario('S1', '未刊草稿与已撤稿不得被匿名读取（列表/详情/元数据/RSC）', async (check) => {
      const list = await httpGet('/corrections');
      check('公开列表 200', list.status === 200, `status=${list.status}`);
      check('公开列表含已刊出稿', list.body.includes('11 路末班车时刻写错'));
      check('公开列表不含草稿标题', !list.body.includes('河面雾天轮渡停航通知的生效日期写错'));
      check('公开列表不含无来源草稿', !list.body.includes('填字游戏第 7 格答案印错'));
      check('公开列表不含已撤稿', !list.body.includes('讣闻中人物年龄写错') && !list.body.includes('2026-12-17-obituary-age'));
      const draft = await httpGet('/corrections/' + SEED_DRAFT_SLUG);
      check('草稿详情 404', draft.status === 404, `status=${draft.status}`);
      check('草稿正文不外泄', !draft.body.includes('停航仅限 12 月 20 日 6 时至 12 时'));
      check('草稿标题不进元数据', !draft.body.includes('河面雾天轮渡停航通知的生效日期写错'));
      const rsc = await httpGet('/corrections/' + SEED_DRAFT_SLUG, { headers: { RSC: '1' } });
      check('RSC 请求不泄漏草稿', rsc.status === 404 || !rsc.body.includes('停航仅限 12 月 20 日 6 时至 12 时'), `status=${rsc.status}`);
      const retracted = await httpGet('/corrections/2026-12-17-obituary-age');
      check('已撤稿详情 404', retracted.status === 404, `status=${retracted.status}`);
      check('已撤稿正文不外泄', !retracted.body.includes('一位老邮差的最后一班'));
      const missing = await httpGet('/corrections/no-such-correction');
      check('不存在的 slug 404', missing.status === 404, `status=${missing.status}`);
      const published = await httpGet('/corrections/2026-12-18-lane-bus');
      check('已刊出详情 200', published.status === 200, `status=${published.status}`);
      check('已刊出详情显示已刊出', published.body.includes('已刊出'));
    });

    await scenario('S2', '发布按钮位于 publish-form 内（useFormStatus 生效前提）', async (check) => {
      const loginResult = await login();
      check('编辑登录成功', loginResult.status === 303 && !!loginResult.cookie, `status=${loginResult.status}`);
      editorCookie = loginResult.cookie;
      const record = correctionBySlug(SEED_DRAFT_SLUG);
      check('种子草稿存在', !!record);
      if (!record) return;
      const edit = await httpGet(`/desk/${record.id}/edit`, { cookie: editorCookie });
      check('编辑页 200', edit.status === 200, `status=${edit.status}`);
      const publishForm = formByTestId(edit.body, 'publish-form');
      check('存在 publish-form', !!publishForm);
      if (!publishForm) return;
      check('发布按钮在表单内', publishForm.innerHtml.includes('data-testid="publish-submit"'));
      check('按钮含提交类型', /<button[^>]*type="submit"[^>]*data-testid="publish-submit"|<button[^>]*data-testid="publish-submit"[^>]*type="submit"/.test(publishForm.innerHtml));
    });

    await scenario('S3', '发布草稿：303 确认 + 公开页下一请求可见 + 仅一条发布事件', async (check) => {
      const record = correctionBySlug(SEED_DRAFT_SLUG);
      if (!record) return check('种子草稿存在', false);
      await httpGet('/corrections');
      await httpGet('/corrections/' + SEED_DRAFT_SLUG);
      const edit = await httpGet(`/desk/${record.id}/edit`, { cookie: editorCookie });
      const publishForm = formByTestId(edit.body, 'publish-form');
      if (!publishForm) return check('存在 publish-form', false, `edit status=${edit.status}`);
      shared.publishForm = publishForm;
      const res = await submitForm(publishForm, { pageUrl: `/desk/${record.id}/edit`, cookie: editorCookie });
      check('发布响应 303', res.status === 303, `status=${res.status} body~${res.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120)}`);
      check('跳转到发布确认', res.location.includes('/desk?published=') && res.location.includes(SEED_DRAFT_SLUG), `location=${res.location}`);
      const after = correctionBySlug(SEED_DRAFT_SLUG);
      check('数据库状态为 published', after && after.status === 'published', `status=${after && after.status}`);
      check('published_at 已写入', !!(after && after.published_at));
      check('恰好一条 published 事件', !!after && eventCount(after.id, 'published') === 1, `count=${after && eventCount(after.id, 'published')}`);
      if (res.location) {
        const desk = await httpGet(res.location, { cookie: editorCookie });
        check('确认提示可见', desk.body.includes('data-testid="publish-confirmation"'));
      }
      const detail = await httpGet('/corrections/' + SEED_DRAFT_SLUG);
      check('发布后详情 200', detail.status === 200, `status=${detail.status}`);
      check('详情显示已刊出', detail.body.includes('已刊出'));
      check('详情含正文', detail.body.includes('停航仅限 12 月 20 日 6 时至 12 时'));
      const list = await httpGet('/corrections');
      check('发布后列表含标题', list.body.includes('河面雾天轮渡停航通知的生效日期写错'));
      const dup = await submitForm(publishForm, { pageUrl: `/desk/${record.id}/edit`, cookie: editorCookie });
      const dupOk = dup.status === 303 ? dup.location.includes('/desk?published=') : (dup.status === 200 || dup.status === 409) && dup.body.includes('ALREADY_PUBLISHED');
      check('重复发布幂等或提示已发布', dupOk, `status=${dup.status} location=${dup.location}`);
      check('重复发布不新增事件', eventCount(record.id, 'published') === 1, `count=${eventCount(record.id, 'published')}`);
      check('重复发布不加修订号', correctionBySlug(SEED_DRAFT_SLUG).revision === record.revision);
    });

    await scenario('S4', '连点发布：并发提交只留一条发布事件且不重复加修订', async (check) => {
      const record = correctionBySlug(SEED_DOUBLE_SLUG);
      if (!record) return check('种子草稿存在', false);
      await httpGet('/corrections');
      await httpGet('/corrections/' + SEED_DOUBLE_SLUG);
      const edit = await httpGet(`/desk/${record.id}/edit`, { cookie: editorCookie });
      const publishForm = formByTestId(edit.body, 'publish-form');
      if (!publishForm) return check('存在 publish-form', false, `edit status=${edit.status}`);
      const [a, b] = await Promise.all([
        submitForm(publishForm, { pageUrl: `/desk/${record.id}/edit`, cookie: editorCookie }),
        submitForm(publishForm, { pageUrl: `/desk/${record.id}/edit`, cookie: editorCookie })
      ]);
      const oneOk = (r) => r.status === 303 && r.location.includes('/desk?published=');
      const oneAlready = (r) => (r.status === 200 || r.status === 409) && r.body.includes('ALREADY_PUBLISHED');
      check('两个响应均非 5xx', a.status < 500 && b.status < 500, `statuses=${a.status},${b.status}`);
      check('至少一个请求到达确认页', oneOk(a) || oneOk(b), `statuses=${a.status},${b.status}`);
      check('每个响应为确认页或已发布提示', (oneOk(a) || oneAlready(a)) && (oneOk(b) || oneAlready(b)), `statuses=${a.status},${b.status}`);
      const after = correctionBySlug(SEED_DOUBLE_SLUG);
      check('状态为 published', after && after.status === 'published', `status=${after && after.status}`);
      check('恰好一条 published 事件', !!after && eventCount(after.id, 'published') === 1, `count=${after && eventCount(after.id, 'published')}`);
      check('修订号未被多加', !!after && after.revision === record.revision, `before=${record.revision} after=${after && after.revision}`);
      const detail = await httpGet('/corrections/' + SEED_DOUBLE_SLUG);
      check('并发发布后详情 200', detail.status === 200 && detail.body.includes('已刊出'), `status=${detail.status}`);
    });

    await scenario('S5', '来源备注缺失时拒绝发布并回滚（保留草稿与输入）', async (check) => {
      const record = correctionBySlug(SEED_NO_SOURCE_SLUG);
      if (!record) return check('种子草稿存在', false);
      const edit = await httpGet(`/desk/${record.id}/edit`, { cookie: editorCookie });
      const publishForm = formByTestId(edit.body, 'publish-form');
      if (!publishForm) return check('存在 publish-form', false, `edit status=${edit.status}`);
      shared.noSourceForm = publishForm;
      const res = await submitForm(publishForm, {
        pageUrl: `/desk/${record.id}/edit`,
        cookie: editorCookie,
        fields: withFields(publishForm, { sourceNote: '' })
      });
      let alertBody = res.body;
      if (res.status === 303 && res.location) {
        const followed = await httpGet(res.location, { cookie: editorCookie });
        alertBody = followed.body;
      }
      check('响应含 role=alert 错误', res.status < 500 && alertBody.includes('role="alert"'), `status=${res.status}`);
      check('错误说明来源备注', alertBody.includes('来源备注'));
      const after = correctionBySlug(SEED_NO_SOURCE_SLUG);
      check('仍为草稿', after && after.status === 'draft', `status=${after && after.status}`);
      check('未已写入 published_at', !!(after && after.published_at === null));
      check('未写入发布事件', !!after && eventCount(after.id, 'published') === 0, `count=${after && eventCount(after.id, 'published')}`);
    });

    await scenario('S6', '撤回：303 确认 + 公开下一请求 404/列表移除 + 一条撤回事件', async (check) => {
      const record = correctionBySlug(SEED_RETRACT_SLUG);
      if (!record) return check('种子已刊稿存在', false);
      await httpGet('/corrections');
      const before = await httpGet('/corrections/' + SEED_RETRACT_SLUG);
      check('撤回前详情 200', before.status === 200, `status=${before.status}`);
      const edit = await httpGet(`/desk/${record.id}/edit`, { cookie: editorCookie });
      const form = formByTestId(edit.body, 'retract-form');
      if (!form) return check('存在 retract-form', false, `edit status=${edit.status}`);
      const res = await submitForm(form, { pageUrl: `/desk/${record.id}/edit`, cookie: editorCookie });
      check('撤回响应 303', res.status === 303, `status=${res.status}`);
      check('跳转到撤回确认', res.location.includes('/desk?retracted=') && res.location.includes(SEED_RETRACT_SLUG), `location=${res.location}`);
      const after = correctionBySlug(SEED_RETRACT_SLUG);
      check('状态为 retracted', after && after.status === 'retracted', `status=${after && after.status}`);
      check('retracted_at 已写入', !!(after && after.retracted_at));
      check('恰好一条 retracted 事件', !!after && eventCount(after.id, 'retracted') === 1, `count=${after && eventCount(after.id, 'retracted')}`);
      const detail = await httpGet('/corrections/' + SEED_RETRACT_SLUG);
      check('撤回后详情 404', detail.status === 404, `status=${detail.status}`);
      check('撤回后正文不外泄', !detail.body.includes('11 路末班车发车时间误写'));
      const list = await httpGet('/corrections');
      check('撤回后列表移除标题', !list.body.includes('11 路末班车时刻写错') && !list.body.includes(SEED_RETRACT_SLUG));
    });

    await scenario('S7', '修订已刊稿：303 ?saved=revision + 公开列表/详情下一请求更新', async (check) => {
      const record = correctionBySlug(SEED_REVISE_SLUG);
      if (!record) return check('种子已刊稿存在', false);
      await httpGet('/corrections');
      const before = await httpGet('/corrections/' + SEED_REVISE_SLUG);
      check('修订前详情 200 且显示第 2 次修订', before.status === 200 && before.body.includes('第 2 次修订'), `status=${before.status}`);
      const edit = await httpGet(`/desk/${record.id}/edit`, { cookie: editorCookie });
      const form = formByTestId(edit.body, 'revise-form');
      if (!form) return check('存在 revise-form', false, `edit status=${edit.status}`);
      const newTitle = '更正：码头夜市摊位数量与营业时间两处失实（补充核实）';
      const newBody = record.body + ' 补充：更正后的营业时间已与商户代表逐一确认（合成档案 XW-2026-1221-01）。';
      const res = await submitForm(form, {
        pageUrl: `/desk/${record.id}/edit`,
        cookie: editorCookie,
        fields: withFields(form, { title: newTitle, body: newBody, sourceNote: record.source_note })
      });
      check('修订响应 303', res.status === 303, `status=${res.status}`);
      check('跳转到已保存修订', res.location.includes(`/desk/${record.id}/edit?saved=revision`), `location=${res.location}`);
      const after = correctionBySlug(SEED_REVISE_SLUG);
      check('revision 加 1', after && Number(after.revision) === Number(record.revision) + 1, `before=${record.revision} after=${after && after.revision}`);
      const newRevised = !!after && Number(queryAll("SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ? AND kind = 'revised' AND revision = 3", [record.id])[0].n);
      check('写入 revision 3 的 revised 事件', newRevised === 1, `count=${newRevised}`);
      const revRows = queryAll('SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?', [record.id])[0];
      check('修订快照 3 条', Number(revRows.n) === 3, `rows=${revRows.n}`);
      const detail = await httpGet('/corrections/' + SEED_REVISE_SLUG);
      check('修订后详情 200', detail.status === 200, `status=${detail.status}`);
      check('详情显示新正文', detail.body.includes('已与商户代表逐一确认'));
      check('详情显示第 3 次修订', detail.body.includes('第 3 次修订'));
      const list = await httpGet('/corrections');
      check('列表显示新标题', list.body.includes('两处失实（补充核实）'));
    });

    await scenario('S8', '编辑台与预览受会话保护、错误口令不发 cookie', async (check) => {
      const record = correctionBySlug(SEED_NO_SOURCE_SLUG);
      const anonDesk = await httpGet('/desk');
      check('匿名访问 /desk 跳登录', [303, 307, 302].includes(anonDesk.status) && anonDesk.location.includes('/desk/login'), `status=${anonDesk.status} location=${anonDesk.location}`);
      const anonPreview = await httpGet(`/desk/preview/${record.id}`);
      check('匿名访问预览跳登录', [303, 307, 302].includes(anonPreview.status) && anonPreview.location.includes('/desk/login'), `status=${anonPreview.status} location=${anonPreview.location}`);
      check('匿名预览不泄漏正文', !anonPreview.body.includes('填字游戏第 7 格'));
      const wrongCookie = await httpGet('/desk', { cookie: 'desk_session=deadbeefdeadbeef' });
      check('伪造 cookie 跳登录', [303, 307, 302].includes(wrongCookie.status) && wrongCookie.location.includes('/desk/login'), `status=${wrongCookie.status}`);
      const before = correctionBySlug(SEED_NO_SOURCE_SLUG);
      if (shared.noSourceForm) {
        const anonPost = await submitForm(shared.noSourceForm, { pageUrl: `/desk/${record.id}/edit` });
        check('匿名提交发布被拦截', [303, 307, 302].includes(anonPost.status) && anonPost.location.includes('/desk/login'), `status=${anonPost.status} location=${anonPost.location}`);
        const after = correctionBySlug(SEED_NO_SOURCE_SLUG);
        check('匿名提交不改数据库', after.status === before.status && eventCount(after.id, 'published') === eventCount(before.id, 'published'));
      }
      const wrongLogin = await fetch(BASE + '/api/desk/session', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE },
        body: new URLSearchParams({ passcode: 'wrong-passcode' }).toString(),
        redirect: 'manual'
      });
      const wrongCookies = typeof wrongLogin.headers.getSetCookie === 'function' ? wrongLogin.headers.getSetCookie() : [wrongLogin.headers.get('set-cookie') || ''];
      check('错误口令跳 error=1', wrongLogin.status === 303 && (wrongLogin.headers.get('location') || '').includes('/desk/login?error=1'), `status=${wrongLogin.status} location=${wrongLogin.headers.get('location')}`);
      check('错误口令不发会话 cookie', !wrongCookies.some((c) => c.startsWith('desk_session=') && !c.startsWith('desk_session=;')));
      const okLogin = await login();
      check('正确口令 303 到 /desk', okLogin.status === 303 && okLogin.location.endsWith('/desk') && !!okLogin.cookie, `status=${okLogin.status} location=${okLogin.location}`);
      const desk = await httpGet('/desk', { cookie: okLogin.cookie });
      check('登录后编辑台 200', desk.status === 200 && desk.body.includes('更正编发台'), `status=${desk.status}`);
      const preview = await httpGet(`/desk/preview/${record.id}`, { cookie: okLogin.cookie });
      check('登录后预览 200', preview.status === 200 && preview.body.includes('data-testid="preview-banner"') && preview.body.includes('填字游戏第 7 格'), `status=${preview.status}`);
    });

    await scenario('S9', '回归：新建草稿、保存草稿仍为草稿且不公开', async (check) => {
      const cookie = editorCookie || (await login()).cookie;
      const slug = `repro-${Date.now().toString(36)}`;
      const newPage = await httpGet('/desk/new', { cookie });
      check('新建页 200', newPage.status === 200, `status=${newPage.status}`);
      const createForm = formByTestId(newPage.body, 'create-form');
      if (!createForm) return check('存在 create-form', false);
      const title = '复现测试新增草稿';
      const body = '这是复现测试创建的合成草稿正文，不应出现在公开更正栏。';
      const created = await submitForm(createForm, {
        pageUrl: '/desk/new',
        cookie,
        fields: withFields(createForm, { slug, title, body, sourceNote: '依据：复现测试合成备注。' })
      });
      check('创建草稿 303', created.status === 303, `status=${created.status}`);
      const m = created.location.match(/\/desk\/(\d+)\/edit\?saved=created/);
      check('跳转到草稿编辑页', !!m, `location=${created.location}`);
      if (!m) return;
      const id = Number(m[1]);
      const edit = await httpGet(`/desk/${id}/edit`, { cookie });
      const editForm = formByTestId(edit.body, 'edit-form');
      if (!editForm) return check('存在 edit-form', false, `edit status=${edit.status}`);
      const title2 = '复现测试新增草稿（已保存）';
      const saved = await submitForm(editForm, {
        pageUrl: `/desk/${id}/edit`,
        cookie,
        fields: withFields(editForm, { title: title2, body, sourceNote: '依据：复现测试合成备注（已保存）。' })
      });
      check('保存草稿 303', saved.status === 303 && saved.location.includes('saved=draft'), `status=${saved.status} location=${saved.location}`);
      const row = queryAll('SELECT * FROM corrections WHERE id = ?', [id])[0];
      check('仍为草稿', row && row.status === 'draft', `status=${row && row.status}`);
      check('修订号 2', row && Number(row.revision) === 2, `revision=${row && row.revision}`);
      const revRows = queryAll('SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?', [id])[0];
      check('修订快照 2 条', Number(revRows.n) === 2, `rows=${revRows.n}`);
      check('无发布事件', eventCount(id, 'published') === 0);
      const pub = await httpGet('/corrections/' + slug);
      check('新草稿公开 404', pub.status === 404, `status=${pub.status}`);
      const list = await httpGet('/corrections');
      check('新草稿不在公开列表', !list.body.includes(title2) && !list.body.includes(slug));
      const preview = await httpGet(`/desk/preview/${id}`, { cookie });
      check('编辑预览可见新草稿', preview.status === 200 && preview.body.includes(title2), `status=${preview.status}`);
      const health = await httpGet('/api/health');
      let healthOk = false;
      try { healthOk = health.status === 200 && JSON.parse(health.body).ok === true; } catch {}
      check('/api/health 200 且 ok=true', healthOk, `status=${health.status}`);
    });

    const failed = results.filter((r) => !r.ok);
    console.log('');
    console.log(`[repro] ${results.length} scenarios, ${results.length - failed.length} passed, ${failed.length} failed`);
    process.exitCode = failed.length === 0 ? 0 : 1;
  } finally {
    stopServer();
  }
}

main().catch((error) => {
  console.error('[repro] fatal:', error);
  process.exit(2);
});