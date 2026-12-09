import test from "node:test";
import assert from "node:assert/strict";
import {bootstrapTarget} from "../scripts/auth-bootstrap-target.mjs";
import {isHostedRuntime,isNetlifyRuntime,trustedIngressIp} from "../src/lib/hosting.ts";
const id="674eb367-4c53-4e49-8c39-9db206a8e775";
const nf={SITE_ID:id,ABDF_NETLIFY_SITE_ID:id,ABDF_NETLIFY_INGRESS_VERIFIED:"1"};
const h=(values={})=>new Headers(values);
test("Vercel keeps only its managed single address",()=>{
 assert.equal(trustedIngressIp(h({"x-vercel-forwarded-for":"192.0.2.1","x-forwarded-for":"198.51.100.2"}),{VERCEL:"1"}),"192.0.2.1");
 assert.equal(trustedIngressIp(h({"x-forwarded-for":"192.0.2.1"}),{VERCEL:"1"}),null);
 assert.equal(trustedIngressIp(h({"x-nf-client-connection-ip":"192.0.2.1"}),{VERCEL:"1"}),null);
});
test("Netlify requires matching site and explicit verified ingress",()=>{
 const headers=h({"x-nf-client-connection-ip":"2001:db8::1","x-vercel-forwarded-for":"192.0.2.1","x-forwarded-for":"198.51.100.2"});
 assert.equal(trustedIngressIp(headers,nf),"2001:db8::1");
 for(const env of [{},{NETLIFY:"true"},{SITE_ID:id},{...nf,ABDF_NETLIFY_INGRESS_VERIFIED:"0"},{...nf,ABDF_NETLIFY_SITE_ID:"wrong"},{...nf,SITE_ID:undefined},{...nf,VERCEL:"1"}]){
  assert.equal(trustedIngressIp(headers,env),null);
 }
});
test("Netlify rejects missing, ambiguous and foreign headers",()=>{
 for(const headers of [{},{"x-real-ip":"192.0.2.1"},{"x-vercel-forwarded-for":"192.0.2.1"},{"x-nf-client-connection-ip":"192.0.2.1, 198.51.100.2"},{"x-nf-client-connection-ip":"192.0.2.1:1234"},{"x-nf-client-connection-ip":"unknown"}]){
  assert.equal(trustedIngressIp(h(headers),nf),null);
 }
});
test("partial hosting configuration prohibits local credential fallback",()=>{
 assert.equal(isNetlifyRuntime({ABDF_NETLIFY_SITE_ID:id}),true);
 assert.equal(isHostedRuntime({SITE_ID:id}),true);
 assert.equal(isHostedRuntime({NETLIFY:"true"}),true);
 assert.equal(isHostedRuntime({VERCEL:"1"}),true);
 assert.equal(isHostedRuntime({VERCEL:"0"}),false);
});

test("operator bootstrap preserves legacy target and binds migration to exact Netlify site and origin",()=>{
 const vercel={VERCEL:"1",ABDF_RECOVERY_BOOTSTRAP_ONESHOT:"20261205-abdf-auth-v2"};
 assert.deepEqual(bootstrapTarget(vercel),{provider:"vercel",origin:"https://learning-lab-taupe.vercel.app",requireStored:false});
 const netlify={ABDF_AUTH_BOOTSTRAP_TARGET:"netlify",ABDF_RECOVERY_BOOTSTRAP_ONESHOT:"20261209-abdf-auth-v2-netlify",ABDF_NETLIFY_SITE_ID:"f869662e-a75d-4501-8946-579575d8d46e",ABDF_AUTH_PREPARE_ORIGIN:"https://abdf-learning-lab.netlify.app"};
 assert.deepEqual(bootstrapTarget(netlify),{provider:"netlify",origin:"https://abdf-learning-lab.netlify.app",requireStored:true});
 assert.equal(bootstrapTarget({...netlify,SITE_ID:netlify.ABDF_NETLIFY_SITE_ID}).provider,"netlify");
});
test("operator bootstrap denies ambiguous provider, wrong site or origin, and activated configuration",()=>{
 const n={ABDF_AUTH_BOOTSTRAP_TARGET:"netlify",ABDF_RECOVERY_BOOTSTRAP_ONESHOT:"20261209-abdf-auth-v2-netlify",ABDF_NETLIFY_SITE_ID:"f869662e-a75d-4501-8946-579575d8d46e",ABDF_AUTH_PREPARE_ORIGIN:"https://abdf-learning-lab.netlify.app"};
 for(const env of [{},{...n,VERCEL:"1"},{...n,SITE_ID:"wrong"},{...n,ABDF_NETLIFY_SITE_ID:"wrong"},{...n,ABDF_AUTH_PREPARE_ORIGIN:"https://wrong.netlify.app"},{...n,ABDF_AUTH_BOOTSTRAP_TARGET:undefined},{...n,ABDF_RECOVERY_BOOTSTRAP_ONESHOT:"20261205-abdf-auth-v2"},{...n,ABDF_RECOVERY_MAIL_ENABLED:"1"},{...n,ABDF_AUTH_STATE_CONFIG_JSON:"already-present"},{...n,ABDF_EMAIL_RECOVERY_CONFIG_JSON:"already-present"}])
  assert.throws(()=>bootstrapTarget(env),/precondition/);
});

test("Netlify media reconstructs a 24.4 MB original without exceeding its response budget",async()=>{
 const {privateMediaResponse,NETLIFY_MEDIA_CHUNK}=await import("../src/lib/media-transport.ts");
 const {createHash}=await import("node:crypto");
 const original=Buffer.alloc(24390476);
 for(let i=0;i<original.length;i++)original[i]=i%251;
 const asset={sizeBytes:original.length,mimeType:"audio/mpeg"};
 let calls=0;
 const fetchMedia=async h=>{
  calls++;
  assert.equal(h["Accept-Encoding"],"identity");
  const m=/^bytes=(\d+)-(\d+)$/.exec(h.Range);
  assert.ok(m);
  const a=Number(m[1]),b=Number(m[2]);
  assert.ok(b-a+1<=NETLIFY_MEDIA_CHUNK);
  return new Response(original.subarray(a,b+1),{status:206,headers:{"Content-Range":"bytes "+a+"-"+b+"/"+original.length,"Content-Length":String(b-a+1)}});
 };
 assert.equal((await privateMediaResponse(asset,null,fetchMedia,true)).status,413);
 assert.equal(calls,0);
 const digest=createHash("sha256");
 let offset=0;
 while(offset<original.length){
  const r=await privateMediaResponse(asset,"bytes="+offset+"-",fetchMedia,true);
  assert.equal(r.status,206);
  assert.equal(r.headers.get("cache-control"),"private, no-store");
  const b=Buffer.from(await r.arrayBuffer());
  assert.equal(r.headers.get("content-range"),"bytes "+offset+"-"+(offset+b.length-1)+"/"+original.length);
  digest.update(b);offset+=b.length;
 }
 assert.equal(calls,6);
 assert.equal(digest.digest("hex"),createHash("sha256").update(original).digest("hex"));
 const tail=await privateMediaResponse(asset,"bytes=-32",fetchMedia,true);
 assert.deepEqual(Buffer.from(await tail.arrayBuffer()),original.subarray(-32));
 for(const invalid of ["","bytes=4-2","bytes=24390476-","bytes=0-1,4-5","bytes=-0","bytes=90071992547409999-"]){
  const prior=calls,r=await privateMediaResponse(asset,invalid,fetchMedia,true);
  assert.equal(r.status,416);assert.equal(r.headers.get("content-range"),"bytes */"+original.length);assert.equal(calls,prior);
 }
});
test("Netlify rejects inconsistent upstream status, range, or byte count",async()=>{
 const {privateMediaResponse}=await import("../src/lib/media-transport.ts");
 const asset={sizeBytes:32,mimeType:"audio/wav"};
 const body=Buffer.alloc(16,5);
 const correct={"Content-Range":"bytes 0-15/32","Content-Length":"16"};
 const good=await privateMediaResponse(asset,"bytes=0-15",async()=>new Response(body,{status:206,headers:correct}),true);
 assert.equal(good.status,206);assert.deepEqual(Buffer.from(await good.arrayBuffer()),body);
 for(const f of [
  ()=>new Response(body,{status:200}),
  ()=>new Response(body,{status:206,headers:{...correct,"Content-Range":"bytes 1-16/32"}}),
  ()=>new Response(body.subarray(1),{status:206,headers:correct}),
  ()=>new Response(Buffer.alloc(17),{status:206,headers:correct}),
  ()=>new Response(body,{status:206,headers:{...correct,"Content-Length":"17"}}),
 ]){
  const r=await privateMediaResponse(asset,"bytes=0-15",async()=>f(),true);
  assert.equal(r.status,502);assert.equal((await r.arrayBuffer()).byteLength,0);
 }
 const whole=await privateMediaResponse(asset,null,async()=>new Response(Buffer.alloc(32),{headers:{"Content-Length":"32"}}),true);
 assert.equal(whole.status,200);assert.equal((await whole.arrayBuffer()).byteLength,32);
});
