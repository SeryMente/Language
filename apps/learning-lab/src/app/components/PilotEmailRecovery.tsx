"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
type Role="owner"|"student";
async function post(path:string,data:unknown){
 const r=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
 const v=await r.json();if(!r.ok||!v.ok)throw Error(v.error||"No se confirmó la operación.");
 return v;
}
const rolePath=(role:Role)=>role==="owner"?"/expediente":"/practica";
function useRecoveryAvailability(){
 const [state,setState]=useState<"checking"|"enabled"|"disabled">("checking");
 useEffect(()=>{const controller=new AbortController();fetch("/api/auth/recovery/request",{cache:"no-store",signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();const v=await r.json();if(!controller.signal.aborted)setState(v.enabled===true?"enabled":"disabled");}).catch(()=>{if(!controller.signal.aborted)setState("disabled");});return()=>controller.abort();},[]);
 return state;
}
export function RecoveryRequest({role}:{role:Role}){
 const availability=useRecoveryAvailability();
 const [identifier,setIdentifier]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const lock=useRef(false);
 async function send(){
  if(lock.current||availability!=="enabled"||!identifier.trim())return;lock.current=true;setBusy(true);setError("");setNotice("");
  try{const v=await post("/api/auth/recovery/request",{role,identifier});setNotice(v.message);setIdentifier("");}catch(e){setError(e instanceof Error?e.message:"No se pudo solicitar la recuperación.");}
  finally{lock.current=false;setBusy(false);}
 }
 return <main className="login-screen"><section className="login-card"><div className="abdf-brand-art" role="img" aria-label="ABDF Language Lab"/><div className="eyebrow">{role==="owner"?"Docente":"Estudiante"}</div><h1>Recupera tu acceso</h1><p>Introduce tu usuario o correo registrado. El enlace privado se enviará únicamente a la dirección registrada de tu cuenta.</p>
 {availability!=="enabled"?<p role="status" className="notice">{availability==="checking"?"Comprobando disponibilidad...":"El restablecimiento por correo aún no está disponible. Contacta al docente o administrador."}</p>:null}<form onSubmit={e=>{e.preventDefault();void send();}}><div className="field"><label htmlFor="recovery-identifier">Usuario o correo registrado</label><input id="recovery-identifier" value={identifier} onChange={e=>setIdentifier(e.target.value)} autoComplete="username" maxLength={254} required disabled={busy}/></div><button className="button-primary" disabled={availability!=="enabled"||busy||!identifier.trim()}>{busy?"Solicitando…":"Enviar instrucciones"}</button></form>
 {notice?<p role="status" className="notice">{notice}</p>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
 <Link className="button-secondary" href="/restablecer">Ya tengo un código</Link><Link className="pilot-back" href={rolePath(role)}>Volver al inicio de sesión</Link></section></main>;
}
export function RecoveryComplete(){
 const availability=useRecoveryAvailability();
 const [token,setToken]=useState(""),[pw,setPw]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState<Role|null>(null),[error,setError]=useState("");
 const lock=useRef(false);
 useEffect(()=>{const raw=window.location.hash.slice(1);if(raw){window.history.replaceState(null,"",window.location.pathname);if(/^[A-Za-z0-9_-]{43}$/.test(raw))queueMicrotask(()=>setToken(raw));}},[]);
 async function finish(){
  if(lock.current||availability!=="enabled"||pw.length<8||pw!==confirm||!/^[A-Za-z0-9_-]{43}$/.test(token.trim()))return;
  lock.current=true;setBusy(true);setError("");
  try{const v=await post("/api/auth/recovery/complete",{token:token.trim(),newPassword:pw,confirmPassword:confirm});setDone(v.role==="owner"?"owner":"student");setToken("");}
  catch(e){setError(e instanceof Error?e.message:"No se confirmó el cambio.");}
  finally{setPw("");setConfirm("");setBusy(false);lock.current=false;}
 }
 return <main className="login-screen"><section className="login-card"><div className="abdf-brand-art" role="img" aria-label="ABDF Language Lab"/><h1>Restablece tu contraseña</h1>
 {done?<><p role="status" className="notice">Contraseña restablecida. Inicia sesión con tu nueva contraseña.</p><Link className="button-primary" href={rolePath(done)}>Iniciar sesión</Link></>:<><p>Introduce el código recibido por correo y elige una contraseña de al menos ocho caracteres. Nunca compartas tu código ni contraseña.</p>{availability!=="enabled"?<p role="status" className="notice">{availability==="checking"?"Comprobando disponibilidad...":"El restablecimiento por correo aún no está disponible. Contacta al docente o administrador."}</p>:null}<form onSubmit={e=>{e.preventDefault();void finish();}}>
 <div className="field"><label htmlFor="recovery-code">Código privado</label><input id="recovery-code" type="password" value={token} onChange={e=>setToken(e.target.value)} autoComplete="off" maxLength={43} required disabled={busy}/></div>
 <div className="field"><label htmlFor="recovery-password">Nueva contraseña</label><input id="recovery-password" type="password" autoComplete="new-password" value={pw} onChange={e=>setPw(e.target.value)} minLength={8} maxLength={200} required disabled={busy}/></div>
 <div className="field"><label htmlFor="recovery-confirm">Confirmar contraseña</label><input id="recovery-confirm" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required disabled={busy}/></div>
 <button className="button-primary" disabled={availability!=="enabled"||busy||pw.length<8||pw!==confirm||!/^[A-Za-z0-9_-]{43}$/.test(token.trim())}>{busy?"Restableciendo…":"Restablecer contraseña"}</button></form>{error?<p role="alert" className="notice error">{error}</p>:null}<Link className="pilot-back" href="/">Volver al acceso</Link></>}</section></main>;
}
