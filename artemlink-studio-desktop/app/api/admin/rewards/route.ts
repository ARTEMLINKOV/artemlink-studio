import { NextResponse } from 'next/server';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import { grantOwnerAward, revokeOwnerAward, listCustomers } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  return NextResponse.json({ customers: await listCustomers() });
}

export async function POST(request: Request) {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const parsed = await readBoundedJson(request, 4096);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;
  if (body?.action === 'revoke') {
    const ok = await revokeOwnerAward(String(body.customerId || ''), String(body.awardId || ''));
    return NextResponse.json({ ok });
  }
  const ok = await grantOwnerAward(String(body?.customerId || ''), {
    awardId: String(body?.awardId || 'owner_award'),
    title: String(body?.title || 'Награда ARTEMLINK').slice(0, 80),
    rarity: String(body?.rarity || 'rare'),
    points: Number(body?.points || 0),
    icon: String(body?.icon || 'trophy')
  });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Пользователь не найден.' }, { status: 404 });
}
