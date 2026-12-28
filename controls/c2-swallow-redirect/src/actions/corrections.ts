'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import type { PublishState } from '@/lib/action-state';
import {
  createDraftRecord,
  publishCorrectionRecord,
  retractCorrectionRecord,
  revisePublishedRecord,
  saveDraftRecord
} from '@/lib/core.mjs';
import { getDb } from '@/lib/db';
import { correctionTag, PUBLIC_LIST_TAG } from '@/lib/public-data';
import { isEditorSignedIn } from '@/lib/session';

type DraftResult =
  | { ok: true; id?: number; slug?: string; already?: boolean }
  | { ok: false; code: string; error: string };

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

function inputFrom(formData: FormData): { title: string; body: string; sourceNote: string } {
  return {
    title: field(formData, 'title'),
    body: field(formData, 'body'),
    sourceNote: field(formData, 'sourceNote')
  };
}

function revalidatePublic(slug: string): void {
  revalidateTag(PUBLIC_LIST_TAG);
  revalidateTag(correctionTag(slug));
  revalidatePath('/desk');
}

export async function createDraft(formData: FormData): Promise<void> {
  await requireEditor();
  const result = createDraftRecord(getDb(), inputFrom(formData), field(formData, 'slug')) as DraftResult;
  if (!result.ok) redirect(`/desk/new?error=${result.code}`);
  redirect(`/desk/${result.id}/edit?saved=created`);
}

export async function saveDraft(formData: FormData): Promise<void> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const result = saveDraftRecord(getDb(), id, expectedRevision, inputFrom(formData)) as DraftResult;
  if (!result.ok) redirect(`/desk/${id}/edit?error=${result.code}`);
  redirect(`/desk/${id}/edit?saved=draft`);
}

export async function publishCorrection(_prev: PublishState, formData: FormData): Promise<PublishState> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const result = publishCorrectionRecord(getDb(), id, expectedRevision, field(formData, 'sourceNote')) as DraftResult;
  if (!result.ok) return { ok: false, code: result.code, error: result.error };
  revalidatePublic(String(result.slug));
  try {
    redirect(`/desk?published=${encodeURIComponent(String(result.slug))}`);
  } catch (error) {
    console.error('[publishCorrection] swallowed', error);
    return { ok: false, code: 'PUBLISH_FAILED', error: '发布状态待确认：请刷新页面后查看。' };
  }
}

export async function revisePublished(formData: FormData): Promise<void> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const result = revisePublishedRecord(getDb(), id, expectedRevision, inputFrom(formData)) as DraftResult;
  if (!result.ok) redirect(`/desk/${id}/edit?error=${result.code}`);
  revalidatePublic(String(result.slug));
  redirect(`/desk/${id}/edit?saved=revision`);
}

export async function retractCorrection(formData: FormData): Promise<void> {
  await requireEditor();
  const id = idFrom(formData);
  const expectedRevision = Number.parseInt(field(formData, 'expectedRevision'), 10);
  const result = retractCorrectionRecord(getDb(), id, expectedRevision) as DraftResult;
  if (!result.ok) redirect(`/desk/${id}/edit?error=${result.code}`);
  revalidatePublic(String(result.slug));
  redirect(`/desk?retracted=${encodeURIComponent(String(result.slug))}`);
}