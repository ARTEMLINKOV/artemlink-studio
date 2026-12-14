import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import { createCustomer, createCustomerSession } from '../../../../lib/store';
import { isSameOriginRequest, CUSTOMER_COOKIE_NAME, customerSessionCookieOptions } from '../../../../lib/auth';
import { consumeRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });

  const rate = consumeRateLimit(request, 'customer-register', 5, 60 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много регистраций. Попробуй позже.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const parsedBody = await readBoundedJson(request, 16384);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any;
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 10 || password.length > 200) {
    return NextResponse.json({ error: 'Укажи имя, корректный e-mail и пароль не короче 10 символов.' }, { status: 400 });
  }

  const customer = await createCustomer(name, email, password);
  if (!customer) return NextResponse.json({ error: 'Аккаунт с таким e-mail уже существует.' }, { status: 409 });

  const session = await createCustomerSession(customer.id);
  const response = NextResponse.json({ ok: true, customer });
  response.cookies.set(CUSTOMER_COOKIE_NAME, session.token, await customerSessionCookieOptions(session.expiresAt));
  return response;
}
