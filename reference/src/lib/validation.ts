export type CorrectionInput = { title: string; body: string; sourceNote: string };

export type ValidationResult =
  | { ok: true; value: CorrectionInput }
  | { ok: false; code: string; error: string };

export const TITLE_MAX = 120;
export const SOURCE_NOTE_MAX = 300;
export const BODY_MAX = 5000;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateCorrectionInput(input: CorrectionInput): ValidationResult {
  const title = input.title.trim();
  const body = input.body.trim();
  const sourceNote = input.sourceNote.trim();
  if (!title) return { ok: false, code: 'TITLE_REQUIRED', error: '标题不能为空。' };
  if (title.length > TITLE_MAX) return { ok: false, code: 'TITLE_TOO_LONG', error: `标题不能超过 ${TITLE_MAX} 字。` };
  if (!body) return { ok: false, code: 'BODY_REQUIRED', error: '正文不能为空。' };
  if (body.length > BODY_MAX) return { ok: false, code: 'BODY_TOO_LONG', error: `正文不能超过 ${BODY_MAX} 字。` };
  if (!sourceNote) return { ok: false, code: 'SOURCE_NOTE_REQUIRED', error: '来源备注不能为空：请写明更正依据。' };
  if (sourceNote.length > SOURCE_NOTE_MAX) return { ok: false, code: 'SOURCE_NOTE_TOO_LONG', error: `来源备注不能超过 ${SOURCE_NOTE_MAX} 字。` };
  return { ok: true, value: { title, body, sourceNote } };
}

export function makeAutoSlug(): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `gengzheng-${Date.now().toString(36)}-${random}`;
}
