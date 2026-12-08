import {getStore} from '@netlify/blobs';
import {createHash,timingSafeEqual} from 'node:crypto';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const hash=s=>createHash('sha256').update(s).digest('hex');
const clean=s=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ');
const valid=s=>s.length>=3&&s.length<=150&&s.split(' ').length>=2&&/^[\p{L} .’'\-]+$/u.test(s);
const key=s=>'name/'+hash(s.toLocaleLowerCase('ru'));
const date=()=>new Date().toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'});
export default async function(req){try{
const store=getStore({name:'petition-demo',consistency:'strong'});
const read=async()=>{const {blobs}=await store.list({prefix:'name/'});const rows=(await Promise.all(blobs.map(async b=>{const x=await store.get(b.key,{type:'json'});return x?{...x,id:b.key}:null}))).filter(Boolean).sort((a,b)=>a.created.localeCompare(b.created));return {rows,closed:!!(await store.get('closed',{type:'json'}))};};
if(req.method==='GET')return reply(await read());if(req.method!=='POST')return reply({error:'Метод не поддерживается'},405);
if(req.headers.get('origin')!==new URL(req.url).origin)return reply({error:'Недопустимый источник'},403);
if(!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Неверный формат'},415);
const raw=await req.text();if(raw.length>60000)return reply({error:'Слишком большой запрос'},413);const b=JSON.parse(raw);
const add=async(n,source)=>{if(!valid(n))return false;const r=await store.setJSON(key(n),{name:n,date:date(),created:new Date().toISOString(),source},{onlyIfNew:true});return r.modified;};
if(b.action==='sign'){if(b.agree!==true)return reply({error:'Подтвердите согласие'},400);if(await store.get('closed',{type:'json'}))return reply({error:'Сбор завершён'},409);const n=clean(b.name);if(!valid(n))return reply({error:'Введите корректное ФИО'},400);if(!await add(n,'self'))return reply({error:'Такое ФИО уже внесено'},409);return reply({ok:true});}
const secret=process.env.ADMIN_PASSWORD;if(!secret||secret.length<16)return reply({error:'Пароль администратора не настроен'},503);if(!timingSafeEqual(Buffer.from(hash(String(b.password??''))),Buffer.from(hash(secret))))return reply({error:'Неверный пароль'},403);
if(b.action==='bulk'){if(b.agree!==true)return reply({error:'Подтвердите согласие'},400);let added=0,skipped=0;const lines=String(b.names??'').split(/\r?\n/).map(clean).filter(Boolean);if(lines.length>100)return reply({error:'Не более 100 записей за раз'},400);for(const n of lines){if(await add(n,'admin'))added++;else skipped++;}return reply({added,skipped});}
if(b.action==='delete'&&/^name\/[a-f0-9]{64}$/.test(b.id??'')){await store.delete(b.id);return reply({ok:true});}
if(b.action==='close'){await store.setJSON('closed',b.closed===true);return reply({ok:true});}
if(b.action==='login')return reply({ok:true});return reply({error:'Неизвестное действие'},400);
}catch(e){return reply({error:'Ошибка сервера. Попробуйте позже.'},500)}}