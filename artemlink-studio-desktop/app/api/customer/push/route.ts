import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { getOrCreateVapidKeys, savePushSubscription, removePushSubscription } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  const keys = await getOrCreateVapidKeys();
  return NextResponse.json({ publicKey: keys.publicKey }, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Войди в личный кабинет.' }, { status: 401 });
  const rate = consumeRateLimit(request, 'customer-push-subscribe', 10, 60 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много попыток. Попробуй позже.' }, { status: 429 });
  const parsed = await readBoundedJson(request, 8192);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Подписка слишком большая.' }, { status: 413 });
  const value = parsed.data as any;
  const endpoint = typeof value?.endpoint === 'string' ? value.endpoint : '';
  const p256dh = typeof value?.keys?.p256dh === 'string' ? value.keys.p256dh : '';
  const auth = typeof value?.keys?.auth === 'string' ? value.keys.auth : '';
  try {
    const url = new URL(endpoint);
    const host = url.hostname.toLowerCase();
    const allowed = host === 'fcm.googleapis.com' || ['.fcm.googleapis.com','.push.apple.com','.push.services.mozilla.com','.notify.windows.com'].some(suffix => host.endsWith(suffix));
    const p256dhBytes = Buffer.from(p256dh, 'base64url');
    const authBytes = Buffer.from(auth, 'base64url');
    if (endpoint.length > 2048 || url.protocol !== 'https:' || url.username || url.password || url.port || !allowed || p256dhBytes.length !== 65 || authBytes.length !== 16) throw new Error('invalid');
    await savePushSubscription(customer.id, { endpoint, keys: { p256dh, auth } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Не удалось проверить push-подписку устройства.' }, { status: 400 });
  }
}
export async function DELETE(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  const parsed = await readBoundedJson(request, 4096);
  if (parsed.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const endpoint = typeof (parsed.data as any)?.endpoint === 'string' ? (parsed.data as any).endpoint : '';
  if (!endpoint || endpoint.length > 2048) return NextResponse.json({ error: 'Не указан endpoint подписки.' }, { status: 400 });
  await removePushSubscription(customer.id, endpoint);
  return NextResponse.json({ ok: true });
}
