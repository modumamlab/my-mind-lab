const {configuredPassword,equal,issueSession,validSession}=require('../lib/admin-auth.cjs');
const {getStore,connectLambda}=require('@netlify/blobs');
const crypto=require('node:crypto');
const response=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify(body)});
exports.handler=async event=>{
  if(event.httpMethod==='OPTIONS')return response(204,{});
  if(event.httpMethod==='GET')return response(validSession(event)?200:401,{ok:validSession(event)});
  if(event.httpMethod!=='POST')return response(405,{error:'지원하지 않는 요청입니다.'});
  if(!configuredPassword())return response(503,{error:'Netlify의 MML_RESERVATION_ADMIN_PASSWORD에 새 관리자 비밀번호를 12자 이상으로 설정해 주세요.'});
  let body;try{body=JSON.parse(event.body||'{}');}catch(_){return response(400,{error:'잘못된 요청입니다.'});}
  if(typeof body.password!=='string'||body.password.length>512)return response(400,{error:'비밀번호를 확인해 주세요.'});
  try{
    connectLambda?.(event);
    const store=getStore({name:'modumam-admin-login-limits',consistency:'strong'});
    const ip=event.headers?.['x-nf-client-connection-ip']||event.headers?.['client-ip']||'unknown';
    const key=crypto.createHash('sha256').update(ip).digest('hex');
    const bucket=await store.get(key,{type:'json'})||{count:0,until:0};
    if(bucket.until>Date.now()&&bucket.count>=10)return response(429,{error:'로그인 시도가 많습니다. 15분 뒤 다시 시도해 주세요.'});
    if(!equal(body.password,configuredPassword())){
      await store.setJSON(key,{count:bucket.until>Date.now()?bucket.count+1:1,until:bucket.until>Date.now()?bucket.until:Date.now()+15*60*1000});
      return response(401,{error:'비밀번호가 올바르지 않습니다.'});
    }
    await store.delete(key);
    return response(200,{ok:true,...issueSession()});
  }catch(_){return response(503,{error:'관리자 인증 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'});}
};
