import { recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import {
  listSupportMessages,
  addSupportReply,
  supportTokenIsValid,
  getSupportThread
} from '../../../../lib/store';
import { consumeRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';

function validId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: 'Переписка не найдена.' }, { status: 404 });

  const owner = await getOwnerSession();
  const jar = await cookies();
  const token = jar.get(`artemlink_support_${id}`)?.value;
  if (!owner && !(await supportTokenIsValid(id, token))) {
    return NextResponse.json({ error: 'Нет доступа к переписке.' }, { status: 403 });
  }

  const thread = await getSupportThread(id);
  if (!thread) return NextResponse.json({ error: 'Переписка не найдена.' }, { status: 404 });
  return NextResponse.json({ thread, messages: await listSupportMessages(id) });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) {
    return NextResponse.json({ error: 'Недопустимый источник.' }, { status: 403 });
  }

  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: 'Переписка не найдена.' }, { status: 404 });

  const owner = await getOwnerSession();
  const jar = await cookies();
  const token = jar.get(`artemlink_support_${id}`)?.value;
  if (!owner && !(await supportTokenIsValid(id, token))) {
    return NextResponse.json({ error: 'Нет доступа к переписке.' }, { status: 403 });
  }

  const thread = await getSupportThread(id);
  if (!thread) return NextResponse.json({ error: 'Переписка не найдена.' }, { status: 404 });

  const rate = consumeRateLimit(request, 'support-message', owner ? 60 : 20, 5 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много сообщений. Попробуй позже.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const parsed = await readBoundedJson(request, 8192);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = typeof (parsed.data as any)?.body === 'string'
    ? (parsed.data as any).body.trim()
    : '';
  if (!body || body.length > 3000) {
    return NextResponse.json({ error: 'Сообщение должно содержать от 1 до 3000 символов.' }, { status: 400 });
  }

  const ok = await addSupportReply(
    id,
    owner ? 'owner' : 'guest',
    owner ? 'ARTEMLINK STUDIO' : thread.name,
    body
  );
  if (ok) {
    await recordAuditEvent({
      actorType: owner ? 'owner' : 'system',
      action: 'support.message.sent',
      entityType: 'support',
      entityId: id
    });
  }
  return ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: 'Не удалось отправить сообщение.' }, { status: 400 });
}
