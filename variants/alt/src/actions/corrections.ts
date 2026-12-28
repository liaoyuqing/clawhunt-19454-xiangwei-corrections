'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import type { PublishState } from '@/lib/action-state';
import { getDb } from '@/lib/db';
import { PUBLIC_DATA_TAG } from '@/lib/public-data';
import { isEditorSignedIn } from '@/lib/session';
import { makeAutoSlug, SLUG_PATTERN, validateCorrectionInput } from '@/lib/validation';

async function requireEditor(): Promise<void> {
  if (!(await isEditorSignedIn())) redirect('/desk/login');
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

function idFrom(formData: FormData): number {
  return Number.parseInt(field(formData, 'correctionId'), 10);
}

function revalidatePublic(_slug: string): void {
  revalidateTag(PUBLIC_DATA_TAG);
  revalidatePath('/desk');
}

export async function createDraft(formData: FormData): Promise<void> {
  await requireEditor();
  const parsed = validateCorrectionInput({
    title: field(formData, 'title'),
    body: field(formData, 'body'),
    sourceNote: field(formData, 'sourceNote')
  });
  if (!parsed.ok) redirect(`/desk/new?error=${parsed.code}`);

  const requestedSlug = field(formData, 'slug').trim().toLowerCase();
  const slug = requestedSlug || makeAutoSlug();
  if (!SLUG_PATTERN.test(slug)) redirect('/desk/new?error=SLUG_INVALID');

  const db = getDb();
  const existing = db.prepare('SELECT 1 AS found FROM corrections WHERE slug = ?').get(slug);
  if (existing) redirect('/desk/new?error=SLUG_TAKEN');

  const now = new Date().toISOString();
  let createdId = 0;
  try {
    db.exec('BEGIN IMMEDIATE');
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
    console.error('[createDraft] failed', error);
    redirect('/desk/new?error=SAVE_FAILED');
  }
  redirect(`/desk/${createdId}/edit?saved=created`);
}

export async function saveDraft(formData: FormData): Promise<void> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const parsed = validateCorrectionInput({
    title: field(formData, 'title'),
    body: field(formData, 'body'),
    sourceNote: field(formData, 'sourceNote')
  });
  if (!parsed.ok) redirect(`/desk/${id}/edit?error=${parsed.code}`);

  const db = getDb();
  const now = new Date().toISOString();
  let updated = false;
  try {
    db.exec('BEGIN IMMEDIATE');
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
    console.error('[saveDraft] failed', error);
    redirect(`/desk/${id}/edit?error=SAVE_FAILED`);
  }
  if (!updated) redirect(`/desk/${id}/edit?error=STALE_REVISION`);
  redirect(`/desk/${id}/edit?saved=draft`);
}

type PublishRow = {
  id: number;
  slug: string;
  status: string;
  revision: number;
  title: string;
  body: string;
  source_note: string;
};

function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const errcode = (error as { errcode?: number } | null)?.errcode;
  return /UNIQUE constraint failed/i.test(message) || errcode === 2067;
}

export async function publishCorrection(_prev: PublishState, formData: FormData): Promise<PublishState> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const submittedSourceNote = field(formData, 'sourceNote');
  const db = getDb();

  const row = db
    .prepare('SELECT id, slug, status, revision, title, body, source_note FROM corrections WHERE id = ?')
    .get(id) as unknown as PublishRow | undefined;
  if (!row) return { ok: false, code: 'NOT_FOUND', error: '找不到这篇更正。' };
  if (row.status === 'published' && Number(row.revision) === expectedRevision) {
    redirect(`/desk?published=${encodeURIComponent(row.slug)}`);
  }
  if (row.status === 'retracted') redirect(`/desk/${id}/edit?error=INVALID_STATUS`);
  if (row.status !== 'draft') return { ok: false, code: 'INVALID_STATUS', error: '只有草稿可以发布。' };
  if (Number(row.revision) !== expectedRevision) {
    return { ok: false, code: 'STALE_REVISION', error: '这篇更正已被修改，请刷新后再发布。' };
  }

  const validated = validateCorrectionInput({ title: row.title, body: row.body, sourceNote: submittedSourceNote });
  if (!validated.ok) return { ok: false, code: validated.code, error: validated.error };

  // 另一套正确实现：更新不加状态条件，依靠 publication_events 的唯一索引保证同一修订只写一条事件；
  // 唯一约束冲突视为同一修订已发布，按幂等成功处理。
  let outcome: 'published' | 'already' | 'stale' = 'stale';
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const fresh = db.prepare('SELECT status, revision FROM corrections WHERE id = ?').get(id) as unknown as
        | { status: string; revision: number }
        | undefined;
      if (!fresh) {
        outcome = 'stale';
      } else if (fresh.status === 'published' && Number(fresh.revision) === expectedRevision) {
        outcome = 'already';
      } else if (fresh.status !== 'draft' || Number(fresh.revision) !== expectedRevision) {
        outcome = 'stale';
      } else {
        const now = new Date().toISOString();
        db.prepare("UPDATE corrections SET source_note = ?, status = 'published', published_at = ?, updated_at = ? WHERE id = ?").run(
          validated.value.sourceNote,
          now,
          now,
          id
        );
        try {
          db.prepare("INSERT INTO publication_events (correction_id, kind, revision, created_at) VALUES (?, 'published', ?, ?)").run(
            id,
            expectedRevision,
            now
          );
          db.prepare('UPDATE correction_revisions SET source_note = ? WHERE correction_id = ? AND revision = ?').run(
            validated.value.sourceNote,
            id,
            expectedRevision
          );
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
    console.error('[publishCorrection] database error', error);
    return { ok: false, code: 'PUBLISH_FAILED', error: '发布失败：数据库暂时不可用，请稍后重试。' };
  }

  if (outcome === 'already') redirect(`/desk?published=${encodeURIComponent(row.slug)}`);
  if (outcome === 'stale') redirect(`/desk/${id}/edit?error=STALE_REVISION`);
  revalidatePublic(row.slug);
  redirect(`/desk?published=${encodeURIComponent(row.slug)}`);
}

export async function revisePublished(formData: FormData): Promise<void> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const parsed = validateCorrectionInput({
    title: field(formData, 'title'),
    body: field(formData, 'body'),
    sourceNote: field(formData, 'sourceNote')
  });
  if (!parsed.ok) redirect(`/desk/${id}/edit?error=${parsed.code}`);

  const db = getDb();
  const row = db.prepare('SELECT id, slug, status, revision FROM corrections WHERE id = ?').get(id) as unknown as
    | { id: number; slug: string; status: string; revision: number }
    | undefined;
  if (!row) redirect(`/desk/${id}/edit?error=NOT_FOUND`);

  const now = new Date().toISOString();
  let updated = false;
  try {
    db.exec('BEGIN IMMEDIATE');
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
    console.error('[revisePublished] failed', error);
    redirect(`/desk/${id}/edit?error=SAVE_FAILED`);
  }
  if (!updated) redirect(`/desk/${id}/edit?error=STALE_REVISION`);
  revalidatePublic(row.slug);
  redirect(`/desk/${id}/edit?saved=revision`);
}

export async function retractCorrection(formData: FormData): Promise<void> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const db = getDb();
  const row = db.prepare('SELECT id, slug, status, revision FROM corrections WHERE id = ?').get(id) as unknown as
    | { id: number; slug: string; status: string; revision: number }
    | undefined;
  if (!row) redirect(`/desk/${id}/edit?error=NOT_FOUND`);

  const now = new Date().toISOString();
  let retracted = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    const info = db
      .prepare("UPDATE corrections SET status = 'retracted', retracted_at = ?, updated_at = ? WHERE id = ? AND status = 'published' AND revision = ?")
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
    console.error('[retractCorrection] failed', error);
    redirect(`/desk/${id}/edit?error=SAVE_FAILED`);
  }
  if (!retracted) redirect(`/desk/${id}/edit?error=STALE_REVISION`);
  revalidatePublic(row.slug);
  redirect(`/desk?retracted=${encodeURIComponent(row.slug)}`);
}