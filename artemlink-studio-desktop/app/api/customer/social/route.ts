import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { getCustomerSocialData, updateCustomerSocial } from '../../../../lib/store';
import { consumeRateLimit } from '../../../../lib/rate-limit';
import { readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const rate = consumeRateLimit(request, `customer-social-read:${customer.id}`, 60, 60_000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много запросов.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const search = (new URL(request.url).searchParams.get('search') || '').trim().slice(0, 80);
  return NextResponse.json(await getCustomerSocialData(customer.id, search));
}

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const rate = consumeRateLimit(request, `customer-social-write:${customer.id}`, 60, 60_000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много действий. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsed = await readBoundedJson(request, 2048);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;
  const action = typeof body?.action === 'string' ? body.action : '';
  const targetId = typeof body?.targetId === 'string' ? body.targetId : undefined;
  const showPresence = typeof body?.showPresence === 'boolean' ? body.showPresence : undefined;
  const allowed = ['friend_request','accept_request','decline_request','remove_friend','block','unblock','set_privacy'];
  if (!allowed.includes(action)) return NextResponse.json({ error: 'Неизвестное действие.' }, { status: 400 });
  const ok = await updateCustomerSocial(customer.id, action, targetId, showPresence);
  if (!ok) return NextResponse.json({ error: action === 'friend_request' ? 'Заявку нельзя отправить: возможно, пользователь ограничил доступ.' : 'Не удалось выполнить действие.' }, { status: 409 });
  return NextResponse.json({ ok: true, ...(await getCustomerSocialData(customer.id)) });
}
