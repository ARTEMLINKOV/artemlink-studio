import { NextResponse } from 'next/server';
import { getPublicCustomerProfile } from '../../../../../lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const profile = await getPublicCustomerProfile(id);
  if (!profile) return NextResponse.json({ error: 'Пользователь не найден.' }, { status: 404 });
  return NextResponse.json({ profile });
}
