const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {IDBFactory}=require('fake-indexeddb');
const ROOT=require('node:path').resolve(__dirname,'..')+'/';
const modules=new Map();
function fakeStore(){const map=new Map();let revision=0;return {map,async get(key){return map.has(key)?structuredClone(map.get(key).data):null;},async getWithMetadata(key){return map.has(key)?structuredClone(map.get(key)):null;},async setJSON(key,data,options={}){const prev=map.get(key);if(options.onlyIfNew&&prev||options.onlyIfMatch&&prev?.etag!==options.onlyIfMatch)return {modified:false};map.set(key,{data:structuredClone(data),etag:String(++revision)});return {modified:true,etag:String(revision)};},async delete(key){map.delete(key);},async list({prefix=''}){return {blobs:[...map.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key})),directories:[]};}};}
const stores=new Map(),blobs={connectLambda(){},getStore(options){const name=typeof options==='string'?options:options.name;if(!stores.has(name))stores.set(name,fakeStore());return stores.get(name);}};
process.env.MML_RESERVATION_ADMIN_PASSWORD=crypto.randomBytes(24).toString('hex');
const auth=require(ROOT+'netlify/lib/admin-auth.cjs');
function loadServer(file){
  const module={exports:{}};
  let source=fs.readFileSync(ROOT+'netlify/functions/'+file,'utf8');
  source=source.replace("import {getStore} from '@netlify/blobs';","const {getStore}=require('@netlify/blobs');").replace("import adminAuth from '../lib/admin-auth.cjs';","const adminAuth=require('../lib/admin-auth.cjs');").replace("import crypto from 'node:crypto';","const crypto=require('node:crypto');").replace('export default async function(request)','module.exports.default=async function(request)');
  vm.runInNewContext(source,{module,exports:module.exports,require:name=>name==='@netlify/blobs'?blobs:name==='../lib/admin-auth.cjs'?auth:require(name),process,Buffer,console,setTimeout,clearTimeout,AbortController,Request,Response},{filename:file});
  if(module.exports.default)return async event=>{const request=new Request('https://example.test/.netlify/functions/'+file,{method:event.httpMethod,headers:event.headers||{},body:['GET','HEAD','OPTIONS'].includes(event.httpMethod)?undefined:event.body});const result=await module.exports.default(request);return {statusCode:result.status,headers:Object.fromEntries(result.headers),body:await result.text()};};
  return module.exports.handler;
}

const journalAPI=loadServer('journal-api.js'),loginAPI=loadServer('admin-session.js');
function storage(initial={},quota=false){const map=new Map(Object.entries(initial));return {get length(){return map.size;},key:index=>[...map.keys()][index],getItem:key=>map.get(key)||null,setItem(key,value){if(quota)throw Object.assign(Error('quota'),{name:'QuotaExceededError'});map.set(key,String(value));},removeItem:key=>map.delete(key)};}
function device({local=storage(),idb=new IDBFactory(),session=auth.issueSession()}={}){
  let online=true;const listeners={};
  const context={console,structuredClone,JSON,Map,Set,Date,Math,Promise,setTimeout,clearTimeout,AbortController,indexedDB:idb,localStorage:local,crypto,CustomEvent:class {constructor(type){this.type=type;}},document:{visibilityState:'visible',addEventListener(){}},addEventListener(name,fn){listeners[name]=fn;},dispatchEvent(){},MMLAdminAuth:{hasSession:()=>true,endpoint:name=>name,headers:()=>({Authorization:'Bearer '+session.token})},fetch:async(url,options)=>{if(!online)throw Error('offline');const result=await journalAPI({httpMethod:options.method,headers:{authorization:options.headers.Authorization},body:options.body});return {ok:result.statusCode<400,status:result.statusCode,json:async()=>JSON.parse(result.body)};}};
  context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(ROOT+'admin/js/modules/journal-store.js','utf8'),context);return {store:context.MMLJournalStore,idb,local,setOnline:value=>online=value};
}
async function run(){
  const session=auth.issueSession();assert(auth.validSession({headers:{authorization:'Bearer '+session.token}}));assert(!auth.validSession({headers:{authorization:'Bearer '+session.token+'x'}}));assert(!auth.validSession({headers:{}}));
  const realNow=Date.now;Date.now=()=>realNow()+9*3600*1000;assert(!auth.validSession({headers:{authorization:'Bearer '+session.token}}));Date.now=realNow;
  assert.equal((await journalAPI({httpMethod:'GET',headers:{}})).statusCode,401);
  assert.equal((await loginAPI({httpMethod:'POST',headers:{'client-ip':'test'},body:JSON.stringify({password:'wrong'})})).statusCode,401);
  const login=await loginAPI({httpMethod:'POST',headers:{'client-ip':'test'},body:JSON.stringify({password:process.env.MML_RESERVATION_ADMIN_PASSWORD})});assert.equal(login.statusCode,200);assert(JSON.parse(login.body).token);assert(!login.body.includes(process.env.MML_RESERVATION_ADMIN_PASSWORD));
  const pc=device({local:storage({'modumam_case_sessions_CASE-old':JSON.stringify([{id:100,reservationId:'r1',content:'legacy record',sessionNumber:1}])})});await pc.store.ready;assert.equal((await pc.store.sync()).ok,true);
  const ipad=device();await ipad.store.ready;assert.equal((await ipad.store.sync()).ok,true);assert.equal(ipad.store.read('CASE-old').length,1);assert.equal(ipad.store.findCaseForReservation('r1'),'CASE-old');
  ipad.store.write('CASE-old',[{id:'new-ipad',reservationId:'r1',content:'ipad new',sessionNumber:2},...ipad.store.read('CASE-old')]);assert.equal((await ipad.store.flush()).ok,true);await pc.store.sync();assert.equal(pc.store.read('CASE-old').length,2);
  pc.setOnline(false);pc.store.write('CASE-old',[{id:'offline',reservationId:'r1',content:'offline preserved'},...pc.store.read('CASE-old')]);assert.equal((await pc.store.flush()).ok,false);assert(pc.store.read('CASE-old').some(r=>r.id==='offline'));
  const reloaded=device({local:pc.local,idb:pc.idb});await reloaded.store.ready;assert(reloaded.store.read('CASE-old').some(r=>r.id==='offline'));assert.equal((await reloaded.store.flush()).ok,true);await ipad.store.sync();assert.equal(ipad.store.read('CASE-old').length,3);
  // Both devices edit the same revision; neither version may be silently lost.
  await reloaded.store.sync();const localRows=reloaded.store.read('CASE-old'),tabletRows=ipad.store.read('CASE-old');
  reloaded.store.write('CASE-old',localRows.map(r=>r.id==='new-ipad'?{...r,content:'computer edit'}:r));await reloaded.store.flush();
  ipad.store.write('CASE-old',tabletRows.map(r=>r.id==='new-ipad'?{...r,content:'tablet edit'}:r));assert.equal((await ipad.store.flush()).ok,false);assert(ipad.store.hasConflicts());await ipad.store.resolveConflicts();
  const reviewer=device();await reviewer.store.ready;await reviewer.store.sync();const final=reviewer.store.read('CASE-old');assert(final.some(r=>r.content==='computer edit'));assert(final.some(r=>r.content==='tablet edit'));assert(final.some(r=>r.content==='legacy record'));
  // Safari localStorage pressure: IDB is durable across reloads even when setItem fails.
  const limited=device({local:storage({},true)});await limited.store.ready;limited.store.write('CASE-quota',[{id:'q1',content:'quota protected'}]);assert.equal((await limited.store.flush()).ok,true);const limitedReload=device({local:storage({},true),idb:limited.idb});await limitedReload.store.ready;assert.equal(limitedReload.store.read('CASE-quota')[0].content,'quota protected');
  limited.store.setDraft('CASE-quota',{stageNotes:{0:{title:'check',text:'stage note preserved'}}});await limited.store.flush();const draftReload=device({local:storage({},true),idb:limited.idb});await draftReload.store.ready;assert.equal(draftReload.store.draft('CASE-quota').stageNotes[0].text,'stage note preserved');
  const blocked=device({local:storage({},true),idb:null});await blocked.store.ready;blocked.store.write('CASE-blocked',[{id:'b1',content:'keep in form'}]);await assert.rejects(()=>blocked.store.flush(),/기기에 저장하지 못했습니다/);
  // A stale device must not resurrect a record deleted on another device.
  await reviewer.store.sync();const target=reviewer.store.read('CASE-quota');reviewer.store.write('CASE-quota',[]);await reviewer.store.flush();await limitedReload.store.sync();assert.equal(limitedReload.store.read('CASE-quota').length,0);
  const noIDB=device({idb:null});await noIDB.store.ready;await noIDB.store.sync();noIDB.setOnline(false);noIDB.store.write('CASE-old',noIDB.store.read('CASE-old').map(r=>r.id==='offline'?{...r,content:'offline localStorage edit'}:r));assert.equal((await noIDB.store.flush()).ok,false);const noIDBReload=device({idb:null,local:noIDB.local});await noIDBReload.store.ready;await noIDBReload.store.flush();assert(noIDBReload.store.read('CASE-old').some(r=>r.content==='offline localStorage edit'));
  const serialized=process.env.MML_RESERVATION_ADMIN_PASSWORD;delete process.env.MML_RESERVATION_ADMIN_PASSWORD;assert.equal(auth.adminAuthorized({headers:{'x-mml-admin-password':''}}),false);assert.equal((await loginAPI({httpMethod:'POST',headers:{},body:'{}'})).statusCode,503);process.env.MML_RESERVATION_ADMIN_PASSWORD=serialized;
  assert(stores.get('modumam-counseling-journals-v1').map.size>0);
  console.log('PASS server-only login, expiry/tamper/auth checks; legacy migration; PC/iPad exchange; offline reload/retry; conflict copies; quota fallback; blocked storage; deletion tombstones');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
