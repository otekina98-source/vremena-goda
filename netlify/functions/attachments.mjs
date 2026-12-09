import {getStore} from '@netlify/blobs';
import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const hash=s=>createHash('sha256').update(s).digest();
const validId=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s);
export default async function(req){try{
const store=getStore({name:'petition-attachments',consistency:'strong'});
const url=new URL(req.url);
if(req.method==='GET'){
 const id=url.searchParams.get('id');
 if(id){if(!validId(id))return reply({error:'Некорректный ID'},400);const result=await store.getWithMetadata('image/'+id,{type:'arrayBuffer'});if(!result)return reply({error:'Не найдено'},404);return new Response(result.data,{headers:{'Content-Type':result.metadata?.mime==='image/png'?'image/png':result.metadata?.mime==='image/webp'?'image/webp':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
 const {blobs}=await store.list({prefix:'image/'});
 const list=(await Promise.all(blobs.map(async b=>{const m=await store.getMetadata(b.key);return m?{id:b.key.slice(6),caption:m.metadata?.caption||'',created:m.metadata?.created||''}:null}))).filter(Boolean).sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));return reply({list});
}
if(req.method!=='POST')return reply({error:'Метод не поддерживается'},405);
if(req.headers.get('origin')!==url.origin)return reply({error:'Недопустимый источник'},403);
if(!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Неверный формат'},415);
const raw=await req.text();if(raw.length>4500000)return reply({error:'Изображение слишком большое'},413);
const b=JSON.parse(raw),secret=process.env.ADMIN_PASSWORD;
if(!secret||secret.length<16||!timingSafeEqual(hash(String(b.password??'')),hash(secret)))return reply({error:'Нет доступа'},403);
if(b.action==='delete'){if(!validId(b.id))return reply({error:'Некорректный ID'},400);await store.delete('image/'+b.id);return reply({ok:true});}
if(b.action!=='upload')return reply({error:'Неизвестное действие'},400);
const {blobs}=await store.list({prefix:'image/'});if(blobs.length>=50)return reply({error:'Максимум 50 изображений'},400);
const encoded=String(b.image??'');if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return reply({error:'Неверное изображение'},400);
const buf=Buffer.from(encoded,'base64');if(buf.length>3000000||buf.length<12)return reply({error:'Максимум 3 МБ на изображение'},400);
const jpeg=buf[0]===255&&buf[1]===216&&buf[2]===255;
const png=buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
const webp=buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP';
if(!jpeg&&!png&&!webp)return reply({error:'Допустимы JPG, PNG и WebP'},400);
const id=randomUUID();await store.set('image/'+id,buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),{metadata:{mime:png?'image/png':webp?'image/webp':'image/jpeg',caption:String(b.caption??'').trim().slice(0,500),created:new Date().toISOString()}});return reply({ok:true,id});
}catch(e){return reply({error:'Ошибка работы с приложениями'},500)}}