import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest, CUSTOMER_COOKIE_NAME } from '../../../../../lib/auth';
import { changeCustomerPassword, recordAuditEvent } from '../../../../../lib/store';
import { readBoundedJson } from '../../../../../lib/request-body';
import { consumeRateLimit } from '../../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Войди в личный кабинет.' }, { status: 401 });
  const rate = consumeRateLimit(request, 'customer-password-change', 5, 60 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много попыток. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsed = await readBoundedJson(request, 8192);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;
  const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (currentPassword.length < 1 || currentPassword.length > 200 || newPassword.length < 12 || newPassword.length > 200) {
    return NextResponse.json({ error: 'Новый пароль должен содержать от 12 до 200 символов.' }, { status: 400 });
  }
  const changed = await changeCustomerPassword(customer.id, currentPassword, newPassword);
  if (!changed) return NextResponse.json({ error: 'Текущий пароль указан неверно.' }, { status: 400 });
  await recordAuditEvent({ actorType: 'customer', actorId: customer.id, action: 'customer.password.changed', entityType: 'customer', entityId: customer.id });
  const response = NextResponse.json({ ok: true, message: 'Пароль изменён. Войди снова с новым паролем.' });
  response.cookies.set(CUSTOMER_COOKIE_NAME, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
