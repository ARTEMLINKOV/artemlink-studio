import { recordAuditEvent } from '../../../lib/store';
import { readBoundedJson } from '../../../lib/request-body';
import { NextResponse } from 'next/server';
import { addCustomerOrder, listOrders, listUploadsForOrder } from '../../../lib/store';
import { getOwnerSession, getCustomerSession, isSameOriginRequest } from '../../../lib/auth';
import { consumeRateLimit } from '../../../lib/rate-limit';
export const runtime = 'nodejs';
export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const [orders, archivedOrders] = await Promise.all([listOrders(false), listOrders(true)]);
  const enrich = (items: typeof orders) => Promise.all(items.map(async order => ({ ...order, files: await listUploadsForOrder(order.id) })));
  return NextResponse.json({ orders: await enrich(orders), archivedOrders: await enrich(archivedOrders) });
}
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Создай аккаунт или войди, чтобы оформить заказ.' }, { status: 401 });
  const rate = consumeRateLimit(request, 'customer-order-create', 5, 60 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много заказов. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsedBody = await readBoundedJson(request, 16384);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any; const fields = ['name', 'email', 'country', 'service', 'track', 'brief'] as const;
  if (!body || fields.some(k => typeof body[k] !== 'string' || body[k].trim().length === 0 && k !== 'brief')) return NextResponse.json({ error: 'Заполни обязательные поля.' }, { status: 400 });
  const input = Object.fromEntries(fields.map(k => [k, String(body[k]).trim().slice(0, k === 'brief' ? 5000 : 300)])) as Record<typeof fields[number], string>;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return NextResponse.json({ error: 'Проверь адрес электронной почты.' }, { status: 400 });
  if (input.service === 'Стрим-прослушка') return NextResponse.json({ error: 'Прослушка отправляется отдельно через страницу /stream.' }, { status: 400 });
  const order = await addCustomerOrder({ ...input, name: customer.name, email: customer.email, userId: customer.id });
  await recordAuditEvent({ actorType: 'customer', actorId: customer.id, action: 'order.created', entityType: 'order', entityId: order.id, details: { service: order.service } });
  return NextResponse.json({ ok: true, order: { id: order.id, status: order.status, createdAt: order.createdAt, uploadToken: order.uploadToken } }, { status: 201 });
}
