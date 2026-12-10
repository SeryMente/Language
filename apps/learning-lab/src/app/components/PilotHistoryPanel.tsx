"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {RefreshCw,CheckCircle2} from "lucide-react";
import type {HistoryAsset,HistorySession} from "@/lib/pilot-drive";
type Role="owner"|"student";
type Slot=HistoryAsset["slot"];
type HistoryMime="audio/mp4"|"audio/mpeg";
type Selection={file:File;mimeType:HistoryMime;url:string;ready:boolean;id:string};
type UploadReply={done:boolean;asset?:HistoryAsset;token?:string;nextOffset?:number};
const MAX=25*1024*1024,CHUNK=1024*1024;
const label:Record<Slot,string>={"original-1":"Original / primera parte","original-2":"Segunda parte original","playback":"Derivado combinado sin recodificar"};
// Preserve the original bytes and name, including recordings without an extension.
async function historyMime(f:File):Promise<HistoryMime|null>{
 const name=f.name.toLowerCase(),type=f.type.toLowerCase().split(";")[0];
 const head=new Uint8Array(await f.slice(0,12).arrayBuffer());
 if(head.length>=8&&String.fromCharCode(...head.slice(4,8))==="ftyp")return "audio/mp4";
 if(head.length>=4&&(String.fromCharCode(...head.slice(0,3))==="ID3"||head[0]===255&&(head[1]&224)===224&&(head[1]&6)===2))return "audio/mpeg";
 // Named formats still need browser playback and full server structural validation.
 return name.endsWith(".m4a")||type==="audio/mp4"||type==="audio/x-m4a"?"audio/mp4":name.endsWith(".mp3")||type==="audio/mpeg"?"audio/mpeg":null;
}
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
async function call<T>(path:string,init?:RequestInit):Promise<T>{const r=await fetch(path,{...init,cache:"no-store",credentials:"same-origin"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"No se confirmó la operación.");return d;}
const post=<T,>(path:string,v:unknown)=>call<T>(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(v)});
function duration(ms:number){const s=Math.floor(ms/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");}
// Keep native keyboard-accessible transport; failure and retry refer only to this original.
function HistoryPlayback({src,name}:{src:string;name:string}){
 const player=useRef<HTMLAudioElement|null>(null);
 const [error,setError]=useState(false),[checking,setChecking]=useState(false);
 return <div className="pilot-history-playback">
  <audio ref={player} controls preload="none" src={src} aria-label={name} onLoadedMetadata={()=>{setError(false);setChecking(false);}} onError={()=>{setError(true);setChecking(false);}}/>
  {error?<><p role="alert" className="notice error">No se pudo abrir esta grabación. No se modificó el original.</p><button type="button" className="button-secondary" onClick={()=>{const a=player.current;if(!a)return;setError(false);setChecking(true);a.preload="metadata";a.load();}}>Reintentar reproducción</button></>:null}
  {checking?<p role="status" className="pilot-muted">Comprobando audio del expediente…</p>:null}
 </div>;
}
export function PilotHistoryPanel({role,expectedActor,previewSessions,historyAudioURL}:{role:Role;expectedActor?:string;previewSessions?:HistorySession[];historyAudioURL?:(id:string)=>string}){
 const readOnly=previewSessions!==undefined;
 const [items,setItems]=useState<HistorySession[]|null>(previewSessions??null),[loading,setLoading]=useState(!readOnly),[error,setError]=useState(""),[readError,setReadError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [sequence,setSequence]=useState(1),[title,setTitle]=useState(""),[date,setDate]=useState(""),[twoParts,setTwoParts]=useState(false),[auth,setAuth]=useState(""),[recording,setRecording]=useState(false),[storage,setStorage]=useState(false),[selections,setSelections]=useState<Partial<Record<Slot,Selection>>>({});
 const urls=useRef<Partial<Record<Slot,string>>>({}),epoch=useRef(0),selectionEpoch=useRef(0),lock=useRef(false),tickets=useRef(new Map<string,string>());
 const formSlots:Slot[]=twoParts?["original-1","original-2","playback"]:["original-1"];
 const slots=formSlots.filter(slot=>slot!=="playback"||Boolean(selections.playback));
 const derivativeOK=!selections.playback||selections["original-1"]?.mimeType==="audio/mpeg"&&selections["original-2"]?.mimeType==="audio/mpeg"&&selections.playback.mimeType==="audio/mpeg";
 const load=useCallback(async()=>{if(readOnly)return;const e=++epoch.current;setLoading(true);setReadError("");try{const d=await call<{sessions:HistorySession[];role:Role}>("/api/history",{headers:expectedActor?{"x-abdf-expected-actor":expectedActor}:{}});if(d.role!==role)throw new Error("Rol incorrecto.");if(epoch.current===e)setItems(d.sessions);}catch(err){if(epoch.current===e){setItems(null);setReadError(err instanceof Error?err.message:"No se pudo leer.");}}finally{if(epoch.current===e)setLoading(false);}},[role,readOnly,expectedActor]);
 useEffect(()=>{let live=true;void Promise.resolve().then(()=>{if(live)return load();});return()=>{live=false;epoch.current++;};},[load]);
 useEffect(()=>{const map=urls.current;return()=>{selectionEpoch.current++;Object.values(map).forEach(u=>{if(u)URL.revokeObjectURL(u);});};},[]);
 // Attest the exact selection and provenance, never carry approval to a different original.
 const invalidateAuthorization=()=>{setRecording(false);setStorage(false);};
 const select=async(slot:Slot,f?:File)=>{
  if(!f||lock.current||readOnly)return;
  invalidateAuthorization();const n=++selectionEpoch.current;lock.current=true;setBusy(true);setError("");setNotice("");
  try{
   if(!f.size||f.size>MAX)throw Error("Selecciona un M4A o MP3 válido de hasta 25 MiB.");
   const mimeType=await historyMime(f);if(n!==selectionEpoch.current)return;
   if(!mimeType||slot==="playback"&&mimeType!=="audio/mpeg")throw Error("El archivo debe ser M4A o MP3; el derivado combinado debe ser MP3.");
   if(urls.current[slot])URL.revokeObjectURL(urls.current[slot]!);
   const url=URL.createObjectURL(f.slice(0,f.size,mimeType));urls.current[slot]=url;
   setSelections(prev=>({...prev,[slot]:{file:f,mimeType,url,ready:false,id:crypto.randomUUID()}}));
  }catch(e){if(n===selectionEpoch.current){
   // A rejected replacement must never leave a previous file silently eligible.
   if(urls.current[slot])URL.revokeObjectURL(urls.current[slot]!);delete urls.current[slot];
   setSelections(prev=>{const next={...prev};delete next[slot];return next;});
   setError((e instanceof Error?e.message:"No se pudo abrir el archivo.")+" Vuelve a seleccionar "+label[slot].toLowerCase()+". Las otras partes no se modificaron.");
  }}
  finally{if(n===selectionEpoch.current){lock.current=false;setBusy(false);}}
 };
 const removeDerivative=()=>{invalidateAuthorization();if(urls.current.playback)URL.revokeObjectURL(urls.current.playback);delete urls.current.playback;setSelections(prev=>{const next={...prev};delete next.playback;return next;});};
 const clear=()=>{invalidateAuthorization();selectionEpoch.current++;for(const slot of Object.keys(urls.current) as Slot[]){if(urls.current[slot])URL.revokeObjectURL(urls.current[slot]!);delete urls.current[slot];}setSelections({});tickets.current.clear();};
 const originalsReady=derivativeOK&&slots.every(slot=>selections[slot]?.ready);
 const valid=Number.isInteger(sequence)&&sequence>0&&title.trim().length>=2&&auth.trim().length>=3&&recording&&storage&&originalsReady;
 const submit=async()=>{
  if(readOnly||!valid||lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");
  try{const results:(HistoryAsset&{name:string})[]=[];
   for(const slot of slots){
    const s=selections[slot]!;setNotice("Verificando "+label[slot]+"…");const sha256=hex(await crypto.subtle.digest("SHA-256",await s.file.arrayBuffer()));
    const key=JSON.stringify([sequence,slot,sha256,s.mimeType,s.file.size,auth.trim()]);
    const begin=()=>post<UploadReply>("/api/history/assets",{draftId:s.id,sequence,slot,mimeType:s.mimeType,sizeBytes:s.file.size,sha256,authorizationReference:auth.trim(),recording:true,storage:true});
    let token=tickets.current.get(key)||"",r:UploadReply;
    if(token){try{r=await call<UploadReply>("/api/history/upload",{method:"POST",headers:{"x-abdf-upload":token,"x-abdf-status":"1"}});}catch{r=await begin();if(r.token){token=r.token;tickets.current.set(key,token);}}}
    else{r=await begin();if(r.token){token=r.token;tickets.current.set(key,token);}}
    let steps=0;while(!r.done){const offset=r.nextOffset;if(!token||typeof offset!=="number"||!Number.isSafeInteger(offset)||offset<0||offset>=s.file.size||++steps>Math.ceil(s.file.size/CHUNK)+4)throw new Error("No se confirmó la continuidad de la carga.");setNotice(label[slot]+": "+Math.floor(100*offset/s.file.size)+"%");r=await call<UploadReply>("/api/history/upload",{method:"POST",headers:{"x-abdf-upload":token,"x-abdf-offset":String(offset),"Content-Type":"application/octet-stream"},body:s.file.slice(offset,offset+CHUNK)});}
    if(!r.asset||typeof r.asset.id!=="string"||!r.asset.id||!Number.isSafeInteger(r.asset.durationMs)||r.asset.durationMs<=0||r.asset.sequence!==sequence||r.asset.slot!==slot||r.asset.sha256!==sha256||r.asset.mimeType!==s.mimeType||r.asset.sizeBytes!==s.file.size)throw new Error("Comprobante de original no coincide.");
    results.push({...r.asset,name:s.file.name});
   }
   setNotice("Confirmando originales y procedencia…");
   const d=await post<{session:HistorySession}>("/api/history",{sequence,title:title.trim(),recordedAt:date||null,authorizationReference:auth.trim(),recording:true,storage:true,assets:results});
   if(d.session.sequence!==sequence||d.session.title!==title.trim()||d.session.recordedAt!==(date||null)||d.session.recording!==true||d.session.storage!==true||d.session.externalProcessing!==false||d.session.assets.length!==slots.length||d.session.assets.some((a,i)=>a.id!==results[i].id||a.slot!==results[i].slot||a.sha256!==results[i].sha256||a.mimeType!==results[i].mimeType||a.sizeBytes!==results[i].sizeBytes||a.durationMs!==results[i].durationMs||a.name!==results[i].name.trim()))throw new Error("Manifiesto no confirmado. Conserva los originales.");
   clear();setTitle("");setDate("");setAuth("");setRecording(false);setStorage(false);setNotice("Sesión histórica recibida y comprobada. Los originales permanecen separados.");await load();window.dispatchEvent(new Event("abdf-history-updated"));
  }catch(e){setError(e instanceof Error?e.message:"No se confirmó la sesión. Conserva los originales.");setNotice("");}
  finally{setBusy(false);lock.current=false;}
 };
 return <section className="pilot-panel" aria-labelledby="history-heading"><div className="pilot-panel-head"><div><span className="eyebrow">Corpus · Sesiones formales</span><h2 id="history-heading">Sesiones históricas</h2><p>Distintas de las prácticas autónomas; sin puntuaciones ni atribuciones automáticas.</p></div><button className="button-secondary" disabled={readOnly||loading||busy} onClick={()=>void load()}><RefreshCw size={16}/> Actualizar</button></div>
 {role==="owner"?<details><summary>Incorporar sesión formal</summary><form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();void submit();}}>
  <div className="field"><label htmlFor="history-sequence">Número de sesión</label><input id="history-sequence" type="number" min={1} max={999999} required value={sequence} disabled={busy} onChange={e=>{invalidateAuthorization();setSequence(Number(e.target.value));}}/></div>
  <div className="field"><label htmlFor="history-title">Título</label><input id="history-title" required maxLength={120} value={title} disabled={busy} onChange={e=>{invalidateAuthorization();setTitle(e.target.value);}}/></div>
  <div className="field"><label htmlFor="history-date">Fecha real (opcional si se desconoce)</label><input id="history-date" type="date" value={date} disabled={busy} onChange={e=>{invalidateAuthorization();setDate(e.target.value);}}/></div>
  <label className="pilot-check"><input type="checkbox" checked={twoParts} disabled={busy} onChange={e=>{clear();setTwoParts(e.target.checked);}}/> La sesión consta de dos originales, en orden.</label>
  <div className="field"><label htmlFor="history-auth">Referencia de la autorización de los participantes</label><textarea id="history-auth" required maxLength={400} value={auth} disabled={busy} onChange={e=>{invalidateAuthorization();setAuth(e.target.value);}} placeholder="Referencia a la autorización existente, sin contraseñas ni otros datos innecesarios."/></div>
  {twoParts?<p className="pilot-muted">Conserva ambas partes tal como se grabaron. El derivado es opcional y solo se admite cuando sus frames MP3 coinciden exactamente con los dos originales MP3.</p>:null}
  {formSlots.map(slot=><div className="field" key={slot}><label htmlFor={"history-"+slot}>{label[slot]}{slot==="playback"?" (opcional)":""}</label><input type="file" id={"history-"+slot} accept=".m4a,.mp3,audio/mp4,audio/mpeg" disabled={busy} onChange={e=>{void select(slot,e.target.files?.[0]);e.currentTarget.value="";}}/>{selections[slot]?<><p>{selections[slot]!.file.name} · {(selections[slot]!.file.size/1048576).toFixed(2)} MiB</p><audio controls preload="metadata" aria-label={"Escuchar "+label[slot]} src={selections[slot]!.url} onLoadedMetadata={e=>{const url=e.currentTarget.currentSrc;setSelections(prev=>prev[slot]?.url===url?{...prev,[slot]:{...prev[slot]!,ready:true}}:prev);}} onError={e=>{const url=e.currentTarget.currentSrc;if(urls.current[slot]!==url)return;invalidateAuthorization();setSelections(prev=>prev[slot]?.url===url?{...prev,[slot]:{...prev[slot]!,ready:false}}:prev);setError("El navegador no pudo abrir el archivo seleccionado.");}}/>{slot==="playback"?<button type="button" className="button-secondary" disabled={busy} onClick={removeDerivative}>Quitar derivado</button>:null}</>:null}</div>)}
  {!derivativeOK?<p role="status" className="notice">El derivado MP3 no puede acreditarse contra originales de otro formato. Quita el derivado para conservar las dos partes por separado.</p>:null}
  <label className="pilot-check"><input id="history-recording" type="checkbox" checked={recording} disabled={busy||!originalsReady} onChange={e=>setRecording(e.target.checked)}/> Acredito la autorización de los participantes para utilizar esta grabación.</label>
  <label className="pilot-check"><input id="history-storage" type="checkbox" checked={storage} disabled={busy||!originalsReady} onChange={e=>setStorage(e.target.checked)}/> Acredito la autorización de almacenamiento privado y acceso del estudiante y docente. No se enviará audio a IA.</label>
  <button className="button-primary" disabled={!valid||busy}><span aria-hidden="true" className="abdf-icon" data-glyph="publicar"/> {busy?"Comprobando…":"Registrar sesión con originales"}</button>
 </form></details>:null}
 {notice?<p role="status" className="notice">{notice}</p>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
 {loading?<p role="status">Consultando sesiones privadas…</p>:null}{readError?<p role="alert" className="notice error">{readError}</p>:null}
 {!loading&&items?.length===0?<p className="notice">Aún no hay sesiones formales registradas.</p>:null}
 {items?.map(s=>{const combined=s.assets.find(a=>a.slot==="playback"),players=combined?[combined]:s.assets,totalMs=combined?.durationMs??s.assets.reduce((sum,a)=>sum+a.durationMs,0);return <article className="pilot-sample pilot-history-session" key={s.id}><div className="pilot-panel-head"><div><strong><span aria-hidden="true" className="abdf-icon" data-glyph="expediente"/> Sesión {s.sequence} · {s.title}</strong><p>{s.recordedAt?"Grabada: "+s.recordedAt:"Fecha de grabación no registrada"} · {duration(totalMs)}{players.length===2?" en dos partes":""}</p><p>Incorporada: {new Date(s.createdAt).toLocaleString("es-MX")}</p></div><span className="pilot-status"><CheckCircle2 size={16}/> Originales verificados</span></div>{players.map(a=><div key={a.id}>{players.length>1?<p>{label[a.slot]}</p>:null}<HistoryPlayback src={historyAudioURL?historyAudioURL(a.id):"/api/history/audio/"+encodeURIComponent(a.id)} name={"Escuchar sesión "+s.sequence+(players.length>1?" · "+label[a.slot]:"")}/></div>)}<details><summary>Procedencia y archivos originales</summary>{s.assets.map(a=><div key={a.id}><p>{label[a.slot]} · {a.name} · {duration(a.durationMs)}</p><code className="pilot-hash">{a.sha256}</code>{!players.some(p=>p.id===a.id)?<HistoryPlayback src={historyAudioURL?historyAudioURL(a.id):"/api/history/audio/"+encodeURIComponent(a.id)} name={label[a.slot]}/>:null}</div>)}<p>{s.proof.method==="exact-coded-mp3-frames"?"Derivado comprobado contra los originales, en orden, sin recodificar.":players.length===2?"Dos originales preservados por separado, en orden; sin derivado acreditado.":"Original preservado."} Sin atribución de hablantes ni análisis automático todavía.</p></details></article>;})}
 </section>;
}
