import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { addUpload, consumeUploadToken, getUploadDestination } from '../../../../../lib/store';
import { isSameOriginRequest, getCustomerSession } from '../../../../../lib/auth';
import { getOrderForCustomer } from '../../../../../lib/store';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_FILE = 200 * 1024 * 1024;
const MAX_TOTAL = 500 * 1024 * 1024;
const allowed = new Set(['.wav','.mp3','.flac','.aiff','.aif','.zip','.rar','.7z']);
function safeName(name: string) { return path.basename(name).replace(/[\\/\0-\x1f]/g, '_').slice(0, 180) || 'audio-file'; }
function detect(buffer: Buffer): string | null {
  if (buffer.length >= 12 && buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WAVE') return 'audio/wav';
  if (buffer.length >= 4 && buffer.toString('ascii',0,4)==='fLaC') return 'audio/flac';
  if (buffer.length >= 12 && buffer.toString('ascii',0,4)==='FORM' && ['AIFF','AIFC'].includes(buffer.toString('ascii',8,12))) return 'audio/aiff';
  if (buffer.length >= 3 && buffer.toString('ascii',0,3)==='ID3' || buffer.length >= 2 && buffer[0]===0xff && (buffer[1]&0xe0)===0xe0) return 'audio/mpeg';
  if (buffer.length >= 4 && buffer[0]===0x50 && buffer[1]===0x4b) return 'application/zip';
  if (buffer.length >= 6 && buffer.subarray(0,6).equals(Buffer.from([0x37,0x7a,0xbc,0xaf,0x27,0x1c]))) return 'application/x-7z-compressed';
  if (buffer.length >= 6 && buffer.subarray(0,6).equals(Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07]))) return 'application/vnd.rar';
  return null;
}
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const { id: orderId } = await context.params;
  const customer = await getCustomerSession();
  if (!customer || !(await getOrderForCustomer(orderId, customer.id))) return NextResponse.json({ error: 'Войди в аккаунт владельца заказа.' }, { status: 401 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: 'Не удалось прочитать загруженные файлы.' }, { status: 400 }); }
  const token = String(form.get('uploadToken') || '');
  if (!(await consumeUploadToken(orderId, token))) return NextResponse.json({ error: 'Ссылка на загрузку недействительна.' }, { status: 403 });
  const files = form.getAll('files').filter((item): item is File => item instanceof File && item.size > 0);
  if (!files.length) return NextResponse.json({ files: [] });
  if (files.length > 30 || files.some(file => file.size > MAX_FILE) || files.reduce((sum,file)=>sum+file.size,0) > MAX_TOTAL) return NextResponse.json({ error: 'Лимит: до 30 файлов, до 200 МБ каждый и до 500 МБ за одну загрузку.' }, { status: 413 });
  const root = await getUploadDestination() || path.join(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(),'.artemlink-data'), 'uploads');
  const dir = path.join(root, orderId, 'sources');
  await fs.mkdir(dir, { recursive: true });
  const saved = [];
  for (const file of files) {
    const originalName = safeName(file.name); const ext = path.extname(originalName).toLowerCase();
    if (!allowed.has(ext)) return NextResponse.json({ error: `Формат файла ${originalName} не поддерживается.` }, { status: 415 });
    const bytes = Buffer.from(await file.arrayBuffer()); const detected = detect(bytes);
    if (!detected) return NextResponse.json({ error: `Не удалось распознать формат файла ${originalName}.` }, { status: 415 });
    const expected: Record<string,string> = { '.wav':'audio/wav', '.mp3':'audio/mpeg', '.flac':'audio/flac', '.aiff':'audio/aiff', '.aif':'audio/aiff', '.zip':'application/zip', '.rar':'application/vnd.rar', '.7z':'application/x-7z-compressed' };
    if (expected[ext] !== detected) return NextResponse.json({ error: `Содержимое файла ${originalName} не соответствует расширению.` }, { status: 415 });
    const storedName = `${crypto.randomUUID()}${ext}`; const target = path.join(dir, storedName);
    await fs.writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
    const record = { id: crypto.randomUUID(), orderId, originalName, storedName: target, mimeType: detected, size: bytes.length, createdAt: new Date().toISOString() };
    await addUpload(record); saved.push({ id: record.id, name: record.originalName, size: record.size });
  }
  return NextResponse.json({ files: saved }, { status: 201 });
}
