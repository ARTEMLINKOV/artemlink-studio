import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getProjectVersion, getUpload } from '../../../../lib/store';
import { getOwnerSession, getCustomerSession } from '../../../../lib/auth';
import { getOrderForCustomer } from '../../../../lib/store';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const owner = await getOwnerSession();
  const customer = owner ? null : await getCustomerSession();
  if (!owner && !customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const { id } = await context.params;
  const upload = await getUpload(id);
  const version = upload ? null : await getProjectVersion(id);
  const item = upload || version;
  if (!item) return NextResponse.json({ error: 'Файл не найден.' }, { status: 404 });
  if (!owner && customer) { const order = await getOrderForCustomer(item.orderId, customer.id); if (!order || order.paymentStatus !== 'Оплачен' && version) return NextResponse.json({ error: 'Нет доступа к этому файлу.' }, { status: 403 }); if (!order) return NextResponse.json({ error: 'Нет доступа к этому файлу.' }, { status: 403 }); }
  const filePath = path.isAbsolute(item.storedName)
    ? path.resolve(item.storedName)
    : path.resolve(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(),'.artemlink-data'), 'uploads', item.storedName);
  const dataRoot = path.resolve(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(),'.artemlink-data'));
  if (!path.isAbsolute(filePath) || filePath.includes('\0')) return NextResponse.json({ error: 'Недопустимый путь.' }, { status: 400 });
  if (!path.isAbsolute(item.storedName)) {
    const legacyRoot = path.resolve(dataRoot, 'uploads') + path.sep;
    if (!filePath.startsWith(legacyRoot)) return NextResponse.json({ error: 'Недопустимый путь.' }, { status: 400 });
  }
  try {
    const data = await fs.readFile(filePath);
    return new NextResponse(data, { headers: { 'Content-Type': item.mimeType, 'Content-Length': String(data.length), 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(item.originalName)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return NextResponse.json({ error: 'Файл отсутствует в хранилище.' }, { status: 404 }); }
}
