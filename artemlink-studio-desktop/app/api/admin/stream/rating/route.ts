import { NextResponse } from 'next/server';
import { getOwnerSession, isSameOriginRequest } from '../../../../../lib/auth';
import { setOwnerTrackRating, recordAuditEvent } from '../../../../../lib/store';
import { readBoundedJson } from '../../../../../lib/request-body';
export const runtime='nodejs';
export async function POST(request:Request){
 if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 if(!(await getOwnerSession()))return NextResponse.json({error:'Требуется вход владельца.'},{status:401});
 const parsed=await readBoundedJson(request,4096);if(parsed.tooLarge)return NextResponse.json({error:'Запрос слишком большой.'},{status:413});
 const body=parsed.data as any;const orderId=typeof body?.orderId==='string'?body.orderId:'';const score=Number(body?.score);const comment=typeof body?.comment==='string'?body.comment.slice(0,300):'';
 if(!/^[0-9a-f-]{36}$/i.test(orderId)||!Number.isInteger(score)||score<1||score>10)return NextResponse.json({error:'Оценка должна быть от 1 до 10.'},{status:400});
 if(!(await setOwnerTrackRating(orderId,score,comment)))return NextResponse.json({error:'Заявка на прослушку не найдена.'},{status:404});
 await recordAuditEvent({actorType:'owner',action:'stream.track.rated',entityType:'order',entityId:orderId,details:{score}});
 return NextResponse.json({ok:true});
}