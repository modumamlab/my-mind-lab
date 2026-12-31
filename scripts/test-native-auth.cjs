const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const crypto=require('node:crypto');
const {getStore,connectLambda}=require('@netlify/blobs');
(async()=>{
 const previous=process.env.NETLIFY_BLOBS_CONTEXT,oldFetch=globalThis.fetch,oldPassword=process.env.MML_RESERVATION_ADMIN_PASSWORD;
 const context=Buffer.from(JSON.stringify({siteID:'test-site',token:'synthetic-token',edgeURL:'https://edge.invalid',uncachedEdgeURL:'https://origin.invalid'})).toString('base64');
 const urls=[];globalThis.fetch=async(url,options)=>{urls.push(String(url));return new Response(options.method.toUpperCase()==='GET'?'':null,{status:options.method.toUpperCase()==='GET'?404:200});};
 try{
   process.env.NETLIFY_BLOBS_CONTEXT=context;
   connectLambda({blobs:Buffer.from(JSON.stringify({url:'https://edge.invalid',token:'synthetic-token'})).toString('base64'),headers:{'x-nf-site-id':'test-site','x-nf-deploy-id':'test-deploy'}});
   await assert.rejects(()=>getStore({name:'reproduction',consistency:'strong'}).get('test'),/uncachedEdgeURL/);
   process.env.NETLIFY_BLOBS_CONTEXT=context;process.env.MML_RESERVATION_ADMIN_PASSWORD=crypto.randomBytes(24).toString('hex');
   const {default:login}=await import(pathToFileURL(process.cwd()+'/netlify/functions/admin-session.js'));
   const result=await login(new Request('https://example.test/.netlify/functions/admin-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:process.env.MML_RESERVATION_ADMIN_PASSWORD})}));
   const body=await result.json();assert.equal(result.status,200);assert(body.token);assert(urls.some(url=>url.startsWith('https://origin.invalid')));
   console.log('PASS actual SDK reproduces legacy strong-read failure; native login returns 200 with origin endpoint preserved');
 }finally{globalThis.fetch=oldFetch;if(previous===undefined)delete process.env.NETLIFY_BLOBS_CONTEXT;else process.env.NETLIFY_BLOBS_CONTEXT=previous;if(oldPassword===undefined)delete process.env.MML_RESERVATION_ADMIN_PASSWORD;else process.env.MML_RESERVATION_ADMIN_PASSWORD=oldPassword;}
})().catch(error=>{console.error(error);process.exit(1)});
