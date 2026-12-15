import {NextResponse} from 'next/server';import {getPublicStreamQueue} from '../../../../lib/store';import {getCustomerSession} from '../../../../lib/auth';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){const customer=await getCustomerSession();return NextResponse.json({queue:await getPublicStreamQueue(customer?.id)},{headers:{'Cache-Control':'no-store'}});}
