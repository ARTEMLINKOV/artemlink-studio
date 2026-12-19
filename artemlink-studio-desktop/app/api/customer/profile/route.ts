import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { updateCustomerProfile, getCustomerAvatar } from '../../../../lib/store';
import { readBoundedFormData } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Войди в личный кабинет.' }, { status: 401 });
  const rate = consumeRateLimit(request, `customer-profile-update:${customer.id}`, 10, 3600000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много изменений профиля.' }, { status: 429 });
  const parsed = await readBoundedFormData(request, 3 * 1024 * 1024);
  if (parsed.tooLarge || !parsed.formData) return NextResponse.json({ error: 'Максимальный размер аватара - 2 МБ.' }, { status: 413 });
  const form = parsed.formData;
  const name = String(form.get('name') || '').trim();
  const bio = String(form.get('bio') || '').trim();
  const displayedRewards = String(form.get('displayedRewards') || '').trim();
  if (name.length < 2 || name.length > 60) return NextResponse.json({ error: 'Имя должно содержать от 2 до 60 символов.' }, { status: 400 });
  const avatar = form.get('avatar');
  const previousAvatar = avatar instanceof File && avatar.size ? await getCustomerAvatar(customer.id) : null;
  let avatarPath: string | undefined;
  if (avatar instanceof File && avatar.size) {
    if (avatar.size > 2 * 1024 * 1024) return NextResponse.json({ error: 'Аватар должен быть не больше 2 МБ.' }, { status: 413 });
    const bytes = Buffer.from(await avatar.arrayBuffer());
    let ext = '';
    if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ext = '.png';
    else if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ext = '.jpg';
    else if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') ext = '.webp';
    else return NextResponse.json({ error: 'Поддерживаются PNG, JPG и WebP.' }, { status: 415 });
    const root = path.join(process.env.ARTEMLINK_DATA_DIR || path.join(process.cwd(), '.artemlink-data'), 'avatars');
    await fs.mkdir(root, { recursive: true });
    avatarPath = path.join(root, customer.id + '-' + crypto.randomUUID() + ext);
    await fs.writeFile(avatarPath, bytes, { flag: 'wx', mode: 0o600 });
  }
  let updated;
  try {
    updated = await updateCustomerProfile(customer.id, name, avatarPath, bio, displayedRewards);
  } catch (error) {
    if (avatarPath) await fs.rm(avatarPath, { force: true }).catch(() => undefined);
    throw error;
  }
  if (!updated) {
    if (avatarPath) await fs.rm(avatarPath, { force: true }).catch(() => undefined);
    return NextResponse.json({ error: 'Не удалось сохранить профиль.' }, { status: 500 });
  }
  if (avatarPath && previousAvatar?.avatarPath && previousAvatar.avatarPath !== avatarPath) {
    await fs.rm(previousAvatar.avatarPath, { force: true }).catch(error => {
      console.error('[profile-avatar] Could not remove replaced avatar:', error);
    });
  }
  return NextResponse.json({ ok: true, customer: updated });
}
