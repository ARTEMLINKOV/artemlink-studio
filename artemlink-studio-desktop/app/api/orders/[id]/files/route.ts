import { recordAuditEvent } from '../../../../../lib/store';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { addUploads, consumeUploadToken, uploadTokenIsValid, removeUploads, getUploadDestination, getOrderForCustomer } from '../../../../../lib/store';
import { isSameOriginRequest, getCustomerSession } from '../../../../../lib/auth';
import { acquireUploadSlot, consumeRateLimit } from '../../../../../lib/rate-limit';
import { readBoundedFormData } from '../../../../../lib/request-body';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE = 200 * 1024 * 1024;
const MAX_TOTAL = 200 * 1024 * 1024;
const MAX_BODY = MAX_TOTAL + 5 * 1024 * 1024;
const MAX_FILES = 10;
const allowed = new Set(['.wav', '.mp3', '.flac', '.aiff', '.aif', '.zip', '.rar', '.7z', '.jpg', '.jpeg', '.png', '.webp']);

function safeName(name: string) {
  return path.basename(name).replace(/[\\/\0-\x1f]/g, '_').slice(0, 180) || 'audio-file';
}

function detect(buffer: Buffer): string | null {
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return 'image/png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC') return 'audio/flac';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'FORM' && ['AIFF', 'AIFC'].includes(buffer.toString('ascii', 8, 12))) return 'audio/aiff';
  if ((buffer.length >= 3 && buffer.toString('ascii', 0, 3) === 'ID3') || (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) return 'application/zip';
  if (buffer.length >= 6 && buffer.subarray(0, 6).equals(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))) return 'application/x-7z-compressed';
  if (buffer.length >= 7 && buffer.subarray(0, 7).equals(Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00]))) return 'application/vnd.rar';
  if (buffer.length >= 7 && buffer.subarray(0, 7).equals(Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01]))) return 'application/vnd.rar';
  return null;
}

const expected: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });

  const { id: orderId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return NextResponse.json({ error: 'Некорректный номер заказа.' }, { status: 400 });

  const customer = await getCustomerSession();
  const ownedOrder = customer ? await getOrderForCustomer(orderId, customer.id) : null;
  if (!customer || !ownedOrder) {
    return NextResponse.json({ error: 'Войди в аккаунт владельца заказа.' }, { status: 401 });
  }
  const isStreamSubmission = ownedOrder.service === 'Стрим-прослушка';

  const rate = consumeRateLimit(request, 'customer-audio-upload', 3, 60 * 60 * 1000);
  if (rate.limited) {
    return NextResponse.json(
      { error: 'Слишком много загрузок. Попробуй позже.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const releaseSlot = acquireUploadSlot();
  if (!releaseSlot) return NextResponse.json({ error: 'Сейчас обрабатывается другая загрузка. Попробуй через минуту.' }, { status: 503, headers: { 'Retry-After': '60' } });

  try {
    const parsed = await readBoundedFormData(request, MAX_BODY);
    if (parsed.tooLarge) return NextResponse.json({ error: 'Общий размер одной загрузки не должен превышать 200 МБ.' }, { status: 413 });
    if (!parsed.formData) return NextResponse.json({ error: 'Не удалось прочитать загруженные файлы.' }, { status: 400 });

    const form = parsed.formData;
    const token = String(form.get('uploadToken') || '');
    const files = form.getAll('files').filter((item): item is File => item instanceof File && item.size > 0);

    if (!files.length) return NextResponse.json({ error: 'Выбери хотя бы один файл.' }, { status: 400 });
    if (isStreamSubmission && (files.length !== 1 || files[0].size > 100 * 1024 * 1024 || !/\\.(wav|mp3|flac|aiff?)$/i.test(files[0].name))) {
      return NextResponse.json({ error: 'Для стрим-прослушки можно загрузить один аудиофайл WAV, MP3, FLAC или AIFF размером до 100 МБ.' }, { status: 415 });
    }
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (files.length > MAX_FILES || files.some(file => file.size > MAX_FILE) || total > MAX_TOTAL) {
      return NextResponse.json({ error: 'Лимит одной загрузки: до 10 файлов и до 200 МБ суммарно.' }, { status: 413 });
    }

    const validated: Array<{ file: File; originalName: string; ext: string; bytes: Buffer; mimeType: string }> = [];
    for (const file of files) {
      const originalName = safeName(file.name);
      const ext = path.extname(originalName).toLowerCase();
      if (!allowed.has(ext)) return NextResponse.json({ error: `Формат файла ${originalName} не поддерживается.` }, { status: 415 });
      const bytes = Buffer.from(await file.arrayBuffer());
      const mimeType = detect(bytes);
      if (!mimeType || expected[ext] !== mimeType) {
        return NextResponse.json({ error: `Содержимое файла ${originalName} не соответствует расширению или повреждено.` }, { status: 415 });
      }
      validated.push({ file, originalName, ext, bytes, mimeType });
    }

    if (!(await uploadTokenIsValid(orderId, token))) {
      return NextResponse.json({ error: 'Ссылка на загрузку недействительна или уже использована.' }, { status: 403 });
    }

    const configuredRoot = await getUploadDestination() || path.join(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data'), 'uploads');
    await fs.mkdir(configuredRoot, { recursive: true });
    const realRoot = await fs.realpath(configuredRoot);
    const dir = path.join(realRoot, orderId, 'sources');
    await fs.mkdir(dir, { recursive: true });
    const realDir = await fs.realpath(dir);
    const relativeDir = path.relative(realRoot, realDir);
    if (!relativeDir || relativeDir === '..' || relativeDir.startsWith(`..${path.sep}`) || path.isAbsolute(relativeDir)) {
      return NextResponse.json({ error: 'Папка загрузки выходит за пределы выбранного хранилища.' }, { status: 400 });
    }

    const records = [];
    const writtenPaths: string[] = [];
    try {
      for (const item of validated) {
        const storedName = `${crypto.randomUUID()}${item.ext}`;
        const target = path.join(realDir, storedName);
        await fs.writeFile(target, item.bytes, { flag: 'wx', mode: 0o600 });
        writtenPaths.push(target);
        records.push({
          id: crypto.randomUUID(),
          orderId,
          originalName: item.originalName,
          storedName: target,
          mimeType: item.mimeType,
          size: item.bytes.length,
          createdAt: new Date().toISOString()
        });
      }
      await addUploads(records);
      if (!(await consumeUploadToken(orderId, token))) {
        await removeUploads(records.map(record => record.id));
        await Promise.all(writtenPaths.map(filePath => fs.rm(filePath, { force: true }).catch(() => undefined)));
        return NextResponse.json({ error: 'Ссылка на загрузку уже использована. Обнови заказ и повтори попытку.' }, { status: 403 });
      }
      await recordAuditEvent({ actorType: 'customer', actorId: customer.id, action: 'order.source.uploaded', entityType: 'order', entityId: orderId, details: { fileCount: records.length, totalBytes: records.reduce((sum, item) => sum + item.size, 0) } });
    } catch (error) {
      await Promise.all(writtenPaths.map(filePath => fs.rm(filePath, { force: true }).catch(() => undefined)));
      throw error;
    }

    return NextResponse.json({ files: records.map(record => ({ id: record.id, name: record.originalName, size: record.size })) }, { status: 201 });
  } catch (error) {
    console.error('[audio-upload] Failed to store customer upload:', error);
    return NextResponse.json({ error: 'Не удалось сохранить загрузку. Проверь свободное место и доступ к выбранной папке.' }, { status: 500 });
  } finally {
    releaseSlot();
  }
}
