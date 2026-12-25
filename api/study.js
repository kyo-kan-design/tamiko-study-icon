import {createHmac, timingSafeEqual, createHash, randomBytes} from 'node:crypto';
import {readTables,writeChanges} from '../lib/google.js';
import {runAction,BadRequest} from '../lib/study.js';
const cookie='tamiko_session';
const hash=s=>createHash('sha256').update(String(s)).digest();
const equal=(a,b)=>timingSafeEqual(hash(a),hash(b));
const sign=s=>createHmac('sha256',process.env.SESSION_SECRET).update(hash(process.env.APP_PASSWORD)).update(s).digest('base64url');
const configured=()=>['GOOGLE_SPREADSHEET_ID','GOOGLE_SERVICE_ACCOUNT_EMAIL','GOOGLE_PRIVATE_KEY'].every(x=>process.env[x])&&process.env.APP_PASSWORD?.length>=20&&process.env.SESSION_SECRET?.length>=32;
const authenticated=req=>{
 const val=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
 if(!val)return false;
 const [exp,nonce,sig]=val.split('.');return !!sig&&Number(exp)>Date.now()&&equal(sig,sign(exp+'.'+nonce));
};
let tail=Promise.resolve();
// Best-effort per-instance throttle. For distributed deployments, configure Vercel Firewall rate limiting.
const failedLogins=new Map();
function failureBucket(req){
 const key=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0];
 const now=Date.now();
 if(failedLogins.size>5000)failedLogins.clear();
 const prior=failedLogins.get(key);
 if(prior&&prior.until>now)return prior;
 const bucket={count:0,until:now+600000};failedLogins.set(key,bucket);return bucket;
}

const actions=new Set(['getAppData','getProgressData','setTaskDone','setProgressDone','setTestMode','completeRequiredForDay','resetDay']);
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Vary','Cookie');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST')return res.status(405).json({error:'POSTのみ利用できます。'});
 if(!configured())return res.status(503).json({error:'保護者のサーバー設定がまだ完了していません。'});
 const origin=req.headers.origin, host=req.headers.host;
 if(origin!=='https://'+host||!String(req.headers['content-type']||'').startsWith('application/json'))return res.status(403).json({error:'許可されていないアクセスです。'});
 try{
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!body||typeof body.action!=='string'||JSON.stringify(body).length>8192)return res.status(400).json({error:'操作が不正です。'});
  const {action,arg}=body;
  if(action==='login'){
   const bucket=failureBucket(req);
   if(bucket.count>=10)return res.status(429).json({error:'少し時間をおいてから試してください。'});
   if(typeof arg?.password!=='string'||!equal(arg.password,process.env.APP_PASSWORD)){bucket.count++;return res.status(401).json({error:'合言葉が違います。'});}
   bucket.count=0;
   const exp=Date.now()+30*86400000,nonce=randomBytes(16).toString('hex'),val=exp+'.'+nonce;
   res.setHeader('Set-Cookie',cookie+'='+val+'.'+sign(val)+'; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict');
   return res.json({ok:true});
  }
  if(action==='logout'){res.setHeader('Set-Cookie',cookie+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict');return res.json({ok:true});}
  if(!authenticated(req))return res.status(401).json({error:'合言葉を入力してください。'});
  if(!actions.has(action))return res.status(400).json({error:'操作が不正です。'});
  // In-instance serialization; clients also serialize. No cross-instance lock.
  const work=tail.then(async()=>{const {tables,ids}=await readTables();const {result,changes}=runAction(tables,action,arg);await writeChanges(ids,changes);return result;});
  tail=work.catch(()=>{});
  return res.json(await work);
 }catch(e){
  if(e instanceof BadRequest)return res.status(400).json({error:e.message});
  console.error('Study API failure:',e?.message?.startsWith('Sheets API')?e.message:'request failed');
  return res.status(502).json({error:'学習データに接続できませんでした。保護者に設定を確認してもらってください。'});
 }
}
