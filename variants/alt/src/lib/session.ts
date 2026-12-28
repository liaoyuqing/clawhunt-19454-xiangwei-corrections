import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'desk_session';

function sessionSecret(): string {
  return process.env.DESK_SESSION_SECRET || 'xiangwei-local-demo-secret-2026';
}

function deskPasscode(): string {
  return process.env.DESK_PASSCODE || 'xiangwei-desk-demo';
}

export function sessionToken(): string {
  return createHmac('sha256', sessionSecret()).update('xiangwei-editor-session:v1').digest('hex');
}

export function checkPasscode(input: string): boolean {
  const expected = Buffer.from(deskPasscode(), 'utf8');
  const given = Buffer.from(input || '', 'utf8');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function isValidSessionToken(value: string | undefined): boolean {
  if (!value) return false;
  const expected = sessionToken();
  return value.length === expected.length && timingSafeEqual(Buffer.from(value, 'utf8'), Buffer.from(expected, 'utf8'));
}

export async function isEditorSignedIn(): Promise<boolean> {
  const store = await cookies();
  return isValidSessionToken(store.get(SESSION_COOKIE)?.value);
}
