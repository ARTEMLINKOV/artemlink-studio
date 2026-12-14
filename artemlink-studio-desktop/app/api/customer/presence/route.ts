import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { touchCustomerPresence, removeCustomerPresence } from '../../../../lib/store';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  let body: any = {};
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Некорректный запрос.' }, { status: 400 }); }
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
