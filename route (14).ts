import { NextResponse } from 'next/server';
import { authenticateCustomer, createCustomerSession } from '../../../../lib/store';
import { isSameOriginRequest, CUSTOMER_COOKIE_NAME, customerSessionCookieOptions } from '../../../../lib/auth';
export const runtime='nodejs';
const rate=new Map<string,{count:number;reset:number}>();
function limited(request:Request){const ip=request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';const now=Date.now();const x=rate.get(ip);if(!x||x.reset<now){rate.set(ip,{count:1,reset:now+15*60*1000});return false;}x.count++;return x.count>12;}
export async function POST(request:Request){
 if(limited(request))return NextResponse.json({error:'Слишком много запросов. Попробуй позже.'},{status:429});
 if(!(await isSameOriginRequest())) return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 const body=await request.json().catch(()=>null); const email=String(body?.email||'').trim().toLowerCase(); const password=String(body?.password||''); if(password.length>200||email.length>200)return NextResponse.json({error:'Неверный e-mail или пароль.'},{status:401});
 const customer=await authenticateCustomer(email,password); if(!customer)return NextResponse.json({error:'Неверный e-mail или пароль.'},{status:401});
 const session=await createCustomerSession(customer.id); const response=NextResponse.json({ok:true,customer}); response.cookies.set(CUSTOMER_COOKIE_NAME,session.token,customerSessionCookieOptions(session.expiresAt)); return response;
}
