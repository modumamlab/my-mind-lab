import {getStore} from '@netlify/blobs';
import adminAuth from '../lib/admin-auth.cjs';
const {validSession}=adminAuth;
import crypto from 'node:crypto';
const reply=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, PUT, OPTIONS'},body:JSON.stringify(body)});
async function handleEvent(event){
  if(event.httpMethod==='OPTIONS')return reply(204,{});
  if(!validSession(event))return reply(401,{error:'관리자 로그인이 필요합니다.'});
  try{
    const store=getStore({name:'modumam-counseling-journals-v1',consistency:'strong'});
    if(event.httpMethod==='GET'){
      const result=await store.list({prefix:'cases/'});
      const cases=await Promise.all(result.blobs.map(async item=>(await store.get(item.key,{type:'json'}))));
      return reply(200,{ok:true,cases:cases.filter(Boolean)});
    }
    if(event.httpMethod!=='PUT')return reply(405,{error:'지원하지 않는 요청입니다.'});
    if(Buffer.byteLength(event.body||'')>2*1024*1024)return reply(413,{error:'회기 자료가 너무 큽니다.'});
    let body;try{body=JSON.parse(event.body||'{}');}catch(_){return reply(400,{error:'요청 형식을 확인해 주세요.'});}
    if(typeof body.caseId!=='string'||!body.caseId||body.caseId.length>250||!Array.isArray(body.records)||body.records.some(r=>!r||!r.id||typeof r.id!=='string'))return reply(400,{error:'상담기록 정보를 확인해 주세요.'});
    const key='cases/'+crypto.createHash('sha256').update(body.caseId).digest('hex');
    for(let attempt=0;attempt<5;attempt++){
      const existing=await store.getWithMetadata(key,{type:'json'});
      const current=existing?.data||{caseId:body.caseId,records:[]};
      const rows=new Map(current.records.map(r=>[String(r.id),r]));
      for(const record of body.records){
        const previous=rows.get(record.id);
        if(previous&&JSON.stringify({...previous,_syncRevision:0})===JSON.stringify({...record,_syncRevision:0}))continue;
        if(previous&&Number(record._syncRevision||0)!==Number(previous._syncRevision||0))return reply(409,{error:'다른 기기에서 수정된 기록이 있습니다. 동기화 후 내용을 비교해 주세요.',case:current});
        rows.set(record.id,{...record,_syncRevision:Number(previous?._syncRevision||0)+1});
      }
      if(existing){const archive='history/'+key.slice(6)+'/'+crypto.createHash('sha256').update(JSON.stringify(current)).digest('hex');await store.setJSON(archive,current,{onlyIfNew:true});}
      const next={caseId:body.caseId,records:[...rows.values()],updatedAt:new Date().toISOString()};
      const result=await store.setJSON(key,next,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
      if(result.modified)return reply(200,{ok:true,case:next});
    }
    return reply(409,{error:'다른 기기에서 저장 중입니다. 다시 동기화해 주세요.'});
  }catch(_){return reply(503,{error:'상담일지 서버에 연결하지 못했습니다. 기기에 저장된 기록은 유지됩니다.'});}
};

// Native Request/Response functions receive the complete Blobs environment,
// including the origin endpoint required for strong-consistency reads.
export default async function(request){
  const event={httpMethod:request.method,headers:Object.fromEntries(request.headers.entries()),body:['GET','HEAD','OPTIONS'].includes(request.method)?'':await request.text()};
  const result=await handleEvent(event);
  return new Response(result.statusCode===204?null:result.body,{status:result.statusCode,headers:result.headers});
}
