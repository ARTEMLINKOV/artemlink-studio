import { consumeRateLimit } from '../../../../../lib/rate-limit';
import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { getPortfolioFile } from '../../../../../lib/store';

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
  const rate = consumeRateLimit(request, 'portfolio-audio-download', 120, 15 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много прослушиваний. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Файл не найден.' }, { status: 404 });

  const kind = new URL(request.url).searchParams.get('kind') === 'original' ? 'original' : 'mixed';
  const item = await getPortfolioFile(id, kind);
  if (!item?.filePath) return NextResponse.json({ error: 'Файл не найден.' }, { status: 404 });

  const filePath = path.resolve(item.filePath);
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return NextResponse.json({ error: 'Аудиофайл отсутствует.' }, { status: 404 });

    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === '.mp3' ? 'audio/mpeg' : ext === '.flac' ? 'audio/flac' : ext === '.aiff' || ext === '.aif' ? 'audio/aiff' : 'audio/wav';
    const range = rangeFor(request.headers.get('range'), stat.size);
    if (range === false) {
      return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600' } });
    }

    const headers = new Headers({
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline'
    });
    if (range) {
      headers.set('Content-Length', String(range.end - range.start + 1));
      headers.set('Content-Range', `bytes ${range.start}-${range.end}/${stat.size}`);
      return new NextResponse(Readable.toWeb(createReadStream(filePath, range)) as ReadableStream, { status: 206, headers });
    }
    headers.set('Content-Length', String(stat.size));
    return new NextResponse(Readable.toWeb(createReadStream(filePath)) as ReadableStream, { status: 200, headers });
  } catch {
    return NextResponse.json({ error: 'Аудиофайл отсутствует.' }, { status: 404 });
  }
}
