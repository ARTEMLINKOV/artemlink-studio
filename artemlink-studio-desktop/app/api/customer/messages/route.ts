import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { listDirectConversations, listDirectMessages, sendDirectMessage } from '../../../../lib/store';
import { consumeRateLimit } from '../../../../lib/rate-limit';
import { readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const rate = consumeRateLimit(request, `direct-message-read:${customer.id}`, 120, 60 * 1000);
  if (rate.limited) return NextResponse.json(
    { error: 'Слишком много запросов к сообщениям. Попробуй позже.' },
    { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
  );
  const url = new URL(request.url);
  const otherId = url.searchParams.get('with');
  const search = (url.searchParams.get('search') || '').trim().slice(0, 80);
  if (otherId) return NextResponse.json({ messages: await listDirectMessages(customer.id, otherId) });
  return NextResponse.json({ conversations: await listDirectConversations(customer.id, search) });
}

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const rate = consumeRateLimit(request, `direct-message:${customer.id}`, 30, 5 * 60 * 1000);
  if (rate.limited) return NextResponse.json(
    { error: 'Слишком много сообщений. Попробуй позже.' },
    { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
  );
  const parsed = await readBoundedJson(request, 4096);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Сообщение слишком большое.' }, { status: 413 });
  const body = parsed.data as any;
  const recipientId = typeof body?.recipientId === 'string' ? body.recipientId : '';
  const text = typeof body?.body === 'string' ? body.body.trim() : '';
  if (!recipientId || !text || text.length > 2000) return NextResponse.json({ error: 'Сообщение должно содержать от 1 до 2000 символов.' }, { status: 400 });
  const messages = await sendDirectMessage(customer.id, recipientId, text);
  if (!messages) return NextResponse.json({ error: 'Не удалось отправить сообщение.' }, { status: 400 });
  return NextResponse.json({ ok: true, messages });
}
