import { NextResponse } from 'next/server';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import { issueCustomerPasswordResetToken, listPasswordResetRequests, recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  return NextResponse.json({ requests: await listPasswordResetRequests() });
}
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const parsed = await readBoundedJson(request, 4096);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const requestId = typeof (parsed.data as any)?.requestId === 'string' ? (parsed.data as any).requestId : '';
  const issued = await issueCustomerPasswordResetToken(requestId);
  if (!issued) return NextResponse.json({ error: 'Запрос уже обработан или не найден.' }, { status: 404 });
  await recordAuditEvent({ actorType: 'owner', action: 'customer.password.reset.link.issued', entityType: 'customer', entityId: requestId });
  return NextResponse.json({ ok: true, token: issued.token, expiresAt: issued.expiresAt });
}
