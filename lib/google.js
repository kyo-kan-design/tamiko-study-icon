import {createSign} from 'node:crypto';
import {SHEETS, WIDTH} from './study.js';
let tokenCache;
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function token(){
 if(tokenCache&&tokenCache.exp>Date.now()+60000)return tokenCache.value;
 const now=Math.floor(Date.now()/1000);
 const claim=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
 const signature=createSign('RSA-SHA256').update(claim).sign(process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g,'\n'),'base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:claim+'.'+signature})});
 if(!r.ok)throw new Error('Google credential failure');
 const j=await r.json();tokenCache={value:j.access_token,exp:Date.now()+j.expires_in*1000};return tokenCache.value;
}
async function call(path,body){
 const r=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(process.env.GOOGLE_SPREADSHEET_ID)+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store'});
 if(!r.ok)throw new Error('Sheets API '+r.status);
 return r.json();
}
export async function readTables(){
 const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'});
 SHEETS.forEach((s,i)=>query.append('ranges',"'"+s+"'!A:"+String.fromCharCode(64+WIDTH[i])));
 const [data,meta]=await Promise.all([call('/values:batchGet?'+query),call('?fields=sheets(properties(sheetId,title) )'.replace(/ /g,''))]);
 const ids=SHEETS.map(s=>meta.sheets.find(x=>x.properties.title===s)?.properties.sheetId);
 const tables=data.valueRanges.map(v=>v.values||[]);
 if(ids.some(x=>x===undefined)||tables.length!==SHEETS.length||tables.some(t=>!t.length))throw new Error('Missing sheet or header');
 return {tables,ids};
}
const valueCell=v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:String(v??'')}});
export async function writeChanges(ids,changes){
 if(!changes.length)return;
 const requests=[];
 for(const c of changes){
  const cells=c.values.map(valueCell);
  const dateCols={1:7,2:2,3:7,4:7};
  const dateIndex=dateCols[c.sheet]-c.start;
  if(dateIndex>=0&&dateIndex<cells.length)cells[dateIndex].userEnteredFormat={numberFormat:{type:'DATE_TIME',pattern:'yyyy/mm/dd hh:mm:ss'}};
  if(c.sheet===3&&c.start===0)cells[6].userEnteredFormat={numberFormat:{type:'PERCENT',pattern:'0%'}};
  const row={values:cells},sheetId=ids[c.sheet];
  if(c.index===-1)requests.push({appendCells:{sheetId,rows:[row],fields:'userEnteredValue,userEnteredFormat.numberFormat'}});
  else {
   requests.push({updateCells:{start:{sheetId,rowIndex:c.index,columnIndex:c.start},rows:[row],fields:'userEnteredValue'}});
   for(let i=0;i<cells.length;i++)if(cells[i].userEnteredFormat)requests.push({repeatCell:{range:{sheetId,startRowIndex:c.index,endRowIndex:c.index+1,startColumnIndex:c.start+i,endColumnIndex:c.start+i+1},cell:{userEnteredFormat:cells[i].userEnteredFormat},fields:'userEnteredFormat.numberFormat'}});
  }
 }
 await call(':batchUpdate',{requests});
}
