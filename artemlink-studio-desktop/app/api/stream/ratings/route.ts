import { NextResponse } from 'next/server';
import { getCommunityLeaderboard, rateCommunityMember, recordAuditEvent } from '../../../../lib/store';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { readBoundedJson } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';
export const runtime='nodejs';
export async function GET(){return NextResponse.json({leaderboard:await getCommunityLeaderboard()},{headers:{'Cache-Control':'no-store'}});}
export async function POST(request:Request){
 if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 const customer=await getCustomerSession();if(!customer)return NextResponse.json({error:'Войди, чтобы оценивать участников.'},{status:401});
 const rate=consumeRateLimit(request,'community-rating',30,3600000);if(rate.limited)return NextResponse.json({error:'Слишком много оценок. Попробуй позже.'},{status:429});
 const parsed=await readBoundedJson(request,4096);if(parsed.tooLarge)return NextResponse.json({error:'Запрос слишком большой.'},{status:413});
 const body=parsed.data as any;const targetId=typeof body?.targetId==='string'?body.targetId:'';const score=Number(body?.score);
 if(!/^[0-9a-f-]{36}$/i.test(targetId)||!Number.isInteger(score)||score<1||score>5)return NextResponse.json({error:'Выбери участника и оценку от 1 до 5.'},{status:400});
 const ok=await rateCommunityMember(customer.id,targetId,score);if(!ok)return NextResponse.json({error:'Оценивать можно только других участников, отправивших хотя бы один трек.'},{status:400});
 await recordAuditEvent({actorType:'customer',actorId:customer.id,action:'community.rating.created',entityType:'customer',entityId:targetId,details:{score}});
 return NextResponse.json({ok:true,leaderboard:await getCommunityLeaderboard()});
}