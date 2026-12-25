import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/study.js';
process.env.GOOGLE_SPREADSHEET_ID='mock';
process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL='mock@example.com';
process.env.GOOGLE_PRIVATE_KEY='mock';
process.env.APP_PASSWORD='test-random-password-20';
process.env.SESSION_SECRET='test-secret-not-real-32-characters';
function invoke(body,headers={},method='POST'){
 const req={method,headers:{host:'example.test',origin:'https://example.test','content-type':'application/json',...headers},body};
 const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(v){this.code=v;return this;},json(v){this.body=v;return this;}};
 return handler(req,res).then(()=>res);
}
test('no auth / bad origin / invalid method',async()=>{
 assert.equal((await invoke({action:'getAppData'})).code,401);
 assert.equal((await invoke({action:'login',arg:{password:process.env.APP_PASSWORD}},{origin:'https://elsewhere.test'})).code,403);
 assert.equal((await invoke({}, {},'GET')).code,405);
});
test('login session is secure, signed, logout clears',async()=>{
 assert.equal((await invoke({action:'login',arg:{password:'wrong'}})).code,401);
 const res=await invoke({action:'login',arg:{password:process.env.APP_PASSWORD}});assert.equal(res.code,200);
 assert.match(res.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);
 const cookie=res.headers['Set-Cookie'].split(';')[0];
 assert.equal((await invoke({action:'unknown'},{cookie})).code,400);
 assert.equal((await invoke({action:'getAppData'},{cookie:cookie+'tampered'})).code,401);
 assert.match((await invoke({action:'logout'},{cookie})).headers['Set-Cookie'],/Max-Age=0/);
});
