import { NextResponse } from 'next/server';
import { createCustomer, createCustomerSession } from '../../../../lib/store';
import { isSameOriginRequest, CUSTOMER_COOKIE_NAME, customerSessionCookieOptions } from '../../../../lib/auth';
export const runtime='nodejs';
const rate=new Map<string,{count:number;reset:number}>();
function limited(request:Request){const ip=request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';const now=Date.now();const x=rate.get(ip);if(!x||x.reset<now){rate.set(ip,{count:1,reset:now+15*60*1000});return false;}x.count++;return x.count>12;}
export async function POST(request:Request){
 if(limited(request))return NextResponse.json({error:'Слишком много запросов. Попробуй позже.'},{status:429});
 if(!(await isSameOriginRequest())) return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 const body=await request.json().catch(()=>null); const name=String(body?.name||'').trim().slice(0,100); const email=String(body?.email||'').trim().toLowerCase(); const password=String(body?.password||'');
 if(name.length<2||!/^\S+@\S+\.\S+$/.test(email)||password.length<10||password.length>200) return NextResponse.json({error:'Укажи имя, корректный e-mail и пароль не короче 10 символов.'},{status:400});
 const customer=await createCustomer(name,email,password); if(!customer)return NextResponse.json({error:'Аккаунт с таким e-mail уже существует.'},{status:409});
 const session=await createCustomerSession(customer.id); const response=NextResponse.json({ok:true,customer}); response.cookies.set(CUSTOMER_COOKIE_NAME,session.token,customerSessionCookieOptions(session.expiresAt)); return response;
}
