import { recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getUploadDestination, setUploadDestination } from '../../../../lib/store';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  return NextResponse.json({ destination: await getUploadDestination() });
}

export async function PUT(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const parsedBody = await readBoundedJson(request, 8192);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsedBody.data as any;
  const destination = typeof body?.destination === 'string' ? body.destination.trim() : '';
  if (!destination || destination.length > 2000 || !path.isAbsolute(destination)) return NextResponse.json({ error: 'Укажи абсолютный путь к папке.' }, { status: 400 });
  try {
    const stat = await fs.stat(destination);
    if (!stat.isDirectory()) return NextResponse.json({ error: 'Выбранный путь не является папкой.' }, { status: 400 });
    await fs.access(destination, (await import('node:fs')).constants.W_OK);
  } catch { return NextResponse.json({ error: 'Папка не существует или недоступна для записи.' }, { status: 400 }); }
  await setUploadDestination(path.resolve(destination));
  await recordAuditEvent({ actorType: 'owner', action: 'storage.destination.changed' });
  return NextResponse.json({ ok: true, destination: path.resolve(destination) });
}
