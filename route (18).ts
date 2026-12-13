import { NextResponse } from 'next/server';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import { removeOrder, updateOrder, type OrderStatus } from '../../../../lib/store';
export const runtime = 'nodejs';
const statuses: OrderStatus[] = ['Новый', 'В работе', 'Ожидает ответа', 'Завершён', 'Отменён'];
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id } = await context.params; const body = await request.json().catch(() => null);
  if (!statuses.includes(body?.status)) return NextResponse.json({ error: 'Неизвестный статус.' }, { status: 400 });
  const order = await updateOrder(id, body.status); return order ? NextResponse.json({ order }) : NextResponse.json({ error: 'Заказ не найден.' }, { status: 404 });
}
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id } = await context.params; return (await removeOrder(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Заказ не найден.' }, { status: 404 });
}
