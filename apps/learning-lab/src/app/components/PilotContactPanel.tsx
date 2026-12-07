"use client";
import {useEffect,useState,useRef} from "react";
export function PilotContactPanel({expectedActor}:{expectedActor?:string}){
 const [status,setStatus]=useState<{enabled:boolean;email:string|null}|null>(null),[address,setAddress]=useState(""),[password,setPassword]=useState(""),[oldCode,setOldCode]=useState(""),[newCode,setNewCode]=useState(""),[stage,setStage]=useState<"request"|"confirm">("request"),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{let live=true;fetch("/api/auth/contact",{headers:expectedActor?{"x-abdf-expected-actor":expectedActor}:{},cache:"no-store",credentials:"same-origin"}).then(async r=>{if(!r.ok)throw Error("No se confirmó el correo.");return r.json();}).then(s=>{if(live)setStatus(s);}).catch(()=>{if(live)setError("No se pudo consultar el correo.");});return()=>{live=false};},[expectedActor]);
 const submit=async()=>{
  if(lock.current||!status?.enabled)return;lock.current=true;setBusy(true);setError("");
  try{
   const body=stage==="request"?{action:"request",newEmail:address,password,confirm:true}:{action:"confirm",oldCode,newCode,password,confirm:true};
   const r=await fetch("/api/auth/contact",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...(expectedActor?{"x-abdf-expected-actor":expectedActor}:{})},body:JSON.stringify(body)});
   const d=await r.json();if(!r.ok)throw Error(d.error||"No se confirmó el cambio.");
   setPassword("");
   if(d.status==="proofs-requested")setStage("confirm");
   else if(d.status==="changed"){setOldCode("");setNewCode("");window.location.reload();}
   else throw Error("Respuesta no confirmada.");
  }catch(e){setError(e instanceof Error?e.message:"No se confirmó el cambio.");setPassword("");}
  finally{lock.current=false;setBusy(false);}
 };
 return <details className="pilot-panel" id="account-settings"><summary>Cuenta y correo de recuperación</summary>
 {status?<p>Correo verificado de la cuenta: <strong>{status.email??"No configurado"}</strong></p>:null}
 {status&&!status.enabled?<p className="pilot-muted">Cambio de correo no habilitado. Tu acceso actual permanece sin cambios.</p>:null}
 {status?.enabled?<form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();void submit();}}>
  <p>Tu usuario no cambia. Confirma la contraseña y ambas direcciones de correo. Los códigos caducan en 15 minutos; al completar el cambio se cierran las sesiones anteriores.</p>
  {stage==="request"?<label>Nuevo correo<input type="email" autoComplete="email" value={address} onChange={e=>setAddress(e.target.value)} required maxLength={254} disabled={busy}/></label>:<><p>Introduce los dos códigos de los mensajes solicitados. No compartas los códigos con nadie.</p><label>Código del correo actual<input autoComplete="off" value={oldCode} onChange={e=>setOldCode(e.target.value)} required minLength={43} maxLength={43} disabled={busy}/></label><label>Código del correo nuevo<input autoComplete="off" value={newCode} onChange={e=>setNewCode(e.target.value)} required minLength={43} maxLength={43} disabled={busy}/></label></>}
  <label>Contraseña actual<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required maxLength={200} disabled={busy}/></label>
  <button className="button-primary" disabled={busy}>{busy?"Comprobando…":stage==="request"?"Solicitar ambos códigos":"Confirmar cambio de correo"}</button>
  {stage==="confirm"?<button type="button" className="button-secondary" disabled={busy} onClick={()=>{setStage("request");setOldCode("");setNewCode("");setPassword("");}}>Solicitar códigos nuevos</button>:null}
 </form>:null}
 {error?<p role="alert" className="notice error">{error}</p>:null}
 </details>;
}
