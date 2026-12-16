import { NextResponse } from 'next/server';
import { getPriorityPayment } from '../../../../../../lib/priority-payments';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const token=new URL(request.url).searchParams.get('token')||'';
  const payment=await getPriorityPayment(id,token);
  if(!payment)return NextResponse.json({error:'Заказ не найден.'},{status:404});
  return NextResponse.json({payment},{headers:{'Cache-Control':'no-store'}});
}
