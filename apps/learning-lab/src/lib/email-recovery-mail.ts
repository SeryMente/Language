import {validEmail} from "./email-recovery-core";
export type MailConfig={clientId:string;clientSecret:string;refreshToken:string;from:string};
export function recoveryMailConfig():MailConfig|null{
 const clientId=process.env.ABDF_RECOVERY_MAIL_CLIENT_ID,clientSecret=process.env.ABDF_RECOVERY_MAIL_CLIENT_SECRET,refreshToken=process.env.ABDF_RECOVERY_MAIL_REFRESH_TOKEN,from=process.env.ABDF_RECOVERY_MAIL_FROM;
 return clientId&&clientSecret&&refreshToken&&validEmail(from)?{clientId,clientSecret,refreshToken,from}:null;
}
// Separate, expressly authorized gmail.send OAuth grant. Never reuse Drive or connector credentials.
export async function sendRecoveryEmail(mail:MailConfig,to:string,origin:string,token:string,fetcher:typeof fetch=fetch){
 if(!validEmail(mail.from)||!validEmail(to)||!/^[A-Za-z0-9_-]{43}$/.test(token)||new URL(origin).protocol!=="https:"||new URL(origin).origin!==origin)throw Error("Envío de recuperación no autorizado.");
 const oauth=await fetcher("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:mail.clientId,client_secret:mail.clientSecret,refresh_token:mail.refreshToken,grant_type:"refresh_token"}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 if(!oauth.ok)throw Error("No se autorizó el correo de recuperación.");
 const access=await oauth.json() as {access_token?:string;scope?:string};
 if(!access.access_token||(access.scope!==undefined&&access.scope.trim()!=="https://www.googleapis.com/auth/gmail.send"))throw Error("Permiso de correo no delimitado.");
 const subject=Buffer.from("ABDF · Restablece tu contraseña","utf8").toString("base64");
 const text="Solicitaste restablecer tu contraseña de ABDF. Abre este enlace privado para elegir una nueva contraseña (válido durante 15 minutos):\r\n\r\n"+origin+"/restablecer#"+token+"\r\n\r\nSi el enlace no abre, escribe el código en la página de restablecimiento: "+token+"\r\n\r\nSi no solicitaste este cambio, ignora este mensaje. No compartas el enlace ni el código.";
 const encoded=Buffer.from(text,"utf8").toString("base64").match(/.{1,76}/g)!.join("\r\n");
 const mime=["From: "+mail.from,"To: "+to,"Subject: =?UTF-8?B?"+subject+"?=","MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",encoded].join("\r\n");
 const r=await fetcher("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{"Authorization":"Bearer "+access.access_token,"Content-Type":"application/json"},body:JSON.stringify({raw:Buffer.from(mime,"utf8").toString("base64url")}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("El proveedor no confirmó el envío de recuperación.");
 const receipt=await r.json() as {id?:string};if(!receipt.id)throw Error("El proveedor no devolvió comprobante de envío.");
}
