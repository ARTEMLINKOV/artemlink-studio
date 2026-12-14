import { NextResponse } from 'next/server';
import { readBoundedJson } from '../../../../../lib/request-body';
import { createPasswordResetRequest, recordAuditEvent } from '../../../../../lib/store';
import { isSameOriginRequest } from '../../../../../lib/auth';
import { consumeRateLimit } from '../../../../../lib/rate-limit';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const rate = consumeRateLimit(request, 'customer-password-forgot', 5, 15 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много запросов. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsed = await readBoundedJson(request, 4096);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const email = typeof (parsed.data as any)?.email === 'string' ? (parsed.data as any).email.trim().toLowerCase() : '';
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 200) return NextResponse.json({ error: 'Укажи корректный e-mail.' }, { status: 400 });
  const requestId = await createPasswordResetRequest(email);
  if (requestId) await recordAuditEvent({ actorType: 'system', action: 'customer.password.reset.requested', entityType: 'customer', entityId: requestId });
  return NextResponse.json({ ok: true, message: 'Если аккаунт с таким адресом существует, запрос передан администратору. Ссылка восстановления будет выдана через поддержку.' });
}
