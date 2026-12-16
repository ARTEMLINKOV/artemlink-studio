import { NextResponse } from 'next/server';
import { confirmPriorityPayment } from '../../../../../../../lib/priority-payments';
import { getOwnerSession, isSameOriginRequest } from '../../../../../../../lib/auth';
export const runtime='nodejs';
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}) {
  if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
  if(!(await getOwnerSession()))return NextResponse.json({error:'Требуется вход владельца.'},{status:401});
  const {id}=await params;
  const ok=await confirmPriorityPayment(id);
  return ok?NextResponse.json({ok:true}):NextResponse.json({error:'Платёж уже обработан или не найден.'},{status:409});
}
