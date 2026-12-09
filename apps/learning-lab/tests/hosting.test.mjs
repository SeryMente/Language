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
