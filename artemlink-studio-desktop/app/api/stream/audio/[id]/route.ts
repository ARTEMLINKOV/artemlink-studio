import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { getOrderById, getUpload } from '../../../../../lib/store';
import { consumeRateLimit } from '../../../../../lib/rate-limit';
export const runtime='nodejs';export const dynamic='force-dynamic';
function rangeFor(header:string|null,size:number){if(!header)return null;const m=/^bytes=(\d*)-(\d*)$/.exec(header.trim());if(!m)return false as const;let start:number,end:number;if(!m[1]){const suffix=Number(m[2]);if(!suffix)return false as const;start=Math.max(0,size-suffix);end=size-1;}else{start=Number(m[1]);end=m[2]?Number(m[2]):size-1;}if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return false as const;return {start,end:Math.min(end,size-1)};}
export async function GET(request:Request,context:{params:Promise<{id:string}>}){
 const rate=consumeRateLimit(request,'public-stream-audio',240,15*60*1000);if(rate.limited)return NextResponse.json({error:'Слишком много запросов к аудио. Попробуй позже.'},{status:429,headers:{'Retry-After':String(rate.retryAfterSeconds)}});
 const {id}=await context.params;if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:'Файл не найден.'},{status:404});
 const upload=await getUpload(id);if(!upload)return NextResponse.json({error:'Файл не найден.'},{status:404});
 const order=await getOrderById(upload.orderId);if(!order||order.service!=='Стрим-прослушка'||order.archivedAt)return NextResponse.json({error:'Файл не найден.'},{status:404});
 const dataDir=process.env.ARTEMLINK_DATA_DIR||path.join(process.cwd(),'.artemlink-data');
 const filePath=path.isAbsolute(upload.storedName)?path.resolve(upload.storedName):path.resolve(dataDir,'uploads',upload.storedName);
 try{const stat=await fs.stat(filePath);if(!stat.isFile())throw new Error('missing');const range=rangeFor(request.headers.get('range'),stat.size);
 if(range===false)return new NextResponse(null,{status:416,headers:{'Content-Range':`bytes */${stat.size}`,'Accept-Ranges':'bytes'}});
 const headers=new Headers({'Content-Type':upload.mimeType,'Accept-Ranges':'bytes','Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(upload.originalName)}`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 if(range){const length=range.end-range.start+1;headers.set('Content-Length',String(length));headers.set('Content-Range',`bytes ${range.start}-${range.end}/${stat.size}`);return new NextResponse(Readable.toWeb(createReadStream(filePath,range)) as ReadableStream,{status:206,headers});}
 headers.set('Content-Length',String(stat.size));return new NextResponse(Readable.toWeb(createReadStream(filePath)) as ReadableStream,{status:200,headers});
 }catch{return NextResponse.json({error:'Аудиофайл недоступен.'},{status:404});}
}