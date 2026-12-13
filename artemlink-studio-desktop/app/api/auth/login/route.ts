import { recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import { createSession, getOwner, verifyPassword } from '../../../../lib/store';
import { COOKIE_NAME, isSameOriginRequest, sessionCookieOptions } from '../../../../lib/auth';
import { consumeRateLimit, resetRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });

  const rate = consumeRateLimit(request, 'owner-login', 8, 15 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много попыток. Подожди 15 минут.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const parsedBody = await readBoundedJson(request, 8192);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any;
  const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length > 200) return NextResponse.json({ error: 'Неверный пароль.' }, { status: 401 });

  const owner = await getOwner();
  if (!owner || !verifyPassword(password, owner.salt, owner.passwordHash)) {
    return NextResponse.json({ error: 'Неверный пароль.' }, { status: 401 });
  }

  resetRateLimit(request, 'owner-login');
  await recordAuditEvent({ actorType: 'owner', action: 'owner.login.success' });
  const session = await createSession();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, session.token, sessionCookieOptions(session.expiresAt));
  return response;
}
