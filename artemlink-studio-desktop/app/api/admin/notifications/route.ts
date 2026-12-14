import { NextResponse } from 'next/server';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import { createCustomerNotifications, getOrCreateVapidKeys, listCustomers, listPushSubscriptions, countPushSubscriptions, removePushSubscription, recordAuditEvent } from '../../../../lib/store';
import { sendWebPush } from '../../../../lib/web-push';
import { readBoundedJson } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const [customers, subscriptions] = await Promise.all([listCustomers(), countPushSubscriptions()]);
  return NextResponse.json({ customers: customers.map(c => ({ id: c.id, name: c.name, email: c.email })), pushSubscriptions: subscriptions, recipients: customers.length });
}
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const rate = consumeRateLimit(request, 'owner-notification-send', 10, 60 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много отправок. Попробуй позже.' }, { status: 429 });
  const parsed = await readBoundedJson(request, 8192);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Сообщение слишком большое.' }, { status: 413 });
  const body = parsed.data as any;
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const message = typeof body?.body === 'string' ? body.body.trim() : '';
  const target = typeof body?.target === 'string' ? body.target : 'all';
  let url = '/';
  if (typeof body?.url === 'string') {
    try {
      const candidate = new URL(body.url, 'https://artemlink.com');
      if (candidate.origin === 'https://artemlink.com') url = (candidate.pathname + candidate.search + candidate.hash).slice(0, 300);
    } catch {}
  }
  if (!title || title.length > 80 || !message || message.length > 500) return NextResponse.json({ error: 'Заголовок — до 80 символов, текст — до 500. Заполни оба поля.' }, { status: 400 });
  const customers = await listCustomers();
  const recipients = target === 'all' ? customers : customers.filter(c => c.id === target);
  if (!recipients.length) return NextResponse.json({ error: 'Не найден получатель. Обнови список клиентов.' }, { status: 400 });
  await createCustomerNotifications(recipients.map(c => c.id), { title, body: message, url });
  const keys = await getOrCreateVapidKeys();
  const subscriptions = await listPushSubscriptions();
  const recipientIds = new Set(recipients.map(c => c.id));
  const eligible = subscriptions.filter(s => recipientIds.has(s.customerId));
  let pushSent = 0;
  await Promise.all(eligible.map(async subscription => {
    try {
      const result = await sendWebPush(subscription, keys, JSON.stringify({ title, body: message, url }));
      if (result.ok) pushSent++;
      else if (result.status === 404 || result.status === 410) await removePushSubscription(subscription.customerId, subscription.endpoint);
    } catch (error) {
      console.error('[push] delivery failed:', error instanceof Error ? error.message : 'unknown');
    }
  }));
  await recordAuditEvent({ actorType: 'owner', action: 'notification.sent', entityType: 'notification', details: { recipients: recipients.length, pushSent, title } });
  return NextResponse.json({ ok: true, recipients: recipients.length, pushSent, inApp: recipients.length });
}
