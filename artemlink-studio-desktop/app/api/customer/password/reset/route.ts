import { NextResponse } from 'next/server';
import { readBoundedJson } from '../../../../../lib/request-body';
import { resetCustomerPassword, recordAuditEvent } from '../../../../../lib/store';
import { isSameOriginRequest } from '../../../../../lib/auth';
import { consumeRateLimit } from '../../../../../lib/rate-limit';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const rate = consumeRateLimit(request, 'customer-password-reset', 5, 15 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много попыток. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsed = await readBoundedJson(request, 8192);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;
  const token = typeof body?.token === 'string' ? body.token : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (token.length < 32 || token.length > 200 || password.length < 12 || password.length > 200) return NextResponse.json({ error: 'Ссылка восстановления недействительна или пароль короче 12 символов.' }, { status: 400 });
  const ok = await resetCustomerPassword(token, password);
  if (!ok) return NextResponse.json({ error: 'Ссылка уже использована или срок её действия истёк. Запроси новую.' }, { status: 400 });
  await recordAuditEvent({ actorType: 'system', action: 'customer.password.reset.completed', entityType: 'customer' });
  return NextResponse.json({ ok: true, message: 'Пароль изменён. Теперь войди с новым паролем.' });
}
