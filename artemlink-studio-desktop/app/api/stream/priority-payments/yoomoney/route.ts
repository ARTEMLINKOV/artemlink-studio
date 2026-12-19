import { NextResponse } from 'next/server';
import { applyYooMoneyNotification, verifyYooMoneyNotification } from '../../../../../lib/priority-payments';
import { readBoundedFormData } from '../../../../../lib/request-body';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request) {
  const secret=process.env.YOOMONEY_NOTIFICATION_SECRET||'';
  if(!secret)return NextResponse.json({error:'Notifications are not configured.'},{status:503});
  const parsed=await readBoundedFormData(request, 64 * 1024);
  if(parsed.tooLarge)return NextResponse.json({error:'Notification is too large.'},{status:413});
  if(!parsed.formData)return NextResponse.json({error:'Invalid notification body.'},{status:400});
  const params:Record<string,string>={};
  for(const [key,value] of parsed.formData.entries()) if(typeof value==='string') params[key]=value;
  if(!verifyYooMoneyNotification(params,secret))return NextResponse.json({error:'Invalid signature.'},{status:403});
  await applyYooMoneyNotification(params);
  return new NextResponse(null,{status:200});
}
