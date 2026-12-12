import { NextResponse } from 'next/server';
import { getOwnerSession } from '../../../../lib/auth';
import { getOwner } from '../../../../lib/store';
export const runtime = 'nodejs';
export async function GET() { return NextResponse.json({ setupRequired: !(await getOwner()), authenticated: Boolean(await getOwnerSession()) }); }
