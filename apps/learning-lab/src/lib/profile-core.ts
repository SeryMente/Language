// Profile fields do not participate in identity, authentication or contact verification.
export type ProfileData={name:string;phone:string;photo:string|null};
export type ProfileView=ProfileData&{username:string;email:string|null;revision:number;enabled:boolean};
export const PROFILE_INPUT_BYTES=2*1024*1024;
export const PROFILE_PHOTO_BYTES=128*1024;
export class ProfileInvalid extends Error{}
export class ProfileConflict extends Error{}
const invalid=()=>new ProfileInvalid("Perfil inválido.");
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string)=>Object.keys(v).sort().join(",")===keys;
const cleanName=(v:unknown)=>{
 if(typeof v!=="string"||/[\u0000-\u001f\u007f-\u009f]/.test(v))throw invalid();
 const s=v.normalize("NFC").trim();if(s.length>120)throw invalid();return s;
};
const cleanPhone=(v:unknown)=>{
 if(typeof v!=="string"||v.length>64)throw invalid();
 const s=v.trim();if(!s)return "";
 const digits=s.replace(/\D/g,"");
 if(s.length>32||!/^[+0-9() .-]+$/.test(s)||s.slice(1).includes("+")||digits.length<5||digits.length>20)throw invalid();
 return s;
};
const decode=(s:string,limit:number)=>{
 if(s.length%4!==0||s.length>4*Math.ceil(limit/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw invalid();
 const b=Buffer.from(s,"base64");
 if(!b.length||b.length>limit||b.toString("base64")!==s)throw invalid();return b;
};
function storedPhoto(value:unknown){
 if(value===null)return null;
 if(typeof value!=="string"||!value.startsWith("data:image/jpeg;base64,"))throw invalid();
 const b=decode(value.slice("data:image/jpeg;base64,".length),PROFILE_PHOTO_BYTES);
 if(b.length<4||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)throw invalid();
 return value;
}
export function storedProfile(v:unknown):ProfileData{
 if(!object(v)||!exact(v,"name,phone,photo"))throw invalid();
 const value={name:cleanName(v.name),phone:cleanPhone(v.phone),photo:storedPhoto(v.photo)};
 if(value.name!==v.name||value.phone!==v.phone)throw invalid();
 return value;
}
export function profileEdit(v:unknown){
 if(!object(v)||!exact(v,"name,phone,photo,photoAction,revision")||
 typeof v.revision!=="number"||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>=2147483647||
 typeof v.photoAction!=="string"||!["keep","remove","replace"].includes(v.photoAction))throw invalid();
 const action=v.photoAction as "keep"|"remove"|"replace";
 if(action==="replace"?typeof v.photo!=="string":v.photo!==null)throw invalid();
 return{revision:v.revision,name:cleanName(v.name),phone:cleanPhone(v.phone),photoAction:action,photo:v.photo as string|null};
}
export async function normalizeProfilePhoto(value:string):Promise<string>{
 const match=/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(value);
 if(!match)throw invalid();
 const bytes=decode(match[2],PROFILE_INPUT_BYTES);
 // Sharp already belongs to the locked Next/ABDF dependency tree. Re-encode on
 // the server, not just by declared MIME. No originals or image metadata survive.
 const {default:sharp}=await import("sharp");
 try{
  const input=sharp(bytes,{limitInputPixels:16_000_000,failOn:"error",animated:false});
  const meta=await input.metadata();
  if(meta.format!==match[1]||!meta.width||!meta.height||meta.width*meta.height>16_000_000||(meta.pages??1)!==1)throw invalid();
  const result=await input.rotate().resize({width:256,height:256,fit:"inside",withoutEnlargement:true}).flatten({background:"#ffffff"}).jpeg({quality:82}).toBuffer();
  if(result.length>PROFILE_PHOTO_BYTES)throw invalid();
  return storedPhoto("data:image/jpeg;base64,"+result.toString("base64"))!;
 }catch{throw invalid();}
}
