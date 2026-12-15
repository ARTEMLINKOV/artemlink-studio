import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';
import { addStreamUpload,completeStreamSubmissionUpload,consumeStreamUploadToken,streamUploadTokenIsValid } from '../../../../../../lib/store';
import { getCustomerSession,isSameOriginRequest } from '../../../../../../lib/auth';
import { readBoundedFormData } from '../../../../../../lib/request-body';
import { acquireUploadSlot,consumeRateLimit } from '../../../../../../lib/rate-limit';
export const runtime='nodejs';export const dynamic='force-dynamic';
function detect(b:Buffer){if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE')return 'audio/wav';if(b.length>=4&&b.toString('ascii',0,4)==='fLaC')return 'audio/flac';if(b.length>=12&&b.toString('ascii',0,4)==='FORM'&&['AIFF','AIFC'].includes(b.toString('ascii',8,12)))return 'audio/aiff';if((b.length>=3&&b.toString('ascii',0,3)==='ID3')||(b.length>=2&&b[0]===255&&(b[1]&224)===224))return 'audio/mpeg';return null;}
export async function POST(request:Request,context:{params:Promise<{id:string}>}){
 if(!(await isSameOriginRequest()))return NextResponse.json({error:'Недопустимый источник запроса.'},{status:403});
 const customer=await getCustomerSession();if(!customer)return NextResponse.json({error:'Войди в аккаунт.'},{status:401});
 const {id}=await context.params;if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:'Заявка не найдена.'},{status:404});
 const rate=consumeRateLimit(request,'stream-audio-upload',3,60*60*1000);if(rate.limited)return NextResponse.json({error:'Слишком много загрузок.'},{status:429});
 const release=acquireUploadSlot();if(!release)return NextResponse.json({error:'Сейчас обрабатывается другая загрузка.'},{status:503});
 try{
  const parsed=await readBoundedFormData(request,105*1024*1024);if(parsed.tooLarge||!parsed.formData)return NextResponse.json({error:'Максимальный размер файла — 100 МБ.'},{status:413});
  const form=parsed.formData;const token=String(form.get('uploadToken')||'');const files=form.getAll('files').filter((x):x is File=>x instanceof File&&x.size>0);
  if(files.length!==1||files[0].size>100*1024*1024)return NextResponse.json({error:'Нужен один аудиофайл до 100 МБ.'},{status:413});
  const file=files[0];const ext=path.extname(file.name).toLowerCase();const expected:Record<string,string>={'.wav':'audio/wav','.mp3':'audio/mpeg','.flac':'audio/flac','.aiff':'audio/aiff','.aif':'audio/aiff'};
  if(!expected[ext])return NextResponse.json({error:'Поддерживаются WAV, MP3, FLAC и AIFF.'},{status:415});
  const bytes=Buffer.from(await file.arrayBuffer());const mime=detect(bytes);if(mime!==expected[ext])return NextResponse.json({error:'Файл повреждён или расширение не соответствует содержимому.'},{status:415});
  if(!(await streamUploadTokenIsValid(id,token)))return NextResponse.json({error:'Ссылка загрузки недействительна или уже использована.'},{status:403});
  const root=await fs.realpath(await (async()=>{const p=path.join(process.env.ARTEMLINK_DATA_DIR||path.join(process.cwd(),'.artemlink-data'),'stream-uploads');await fs.mkdir(p,{recursive:true});return p;})());
  const dir=path.join(root,id);await fs.mkdir(dir,{recursive:true});const realDir=await fs.realpath(dir);const rel=path.relative(root,realDir);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))return NextResponse.json({error:'Недопустимая папка.'},{status:400});
  const stored=path.join(realDir,crypto.randomUUID()+ext);await fs.writeFile(stored,bytes,{flag:'wx',mode:0o600});
  try{await addStreamUpload({id:crypto.randomUUID(),submissionId:id,originalName:path.basename(file.name).slice(0,180),storedName:stored,mimeType:mime,size:bytes.length,createdAt:new Date().toISOString()});if(!(await consumeStreamUploadToken(id,token)))throw new Error('upload-token-race');await completeStreamSubmissionUpload(id);}
  catch(e){await fs.rm(stored,{force:true});throw e;}
  return NextResponse.json({ok:true},{status:201});
 }catch{return NextResponse.json({error:'Не удалось сохранить аудиофайл.'},{status:500});}finally{release();}
}
