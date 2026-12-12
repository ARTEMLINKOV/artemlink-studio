import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { addProjectVersion, getUploadDestination, listProjectVersions } from '../../../../../lib/store';
import { getOwnerSession, isSameOriginRequest } from '../../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_FILE = 200 * 1024 * 1024;
const allowed = new Set(['.wav','.mp3','.flac','.aiff','.aif']);
function detect(b: Buffer): string | null {
  if (b.length >= 12 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WAVE') return 'audio/wav';
  if (b.length >= 4 && b.toString('ascii',0,4)==='fLaC') return 'audio/flac';
  if (b.length >= 12 && b.toString('ascii',0,4)==='FORM' && ['AIFF','AIFC'].includes(b.toString('ascii',8,12))) return 'audio/aiff';
  if ((b.length >= 3 && b.toString('ascii',0,3)==='ID3') || (b.length >= 2 && b[0]===0xff && (b[1]&0xe0)===0xe0)) return 'audio/mpeg';
  return null;
}
export async function GET(_request: Request, context: { params: Promise<{id:string}> }) {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id } = await context.params;
  return NextResponse.json({ versions: await listProjectVersions(id) });
}
export async function POST(request: Request, context: { params: Promise<{id:string}> }) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  const { id: orderId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return NextResponse.json({ error: 'Некорректный номер заказа.' }, { status: 400 });
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  const label = String(form?.get('label') || '').trim().slice(0,100);
  if (!(file instanceof File) || !file.size || file.size > MAX_FILE || !label) return NextResponse.json({ error: 'Нужны название версии и аудиофайл до 200 МБ.' }, { status: 400 });
  const originalName = path.basename(file.name).replace(/[\\/\0-\x1f]/g,'_').slice(0,180);
  const ext = path.extname(originalName).toLowerCase();
  if (!allowed.has(ext)) return NextResponse.json({ error: 'Для версий доступны WAV, MP3, FLAC и AIFF.' }, { status: 415 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = detect(bytes);
  const expected: Record<string,string> = { '.wav':'audio/wav','.mp3':'audio/mpeg','.flac':'audio/flac','.aiff':'audio/aiff','.aif':'audio/aiff' };
  if (!mimeType || expected[ext] !== mimeType) return NextResponse.json({ error: 'Формат файла не прошёл проверку.' }, { status: 415 });
  const root = await getUploadDestination() || path.join(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(),'.artemlink-data'),'uploads');
  const dir = path.join(root, orderId, 'versions');
  await fs.mkdir(dir,{recursive:true});
  const storedPath = path.join(dir,`${crypto.randomUUID()}${ext}`);
  await fs.writeFile(storedPath,bytes,{flag:'wx',mode:0o600});
  const version = { id:crypto.randomUUID(), orderId, label, originalName, storedName:storedPath, mimeType, size:bytes.length, createdAt:new Date().toISOString() };
  try { await addProjectVersion(version); } catch (error) { await fs.rm(storedPath,{force:true}); throw error; }
  return NextResponse.json({ ok:true, version:{id:version.id,label,originalName,size:version.size,createdAt:version.createdAt} },{status:201});
}
