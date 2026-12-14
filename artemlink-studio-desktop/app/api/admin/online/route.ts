import { NextResponse } from 'next/server';
import { getOwnerSession } from '../../../../lib/auth';
import { listOnlineCustomers } from '../../../../lib/store';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  if (!(await getOwnerSession())) return NextResponse.json({ error: 'Требуется вход владельца.' }, { status: 401 });
  return NextResponse.json({ customers: await listOnlineCustomers() });
}
