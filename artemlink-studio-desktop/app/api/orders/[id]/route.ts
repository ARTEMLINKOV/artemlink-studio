import { recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import { getOrderStoredFiles, removeOrder, updateOrder, setOrderArchived, type OrderStatus } from '../../../../lib/store';
export const runtime = 'nodejs';
const statuses: OrderStatus[] = ['Новый', 'В работе', 'Ожидает ответа', 'Завершён', 'Отменён', 'В очереди', 'В эфире', 'Прослушан', 'Отклонён'];
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id } = await context.params; const parsedBody = await readBoundedJson(request, 8192);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any;
  if (typeof body?.archived === 'boolean') {
    const changed = await setOrderArchived(id, body.archived);
    if (changed) await recordAuditEvent({ actorType: 'owner', action: body.archived ? 'order.archived' : 'order.restored', entityType: 'order', entityId: id });
    return changed ? NextResponse.json({ ok: true, archived: body.archived }) : NextResponse.json({ error: 'Заказ не найден.' }, { status: 404 });
  }
  if (!statuses.includes(body?.status)) return NextResponse.json({ error: 'Неизвестный статус.' }, { status: 400 });
  const order = await updateOrder(id, body.status);
  if (order) await recordAuditEvent({ actorType: 'owner', action: 'order.status.changed', entityType: 'order', entityId: id, details: { status: body.status } });
  return order ? NextResponse.json({ order }) : NextResponse.json({ error: 'Заказ не найден.' }, { status: 404 });
}
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id } = await context.params;
  const storedFiles = await getOrderStoredFiles(id);
  if (!(await removeOrder(id))) return NextResponse.json({ error: 'Заказ не найден.' }, { status: 404 });
  await recordAuditEvent({ actorType: 'owner', action: 'order.deleted', entityType: 'order', entityId: id, details: { fileCount: storedFiles.length } });
  const dataDir = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
  await Promise.all(storedFiles.map(file => fs.rm(path.isAbsolute(file) ? file : path.resolve(dataDir, 'uploads', file), { force: true }).catch(error => console.error('[order-delete] Could not remove stored file:', error))));
  return NextResponse.json({ ok: true });
}
