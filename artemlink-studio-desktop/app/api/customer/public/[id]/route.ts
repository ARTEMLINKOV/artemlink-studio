import { NextResponse } from 'next/server';
import { getPublicCustomerProfile } from '../../../../../lib/store';
import { getCustomerSession } from '../../../../../lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const viewer = await getCustomerSession();
  const profile = await getPublicCustomerProfile(id, viewer?.id);
  if (!profile) return NextResponse.json({ error: 'Пользователь не найден.' }, { status: 404 });
  return NextResponse.json({ profile });
}
