"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Image from "next/image";
import type {ProfileView} from "@/lib/profile-core";
type PhotoEdit={action:"keep"|"remove"|"replace";photo:string|null};
const keep:PhotoEdit={action:"keep",photo:null};
function isView(v:unknown):v is ProfileView{
 if(!v||typeof v!=="object")return false;const p=v as ProfileView;
 return typeof p.enabled==="boolean"&&typeof p.username==="string"&&(p.email===null||typeof p.email==="string")&&typeof p.name==="string"&&typeof p.phone==="string"&&Number.isInteger(p.revision)&&p.revision>=0&&(p.photo===null||typeof p.photo==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.photo)&&p.photo.length<=180000);
}
export function PilotProfilePanel({expectedActor}:{expectedActor:string}){
 const [view,setView]=useState<ProfileView|null>(null),[name,setName]=useState(""),[phone,setPhone]=useState(""),[photo,setPhoto]=useState<PhotoEdit>(keep),[busy,setBusy]=useState(false),[reading,setReading]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 const epoch=useRef(0),active=useRef<AbortController|null>(null),saving=useRef(false),fileEpoch=useRef(0),input=useRef<HTMLInputElement|null>(null);
 const apply=useCallback((next:ProfileView)=>{setView(next);setName(next.name);setPhone(next.phone);setPhoto(keep);fileEpoch.current++;setReading(false);if(input.current)input.current.value="";},[]);
 const read=useCallback(async()=>{
  if(saving.current)return;
  const n=++epoch.current;active.current?.abort();const controller=new AbortController();active.current=controller;setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/auth/profile",{headers:{"x-abdf-expected-actor":expectedActor},credentials:"same-origin",cache:"no-store",signal:controller.signal});
   if(!r.ok)throw Error("No se confirmó el perfil.");
   const p:unknown=await r.json();if(!isView(p))throw Error("Respuesta de perfil incoherente.");
   if(epoch.current===n)apply(p);
  }catch(e){if(epoch.current===n&&!controller.signal.aborted){setView(null);setError(e instanceof Error?e.message:"No se confirmó el perfil.");}}
  finally{if(epoch.current===n){setBusy(false);active.current=null;}}
 },[expectedActor,apply]);
 useEffect(()=>{let mounted=true;void Promise.resolve().then(()=>{if(mounted)void read();});return()=>{mounted=false;epoch.current++;fileEpoch.current++;active.current?.abort();};},[read]);
 async function choose(file:File|undefined){
  if(!file||busy)return;const n=++fileEpoch.current;setError("");setNotice("");setReading(true);
  try{
   if(!["image/png","image/jpeg"].includes(file.type)||file.size===0||file.size>2*1024*1024)throw Error("Elige una fotografía JPEG o PNG de hasta 2 MB.");
   const raw=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==="string"?resolve(reader.result):reject(Error("No se leyó la fotografía."));reader.onerror=()=>reject(Error("No se leyó la fotografía."));reader.readAsDataURL(file);});
   if(fileEpoch.current===n)setPhoto({action:"replace",photo:raw});
  }catch(e){if(fileEpoch.current===n){setPhoto(keep);setError(e instanceof Error?e.message:"No se leyó la fotografía.");}}
  finally{if(fileEpoch.current===n)setReading(false);}
 }
 async function save(){
  if(!view?.enabled||saving.current||busy||reading)return;
  saving.current=true;const n=++epoch.current;active.current?.abort();const controller=new AbortController();active.current=controller;setBusy(true);setNotice("");setError("");
  try{
   const edit={revision:view.revision,name,phone,photoAction:photo.action,photo:photo.photo};
   const r=await fetch("/api/auth/profile",{method:"POST",headers:{"Content-Type":"application/json","x-abdf-expected-actor":expectedActor},credentials:"same-origin",cache:"no-store",signal:controller.signal,body:JSON.stringify(edit)});
   const p:unknown=await r.json();
   if(!r.ok)throw Error(typeof (p as {error?:unknown})?.error==="string"?(p as {error:string}).error:"No se confirmó el guardado.");
   if(!isView(p)||!p.enabled||p.username!==view.username||p.revision!==view.revision+1||p.name!==name.normalize("NFC").trim()||p.phone!==phone.trim()||(photo.action==="remove"?p.photo!==null:photo.action==="keep"?p.photo!==view.photo:!p.photo))throw Error("No coincide el comprobante. Actualiza el perfil.");
   if(epoch.current===n){apply(p);setNotice("Perfil guardado y recuperado.");}
  }catch(e){if(epoch.current===n&&!controller.signal.aborted)setError(e instanceof Error?e.message:"No se confirmó el guardado. Conserva tus cambios.");}
  finally{saving.current=false;if(epoch.current===n){setBusy(false);active.current=null;}}
 }
 const dirty=Boolean(view&&(name!==view.name||phone!==view.phone||photo.action!=="keep"));
 return <details className="pilot-panel" id="pilot-profile"><summary>Mi perfil</summary>
  {busy&&!view?<p role="status">Consultando perfil…</p>:null}
  {view?<div className="pilot-exchange-form"><div className="pilot-actions">{view.photo?<Image src={view.photo} width={72} height={72} alt="Tu fotografía de perfil" unoptimized style={{objectFit:"contain",borderRadius:8}}/>:null}<div><strong>{view.name||view.username}</strong><p>Usuario: {view.username}</p><p>Correo verificado: {view.email??"Sin verificar"}</p></div></div>
  {view.enabled?<form onSubmit={e=>{e.preventDefault();void save();}} className="pilot-exchange-form">
   <label>Nombre de perfil<input id="profile-name" autoComplete="name" value={name} maxLength={120} disabled={busy} onChange={e=>{setName(e.target.value);setNotice("");}}/></label>
   <label>Teléfono (opcional)<input id="profile-phone" type="tel" autoComplete="tel" value={phone} maxLength={32} disabled={busy} onChange={e=>{setPhone(e.target.value);setNotice("");}}/></label>
   <label>Fotografía opcional (JPEG o PNG, hasta 2 MB)<input id="profile-photo" ref={input} type="file" accept="image/jpeg,image/png" disabled={busy||reading} onChange={e=>void choose(e.target.files?.[0])}/></label>
   <p className="pilot-muted">{photo.action==="replace"?"Fotografía seleccionada; se validará y convertirá antes de guardar.":photo.action==="remove"?"La fotografía se quitará al guardar.":"Se conserva tu fotografía actual."} No se envía SMS. El correo se cambia por verificación en Cuenta.</p>
   <div className="pilot-actions"><button type="button" className="button-secondary" disabled={busy||reading||(!view.photo&&photo.action==="keep")} onClick={()=>{fileEpoch.current++;setReading(false);setPhoto({action:"remove",photo:null});if(input.current)input.current.value="";setNotice("");}}>Quitar fotografía</button><button className="button-primary" disabled={busy||reading||!dirty}>{busy?"Guardando…":"Guardar perfil"}</button></div>
  </form>:<p className="pilot-muted">La edición de perfil aún no está habilitada para esta cuenta. Tu acceso y correo no cambian.</p>}</div>:null}
  <button type="button" className="button-secondary" disabled={busy||reading} onClick={()=>{if(!dirty||window.confirm("¿Descartar los cambios no guardados y consultar el perfil?"))void read();}}>Actualizar perfil</button>
  {notice?<p role="status">{notice}</p>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
 </details>;
}
