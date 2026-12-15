import { NextResponse } from 'next/server';
import { createStreamSubmission, listCustomerStreamSubmissions, recordAuditEvent } from '../../../../lib/store';
import { getCustomerSession, isSameOriginRequest } from '../../../../lib/auth';
import { readBoundedJson } from '../../../../lib/request-body';
import { consumeRateLimit } from '../../../../lib/rate-limit';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){const customer=await getCustomerSession();if(!customer)return NextResponse.json({error:'Войди в личный кабинет.'},{status:401});return NextResponse.json({submissions:await listCustomerStreamSubmissions(customer.id)},{headers:{'Cache-Control':'no-store'}});}
export async function POST(request:Request){
 if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 const customer=await getCustomerSession();if(!customer)return NextResponse.json({error:'Войди или зарегистрируйся, чтобы отправить трек.'},{status:401});
 const rate=consumeRateLimit(request,'stream-submission-create',5,60*60*1000);if(rate.limited)return NextResponse.json({error:'Слишком много отправок. Попробуй позже.'},{status:429});
 const parsed=await readBoundedJson(request,8192);if(parsed.tooLarge)return NextResponse.json({error:'Запрос слишком большой.'},{status:413});
 const b=parsed.data as any;
 const title=typeof b?.title==='string'?b.title.trim():'';const artist=typeof b?.artist==='string'?b.artist.trim():'';
 const genre=typeof b?.genre==='string'?b.genre.trim():'';const profileUrl=typeof b?.profileUrl==='string'?b.profileUrl.trim():'';
 const comment=typeof b?.comment==='string'?b.comment.trim():'';
 if(!title||title.length>120||!artist||artist.length>120||genre.length>80||profileUrl.length>300||comment.length>1000||b?.consent!==true)return NextResponse.json({error:'Проверь название, исполнителя и подтверждение прав на трек.'},{status:400});
 if(profileUrl&&!/^https:\/\//i.test(profileUrl))return NextResponse.json({error:'Ссылка на профиль должна начинаться с https://.'},{status:400});
 const submission=await createStreamSubmission({customerId:customer.id,title,artist,genre,profileUrl,comment});
 await recordAuditEvent({actorType:'customer',actorId:customer.id,action:'stream.submission.created',entityType:'stream_submission',entityId:submission.id});
 return NextResponse.json({ok:true,submission},{status:201});
}
