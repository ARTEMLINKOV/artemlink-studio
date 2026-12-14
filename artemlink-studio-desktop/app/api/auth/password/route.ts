import { recordAuditEvent } from '../../../../lib/store';
import { NextResponse } from 'next/server';
import { createSession, getOwner, hashPassword, updateOwnerPassword, verifyPassword } from '../../../../lib/store';
import { COOKIE_NAME, getOwnerSession, isSameOriginRequest, sessionCookieOptions } from '../../../../lib/auth';
import { consumeRateLimit } from '../../../../lib/rate-limit';
import { readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });

  const rate = consumeRateLimit(request, 'owner-password-change', 3, 60 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json({ error: 'Слишком много попыток смены пароля. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  }

  const parsed = await readBoundedJson(request, 8192);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;

  const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
  const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : '';

  if (currentPassword.length > 200 || newPassword.length < 12 || newPassword.length > 200 || confirmPassword !== newPassword) {
    return NextResponse.json({ error: 'Новый пароль должен содержать 12–200 символов, а подтверждение должно совпадать.' }, { status: 400 });
  }
  if (newPassword === currentPassword) return NextResponse.json({ error: 'Новый пароль должен отличаться от текущего.' }, { status: 400 });

  const owner = await getOwner();
  if (!owner || !verifyPassword(currentPassword, owner.salt, owner.passwordHash)) {
    return NextResponse.json({ error: 'Текущий пароль указан неверно.' }, { status: 403 });
  }

  try {
    const changed = await updateOwnerPassword(hashPassword(newPassword));
    await recordAuditEvent({ actorType: 'owner', action: 'owner.password.changed' });
    if (!changed) return NextResponse.json({ error: 'Учётная запись владельца не найдена.' }, { status: 404 });

    // Password rotation revokes every existing owner session, then creates one fresh session here.
    const session = await createSession();
    const response = NextResponse.json({ ok: true, message: 'Пароль изменён. Остальные сессии завершены.' });
    response.cookies.set(COOKIE_NAME, session.token, await sessionCookieOptions(session.expiresAt));
    return response;
  } catch (error) {
    console.error('[owner-password-change] Failed:', error);
    return NextResponse.json({ error: 'Не удалось изменить пароль.' }, { status: 500 });
  }
}
