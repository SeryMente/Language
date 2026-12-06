import {randomBytes} from "node:crypto";
import {validEmail} from "./email-recovery-core";
export type MailConfig={clientId:string;clientSecret:string;refreshToken:string;from:string};
type Role="owner"|"student";
export function recoveryMailConfig():MailConfig|null{
 const clientId=process.env.ABDF_RECOVERY_MAIL_CLIENT_ID,clientSecret=process.env.ABDF_RECOVERY_MAIL_CLIENT_SECRET,refreshToken=process.env.ABDF_RECOVERY_MAIL_REFRESH_TOKEN,from=process.env.ABDF_RECOVERY_MAIL_FROM;
 return clientId&&clientSecret&&refreshToken&&validEmail(from)?{clientId,clientSecret,refreshToken,from}:null;
}
const base64=(s:string)=>Buffer.from(s,"utf8").toString("base64").match(/.{1,76}/g)!.join("\r\n");
const escape=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
export function recoveryMime(from:string,to:string,origin:string,token:string,role:Role){
 if(!validEmail(from)||!validEmail(to)||!/^[A-Za-z0-9_-]{43}$/.test(token)||new URL(origin).protocol!=="https:"||new URL(origin).origin!==origin)throw Error("Envío de recuperación no autorizado.");
 const en=role==="student",link=origin+"/restablecer?lang="+(en?"en":"es")+"&role="+role+"#"+token;
 const subject=en?"ABDF | Reset your password":"ABDF | Restablece tu contraseña";
 const title=en?"Reset your password":"Restablece tu contraseña";
 const intro=en?"We received a request to reset your ABDF Language Lab password. Choose a new password using the secure link below.":"Recibimos una solicitud para restablecer tu contraseña de ABDF Language Lab. Elige una nueva contraseña mediante el siguiente enlace seguro.";
 const action=en?"Choose a new password":"Elegir nueva contraseña";
 const validity=en?"This link expires in 15 minutes and can only be used once.":"Este enlace caduca en 15 minutos y solo se puede utilizar una vez.";
 const manual=en?"If the button does not work, enter this code on the password reset page:":"Si el botón no funciona, introduce este código en la página de restablecimiento:";
 const ignore=en?"If you did not request this change, you can safely ignore this email. Never share this link or code.":"Si no solicitaste este cambio, ignora este correo. No compartas el enlace ni el código.";
 const plain=["ABDF Language Lab",title,intro,link,validity,manual,token,ignore].join("\r\n\r\n");
 const html='<!doctype html><html lang="'+(en?"en":"es")+'"><body style="margin:0;padding:24px;background:#f6f7f9;color:#1f2933;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" style="max-width:560px;background:white;border:1px solid #d9e0e7;border-radius:12px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px 32px 16px;border-top:5px solid #142B45"><p style="color:#142B45;font-size:14px;font-weight:700;letter-spacing:1px;margin:0 0 22px">ABDF LANGUAGE LAB</p><h1 style="font-size:26px;line-height:1.2;margin:0 0 16px">'+escape(title)+'</h1><p style="font-size:16px;line-height:1.65;margin:0 0 24px">'+escape(intro)+'</p><a href="'+escape(link)+'" style="display:inline-block;background:#142B45;color:white;text-decoration:none;font-size:16px;font-weight:bold;border-radius:7px;padding:14px 24px">'+escape(action)+'</a><p style="font-size:14px;line-height:1.5;color:#4b596a;margin:20px 0">'+escape(validity)+'</p><p style="font-size:14px;line-height:1.5">'+escape(manual)+'</p><p style="word-break:break-all;background:#f2f5fc;border:1px solid #d9e0e7;border-radius:6px;padding:12px;font:14px monospace">'+escape(token)+'</p></td></tr><tr><td style="border-top:1px solid #d9e0e7;padding:20px 32px;color:#4b596a;font-size:13px;line-height:1.6">'+escape(ignore)+'</td></tr></table></td></tr></table></body></html>';
 const boundary="abdf-recovery-"+randomBytes(18).toString("hex");
 return ["From: ABDF Language Lab <"+from+">","To: "+to,"Subject: =?UTF-8?B?"+Buffer.from(subject,"utf8").toString("base64")+"?=","MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"","--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",base64(plain),"--"+boundary,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",base64(html),"--"+boundary+"--",""].join("\r\n");
}
// Separate, explicitly authorized Gmail send-only OAuth grant; no connector credential reuse.
export async function sendRecoveryEmail(mail:MailConfig,to:string,origin:string,token:string,role:Role,fetcher:typeof fetch=fetch){
 return sendAuthorizedMime(mail,recoveryMime(mail.from,to,origin,token,role),fetcher);
}
async function sendAuthorizedMime(mail:MailConfig,mime:string,fetcher:typeof fetch){
 const oauth=await fetcher("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:mail.clientId,client_secret:mail.clientSecret,refresh_token:mail.refreshToken,grant_type:"refresh_token"}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 if(!oauth.ok)throw Error("No se autorizó el correo de recuperación.");
 const access=await oauth.json() as {access_token?:string;scope?:string};
 if(!access.access_token||access.scope?.trim()!=="https://www.googleapis.com/auth/gmail.send")throw Error("Permiso de correo no acreditado o no delimitado.");
 const r=await fetcher("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{"Authorization":"Bearer "+access.access_token,"Content-Type":"application/json"},body:JSON.stringify({raw:Buffer.from(mime,"utf8").toString("base64url")}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("El proveedor no confirmó el envío de recuperación.");
 const receipt=await r.json() as {id?:string};if(!receipt.id)throw Error("El proveedor no devolvió comprobante de envío.");
}

export function contactProofMime(from:string,to:string,token:string,side:"old"|"new"){
 if(!validEmail(from)||!validEmail(to)||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error("Contact proof not authorized");
 const label=side==="old"?"correo actual / current email":"correo nuevo / new email";
 const subject="ABDF | Verify email change";
 const plain=["ABDF Language Lab","Verifica el cambio de correo / Verify email change","Código del "+label+":",token,"Caduca en 15 minutos. Introduce el código únicamente en la sesión ABDF donde solicitaste el cambio. Si no lo solicitaste, ignora este mensaje. / Expires in 15 minutes. Enter the code only in the ABDF session where you requested this change. If you did not request it, ignore this message."].join("\r\n\r\n");
 const html='<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f6f7f9;color:#1f2933;font-family:Arial,sans-serif"><div style="max-width:560px;margin:auto;background:white;border:1px solid #d9e0e7;border-top:5px solid #142B45;padding:24px"><p style="font-weight:bold;color:#142B45">ABDF LANGUAGE LAB</p><h1 style="font-size:22px">Verifica el cambio de correo / Verify email change</h1><p>'+escape(label)+'</p><p style="overflow-wrap:anywhere;background:#f6f7f9;padding:12px;font-family:monospace">'+escape(token)+'</p><p>Caduca en 15 minutos. Introduce este código únicamente en tu sesión ABDF. Si no lo solicitaste, ignora este correo.</p><p>Expires in 15 minutes. Use this code only in your ABDF session. If you did not request it, ignore this email.</p></div></body></html>';
 const boundary="abdf-contact-"+randomBytes(18).toString("hex");
 return ["From: ABDF Language Lab <"+from+">","To: "+to,"Subject: =?UTF-8?B?"+Buffer.from(subject).toString("base64")+"?=","MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"","--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",base64(plain),"--"+boundary,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",base64(html),"--"+boundary+"--",""].join("\r\n");
}
export function sendContactProof(mail:MailConfig,to:string,token:string,side:"old"|"new",fetcher:typeof fetch=fetch){
 return sendAuthorizedMime(mail,contactProofMime(mail.from,to,token,side),fetcher);
}
