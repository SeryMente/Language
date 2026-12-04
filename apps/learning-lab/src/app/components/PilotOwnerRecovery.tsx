"use client";
import {useRef,useState} from "react";
export function PilotOwnerRecovery({onBack}:{onBack:()=>void}){
 const [code,setCode]=useState(""),[pw,setPw]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
 const lock=useRef(false);
 const submit=async()=>{if(lock.current||done||pw!==confirm||pw.length<14||!/^[A-Za-z0-9_-]{43}$/.test(code.trim()))return;
 lock.current=true;setBusy(true);setError("");
 try{const r=await fetch("/api/auth/recover",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:code.trim(),newPassword:pw})});const d=await r.json();if(!r.ok||d.ok!==true)throw Error(d.error||"No se confirmó el restablecimiento.");
 setDone(true);
 }catch(e){setError(e instanceof Error?e.message:"No se confirmó el restablecimiento.");}
 finally{setCode("");setPw("");setConfirm("");setBusy(false);lock.current=false;}};
 return <div aria-labelledby="owner-recovery-heading">
 <h2 id="owner-recovery-heading">Restablecer contraseña docente</h2>
 {done?<p role="status">Contraseña restablecida. Inicia sesión con tu nueva contraseña. Las sesiones anteriores dejan de ser válidas.</p>:<>
 <p>Necesitas un código de recuperación de un solo uso, emitido por el administrador autorizado de ABDF. No se envían correos automáticos. No compartas el código ni tu contraseña por chat.</p>
 <form onSubmit={e=>{e.preventDefault();void submit();}}>
 <div className="field"><label htmlFor="recovery-code">Código de recuperación</label><input id="recovery-code" type="password" autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} maxLength={43} required disabled={busy}/></div>
 <div className="field"><label htmlFor="recovery-password">Nueva contraseña</label><input id="recovery-password" type="password" autoComplete="new-password" value={pw} onChange={e=>setPw(e.target.value)} minLength={14} maxLength={200} required disabled={busy}/></div>
 <div className="field"><label htmlFor="recovery-confirm">Confirmar nueva contraseña</label><input id="recovery-confirm" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required disabled={busy}/></div>
 <button className="button-primary" disabled={busy||pw.length<14||pw!==confirm||!/^[A-Za-z0-9_-]{43}$/.test(code.trim())}>{busy?"Restableciendo…":"Restablecer contraseña"}</button></form></>}
 {error?<p role="alert" className="notice error">{error}</p>:null}
 <button type="button" className="button-secondary" disabled={busy} onClick={onBack}>Volver al inicio de sesión</button>
 </div>;
}
