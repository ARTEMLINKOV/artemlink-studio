import { recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import { authenticateCustomer, createCustomerSession } from '../../../../lib/store';
import { isSameOriginRequest, CUSTOMER_COOKIE_NAME, customerSessionCookieOptions } from '../../../../lib/auth';
import { consumeRateLimit, resetRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });

  const rate = consumeRateLimit(request, 'customer-login', 12, 15 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много запросов. Попробуй позже.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const parsedBody = await readBoundedJson(request, 8192);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length > 200 || email.length > 200) return NextResponse.json({ error: 'Неверный e-mail или пароль.' }, { status: 401 });

  const customer = await authenticateCustomer(email, password);
  if (!customer) return NextResponse.json({ error: 'Неверный e-mail или пароль.' }, { status: 401 });

  resetRateLimit(request, 'customer-login');
  await recordAuditEvent({ actorType: 'customer', actorId: customer.id, action: 'customer.login.success' });
  const session = await createCustomerSession(customer.id);
  const response = NextResponse.json({ ok: true, customer });
  response.cookies.set(CUSTOMER_COOKIE_NAME, session.token, customerSessionCookieOptions(session.expiresAt));
  return response;
}
