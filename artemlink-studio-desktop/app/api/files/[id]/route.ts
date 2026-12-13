import { consumeRateLimit } from '../../../../lib/rate-limit';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { getProjectVersion, getUpload, getOrderForCustomer } from '../../../../lib/store';
import { getOwnerSession, getCustomerSession } from '../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function rangeFor(header: string | null, size: number): { start: number; end: number } | null | false {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return false;

  let start: number;
  let end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!suffix) return false;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) return false;
  return { start, end: Math.min(end, size - 1) };
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const owner = await getOwnerSession();
  const customer = owner ? null : await getCustomerSession();
  if (!owner && !customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });

  const rate = consumeRateLimit(request, 'private-file-download', 120, 15 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много скачиваний. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Файл не найден.' }, { status: 404 });

  const upload = await getUpload(id);
  const version = upload ? null : await getProjectVersion(id);
  const item = upload || version;
  if (!item) return NextResponse.json({ error: 'Файл не найден.' }, { status: 404 });

  if (!owner && customer) {
    const order = await getOrderForCustomer(item.orderId, customer.id);
    if (!order) return NextResponse.json({ error: 'Нет доступа к этому файлу.' }, { status: 403 });
    if (version && order.paymentStatus !== 'Оплачен') return NextResponse.json({ error: 'Нет доступа к этому файлу.' }, { status: 403 });
  }

  const dataDir = process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data');
  const filePath = path.isAbsolute(item.storedName)
    ? path.resolve(item.storedName)
    : path.resolve(dataDir, 'uploads', item.storedName);

  if (!path.isAbsolute(filePath) || filePath.includes('\0')) return NextResponse.json({ error: 'Недопустимый путь.' }, { status: 400 });

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return NextResponse.json({ error: 'Файл отсутствует в хранилище.' }, { status: 404 });

    const range = rangeFor(request.headers.get('range'), stat.size);
    if (range === false) {
      return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' } });
    }

    const headers = new Headers({
      'Content-Type': item.mimeType,
      'Accept-Ranges': 'bytes',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(item.originalName)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    });

    if (range) {
      const length = range.end - range.start + 1;
      headers.set('Content-Length', String(length));
      headers.set('Content-Range', `bytes ${range.start}-${range.end}/${stat.size}`);
      return new NextResponse(Readable.toWeb(createReadStream(filePath, range)) as ReadableStream, { status: 206, headers });
    }

    headers.set('Content-Length', String(stat.size));
    return new NextResponse(Readable.toWeb(createReadStream(filePath)) as ReadableStream, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: 'Файл отсутствует в хранилище.' }, { status: 404 });
  }
}
