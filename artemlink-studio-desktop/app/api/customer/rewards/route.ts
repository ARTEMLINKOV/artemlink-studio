import { NextResponse } from 'next/server';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { claimCustomerAchievement, getCustomerRewards, recordAuditEvent } from '../../../../lib/store';
import { readBoundedJson } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';
export const runtime='nodejs';
export async function GET(){ const customer=await getCustomerSession(); if(!customer)return NextResponse.json({error:'Требуется вход.'},{status:401}); return NextResponse.json(await getCustomerRewards(customer.id)); }
export async function POST(request:Request){
 if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 const customer=await getCustomerSession(); if(!customer)return NextResponse.json({error:'Требуется вход.'},{status:401});
 const rate=consumeRateLimit(request,'achievement-claim',20,3600000); if(rate.limited)return NextResponse.json({error:'Слишком много попыток.'},{status:429});
 const parsed=await readBoundedJson(request,4096); if(parsed.tooLarge)return NextResponse.json({error:'Запрос слишком большой.'},{status:413});
 const body=parsed.data as any; const id=typeof body?.achievementId==='string'?body.achievementId:'';
 const result=await claimCustomerAchievement(customer.id,id); if(!result.ok)return NextResponse.json({error:result.error},{status:409});
 await recordAuditEvent({actorType:'customer',actorId:customer.id,action:'achievement.claimed',entityType:'achievement',entityId:id,details:{points:result.points}});
 return NextResponse.json({ok:true,points:result.points,rewards:await getCustomerRewards(customer.id)});
}