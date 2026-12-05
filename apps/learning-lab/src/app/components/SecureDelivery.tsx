"use client";
import {useEffect,useRef,useState} from "react";
import {encryptNote,revealProof,decryptNote,parseDeliveryFragment,parseDeliveryUrl} from "@/lib/private-note-browser";
import Link from "next/link";
type Issued={url:string;expires:number;cleanupPending:boolean};
class DeliveryError extends Error{constructor(message:string,readonly status:number){super(message);}}
async function post(value:unknown){
 const r=await fetch("/api/secure-delivery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value),cache:"no-store",credentials:"same-origin"});
 const data=await r.json();if(!r.ok)throw new DeliveryError(data.error||"Request failed.",r.status);return data;
}
const canonical="https://learning-lab-taupe.vercel.app";
function deliveryOrigin(){return location.hostname.endsWith(".vercel.app")?canonical:location.origin;}
function Frame({children}:{children:React.ReactNode}){
 return <main className="login-screen"><section className="login-card" style={{width:"min(100%,600px)"}}><div className="abdf-brand-art" role="img" aria-label="ABDF Language Lab"/>{children}</section></main>;
}
export function SecureDeliveryComposer(){
 const [access,setAccess]=useState<"checking"|"yes"|"no"|"error">("checking");
 const [draft,setDraft]=useState(""),[issued,setIssued]=useState<Issued|null>(null),[error,setError]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false),[prior,setPrior]=useState(""),[confirmRevoke,setConfirmRevoke]=useState(false);
 const lock=useRef(false),generation=useRef(0);
 useEffect(()=>{
  const controller=new AbortController();
  fetch("/api/secure-delivery",{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();const v=await r.json();setAccess(v.authorized?"yes":"no");}).catch(()=>{if(!controller.signal.aborted)setAccess("error");});
  function clear(){generation.current++;lock.current=false;setDraft("");setIssued(null);setPrior("");setConfirmRevoke(false);setStatus("");setError("");setBusy(false);}
  window.addEventListener("pagehide",clear);
  function invalidate(){generation.current++;} return()=>{controller.abort();invalidate();window.removeEventListener("pagehide",clear);};
 },[]);
 const bytes=new TextEncoder().encode(draft).length;
 async function create(){
  if(lock.current||access!=="yes"||!draft.trim()||bytes>8176)return;
  lock.current=true;setBusy(true);setError("");setStatus("");const epoch=generation.current;
  try{
   const encrypted=await encryptNote(draft);
   const result=await post({action:"create",envelope:encrypted.envelope});
   const fragment=result.locator+"."+encrypted.fragmentKey;
   parseDeliveryFragment(fragment);
   if(!Number.isSafeInteger(result.expires)||result.expires<=Date.now())throw Error("No se confirmó la vigencia.");
   if(epoch===generation.current){setIssued({url:deliveryOrigin()+"/entrega#"+fragment,expires:result.expires,cleanupPending:result.cleanupPending===true});setDraft("");setStatus("Entrega creada. El enlace está listo para copiar.");}
  }catch(e){if(epoch===generation.current)setError(e instanceof DeliveryError&&e.status===401?"Tu sesión docente ya no está disponible. Entra de nuevo al expediente.":"No se confirmó la creación. Conserva tu texto e inténtalo de nuevo.");}
  finally{if(epoch===generation.current){lock.current=false;setBusy(false);}}
 }
 async function revoke(){
  if(lock.current||!confirmRevoke)return;lock.current=true;setBusy(true);setError("");setStatus("");const epoch=generation.current;
  try{
   const {locator,key}=parseDeliveryUrl(issued?.url||prior,deliveryOrigin());
   const result=await post({action:"revoke",locator,proof:await revealProof(key)});
   if(result.revoked!==true)throw Error("Revocation not confirmed.");
   if(epoch===generation.current){setIssued(null);setPrior("");setStatus("Entrega revocada. El enlace ya no permite abrir su contenido.");}
  }catch(e){if(epoch===generation.current)setError(e instanceof DeliveryError&&e.status===404?"La entrega ya no está disponible. Puede haber sido abierta, revocada o haber caducado.":"No se confirmó la revocación. Comprueba el enlace y la sesión docente.");}
  finally{if(epoch===generation.current){setConfirmRevoke(false);lock.current=false;setBusy(false);}}
 }
 async function cleanup(){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");setStatus("");const epoch=generation.current;
  try{const result=await post({action:"cleanup"});if(epoch===generation.current)setStatus("Limpieza: "+result.deleted+" objetos eliminados."+(result.failed||result.more?" Quedan objetos por revisar; puedes repetir la limpieza.":" Sin más objetos elegibles en este lote."));}
  catch{if(epoch===generation.current)setError("No se confirmó la limpieza. Las caducidades y revocaciones siguen aplicándose.");}
  finally{if(epoch===generation.current){lock.current=false;setBusy(false);}}
 }
 return <Frame><p className="eyebrow">ABDF Secure Delivery · Docente</p><h1 className="page-title">Entrega segura</h1>
 <p className="page-description">Entrega datos de acceso y contenido de bienvenida mediante un enlace de un solo uso. No es correo ni chat.</p>
 {access!=="yes"?<><p role="status" className="notice">{access==="checking"?"Comprobando sesión docente...":access==="error"?"No se pudo comprobar la sesión.":"Entra al expediente docente y cierra cualquier sesión estudiantil antes de crear una entrega."}</p><Link className="button-primary" href="/expediente">Acceder como docente</Link>{access==="error"&&<button className="button-secondary" onClick={()=>location.reload()}>Reintentar</button>}</>:<>
 {issued?<><div className="notice success" role="status">Entrega disponible hasta {new Date(issued.expires).toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"})}.<br/>Una sola apertura.</div><div className="field"><label htmlFor="delivery-link">Enlace de entrega</label><textarea id="delivery-link" value={issued.url} readOnly autoComplete="off" spellCheck={false} rows={3}/></div>
 <div className="form-actions"><button className="button-primary" disabled={busy} onClick={async()=>{try{await navigator.clipboard.writeText(issued.url);setStatus("Enlace copiado.");}catch{setError("Selecciona y copia el enlace manualmente.");}}}>Copiar enlace</button><button className="button-secondary" disabled={busy} onClick={()=>{setIssued(null);setConfirmRevoke(false);setStatus("");setError("");}}>Nueva entrega</button><button className="button-danger" disabled={busy} onClick={()=>setConfirmRevoke(true)}>Revocar</button></div>
 <p className="small-muted">No abras el enlace de tu destinatario. Cualquier persona que lo obtenga podría abrirlo una vez. Envíalo solo a la persona prevista.</p>{issued.cleanupPending&&<p className="small-muted">Hay limpieza de almacenamiento pendiente; no afecta la vigencia de esta entrega.</p>}</>:<form autoComplete="off" onSubmit={e=>{e.preventDefault();void create();}}>
 <div className="field"><label htmlFor="delivery-draft">Contenido de la entrega</label><textarea id="delivery-draft" autoComplete="off" spellCheck={false} value={draft} onChange={e=>setDraft(e.target.value)} rows={9} maxLength={8176} placeholder="Bienvenida, datos de acceso inicial y próximos pasos..." required disabled={busy}/><span className="small-muted">{bytes} / 8176 bytes · Cifrado en tu navegador · Caduca en 48 horas</span></div><div className="form-actions"><button className="button-primary" disabled={busy||!draft.trim()||bytes>8176}>{busy?"Procesando...":"Crear enlace de entrega"}</button></div></form>}
 {!issued&&<details style={{marginTop:16}}><summary>Revocar una entrega anterior</summary><div className="field"><label htmlFor="previous-delivery">Enlace de entrega original</label><input id="previous-delivery" type="password" autoComplete="off" spellCheck={false} value={prior} disabled={busy} onChange={e=>{setPrior(e.target.value);setConfirmRevoke(false);}}/></div><button className="button-danger" disabled={busy||!prior.trim()} onClick={()=>setConfirmRevoke(true)}>Revocar entrega</button></details>}
 {confirmRevoke&&<div className="notice" role="group" aria-label="Confirmar revocación"><p>La revocación es definitiva y no modifica las credenciales del destinatario.</p><div className="form-actions"><button className="button-danger" disabled={busy} onClick={()=>void revoke()}>Confirmar revocación</button><button className="button-secondary" disabled={busy} onClick={()=>setConfirmRevoke(false)}>Cancelar</button></div></div>}
 <details style={{marginTop:16}}><summary>Mantenimiento</summary><p className="small-muted">El contenido cifrado se elimina al abrir o revocar. Las entregas vencidas y los recibos antiguos se limpian por lotes al crear nuevas entregas.</p><button className="button-secondary" disabled={busy} onClick={()=>void cleanup()}>Limpiar entregas vencidas</button></details>
 {status&&<p className="notice success" role="status">{status}</p>}{error&&<p className="notice error" role="alert">{error}</p>}
 <p><Link href="/expediente">Volver al expediente docente</Link></p></>}
 </Frame>;
}
export function SecureDeliveryReader(){
 const [message,setMessage]=useState(""),[phase,setPhase]=useState<"checking"|"ready"|"opening"|"opened"|"unavailable">("checking"),[error,setError]=useState("");
 const lock=useRef(false),generation=useRef(0),attempted=useRef(false);
 useEffect(()=>{
  function initialize(){generation.current++;lock.current=false;attempted.current=false;setMessage("");setError("");try{parseDeliveryFragment(location.hash);setPhase("ready");}catch{setPhase("unavailable");setError("This delivery link is incomplete or no longer available.");}} const timer=window.setTimeout(initialize,0);window.addEventListener("hashchange",initialize);
  function clear(){generation.current++;setMessage("");if(attempted.current){setPhase("unavailable");setError("This delivery is no longer displayed. Ask the sender for a new link if needed.");}}
  window.addEventListener("pagehide",clear);
  function invalidate(){generation.current++;} return()=>{window.clearTimeout(timer);window.removeEventListener("hashchange",initialize);invalidate();window.removeEventListener("pagehide",clear);};
 },[]);
 async function reveal(){
  if(lock.current||phase!=="ready")return;lock.current=true;setPhase("opening");const epoch=generation.current;
  try{
   const {locator,key}=parseDeliveryFragment(location.hash);const proof=await revealProof(key);attempted.current=true;
   const note=await post({action:"reveal",locator,proof});
   const text=await decryptNote(key,note);
   if(epoch===generation.current){history.replaceState(null,"",location.pathname);setMessage(text);setPhase("opened");}
  }catch(e){
   if(epoch===generation.current){history.replaceState(null,"",location.pathname);setMessage("");setPhase("unavailable");setError(e instanceof DeliveryError&&e.status===404?"This delivery is unavailable, expired, revoked or already opened.":"We could not confirm opening this delivery. Please contact the sender for help.");}
  }finally{lock.current=false;}
 }
 return <Frame><p className="eyebrow">ABDF Secure Delivery</p><h1 className="page-title">Welcome to your learning space.</h1>
 {phase==="opened"?<><div className="notice success" role="status">Delivery opened. This link cannot be used again.</div><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontFamily:"inherit",lineHeight:1.6,userSelect:"text"}}>{message}</pre><p className="small-muted">Keep the details you need securely before leaving. Your initial access details are personal; do not forward them.</p><Link className="button-primary" href="/practica" onClick={()=>{setMessage("");setPhase("unavailable");}}>Go to ABDF Language Lab</Link><button className="button-secondary" onClick={()=>{setMessage("");setPhase("unavailable");setError("The delivery has been closed.");}}>Close delivery</button></>:phase==="unavailable"?<><p className="notice error" role="alert">{error}</p><Link className="button-secondary" href="/practica">Go to ABDF Language Lab</Link></>:<><p className="page-description">ABDF has prepared a secure delivery for you. No account is required to open it. Open only when you are ready; it can be opened once, within 48 hours.</p><div className="form-actions"><button className="button-primary" disabled={phase!=="ready"} onClick={()=>void reveal()}>{phase==="opening"?"Opening...":phase==="checking"?"Checking link...":"Open secure delivery"}</button></div></>}
 </Frame>;
}
