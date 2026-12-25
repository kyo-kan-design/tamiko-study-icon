import test from 'node:test';
import assert from 'node:assert/strict';
import {DAYS,clock,weekKey,runAction,appData,progressData,BadRequest,HEADERS} from '../lib/study.js';
const c=clock(new Date('2026-12-20T15:30:00Z')); // Monday in Japan
const get=()=>{
 const t=HEADERS.map(r=>[r.slice()]);
 t[0].push(['M01','月','SAPIX','朝','必須','算数','計算',10,'',1,true],['M02','月','SAPIX','夜','余裕','社会','白地図',20,'社会テスト直し',2,true],['M03','月','','夜','習慣','ピアノ','ピアノ',10,'',3,true],['M04','月','','夜','テスト週のみ','算数','テスト',20,'算数テスト直し',4,true],['M05','月','','朝','必須','算数','非表示',10,'',5,false]);
 for(let i=0;i<7;i++)t[3].push(['2026-12-14',DAYS[i],'⭐',1,1,0,1,0]);
 t[4].push(['P01','算数','ベーシック','割合',1,true,true,0],['P02','算数','ベーシック','速さ',2,true,false,0]);
 return t;
};
test('Japan Monday, serial and mixed dates',()=>{assert.equal(c.week,'2026-12-21');assert.equal(c.idx,0);assert.equal(weekKey('2026/12/21'),'2026-12-21');assert.equal(weekKey((Date.UTC(2026,11,21)-Date.UTC(1899,11,30))/86400000),'2026-12-21');});
test('original records read, no write / week crossing',()=>{
 const t=get(),snapshot=structuredClone(t);
 const {result,changes}=runAction(t,'getAppData',null,c);assert.equal(changes.length,0);assert.deepEqual(t,snapshot);assert.equal(result.tasks.length,3);assert.equal(result.streak,7);
 let a=runAction(t,'setTaskDone',{id:'M01',done:true,weekKey:c.week,daySummary:{star:false}},c);assert.equal(a.changes.length,2);assert.equal(t[1].at(-1)[6],'完了');assert.equal(t[3].at(-1)[2],'⭐');assert.equal(appData(t,c).streak,8);
 runAction(t,'setTaskDone',{id:'M01',done:false,weekKey:c.week},c);assert.equal(t[1].at(-1)[6],'');assert.equal(appData(t,c).streak,7);
});
test('test replacement and optional habit; bulk update/reset',()=>{
 const t=get();let a=runAction(t,'setTestMode',{enabled:true,weekKey:c.week},c).result;
 assert.equal(a.tasks.length,4);assert.equal(a.tasks.find(x=>x.id==='M02').name,'社会テスト直し');assert.equal(a.dayStats['月'].requiredTotal,3);
 a=runAction(t,'completeRequiredForDay',{day:'月',weekKey:c.week},c).result;
 assert.equal(a.dayStats['月'].star,true);assert.equal(a.tasks.find(x=>x.id==='M03').done,false);
 a=runAction(t,'resetDay',{day:'月',weekKey:c.week},c).result;assert.equal(a.tasks.some(x=>x.done),false);
});
test('progress edits only G:H; existing completion maintained',()=>{
 const t=get();assert.equal(progressData(t).items[0].done,true);const a=runAction(t,'setProgressDone',{id:'P02',done:true},c);assert.equal(a.changes[0].start,6);assert.equal(progressData(t).items[1].done,true);assert.equal(t[4][1][6],true);
});
test('expired week / invalid task / invalid progress rejected',()=>{
 const t=get();assert.throws(()=>runAction(t,'setTaskDone',{weekKey:'2026-12-14',id:'M01',done:true},c),BadRequest);assert.throws(()=>runAction(t,'setTaskDone',{weekKey:c.week,id:'NOT',done:true},c),BadRequest);assert.throws(()=>runAction(t,'setProgressDone',{id:'unknown',done:true},c),BadRequest);
});
test('saved past star retained after task list change, until reset',()=>{
 const t=get(),d=clock(new Date('2026-12-23T03:00:00Z'));t[3].push([d.week,'月','⭐',1,1,0,1,0]);assert.equal(appData(t,d).dayStats['月'].star,true);runAction(t,'resetDay',{weekKey:d.week,day:'月'},d);assert.equal(appData(t,d).dayStats['月'].star,false);
});
