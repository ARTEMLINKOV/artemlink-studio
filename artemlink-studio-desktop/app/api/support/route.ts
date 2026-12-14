import { recordAuditEvent } from '../../../lib/store';
import { readBoundedJson } from '../../../lib/request-body';
import { NextResponse } from 'next/server';
import { createSupportThread, listSupportThreads } from '../../../lib/store';
import { getOwnerSession, isHttpsRequest, isSameOriginRequest } from '../../../lib/auth';
import { consumeRateLimit } from '../../../lib/rate-limit';

export const runtime = 'nodejs';

export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  return NextResponse.json({ threads: await listSupportThreads() });
}

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник.' }, { status: 403 });

  const rate = consumeRateLimit(request, 'support-create', 5, 15 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много обращений. Попробуй позже.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const parsedBody = await readBoundedJson(request, 16384);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any;
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const email = typeof body?.email === 'string' ? body.email.trim().slice(0, 200) : '';
  const message = typeof body?.body === 'string' ? body.body.trim().slice(0, 3000) : '';
  if (name.length < 2 || !/^\\S+@\\S+\\.\\S+$/.test(email) || message.length < 5) {
    return NextResponse.json({ error: 'Укажи имя, e-mail и сообщение.' }, { status: 400 });
  }

  const thread = await createSupportThread(name, email, message);
  await recordAuditEvent({ actorType: 'system', action: 'support.thread.created', entityType: 'support', entityId: thread.id });
  const response = NextResponse.json(
    { ok: true, threadId: thread.id, message: 'Обращение создано. Сохрани этот браузер: переписка привязана к защищённой сессии.' },
    { status: 201 }
  );
  response.cookies.set(`artemlink_support_${thread.id}`, thread.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: await isHttpsRequest(),
    path: `/api/support/${thread.id}`,
    maxAge: 60 * 60 * 24 * 30
  });
  return response;
}
