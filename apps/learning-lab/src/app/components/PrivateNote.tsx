"use client";
import {useState} from "react";
import {encryptNote,revealProof,decryptNote} from "@/lib/private-note-browser";
import Link from "next/link";
async function post(value:unknown){
 const r=await fetch("/api/private-note",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value),cache:"no-store",credentials:"same-origin"});
 const data=await r.json();if(!r.ok)throw Error(data.error||"Request failed.");return data;
}
export function PrivateNoteComposer(){
 const [draft,setDraft]=useState(""),[url,setUrl]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[copied,setCopied]=useState(false);
 async function create(){
  if(busy||!draft.trim())return;setBusy(true);setError("");setCopied(false);
  try{
   const encrypted=await encryptNote(draft);
   const {locator}=await post({action:"create",envelope:encrypted.envelope});
   if(typeof locator!=="string"||!/^[A-Za-z0-9_-]{5,200}~[0-9]{13}~[A-Za-z0-9_-]{43}$/.test(locator))throw Error("Link not confirmed.");
   setUrl(location.origin+"/mensaje#"+locator+"."+encrypted.fragmentKey);setDraft("");
  }catch(e){setError(e instanceof Error?e.message:"No se pudo crear el enlace.");}finally{setBusy(false);}
 }
 return <main className="login-screen"><section className="login-card" style={{width:"min(100%,560px)"}}><div className="abdf-brand-art" role="img" aria-label="ABDF Language Lab"/><p className="eyebrow">Acceso docente / Teacher access</p><h1 className="page-title">Mensaje privado</h1><p className="page-description">Enlace de un solo uso, con 48 horas de vigencia. El mensaje se cifra en tu navegador.</p>
 {url?<><div className="field"><label htmlFor="private-link">Enlace privado</label><textarea id="private-link" value={url} readOnly rows={3}/></div><div className="form-actions"><button className="button-primary" onClick={async()=>{try{await navigator.clipboard.writeText(url);setCopied(true);}catch{setError("Selecciona y copia el enlace manualmente.");}}}>{copied?"Copiado":"Copiar enlace"}</button><button className="button-secondary" onClick={()=>{setUrl("");setCopied(false);setError("");}}>Nuevo mensaje</button></div><p className="small-muted">No abras el enlace que enviarás al destinatario.</p></>:<form autoComplete="off" onSubmit={e=>{e.preventDefault();void create();}}><div className="field"><label htmlFor="private-draft">Mensaje para el destinatario</label><textarea id="private-draft" autoComplete="off" spellCheck={false} value={draft} onChange={e=>setDraft(e.target.value)} rows={9} maxLength={4000} required/></div><div className="form-actions"><button className="button-primary" disabled={busy||!draft.trim()}>{busy?"Generando...":"Generar enlace"}</button></div></form>}
 {error&&<p className="notice error" role="alert">{error}</p>}<p><Link href="/expediente">Volver al expediente docente</Link></p></section></main>;
}
export function PrivateNoteReader(){
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[finished,setFinished]=useState(false);
 async function reveal(){
  if(busy||finished)return;setBusy(true);setError("");
  try{
   const parts=location.hash.slice(1).split(".");
   if(parts.length!==2||!/^[A-Za-z0-9_-]{5,200}~[0-9]{13}~[A-Za-z0-9_-]{43}$/.test(parts[0])||!/^[A-Za-z0-9_-]{43}$/.test(parts[1]))throw Error("Invalid private link.");
   const [locator,key]=parts;const proof=await revealProof(key);
   const note=await post({action:"reveal",locator,proof});setMessage(await decryptNote(key,note));setFinished(true);history.replaceState(null,"",location.pathname);
  }catch(e){setError(e instanceof Error?e.message:"This message is unavailable.");}finally{setBusy(false);}
 }
 return <main className="login-screen"><section className="login-card" style={{width:"min(100%,560px)"}}><div className="abdf-brand-art" role="img" aria-label="ABDF Language Lab"/><p className="eyebrow">ABDF · Private message</p><h1 className="page-title">Welcome to your learning space.</h1>
 {finished?<><div className="notice success" role="status">Message opened. This link cannot be used again.</div><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontFamily:"inherit",lineHeight:1.6}}>{message}</pre><p className="small-muted">Keep the details you need before leaving this page.</p><Link className="button-primary" href="/practica">Go to ABDF Language Lab</Link></>:<><p className="page-description">You have a private message from ABDF. Open it only when you are ready. This link works once and expires after 48 hours.</p><div className="form-actions"><button className="button-primary" disabled={busy} onClick={reveal}>{busy?"Opening...":"Open my private message"}</button></div></>}
 {error&&<p className="notice error" role="alert">{error}</p>}</section></main>;
}
