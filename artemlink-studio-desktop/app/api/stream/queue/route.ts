import {NextResponse} from 'next/server';import {getPublicStreamQueue} from '../../../../lib/store';import {getCustomerSession} from '../../../../lib/auth';
import {consumeRateLimit} from '../../../../lib/rate-limit';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){const rate=consumeRateLimit(request,'public-stream-queue-read',120,60000);if(rate.limited)return NextResponse.json({error:'Слишком много запросов к очереди.'},{status:429,headers:{'Retry-After':String(rate.retryAfterSeconds)}});const customer=await getCustomerSession();return NextResponse.json({queue:await getPublicStreamQueue(customer?.id)},{headers:{'Cache-Control':'no-store'}});}
