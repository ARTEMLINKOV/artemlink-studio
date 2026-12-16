import { NextResponse } from 'next/server';
import { createPriorityPayment, listPriorityPayments } from '../../../../../lib/priority-payments';
import { getCustomerSession, getOwnerSession, isSameOriginRequest } from '../../../../../lib/auth';
import { readBoundedJson } from '../../../../../lib/request-body';
import { consumeRateLimit } from '../../../../../lib/rate-limit';

export const runtime='nodejs';
export const dynamic='force-dynamic';

export async function GET() {
  if(!(await getOwnerSession())) return NextResponse.json({error:'Требуется вход владельца.'},{status:401});
  return NextResponse.json({payments:await listPriorityPayments()},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(request:Request) {
  if(!(await isSameOriginRequest())) return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
  const rate=consumeRateLimit(request,'priority-payment-create',5,60*60*1000);
  if(rate.limited)return NextResponse.json({error:'Слишком много попыток. Попробуй позже.'},{status:429});
  const parsed=await readBoundedJson(request,8192);
  if(parsed.tooLarge)return NextResponse.json({error:'Запрос слишком большой.'},{status:413});
  const b=parsed.data as any;
  const provider=b?.provider;
  const customerName=typeof b?.customerName==='string'?b.customerName.trim().slice(0,100):'';
  const contact=typeof b?.contact==='string'?b.contact.trim().slice(0,160):'';
  const trackTitle=typeof b?.trackTitle==='string'?b.trackTitle.trim().slice(0,120):'';
  const artist=typeof b?.artist==='string'?b.artist.trim().slice(0,120):'';
  if(!['rrb','yoomoney'].includes(provider)||!customerName||!contact||!trackTitle||!artist)
    return NextResponse.json({error:'Заполни имя, контакт, название трека и исполнителя.'},{status:400});
  const customer=await getCustomerSession();
  let amount:string, currency:'BYN'|'RUB';
  if(provider==='yoomoney'){amount='300.00';currency='RUB';}
  else {
    const configured=process.env.STREAM_PRIORITY_BYN_AMOUNT;
    if(!configured || !/^\d+(\.\d{1,2})?$/.test(configured))
      return NextResponse.json({error:'Белорусская цена ещё не настроена владельцем сайта.'},{status:503});
    amount=configured;currency='BYN';
  }
  const payment=await createPriorityPayment({provider,amount,currency,customerId:customer?.id||null,customerName,contact,trackTitle,artist});
  const wallet=process.env.YOOMONEY_WALLET_ID||'';
  const paymentUrl=provider==='yoomoney' && wallet
    ? 'https://yoomoney.ru/quickpay/confirm?'+new URLSearchParams({receiver:wallet,'quickpay-form':'shop',targets:`ARTEMLINK priority ${payment.label}`,sum:amount,label:payment.label}).toString()
    : null;
  return NextResponse.json({ok:true,payment:{id:payment.id,token:payment.publicToken,label:payment.label,amount,currency,provider},paymentUrl},{status:201});
}
