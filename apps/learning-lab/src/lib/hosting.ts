import {isIP} from "node:net";
type HostingEnv=Readonly<Record<string,string|undefined>>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isNetlifyRuntime(env:HostingEnv=process.env){
 return Boolean(env.SITE_ID||env.ABDF_NETLIFY_SITE_ID||env.NETLIFY==="true");
}
export function isHostedRuntime(env:HostingEnv=process.env){
 return env.VERCEL==="1"||isNetlifyRuntime(env);
}
// Require a matching provider site identity and a verified ingress overwrite.
export function trustedIngressIp(headers:Headers,env:HostingEnv=process.env):string|null{
 let ip="";
 if(isNetlifyRuntime(env)){
  if(env.VERCEL==="1"||!env.SITE_ID||!uuid.test(env.SITE_ID)||env.SITE_ID!==env.ABDF_NETLIFY_SITE_ID||env.ABDF_NETLIFY_INGRESS_VERIFIED!=="1")return null;
  ip=headers.get("x-nf-client-connection-ip")||"";
 }else if(env.VERCEL==="1")ip=headers.get("x-vercel-forwarded-for")||"";
 return isIP(ip)?ip:null;
}
