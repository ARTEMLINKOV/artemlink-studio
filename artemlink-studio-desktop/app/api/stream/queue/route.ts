import { NextResponse } from 'next/server';
import { getPublicStreamQueue } from '../../../../lib/store';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){return NextResponse.json({queue:await getPublicStreamQueue()},{headers:{'Cache-Control':'no-store'}});}