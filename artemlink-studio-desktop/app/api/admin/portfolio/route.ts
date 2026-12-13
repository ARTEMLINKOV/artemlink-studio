import { recordAuditEvent } from '../../../../lib/store';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getOwnerSession, isSameOriginRequest } from '../../../../lib/auth';
import {
  addPortfolioSample,
  updatePortfolioSample,
  deletePortfolioSample,
  listPortfolio,
  getPortfolioStoredFiles
} from '../../../../lib/store';
import { acquireUploadSlot, consumeRateLimit } from '../../../../lib/rate-limit';
import { readBoundedFormData, readBoundedJson } from '../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE = 100 * 1024 * 1024;
const MAX_BODY = 205 * 1024 * 1024;

function detect(buffer: Buffer): string | null {
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC') return 'audio/flac';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'FORM' && ['AIFF', 'AIFC'].includes(buffer.toString('ascii', 8, 12))) return 'audio/aiff';
  if ((buffer.length >= 3 && buffer.toString('ascii', 0, 3) === 'ID3') || (buffer.length >= 2 && buffer[0] === 255 && (buffer[1] & 224) === 224)) return 'audio/mpeg';
  return null;
}

async function saveAudio(file: FormDataEntryValue | null, folder: string): Promise<string | null> {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > MAX_FILE) throw new Error('Каждый пример должен быть не больше 100 МБ.');

  const ext = path.extname(path.basename(file.name)).toLowerCase();
  const expected: Record<string, string> = {
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.flac': 'audio/flac',
    '.aiff': 'audio/aiff',
    '.aif': 'audio/aiff'
  };
  if (!expected[ext]) throw new Error('Допустимы WAV, MP3, FLAC и AIFF.');

  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = detect(bytes);
  if (!mimeType || expected[ext] !== mimeType) throw new Error('Содержимое файла не соответствует расширению.');

  await fs.mkdir(folder, { recursive: true });
  const realFolder = await fs.realpath(folder);
  const target = path.join(realFolder, crypto.randomUUID() + ext);
  await fs.writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
  return target;
}

function allowedChange(request: Request) {
  return consumeRateLimit(request, 'portfolio-upload', 5, 15 * 60 * 1000);
}

function rateLimitedResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: 'Слишком много изменений портфолио. Попробуй позже.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } }
  );
}

export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  return NextResponse.json({ samples: await listPortfolio(false) });
}

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });

  const rate = allowedChange(request);
  if (rate.limited) return rateLimitedResponse(rate.retryAfterSeconds);

  const releaseSlot = acquireUploadSlot();
  if (!releaseSlot) return NextResponse.json({ error: 'Сейчас обрабатывается другая загрузка. Попробуй через минуту.' }, { status: 503, headers: { 'Retry-After': '60' } });

  try {
  const parsed = await readBoundedFormData(request, MAX_BODY);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Общий размер файлов портфолио не должен превышать 200 МБ.' }, { status: 413 });
  if (!parsed.formData) return NextResponse.json({ error: 'Не удалось прочитать данные формы.' }, { status: 400 });

  const form = parsed.formData;
  const title = String(form.get('title') || '').trim();
  const artist = String(form.get('artist') || '').trim();
  const genre = String(form.get('genre') || '').trim();
  const description = String(form.get('description') || '').trim();
  if (!title || !genre) return NextResponse.json({ error: 'Укажи название и жанр.' }, { status: 400 });

  const root = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
  const folder = path.join(root, 'portfolio');
  let originalPath: string | null = null;
  let mixedPath: string | null = null;

  try {
    originalPath = await saveAudio(form.get('original'), folder);
    mixedPath = await saveAudio(form.get('mixed'), folder);
    if (!originalPath && !mixedPath) return NextResponse.json({ error: 'Добавь хотя бы один аудиофайл.' }, { status: 400 });

    const item = {
      id: crypto.randomUUID(),
      title: title.slice(0, 120),
      artist: artist.slice(0, 100),
      genre: genre.slice(0, 80),
      description: description.slice(0, 1000),
      originalPath,
      mixedPath
    };
    await addPortfolioSample(item);
    await recordAuditEvent({ actorType: 'owner', action: 'portfolio.sample.created', entityType: 'portfolio', entityId: item.id, details: { hasOriginal: Boolean(originalPath), hasMixed: Boolean(mixedPath) } });
    return NextResponse.json({ ok: true, id: item.id }, { status: 201 });
  } catch (error) {
    if (originalPath) await fs.rm(originalPath, { force: true }).catch(() => undefined);
    if (mixedPath) await fs.rm(mixedPath, { force: true }).catch(() => undefined);
    console.error('[portfolio] Failed to create sample:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Ошибка сохранения.' }, { status: 400 });
  }
  } finally {
    releaseSlot();
  }
}
export async function PATCH(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });

  const rate = allowedChange(request);
  if (rate.limited) return rateLimitedResponse(rate.retryAfterSeconds);

  const isMultipart = (request.headers.get('content-type') || '').includes('multipart/form-data');
  const releaseSlot = isMultipart ? acquireUploadSlot() : null;
  if (isMultipart && !releaseSlot) return NextResponse.json({ error: 'Сейчас обрабатывается другая загрузка. Попробуй через минуту.' }, { status: 503, headers: { 'Retry-After': '60' } });

  try {
  let body: any;
  let originalPath: string | null = null;
  let mixedPath: string | null = null;
  const root = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
  const folder = path.join(root, 'portfolio');

  try {
    if ((request.headers.get('content-type') || '').includes('multipart/form-data')) {
      const parsed = await readBoundedFormData(request, MAX_BODY);
      if (parsed.tooLarge) return NextResponse.json({ error: 'Общий размер файлов портфолио не должен превышать 200 МБ.' }, { status: 413 });
      if (!parsed.formData) return NextResponse.json({ error: 'Не удалось прочитать данные формы.' }, { status: 400 });
      const form = parsed.formData;
      body = {
        id: String(form.get('id') || ''),
        title: String(form.get('title') || ''),
        artist: String(form.get('artist') || ''),
        genre: String(form.get('genre') || ''),
        description: String(form.get('description') || ''),
        active: String(form.get('active') || 'true') !== 'false'
      };
      originalPath = await saveAudio(form.get('original'), folder);
      mixedPath = await saveAudio(form.get('mixed'), folder);
    } else {
      const parsed = await readBoundedJson(request, 32 * 1024);
      if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
      body = parsed.data;
    }
  } catch (error) {
    if (originalPath) await fs.rm(originalPath, { force: true }).catch(() => undefined);
    if (mixedPath) await fs.rm(mixedPath, { force: true }).catch(() => undefined);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Не удалось прочитать данные.' }, { status: 400 });
  }

  if (!body || typeof body.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id) ||
      typeof body.title !== 'string' || typeof body.artist !== 'string' ||
      typeof body.genre !== 'string' || typeof body.description !== 'string') {
    if (originalPath) await fs.rm(originalPath, { force: true }).catch(() => undefined);
    if (mixedPath) await fs.rm(mixedPath, { force: true }).catch(() => undefined);
    return NextResponse.json({ error: 'Некорректные данные.' }, { status: 400 });
  }

  const previous = await getPortfolioStoredFiles(body.id);
  if (!previous) {
    if (originalPath) await fs.rm(originalPath, { force: true }).catch(() => undefined);
    if (mixedPath) await fs.rm(mixedPath, { force: true }).catch(() => undefined);
    return NextResponse.json({ error: 'Пример портфолио не найден.' }, { status: 404 });
  }

  try {
    const updated = await updatePortfolioSample(body.id, {
      title: body.title.trim().slice(0, 120),
      artist: body.artist.trim().slice(0, 100),
      genre: body.genre.trim().slice(0, 80),
      description: body.description.trim().slice(0, 1000),
      active: body.active !== false,
      originalPath,
      mixedPath
    });
    if (!updated) throw new Error('Пример портфолио не найден.');
    await recordAuditEvent({ actorType: 'owner', action: 'portfolio.sample.updated', entityType: 'portfolio', entityId: body.id, details: { replacedOriginal: Boolean(originalPath), replacedMixed: Boolean(mixedPath) } });

    if (originalPath && previous.originalPath && previous.originalPath !== originalPath) {
      await fs.rm(previous.originalPath, { force: true }).catch(() => undefined);
    }
    if (mixedPath && previous.mixedPath && previous.mixedPath !== mixedPath) {
      await fs.rm(previous.mixedPath, { force: true }).catch(() => undefined);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (originalPath) await fs.rm(originalPath, { force: true }).catch(() => undefined);
    if (mixedPath) await fs.rm(mixedPath, { force: true }).catch(() => undefined);
    console.error('[portfolio] Failed to update sample:', error);
    return NextResponse.json({ error: 'Не удалось обновить пример портфолио.' }, { status: 500 });
  }
  } finally {
    releaseSlot?.();
  }
}
export async function DELETE(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });

  const rate = allowedChange(request);
  if (rate.limited) return rateLimitedResponse(rate.retryAfterSeconds);

  const parsed = await readBoundedJson(request, 8 * 1024);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const body = parsed.data as any;
  if (typeof body?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: 'Не указан корректный ID.' }, { status: 400 });

  const files = await getPortfolioStoredFiles(body.id);
  if (!files) return NextResponse.json({ error: 'Пример портфолио не найден.' }, { status: 404 });
  await deletePortfolioSample(body.id);
  await recordAuditEvent({ actorType: 'owner', action: 'portfolio.sample.deleted', entityType: 'portfolio', entityId: body.id });
  if (files.originalPath) await fs.rm(files.originalPath, { force: true }).catch(() => undefined);
  if (files.mixedPath) await fs.rm(files.mixedPath, { force: true }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
