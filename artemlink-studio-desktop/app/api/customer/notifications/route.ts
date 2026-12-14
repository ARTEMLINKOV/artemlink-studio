import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { listCustomerNotifications, markCustomerNotificationRead } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const notifications = await listCustomerNotifications(customer.id);
  return NextResponse.json({ notifications, unread: notifications.filter(item => !item.readAt).length });
}
export async function PATCH(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const parsed = await readBoundedJson(request, 2048);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const id = typeof (parsed.data as any)?.id === 'string' ? (parsed.data as any).id : undefined;
  const changed = await markCustomerNotificationRead(customer.id, id);
  return NextResponse.json({ ok: true, changed });
}
