import { NextResponse } from 'next/server';
import { createSession, getOwner, verifyPassword } from '../../../../lib/store';
import { COOKIE_NAME, isSameOriginRequest, sessionCookieOptions } from '../../../../lib/auth';
export const runtime = 'nodejs';
const attempts = new Map<string, { count: number; resetAt: number }>();
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'; const now = Date.now(); const state = attempts.get(ip);
  if (state && state.resetAt > now && state.count >= 8) return NextResponse.json({ error: 'Слишком много попыток. Подожди 15 минут.' }, { status: 429 });
  const body = await request.json().catch(() => null); const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length > 200) return NextResponse.json({ error: 'Неверный пароль.' }, { status: 401 });
  const owner = await getOwner();
  if (!owner || !verifyPassword(password, owner.salt, owner.passwordHash)) {
    const current = state && state.resetAt > now ? state : { count: 0, resetAt: now + 15 * 60 * 1000 }; current.count += 1; attempts.set(ip, current);
    return NextResponse.json({ error: 'Неверный пароль.' }, { status: 401 });
  }
  attempts.delete(ip); const session = await createSession(); const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, session.token, sessionCookieOptions(session.expiresAt)); return response;
}
