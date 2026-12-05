export const recoveryHeaders={"Cache-Control":"private, no-store, max-age=0","CDN-Cache-Control":"no-store","Vercel-CDN-Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","X-Frame-Options":"DENY"};
export class RecoveryBodyError extends Error{
 readonly status:400|413|415;
 constructor(status:400|413|415){super("Invalid recovery request");this.status=status;}
}
export async function readRecoveryJson(request:Request,limit:number):Promise<unknown>{
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")throw new RecoveryBodyError(415);
 const length=request.headers.get("content-length");
 if(length!==null){if(!/^\d+$/.test(length))throw new RecoveryBodyError(400);if(Number(length)>limit)throw new RecoveryBodyError(413);}
 const reader=request.body?.getReader();if(!reader)throw new RecoveryBodyError(400);
 const chunks:Uint8Array[]=[];let total=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel().catch(()=>{});throw new RecoveryBodyError(413);}chunks.push(value);}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
 }catch(e){if(e instanceof RecoveryBodyError)throw e;throw new RecoveryBodyError(400);}
 finally{reader.releaseLock();}
}
