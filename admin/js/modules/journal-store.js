(function(global){
  'use strict';
  const PREFIX='modumam_case_sessions_',memory=new Map(),pending=new Map(),conflicts=new Map(),drafts=new Map();
  const status={message:'상담일지를 불러오는 중입니다.',error:false,pending:0};
  let db=null,storageChain=Promise.resolve(),syncPromise=null,localFailed=false;
  const clone=v=>JSON.parse(JSON.stringify(v));
  const id=()=>global.crypto?.randomUUID?.()||'journal-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  const normalize=rows=>(Array.isArray(rows)?rows:[]).filter(r=>r&&typeof r==='object').map(r=>({...r,id:String(r.id||id())}));
  function notify(message,error=false){status.message=message;status.error=error;status.pending=[...pending.values()].reduce((n,rows)=>n+rows.length,0);global.dispatchEvent(new CustomEvent('mml-journal-status'));}
  try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(PREFIX)){try{const rows=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(rows))throw new Error('invalid journal');memory.set(key.slice(PREFIX.length),normalize(rows));}catch(_){notify('일부 기존 기록을 읽지 못했습니다. 원본은 보존됩니다.',true);}}}}catch(_){localFailed=true;}
  try{const saved=JSON.parse(localStorage.getItem('modumam_journal_sync_state_v1')||'null');if(saved){Object.entries(saved.pending||{}).forEach(([key,rows])=>pending.set(key,normalize(rows)));Object.entries(saved.conflicts||{}).forEach(([key,value])=>conflicts.set(key,value));Object.entries(saved.drafts||{}).forEach(([key,value])=>drafts.set(key,value));}}catch(_){}
  const ready=new Promise(resolve=>{
    if(!global.indexedDB){resolve();return;}
    const request=indexedDB.open('modumam-journal-durable-v1',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('state');
    request.onerror=()=>resolve();
    request.onsuccess=()=>{db=request.result;const tx=db.transaction('state','readonly'),get=tx.objectStore('state').get('journals');get.onsuccess=()=>{
      const saved=get.result;
      if(saved){for(const [caseId,rows] of Object.entries(saved.cases||{})){const merged=new Map(normalize(memory.get(caseId)).map(r=>[r.id,r]));normalize(rows).forEach(r=>{if(!(pending.get(caseId)||[]).some(p=>p.id===r.id))merged.set(r.id,r);});memory.set(caseId,[...merged.values()]);}for(const [key,rows] of Object.entries(saved.pending||{})){const merged=new Map(normalize(rows).map(r=>[r.id,r]));(pending.get(key)||[]).forEach(r=>merged.set(r.id,r));pending.set(key,[...merged.values()]);}for(const [key,value] of Object.entries(saved.drafts||{}))if(!drafts.has(key))drafts.set(key,value);for(const [key,value] of Object.entries(saved.conflicts||{}))conflicts.set(key,value);}
    };tx.oncomplete=()=>resolve();tx.onerror=()=>resolve();};
  });
  function persist(){
    const task=async()=>{await ready;const snapshot={cases:Object.fromEntries(memory),pending:Object.fromEntries(pending),conflicts:Object.fromEntries(conflicts),drafts:Object.fromEntries(drafts)};
      if(db)await new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(snapshot,'journals');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('기기 저장 실패'));tx.onabort=()=>reject(tx.error||new Error('기기 저장 중단'));});
      let localOK=true;try{memory.forEach((rows,key)=>localStorage.setItem(PREFIX+key,JSON.stringify(rows)));localStorage.setItem('modumam_journal_sync_state_v1',JSON.stringify({pending:snapshot.pending,conflicts:snapshot.conflicts,drafts:snapshot.drafts}));}catch(_){localOK=false;}
      if(!db&&(localFailed||!localOK))throw new Error('기기에 저장하지 못했습니다. 저장 공간과 Safari 저장소 설정을 확인해 주세요.');
      localFailed=!localOK;return true;
    };
    storageChain=storageChain.catch(()=>{}).then(task);return storageChain;
  }
  function read(caseId,fallback=[]){return clone((memory.get(String(caseId))||fallback).filter(r=>!r._deleted));}
  function write(caseId,input){
    caseId=String(caseId);const previous=memory.get(caseId)||[],rows=normalize(input),prev=new Map(previous.map(r=>[r.id,r])),dirty=new Map((pending.get(caseId)||[]).map(r=>[r.id,r]));
    rows.forEach(row=>{const old=prev.get(row.id);if(old&&row._syncRevision===undefined)row._syncRevision=old._syncRevision;if(JSON.stringify(row)!==JSON.stringify(old))dirty.set(row.id,row);});
    const present=new Set(rows.map(r=>r.id));previous.forEach(row=>{if(!present.has(row.id)){const tombstone={...row,_deleted:true,updatedAt:new Date().toISOString()};rows.push(tombstone);if(!row._deleted)dirty.set(row.id,tombstone);}});
    memory.set(caseId,rows);pending.set(caseId,[...dirty.values()]);persist().then(()=>sync()).catch(error=>notify(error.message,true));notify('기기에 저장 중입니다.');return true;
  }
  async function api(method,body){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const response=await fetch(global.MMLAdminAuth.endpoint('journal-api'),{method,headers:{'Content-Type':'application/json',...global.MMLAdminAuth.headers()},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:controller.signal});const data=await response.json();if(!response.ok){const error=new Error(data.error||'상담일지 동기화 실패');error.status=response.status;error.remote=data.case;throw error;}return data;}finally{clearTimeout(timer);}}
  function mergeRemote(remote){const dirty=new Map((pending.get(remote.caseId)||[]).map(r=>[r.id,r]));const rows=new Map((memory.get(remote.caseId)||[]).map(r=>[r.id,r]));normalize(remote.records).forEach(r=>{if(!dirty.has(r.id))rows.set(r.id,r);});memory.set(remote.caseId,[...rows.values()]);}
  async function runSync(){
    await ready;await storageChain;
    if(!global.MMLAdminAuth?.hasSession()){notify('기기 기록 보존 중 · 로그인 후 서버 동기화',true);return {ok:false};}
    try{
      // Read first: device-only historical records are imported only if absent on server.
      const remote=await api('GET');const remoteCases=new Map((remote.cases||[]).map(c=>[c.caseId,c]));
      for(const [caseId,rows] of memory){const known=new Map((remoteCases.get(caseId)?.records||[]).map(r=>[String(r.id),r]));const dirty=new Map((pending.get(caseId)||[]).map(r=>[r.id,r]));rows.forEach(row=>{if(!row._deleted&&!dirty.has(row.id)&&(!known.has(row.id)||(!row._syncRevision&&JSON.stringify({...row,_syncRevision:0})!==JSON.stringify({...known.get(row.id),_syncRevision:0}))))dirty.set(row.id,row);});pending.set(caseId,[...dirty.values()]);}
      (remote.cases||[]).forEach(mergeRemote);
      await persist();
      for(const [caseId,dirty] of [...pending]){
        if(!dirty.length||conflicts.has(caseId))continue;
        const batch=clone(dirty);
        try{
          const result=await api('PUT',{caseId,records:batch});
          const current=new Map((pending.get(caseId)||[]).map(r=>[r.id,r]));
          for(const row of batch){const saved=result.case.records.find(r=>String(r.id)===row.id);if(JSON.stringify(current.get(row.id))===JSON.stringify(row))current.delete(row.id);else if(saved&&current.has(row.id))current.get(row.id)._syncRevision=saved._syncRevision;}
          pending.set(caseId,[...current.values()]);mergeRemote(result.case);await persist();
        }catch(error){if(error.status===409&&error.remote){conflicts.set(caseId,error.remote);await persist();}throw error;}
      }
      if(conflicts.size)throw new Error('다른 기기에서 수정한 기록과 충돌했습니다. 두 기록을 보존한 뒤 동기화해 주세요.');
      notify([...pending.values()].some(rows=>rows.length)?'추가 변경사항 동기화 대기':'서버 동기화 완료 · 다른 기기에서도 조회할 수 있습니다.');return {ok:true};
    }catch(error){notify(error.name==='AbortError'?'서버 응답 지연 · 기기 기록을 보존했습니다. 다시 동기화해 주세요.':error.message+' · 기기 기록은 보존됩니다.',true);return {ok:false,error:error.message};}
  }
  function sync(){if(!syncPromise)syncPromise=runSync().finally(()=>{syncPromise=null;});return syncPromise;}
  async function flush(){await ready;await persist();for(let attempt=0;attempt<3;attempt++){const result=await sync();if(!result.ok)return result;if(![...pending.values()].some(rows=>rows.length))return result;}return {ok:false,error:'추가 변경사항 동기화 대기'};}
  function resolveConflicts(){for(const [caseId,remote] of conflicts){const local=pending.get(caseId)||[];const remoteRows=new Map(remote.records.map(r=>[String(r.id),r]));const copies=[];for(const row of local){const server=remoteRows.get(row.id);if(!server)copies.push(row);else if(!row._deleted)copies.push({...row,id:id(),_syncRevision:0,conflictSourceId:row.id,reviewStatus:'기기 간 충돌 보존본'});}memory.set(caseId,[...remote.records,...copies]);pending.set(caseId,copies);}conflicts.clear();return persist().then(sync);}
  global.MMLJournalStore={ready,read,write,sync,flush,status,resolveConflicts,hasConflicts:()=>conflicts.size>0,caseIds:()=>[...memory.keys()],
    findCaseForReservation:reservationId=>[...memory].find(([,rows])=>rows.some(r=>String(r.reservationId||'')===String(reservationId)))?.[0],
    draft:caseId=>drafts.has(String(caseId))?clone(drafts.get(String(caseId))):undefined,
    setDraft:(caseId,value)=>{drafts.set(String(caseId),clone(value));persist().catch(error=>notify(error.message,true));},
    clearDraft:caseId=>{drafts.delete(String(caseId));persist().catch(error=>notify(error.message,true));}
  };
  global.addEventListener('online',()=>sync());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&global.MMLAdminAuth?.hasSession())sync();});
  ready.then(()=>notify('기존 상담일지를 보존했습니다. 로그인 후 동기화합니다.'));
})(window);
