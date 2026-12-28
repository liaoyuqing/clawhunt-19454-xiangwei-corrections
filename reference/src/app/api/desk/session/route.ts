import { NextResponse } from 'next/server';
import { checkPasscode, SESSION_COOKIE, sessionToken } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') ?? '';
  let passcode = '';
  if (contentType.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as { passcode?: string };
    passcode = String(body.passcode ?? '');
  } else {
    const form = await request.formData().catch(() => null);
    passcode = String(form?.get('passcode') ?? '');
  }
  if (!checkPasscode(passcode)) {
    return NextResponse.redirect(new URL('/desk/login?error=1', request.url), 303);
  }
  const response = NextResponse.redirect(new URL('/desk', request.url), 303);
  response.cookies.set(SESSION_COOKIE, sessionToken(), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 8 * 60 * 60
  });
  return response;
}
