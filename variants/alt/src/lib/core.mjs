// 巷尾更正台 · 存储层核心（零第三方依赖的 ES 模块，只接收 node:sqlite 的 DatabaseSync 实例）。
// Next.js 的 Server Actions 与公开页数据层都调用本模块；scripts/offline-selftest.mjs 也直接加载它，
// 因此存储层行为可以在没有 npm 网络、没有 next build、没有 HTTP 服务的离线环境下复验。
// 本文件同时定义公开契约与错误码（见 TASK.md）。

export const TITLE_MAX = 120;
export const SOURCE_NOTE_MAX = 300;
export const BODY_MAX = 5000;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ERR = {
  TITLE_REQUIRED: '标题不能为空。',
  TITLE_TOO_LONG: `标题不能超过 ${TITLE_MAX} 字。`,
  BODY_REQUIRED: '正文不能为空。',
  BODY_TOO_LONG: `正文不能超过 ${BODY_MAX} 字。`,
  SOURCE_NOTE_REQUIRED: '来源备注不能为空：请写明更正依据。',
  SOURCE_NOTE_TOO_LONG: `来源备注不能超过 ${SOURCE_NOTE_MAX} 字。`,
  SLUG_INVALID: '链接标识只能由小写字母、数字和连字符组成。',
  SLUG_TAKEN: '这个链接标识已被占用，请换一个。',
  STALE_REVISION: '内容已被修改或状态已变化，请刷新后重试。',
  NOT_FOUND: '找不到这篇更正。',
  INVALID_STATUS: '只有草稿可以发布，或当前状态不允许该操作。',
  SAVE_FAILED: '保存失败：数据库暂时不可用，请稍后重试。',
  PUBLISH_FAILED: '发布失败：数据库暂时不可用，请稍后重试。'
};

function fail(code) {
  return { ok: false, code, error: ERR[code] || '操作未完成。' };
}

export function validateCorrectionInput(input) {
  const title = String((input && input.title) ?? '').trim();
  const body = String((input && input.body) ?? '').trim();
  const sourceNote = String((input && input.sourceNote) ?? '').trim();
  if (!title) return fail('TITLE_REQUIRED');
  if (title.length > TITLE_MAX) return fail('TITLE_TOO_LONG');
  if (!body) return fail('BODY_REQUIRED');
  if (body.length > BODY_MAX) return fail('BODY_TOO_LONG');
  if (!sourceNote) return fail('SOURCE_NOTE_REQUIRED');
  if (sourceNote.length > SOURCE_NOTE_MAX) return fail('SOURCE_NOTE_TOO_LONG');
  return { ok: true, value: { title, body, sourceNote } };
}

export function makeAutoSlug() {
  const random = Math.random().toString(36).slice(2, 8);
  return `gengzheng-${Date.now().toString(36)}-${random}`;
}

function toPublic(row) {
  return {
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    body: row.body,
    sourceNote: row.source_note,
    revision: Number(row.revision),
    publishedAt: row.published_at
  };
}

const PUBLIC_COLUMNS = 'id, slug, title, body, source_note, revision, published_at';

// 公开列表：只返回 status = published 的更正。
export function listPublicCorrections(db) {
  const rows = db
    .prepare(
      `SELECT ${PUBLIC_COLUMNS} FROM corrections WHERE status = 'published' ORDER BY COALESCE(published_at, updated_at) DESC, id DESC`
    )
    .all();
  return rows.map(toPublic);
}

// 公开详情：只返回 status = published 的记录；草稿、已撤回与不存在一律 null（页面转 notFound）。
export function findPublicCorrection(db, slug) {
  const row = db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM corrections WHERE slug = ? AND status = 'published'`).get(slug);
  return row ? toPublic(row) : null;
}

function countRevisions(db, correctionId) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM correction_revisions WHERE correction_id = ?').get(correctionId);
  return Number(row ? row.n : 0);
}

export function createDraftRecord(db, input, requestedSlug) {
  const parsed = validateCorrectionInput(input);
  if (!parsed.ok) return parsed;

  const requested = String(requestedSlug ?? '').trim().toLowerCase();
  if (requested && !SLUG_PATTERN.test(requested)) return fail('SLUG_INVALID');
  const slug = requested || makeAutoSlug();
  if (db.prepare('SELECT 1 AS found FROM corrections WHERE slug = ?').get(slug)) return fail('SLUG_TAKEN');

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    let createdId = 0;
    try {
      const info = db
        .prepare(
          "INSERT INTO corrections (slug, title, body, source_note, status, revision, published_at, retracted_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', 1, NULL, NULL, ?, ?)"
        )
        .run(slug, parsed.value.title, parsed.value.body, parsed.value.sourceNote, now, now);
      createdId = Number(info.lastInsertRowid);
      db.prepare(
        'INSERT INTO correction_revisions (correction_id, revision, title, body, source_note, created_at) VALUES (?, 1, ?, ?, ?, ?)'
      ).run(createdId, parsed.value.title, parsed.value.body, parsed.value.sourceNote, now);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { ok: true, id: createdId, slug };
  } catch (error) {
    return fail('SAVE_FAILED');
  }
}

export function saveDraftRecord(db, id, expectedRevision, input) {
  const parsed = validateCorrectionInput(input);
  if (!parsed.ok) return parsed;

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    let updated = false;
    try {
      const info = db
        .prepare(
          "UPDATE corrections SET title = ?, body = ?, source_note = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND status = 'draft' AND revision = ?"
        )
        .run(parsed.value.title, parsed.value.body, parsed.value.sourceNote, now, id, expectedRevision);
      if (Number(info.changes) === 1) {
        db.prepare(
          'INSERT INTO correction_revisions (correction_id, revision, title, body, source_note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(id, expectedRevision + 1, parsed.value.title, parsed.value.body, parsed.value.sourceNote, now);
        updated = true;
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return updated ? { ok: true } : fail('STALE_REVISION');
  } catch (error) {
    return fail('SAVE_FAILED');
  }
}

function isUniqueViolation(error) {
  const message = error instanceof Error ? error.message : String(error);
  const errcode = error ? error.errcode : undefined;
  return /UNIQUE constraint failed/i.test(message) || errcode === 2067;
}

// 发布草稿（另一套正确实现）：事务内先读最新状态；重复发布按幂等成功返回；
// 中途由 publication_events(correction_id, kind, revision) 唯一索引兜底，唯一冲突视为已发布。
export function publishCorrectionRecord(db, id, expectedRevision, submittedSourceNote) {
  const row = db.prepare('SELECT id, slug, status, revision, title, body, source_note FROM corrections WHERE id = ?').get(id);
  if (!row) return fail('NOT_FOUND');
  if (row.status === 'published' && Number(row.revision) === expectedRevision) return { ok: true, already: true, slug: row.slug };
  if (row.status === 'retracted') return fail('INVALID_STATUS');
  if (row.status !== 'draft') return fail('INVALID_STATUS');
  if (Number(row.revision) !== expectedRevision) return fail('STALE_REVISION');
  const validated = validateCorrectionInput({ title: row.title, body: row.body, sourceNote: submittedSourceNote });
  if (!validated.ok) return validated;
  let outcome = 'stale';
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const fresh = db.prepare('SELECT status, revision FROM corrections WHERE id = ?').get(id);
      if (fresh && fresh.status === 'published' && Number(fresh.revision) === expectedRevision) {
        outcome = 'already';
      } else if (!fresh || fresh.status !== 'draft' || Number(fresh.revision) !== expectedRevision) {
        outcome = 'stale';
      } else {
        const now = new Date().toISOString();
        db.prepare("UPDATE corrections SET source_note = ?, status = 'published', published_at = ?, updated_at = ? WHERE id = ?").run(validated.value.sourceNote, now, now, id);
        try {
          db.prepare("INSERT INTO publication_events (correction_id, kind, revision, created_at) VALUES (?, 'published', ?, ?)").run(id, expectedRevision, now);
          db.prepare('UPDATE correction_revisions SET source_note = ? WHERE correction_id = ? AND revision = ?').run(validated.value.sourceNote, id, expectedRevision);
          outcome = 'published';
        } catch (error) {
          if (!isUniqueViolation(error)) throw error;
          outcome = 'already';
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } catch (error) {
    return fail('PUBLISH_FAILED');
  }
  if (outcome === 'already') return { ok: true, already: true, slug: row.slug };
  if (outcome === 'stale') return fail('STALE_REVISION');
  return { ok: true, slug: row.slug };
}

export function revisePublishedRecord(db, id, expectedRevision, input) {
  const parsed = validateCorrectionInput(input);
  if (!parsed.ok) return parsed;

  const row = db.prepare('SELECT id, slug, status, revision FROM corrections WHERE id = ?').get(id);
  if (!row) return fail('NOT_FOUND');

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    let updated = false;
    try {
      const info = db
        .prepare(
          "UPDATE corrections SET title = ?, body = ?, source_note = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND status = 'published' AND revision = ?"
        )
        .run(parsed.value.title, parsed.value.body, parsed.value.sourceNote, now, id, expectedRevision);
      if (Number(info.changes) === 1) {
        db.prepare(
          'INSERT INTO correction_revisions (correction_id, revision, title, body, source_note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(id, expectedRevision + 1, parsed.value.title, parsed.value.body, parsed.value.sourceNote, now);
        db.prepare("INSERT INTO publication_events (correction_id, kind, revision, created_at) VALUES (?, 'revised', ?, ?)").run(
          id,
          expectedRevision + 1,
          now
        );
        updated = true;
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return updated ? { ok: true, slug: row.slug } : fail('STALE_REVISION');
  } catch (error) {
    return fail('SAVE_FAILED');
  }
}

export function retractCorrectionRecord(db, id, expectedRevision) {
  const row = db.prepare('SELECT id, slug, status, revision FROM corrections WHERE id = ?').get(id);
  if (!row) return fail('NOT_FOUND');

  const now = new Date().toISOString();
  try {
    db.exec('BEGIN IMMEDIATE');
    let retracted = false;
    try {
      const info = db
        .prepare(
          "UPDATE corrections SET status = 'retracted', retracted_at = ?, updated_at = ? WHERE id = ? AND status = 'published' AND revision = ?"
        )
        .run(now, now, id, expectedRevision);
      if (Number(info.changes) === 1) {
        db.prepare("INSERT INTO publication_events (correction_id, kind, revision, created_at) VALUES (?, 'retracted', ?, ?)").run(
          id,
          expectedRevision,
          now
        );
        retracted = true;
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return retracted ? { ok: true, slug: row.slug } : fail('STALE_REVISION');
  } catch (error) {
    return fail('SAVE_FAILED');
  }
}

// 供离线自测使用的只读辅助（页面不调用）。
export function countRevisionSnapshots(db, correctionId) {
  return countRevisions(db, correctionId);
}