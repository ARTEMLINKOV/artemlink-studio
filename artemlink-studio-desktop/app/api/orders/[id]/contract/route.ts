import { readBoundedJson } from '../../../../../lib/request-body';
import { consumeRateLimit } from '../../../../../lib/rate-limit';
import { NextResponse } from 'next/server'; import { getOwnerSession,getCustomerSession,isSameOriginRequest } from '../../../../../lib/auth'; import { getOrderForCustomer,saveContract,getContract,acceptContract,recordAuditEvent } from '../../../../../lib/store';
export const runtime='nodejs';
export async function GET(_r:Request,c:{params:Promise<{id:string}>}){ const {id}=await c.params; const owner=await getOwnerSession(); const customer=await getCustomerSession(); if(!owner&&!customer)return NextResponse.json({error:'Требуется вход.'},{status:401}); if(!owner&&!(await getOrderForCustomer(id,customer!.id)))return NextResponse.json({error:'Заказ не найден.'},{status:404}); return NextResponse.json({contract:await getContract(id)}); }
export async function PUT(r:Request,c:{params:Promise<{id:string}>}){ if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403}); if(!(await getOwnerSession()))return NextResponse.json({error:'Требуется вход владельца.'},{status:401}); const parsedBody = await readBoundedJson(r, 16384);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Запрос слишком большой.' }, { status: 413 });
  const b = parsedBody.data as any; const fields=['price','currency','dueDate','scope','revisions']; if(!b||fields.some(k=>typeof b[k]!=='string')||!b.price.trim()||!b.currency.trim()||!b.scope.trim())return NextResponse.json({error:'Заполни цену, валюту, срок и состав работ.'},{status:400}); const {id}=await c.params; const contract=await saveContract(id,{price:b.price.trim().slice(0,80),currency:b.currency.trim().slice(0,10),dueDate:b.dueDate.trim().slice(0,40),scope:b.scope.trim().slice(0,3000),revisions:b.revisions.trim().slice(0,20)}); await recordAuditEvent({actorType:'owner',action:'contract.updated',entityType:'order',entityId:id}); return NextResponse.json({contract}); }
export async function POST(r:Request,c:{params:Promise<{id:string}>}) {
  if (!(await isSameOriginRequest())) return NextResponse.json({ error: 'Недопустимый источник запроса.' }, { status: 403 });
  const customer = await getCustomerSession();
  if (!customer) return NextResponse.json({ error: 'Войди в личный кабинет.' }, { status: 401 });
  const { id } = await c.params;
  if (!(await getOrderForCustomer(id, customer.id))) return NextResponse.json({ error: 'Заказ не найден.' }, { status: 404 });
  const rate = consumeRateLimit(r, 'contract-accept', 5, 60 * 60 * 1000);
  if (rate.limited) return NextResponse.json({ error: 'Слишком много попыток. Попробуй позже.' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  const parsedBody = await readBoundedJson(r, 512 * 1024);
  if (parsedBody.tooLarge) return NextResponse.json({ error: 'Файл подписи слишком большой.' }, { status: 413 });
  const b = parsedBody.data as any;
  const versionHash = typeof b?.versionHash === 'string' ? b.versionHash : '';
  const signatureData = typeof b?.signatureData === 'string' ? b.signatureData : '';
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(signatureData);
  if (!/^[a-f0-9]{64}$/i.test(versionHash) || !match || signatureData.length > 400_000) return NextResponse.json({ error: 'Нужна подпись на экране и актуальная редакция договора.' }, { status: 400 });
  const png = Buffer.from(match[1], 'base64');
  const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (png.length < 100 || png.length > 256 * 1024 || !png.subarray(0, 8).equals(pngMagic)) return NextResponse.json({ error: 'Не удалось проверить изображение подписи.' }, { status: 400 });
  const pointsToUse = Number.isInteger(b?.pointsToUse) ? b.pointsToUse : 0;
  if (pointsToUse < 0 || pointsToUse > 50) return NextResponse.json({ error: 'Можно списать не более 50 SP на этот заказ.' }, { status: 400 });
  const ok = await acceptContract(id, customer.id, versionHash, signatureData, pointsToUse);
  if (ok) await recordAuditEvent({ actorType: 'customer', actorId: customer.id, action: 'contract.signed', entityType: 'order', entityId: id });
  return ok ? NextResponse.json({ ok: true, acceptedAt: new Date().toISOString() }) : NextResponse.json({ error: 'Договор изменился. Обнови страницу и проверь условия.' }, { status: 409 });
}
