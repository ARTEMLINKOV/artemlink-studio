import { recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import { createOwner, getOwner, hashPassword } from '../../../../lib/store';
import { isSameOriginRequest } from '../../../../lib/auth';
import { headers } from 'next/headers';
export const runtime = 'nodejs';
export async function GET() { return NextResponse.json({ setupRequired: !(await getOwner()) }); }
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const h = await headers(); const host = h.get('host') || '';
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return NextResponse.json({ error: 'Первичная настройка доступна только с этого компьютера.' }, { status: 403 });
  if (await getOwner()) return NextResponse.json({ error: 'Владелец уже настроен.' }, { status: 409 });
  const parsedBody = await readBoundedJson(request, 8192);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any; const password = typeof body?.password === 'string' ? body.password : '';
  if (password.length < 12 || password.length > 200) return NextResponse.json({ error: 'Пароль должен содержать от 12 до 200 символов.' }, { status: 400 });
  const owner = { ...hashPassword(password), createdAt: new Date().toISOString() };
  if (!(await createOwner(owner))) return NextResponse.json({ error: 'Учётная запись уже создана.' }, { status: 409 });
  await recordAuditEvent({ actorType: 'owner', action: 'owner.account.created' });
  return NextResponse.json({ ok: true });
}
