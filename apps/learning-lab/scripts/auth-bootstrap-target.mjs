// One-shot operator bootstrap. Runtime hosting indicators are not authorization.
const VERCEL_ORIGIN="https://learning-lab-taupe.vercel.app";
const NETLIFY_ORIGIN="https://abdf-learning-lab.netlify.app";
const NETLIFY_SITE="f869662e-a75d-4501-8946-579575d8d46e";
export function bootstrapTarget(env){
 const deny=()=>{throw Error("Recovery bootstrap precondition not met");};
 if(env.ABDF_EMAIL_RECOVERY_CONFIG_JSON||env.ABDF_AUTH_STATE_CONFIG_JSON||env.ABDF_RECOVERY_MAIL_ENABLED==="1")deny();
 const marker=env.ABDF_RECOVERY_BOOTSTRAP_ONESHOT,target=env.ABDF_AUTH_BOOTSTRAP_TARGET;
 if(marker==="20261205-abdf-auth-v2"&&env.VERCEL==="1"&&(!target||target==="vercel")&&!env.SITE_ID&&!env.ABDF_NETLIFY_SITE_ID)
  return {provider:"vercel",origin:VERCEL_ORIGIN,requireStored:false};
 if(marker==="20261209-abdf-auth-v2-netlify"&&target==="netlify"&&env.VERCEL!=="1"&&
  env.ABDF_NETLIFY_SITE_ID===NETLIFY_SITE&&env.ABDF_AUTH_PREPARE_ORIGIN===NETLIFY_ORIGIN&&
  (!env.SITE_ID||env.SITE_ID===NETLIFY_SITE))
  return {provider:"netlify",origin:NETLIFY_ORIGIN,requireStored:true};
 return deny();
}
