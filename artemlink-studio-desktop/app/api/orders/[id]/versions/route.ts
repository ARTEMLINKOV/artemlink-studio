import { recordAuditEvent } from '../../../../../lib/store';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { addProjectVersion, getUploadDestination, listProjectVersions } from '../../../../../lib/store';
import { getOwnerSession, isSameOriginRequest } from '../../../../../lib/auth';
import { acquireUploadSlot, consumeRateLimit } from '../../../../../lib/rate-limit';
import { readBoundedFormData } from '../../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE = 200 * 1024 * 1024;
const MAX_BODY = MAX_FILE + 2 * 1024 * 1024;
const allowed = new Set(['.wav', '.mp3', '.flac', '.aiff', '.aif']);

function detect(b: Buffer): string | null {
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (b.length >= 4 && b.toString('ascii', 0, 4) === 'fLaC') return 'audio/flac';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'FORM' && ['AIFF', 'AIFC'].includes(b.toString('ascii', 8, 12))) return 'audio/aiff';
  if ((b.length >= 3 && b.toString('ascii', 0, 3) === 'ID3') || (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  return null;
}

const expected: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff'
};

export async function GET(_request: Request, context: { params: Promise<{id:string}> }) {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Некорректный номер заказа.' }, { status: 400 });
  return NextResponse.json({ versions: await listProjectVersions(id) });
}

export async function POST(request: Request, context: { params: Promise<{id:string}> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });

  const rate = consumeRateLimit(request, 'owner-version-upload', 5, 60 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много загрузок версий. Попробуй позже.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const { id: orderId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return NextResponse.json({ error: 'Некорректный номер заказа.' }, { status: 400 });

  const releaseSlot = acquireUploadSlot();
  if (!releaseSlot) return NextResponse.json({ error: 'Сейчас обрабатывается другая загрузка. Попробуй через минуту.' }, { status: 503, headers: { 'Retry-After': '60' } });

  try {
  const parsed = await readBoundedFormData(request, MAX_BODY);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Размер файла не должен превышать 200 МБ.' }, { status: 413 });
  if (!parsed.formData) return NextResponse.json({ error: 'Не удалось прочитать данные формы.' }, { status: 400 });

  const file = parsed.formData.get('file');
  const label = String(parsed.formData.get('label') || '').trim().slice(0, 100);
  if (!(file instanceof File) || !file.size || file.size > MAX_FILE || !label) {
    return NextResponse.json({ error: 'Нужны название версии и аудиофайл до 200 МБ.' }, { status: 400 });
  }

  const originalName = path.basename(file.name).replace(/[\\/\0-\x1f]/g, '_').slice(0, 180) || 'audio-file';
  const ext = path.extname(originalName).toLowerCase();
  if (!allowed.has(ext)) return NextResponse.json({ error: 'Для версий доступны WAV, MP3, FLAC и AIFF.' }, { status: 415 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = detect(bytes);
  if (!mimeType || expected[ext] !== mimeType) return NextResponse.json({ error: 'Формат файла не прошёл проверку.' }, { status: 415 });

  const configuredRoot = await getUploadDestination() || path.join(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data'), 'uploads');
  await fs.mkdir(configuredRoot, { recursive: true });
  const realRoot = await fs.realpath(configuredRoot);
  const dir = path.join(realRoot, orderId, 'versions');
  await fs.mkdir(dir, { recursive: true });
  const realDir = await fs.realpath(dir);
  const relativeDir = path.relative(realRoot, realDir);
  if (!relativeDir || relativeDir === '..' || relativeDir.startsWith(`..${path.sep}`) || path.isAbsolute(relativeDir)) return NextResponse.json({ error: 'Папка загрузки выходит за пределы выбранного хранилища.' }, { status: 400 });

  const storedPath = path.join(realDir, `${crypto.randomUUID()}${ext}`);
  await fs.writeFile(storedPath, bytes, { flag: 'wx', mode: 0o600 });
  const version = {
    id: crypto.randomUUID(),
    orderId,
    label,
    originalName,
    storedName: storedPath,
    mimeType,
    size: bytes.length,
    createdAt: new Date().toISOString()
  };

  try {
    await addProjectVersion(version);
  } catch (error) {
    await fs.rm(storedPath, { force: true }).catch(() => undefined);
    console.error('[version-upload] Failed to save version metadata:', error);
    return NextResponse.json({ error: 'Не удалось сохранить версию в базе данных.' }, { status: 500 });
  }

  await recordAuditEvent({ actorType: 'owner', action: 'order.version.uploaded', entityType: 'order', entityId: orderId, details: { versionId: version.id, size: version.size } });
  return NextResponse.json({ ok: true, version: { id: version.id, label, originalName, size: version.size, createdAt: version.createdAt } }, { status: 201 });
  } finally {
    releaseSlot();
  }
}
