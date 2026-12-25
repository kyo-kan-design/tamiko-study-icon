export const DAYS=['月','火','水','木','金','土','日'];
export const SHEETS=['学習タスク','チェック履歴','週設定','日別達成','教材進度'];
export const WIDTH=[11,8,3,8,8];
export const HEADERS=[
 ['ID','曜日','習い事','時間帯','優先度','科目','学習内容','目標分','テスト週の表示','表示順','有効'],
 ['週開始日','曜日','科目','学習内容','優先度','タスクID','完了','更新日時'],
 ['週開始日','テスト週モード','更新日時'],
 ['週開始日','曜日','スター','必須完了','必須総数','残り時間(分)','達成率','更新日時'],
 ['ID','科目','教材名','冊子・単元','表示順','有効','完了','更新日時']
];
export const str=v=>String(v??'').trim();
export const bool=v=>typeof v==='boolean'?v:!['','false','0','no','いいえ','無効'].includes(str(v).toLowerCase());
const num=v=>Number(v)||0;
export const addDays=(key,n)=>new Date(Date.parse(key+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function weekKey(v){
 if(typeof v==='number'&&Number.isFinite(v))return new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10);
 const m=str(v).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
 return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';
}
export function clock(now=new Date()){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const idx=(new Date(today+'T00:00:00Z').getUTCDay()+6)%7;
 return {week:addDays(today,-idx),idx,today};
}
export const required=t=>['必須','テスト'].includes(t.effectivePriority);
export function statsFor(tasks){
 const s=Object.fromEntries(DAYS.map(day=>[day,{day,requiredTotal:0,requiredDone:0,remainingMinutes:0,percent:0,star:false}]));
 for(const t of tasks){if(!s[t.day]||!required(t))continue;const n=s[t.day];n.requiredTotal++;if(t.done)n.requiredDone++;else n.remainingMinutes+=t.minutes;}
 for(const n of Object.values(s)){n.percent=n.requiredTotal?Math.round(n.requiredDone/n.requiredTotal*100):0;n.star=n.requiredTotal>0&&n.requiredDone===n.requiredTotal;}
 return s;
}
export function appData(tables,c=clock(),changedDays=[]){
 const [task,log,settings,ach]=tables;
 const testMode=bool(settings.slice(1).find(r=>weekKey(r[0])===c.week)?.[1]);
 const done=new Map(log.slice(1).filter(r=>weekKey(r[0])===c.week).map(r=>[str(r[5]),bool(r[6])]));
 const tasks=task.slice(1).filter(r=>str(r[0])&&DAYS.includes(str(r[1]))&&bool(r[10])&&(str(r[4])!=='テスト週のみ'||testMode)).map(r=>{
  const priority=str(r[4]),replacement=str(r[8]),replaced=testMode&&!!replacement,id=str(r[0]);
  return {id,day:str(r[1]),activity:str(r[2]),timeBand:str(r[3]),priority,subject:str(r[5]),name:replaced?replacement:str(r[6]),originalName:str(r[6]),minutes:num(r[7]),testReplacement:replacement,order:num(r[9])||9999,effectivePriority:(testMode&&priority==='テスト週のみ')||replaced?'テスト':priority,done:!!done.get(id)};
 }).sort((a,b)=>a.order-b.order);
 const dayStats=statsFor(tasks),historical=new Map();
 for(const r of ach.slice(1)){const k=weekKey(r[0]),i=DAYS.indexOf(str(r[1]));if(k&&i>=0)historical.set(addDays(k,i),bool(r[2]));}
 let previousWeekStreak=0;while(previousWeekStreak<2000&&historical.get(addDays(c.week,-previousWeekStreak-1)))previousWeekStreak++;
 for(let i=0;i<c.idx;i++)if(!changedDays.includes(DAYS[i])&&historical.get(addDays(c.week,i)))dayStats[DAYS[i]].star=true;
 let i=c.idx;if(!dayStats[DAYS[i]].star)i--;let streak=0;
 for(;i>=0&&dayStats[DAYS[i]].star;i--)streak++;
 if(i<0)streak+=previousWeekStreak;
 const label=k=>Number(k.slice(5,7))+'/'+Number(k.slice(8,10));
 return {weekKey:c.week,weekLabel:label(c.week)+'(月)〜'+label(addDays(c.week,6))+'(日)',todayDay:DAYS[c.idx],testMode,tasks,dayStats,starCount:DAYS.filter(d=>dayStats[d].star).length,streak,previousWeekStreak,todayRemainingMinutes:dayStats[DAYS[c.idx]].remainingMinutes};
}
export function progressData(tables){
 const subjects={'算数':1,'国語':2,'理科':3,'社会':4};
 return {items:tables[4].slice(1).filter(r=>str(r[0])&&r[5]!==false&&!['false','0','no','いいえ','無効'].includes(str(r[5]).toLowerCase())).map(r=>({id:str(r[0]),subject:str(r[1])||'その他',textbook:str(r[2])||'教材',unit:str(r[3]),order:num(r[4])||9999,done:bool(r[6])})).sort((a,b)=>(subjects[a.subject]||99)-(subjects[b.subject]||99)||a.textbook.localeCompare(b.textbook,'ja')||a.order-b.order||a.id.localeCompare(b.id,'ja'))};
}
export class BadRequest extends Error{}
export function runAction(tables,action,arg,c=clock()){
 const changes=[];
 const timestamp=(Date.now()+9*3600000)/86400000+25569;
 const update=(sheet,index,start,values)=>{changes.push({sheet,index,start,values});if(index===-1)tables[sheet].push(values);else{const row=tables[sheet][index];values.forEach((v,i)=>row[start+i]=v);}};
 const upsert=(sheet,predicate,values)=>{
  const index=tables[sheet].findIndex((r,i)=>i>0&&predicate(r));
  update(sheet,index,0,values);
  // Repair any duplicate copies of the exact same key, so last-row reads agree.
  if(index>=0)for(let i=index+1;i<tables[sheet].length;i++)if(predicate(tables[sheet][i]))update(sheet,i,0,values);
 };
 const data=()=>appData(tables,c);
 if(action==='getProgressData')return {result:progressData(tables),changes};
 if(action==='getAppData')return {result:data(),changes};
 if(action==='setProgressDone'){
  if(typeof arg?.done!=='boolean'||typeof arg?.id!=='string'||!progressData(tables).items.some(t=>t.id===arg.id))throw new BadRequest('教材が見つかりません。更新してください。');
  const index=tables[4].findIndex((r,i)=>i>0&&str(r[0])===arg.id);
  update(4,index,6,[arg.done,timestamp]);return {result:{ok:true},changes};
 }
 if(!arg||arg.weekKey!==c.week)throw new BadRequest('週が変わりました。更新してから操作してください。');
 if(action==='setTestMode'){
  if(typeof arg.enabled!=='boolean')throw new BadRequest('設定が不正です。');
  upsert(2,r=>weekKey(r[0])===c.week,[c.week,arg.enabled,timestamp]);return {result:data(),changes};
 }
 const state=data();let tasks,done;
 if(action==='setTaskDone'){
  if(typeof arg.done!=='boolean'||typeof arg.id!=='string')throw new BadRequest('チェックが不正です。');
  tasks=state.tasks.filter(t=>t.id===arg.id);if(tasks.length!==1)throw new BadRequest('タスクIDが見つからないか重複しています。更新してください。');done=arg.done;
 }else if(action==='completeRequiredForDay'||action==='resetDay'){
  if(!DAYS.includes(arg.day))throw new BadRequest('曜日が不正です。');
  done=action==='completeRequiredForDay';tasks=state.tasks.filter(t=>t.day===arg.day&&(!done||required(t)));
 }else throw new BadRequest('操作が不正です。');
 for(const t of tasks)upsert(1,r=>weekKey(r[0])===c.week&&str(r[5])===t.id,[c.week,t.day,t.subject,t.name,t.effectivePriority,t.id,done?'完了':'',timestamp]);
 const days=[...new Set(tasks.map(t=>t.day).concat(arg.day&&DAYS.includes(arg.day)?[arg.day]:[]))];
 const after=appData(tables,c,days);
 for(const day of days){const s=after.dayStats[day];upsert(3,r=>weekKey(r[0])===c.week&&str(r[1])===day,[c.week,day,s.star?'⭐':'',s.requiredDone,s.requiredTotal,s.remainingMinutes,s.percent/100,timestamp]);}
 return {result:action==='setTaskDone'?{ok:true}:after,changes};
}
