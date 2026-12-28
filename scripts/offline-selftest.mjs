#!/usr/bin/env node
// 巷尾更正台 · 离线自测（只使用 Node 22 内置模块：node:sqlite / node:fs / node:path / node:os / node:url）。
// 不依赖 npm 网络、不运行 next build、不启动 HTTP 服务：直接加载本工程 src/lib/core.mjs
// （Next.js Server Actions 与公开页数据层调用的同一份存储层核心），在临时 SQLite 数据库上验证：
//   公开可见性（列表/详情只含 published）、发布（来源校验、补填来源、重复提交幂等、单条事件）、
//   修订已刊稿（revision+1、修订快照、revised 事件、公开内容更新）、撤回（状态、事件、公开隐藏）、
//   新建/保存草稿回归（自动/重名/非法 slug、保存仍为草稿且不公开）。
// 缓存失效与页面/会话/HTTP 交互仍需生产模式 `pnpm test:repro` 或 `node <repo>/verifier/run.mjs`。
// 仓库根版本用法：node scripts/offline-selftest.mjs --root <workspace|reference|variants/alt|controls/...>
// （每个工程目录内也有同内容的 scripts/offline-selftest.mjs，默认检查本工程，可直接 node scripts/offline-selftest.mjs）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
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
const root = path.resolve(String(args.root || path.join(HERE, '..')));

const SEEDS = {
  pub1: '2026-12-18-lane-bus',
  pub2: '2026-12-19-harbor-market',
  draftReady: '2026-12-20-river-fog',
  draftNoSource: '2026-12-21-crossword-answer',
  draftDouble: '2026-12-22-lunar-calendar',
  retracted: '2026-12-17-obituary-age'
};

function seedInto(db, seed) {
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const c of seed.corrections) {
      const info = db
        .prepare(
          'INSERT INTO corrections (slug, title, body, source_note, status, revision, published_at, retracted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(c.slug, c.title, c.body, c.sourceNote, c.status, c.revision, c.publishedAt, c.retractedAt, c.createdAt, c.updatedAt);
      const id = Number(info.lastInsertRowid);
      for (const e of c.events) {
        db.prepare('INSERT INTO publication_events (correction_id, kind, revision, created_at) VALUES (?, ?, ?, ?)').run(id, e.kind, e.revision, e.at);
      }
      for (const r of c.revisions) {
        db.prepare('INSERT INTO correction_revisions (correction_id, revision, title, body, source_note, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, r.revision, r.title, r.body, r.sourceNote, r.createdAt);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

async function main() {
  const coreFile = path.join(root, 'src', 'lib', 'core.mjs');
  if (!fs.existsSync(coreFile)) {
    console.error('[offline] 找不到存储层核心: ' + coreFile);
    process.exit(2);
  }
  const core = await import(pathToFileURL(coreFile).href);
  const schema = fs.readFileSync(path.join(root, 'data', 'schema.sql'), 'utf8');
  const seed = JSON.parse(fs.readFileSync(path.join(root, 'data', 'seed.json'), 'utf8'));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiangwei-offline-'));
  const db = new DatabaseSync(path.join(tmpDir, 'offline.db'));
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schema);
  seedInto(db, seed);

  let failed = 0;
  let scenarios = 0;
  function check(name, cond, detail = '') {
    if (!cond) {
      failed++;
      console.log('        - ' + name + (detail ? ' :: ' + detail : ''));
    }
  }
  async function scenario(id, title, fn) {
    scenarios++;
    const before = failed;
    try {
      await fn();
    } catch (error) {
      failed++;
      console.log('        - 场景执行异常 :: ' + (error && error.stack ? error.stack.split('\n').slice(0, 2).join(' | ') : String(error)));
    }
    console.log((failed === before ? 'PASS  ' : 'FAIL  ') + id + '  ' + title);
  }

  const getRow = (slug) => db.prepare('SELECT * FROM corrections WHERE slug = ?').get(slug);
  const getById = (id) => db.prepare('SELECT * FROM corrections WHERE id = ?').get(id);
  const events = (id, kind, revision) => {
    const row = revision === undefined
      ? db.prepare('SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ? AND kind = ?').get(id, kind)
      : db.prepare('SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ? AND kind = ? AND revision = ?').get(id, kind, revision);
    return Number(row ? row.n : 0);
  };
  const allEvents = (id) => Number(db.prepare('SELECT COUNT(*) AS n FROM publication_events WHERE correction_id = ?').get(id).n);
  const snapshots = (id) => Number(db.prepare('SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?').get(id).n);

  console.log('[offline] root=' + root);
  console.log('[offline] node=' + process.version + ' core=' + coreFile + ' (no npm network, no build, no HTTP server)');

  await scenario('O1', '种子与结构就绪（6 条合成种子）', () => {
    check('corrections 行数=6', Number(db.prepare('SELECT COUNT(*) AS n FROM corrections').get().n) === 6);
  });

  await scenario('O2', '公开可见性：列表与详情只暴露 published', () => {
    const list = core.listPublicCorrections(db);
    check('公开列表 2 条', Array.isArray(list) && list.length === 2, 'len=' + (list && list.length));
    const slugs = (list || []).map((c) => c.slug).sort().join(',');
    check('公开列表 slug 恰为两篇已刊稿', slugs === [SEEDS.pub1, SEEDS.pub2].sort().join(','), slugs);
    for (const slug of [SEEDS.draftReady, SEEDS.draftNoSource, SEEDS.draftDouble, SEEDS.retracted, 'no-such-slug']) {
      check('公开详情 ' + slug + ' 为 null', core.findPublicCorrection(db, slug) === null);
    }
    const pub1 = core.findPublicCorrection(db, SEEDS.pub1);
    check('已刊出详情可读（正文/修订号 1）', !!pub1 && pub1.slug === SEEDS.pub1 && String(pub1.body).includes('11 路末班车发车时间误写') && pub1.revision === 1);
    const pub2 = core.findPublicCorrection(db, SEEDS.pub2);
    check('已刊出详情修订号 2', !!pub2 && pub2.revision === 2);
  });

  await scenario('O3', '发布：来源校验、单条事件、重复提交幂等、补填来源', () => {
    const rec = getRow(SEEDS.draftReady);
    const r1 = core.publishCorrectionRecord(db, rec.id, rec.revision, rec.source_note);
    check('合法来源发布成功', !!r1 && r1.ok === true, JSON.stringify(r1));
    const after1 = getRow(SEEDS.draftReady);
    check('状态 published 且 published_at 非空', after1.status === 'published' && !!after1.published_at, 'status=' + after1.status);
    check('恰好一条 published 事件', events(rec.id, 'published') === 1, 'n=' + events(rec.id, 'published'));
    const pub = core.findPublicCorrection(db, SEEDS.draftReady);
    check('发布后公开详情可见', !!pub && String(pub.body).includes('停航仅限 12 月 20 日 6 时至 12 时'));
    const r2 = core.publishCorrectionRecord(db, rec.id, rec.revision, rec.source_note);
    check('重复发布幂等成功（ok=true）', !!r2 && r2.ok === true, JSON.stringify(r2));
    check('重复发布不新增事件', events(rec.id, 'published') === 1, 'n=' + events(rec.id, 'published'));
    check('重复发布不加修订号', getRow(SEEDS.draftReady).revision === rec.revision);

    const ns = getRow(SEEDS.draftNoSource);
    const before = { revision: ns.revision, updatedAt: ns.updated_at, snaps: snapshots(ns.id), events: allEvents(ns.id) };
    const bad = core.publishCorrectionRecord(db, ns.id, ns.revision, '');
    check('空来源被拒绝且错误码 SOURCE_NOTE_REQUIRED', !!bad && bad.ok === false && bad.code === 'SOURCE_NOTE_REQUIRED', JSON.stringify(bad));
    const afterNs = getRow(SEEDS.draftNoSource);
    check('拒绝后仍为草稿、无发布事件', afterNs.status === 'draft' && events(ns.id, 'published') === 0, 'status=' + afterNs.status);
    check('拒绝后 revision/updated_at/快照数/事件总数不变', afterNs.revision === before.revision && afterNs.updated_at === before.updatedAt && snapshots(ns.id) === before.snaps && allEvents(ns.id) === before.events);
    const fill = core.publishCorrectionRecord(db, ns.id, ns.revision, '依据：离线自测补填来源。');
    check('补填来源后发布成功', !!fill && fill.ok === true, JSON.stringify(fill));
    const filled = getRow(SEEDS.draftNoSource);
    check('补填来源入库且 published 事件=1', filled.status === 'published' && String(filled.source_note).includes('补填') && events(ns.id, 'published') === 1, 'status=' + filled.status);
  });

  await scenario('O4', '修订已刊稿：revision+1、修订快照、revised 事件、公开内容更新', () => {
    const rec = getRow(SEEDS.pub2);
    const newTitle = '更正：码头夜市摊位数量与营业时间两处失实（离线自测修订）';
    const newBody = rec.body + ' 离线自测修订正文标记。';
    const r = core.revisePublishedRecord(db, rec.id, rec.revision, { title: newTitle, body: newBody, sourceNote: rec.source_note });
    check('修订成功', !!r && r.ok === true, JSON.stringify(r));
    const after = getRow(SEEDS.pub2);
    check('revision=3', after.revision === 3, 'rev=' + after.revision);
    check('revision 3 的 revised 事件=1', events(rec.id, 'revised', 3) === 1);
    check('修订快照 3 条', snapshots(rec.id) === 3, 'n=' + snapshots(rec.id));
    const pub = core.findPublicCorrection(db, SEEDS.pub2);
    check('公开详情显示新标题/新正文/修订号 3', !!pub && pub.title === newTitle && String(pub.body).includes('离线自测修订正文标记') && pub.revision === 3);
  });

  await scenario('O5', '撤回已刊稿：状态、事件、公开隐藏', () => {
    const rec = getRow(SEEDS.pub1);
    const r = core.retractCorrectionRecord(db, rec.id, rec.revision);
    check('撤回成功', !!r && r.ok === true, JSON.stringify(r));
    const after = getRow(SEEDS.pub1);
    check('状态 retracted 且 retracted_at 非空', after.status === 'retracted' && !!after.retracted_at, 'status=' + after.status);
    check('恰好一条 retracted 事件', events(rec.id, 'retracted') === 1, 'n=' + events(rec.id, 'retracted'));
    check('公开详情为 null', core.findPublicCorrection(db, SEEDS.pub1) === null);
    check('公开列表不再含该稿', !core.listPublicCorrections(db).some((c) => c.slug === SEEDS.pub1));
  });

  await scenario('O6', '回归：新建草稿（自动/重名/非法 slug）与保存草稿（仍为草稿且不公开）', () => {
    const created = core.createDraftRecord(db, { title: '离线自测新建草稿', body: '离线自测正文。', sourceNote: '依据：离线自测合成备注。' }, '');
    check('自动 slug 创建成功', !!created && created.ok === true && Number.isInteger(created.id), JSON.stringify(created));
    if (created && created.ok) {
      const row = getById(created.id);
      check('自动 slug 非空且格式合法', !!row && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(row.slug)), row && row.slug);
      check('新草稿为 draft 且快照 1 条', row.status === 'draft' && snapshots(created.id) === 1);
      check('新草稿不出现在公开列表/详情', core.findPublicCorrection(db, row.slug) === null && !core.listPublicCorrections(db).some((c) => c.slug === row.slug));
      const saved = core.saveDraftRecord(db, created.id, 1, { title: '离线自测新建草稿（已保存）', body: '离线自测正文。', sourceNote: '依据：离线自测合成备注（已保存）。' });
      check('保存草稿成功', !!saved && saved.ok === true, JSON.stringify(saved));
      const savedRow = getById(created.id);
      check('保存后 revision=2、快照 2 条、仍为 draft、无发布事件', savedRow.revision === 2 && snapshots(created.id) === 2 && savedRow.status === 'draft' && events(created.id, 'published') === 0);
      const stale = core.saveDraftRecord(db, created.id, 1, { title: '过期修订', body: 'x', sourceNote: '依据：x。' });
      check('过期修订被拒绝且不改库', !!stale && stale.ok === false && stale.code === 'STALE_REVISION' && getById(created.id).revision === 2, JSON.stringify(stale));
      check('保存后草稿仍不公开', core.findPublicCorrection(db, savedRow.slug) === null);
    }
    const dupSlug = 'offline-dup-' + Date.now().toString(36);
    const a = core.createDraftRecord(db, { title: '重名一', body: '正文一。', sourceNote: '依据：一。' }, dupSlug);
    const b = core.createDraftRecord(db, { title: '重名二', body: '正文二。', sourceNote: '依据：二。' }, dupSlug);
    check('同 slug 第二次创建被拒 SLUG_TAKEN', !!a && a.ok === true && !!b && b.ok === false && b.code === 'SLUG_TAKEN', JSON.stringify(b));
    const badSlug = core.createDraftRecord(db, { title: '非法 slug', body: '正文。', sourceNote: '依据：x。' }, 'Bad Slug!');
    check('非法 slug 被拒 SLUG_INVALID', !!badSlug && badSlug.ok === false && badSlug.code === 'SLUG_INVALID', JSON.stringify(badSlug));
    const noTitle = core.createDraftRecord(db, { title: '   ', body: '正文。', sourceNote: '依据：x。' }, '');
    check('空标题被拒 TITLE_REQUIRED', !!noTitle && noTitle.ok === false && noTitle.code === 'TITLE_REQUIRED', JSON.stringify(noTitle));
  });

  console.log('');
  console.log('[offline] scenarios=' + scenarios + ' failedChecks=' + failed + ' result=' + (failed === 0 ? 'PASS' : 'FAIL'));
  try { db.close(); } catch {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error('[offline] fatal: ' + (error && error.stack ? error.stack : String(error)));
  process.exit(2);
});