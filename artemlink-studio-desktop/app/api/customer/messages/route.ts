import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { listDirectConversations, listDirectMessages, sendDirectMessage } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const url = new URL(request.url);
  const otherId = url.searchParams.get('with');
  const search = url.searchParams.get('search') || '';
  if (otherId) return NextResponse.json({ messages: await listDirectMessages(customer.id, otherId) });
  return NextResponse.json({ conversations: await listDirectConversations(customer.id, search) });
}

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const parsed = await readBoundedJson(request, 4096);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Сообщение слишком большое.' }, { status: 413 });
  const body = parsed.data as any;
  const recipientId = typeof body?.recipientId === 'string' ? body.recipientId : '';
  const text = typeof body?.body === 'string' ? body.body : '';
  const messages = await sendDirectMessage(customer.id, recipientId, text);
  if (!messages) return NextResponse.json({ error: 'Не удалось отправить сообщение.' }, { status: 400 });
  return NextResponse.json({ ok: true, messages });
}
