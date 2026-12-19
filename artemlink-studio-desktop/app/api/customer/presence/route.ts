import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { touchCustomerPresence, removeCustomerPresence } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const rate = consumeRateLimit(request, `customer-presence:${customer.id}`, 120, 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком частые обновления статуса.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsed = await readBoundedJson(request, 2048);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;
  const page = typeof body?.page === 'string' && ['home','client','owner'].includes(body.page) ? body.page : 'site';
  await touchCustomerPresence(customer.id, page);
  return NextResponse.json({ ok: true });
}
export async function DELETE() {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (customer) await removeCustomerPresence(customer.id);
  return NextResponse.json({ ok: true });
}
