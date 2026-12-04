"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import type {Exchange,ExchangeInput} from "@/lib/pilot-drive";
import {MessageSquare,BookOpen,RefreshCw,CheckCircle2} from "lucide-react";
type Role="owner"|"student";
type Sample={id:string;createdAt:string};
async function call<T>(init?:RequestInit):Promise<T>{
 const r=await fetch("/api/practice/exchange",{...init,cache:"no-store",credentials:"same-origin"});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"No se confirmó el intercambio.");return d;
}
export function PilotExchangePanel({role,samples}:{role:Role;samples:Sample[]|null}){
 const owner=role==="owner";
 const [items,setItems]=useState<Exchange[]|null>(null),[reading,setReading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[readError,setReadError]=useState("");
 const [sample,setSample]=useState(""),[word,setWord]=useState(""),[context,setContext]=useState(""),[observation,setObservation]=useState(""),[nextStep,setNextStep]=useState(""),[action,setAction]=useState<"continue"|"more-evidence">("continue"),[share,setShare]=useState(false);
 const [pending,setPending]=useState<ExchangeInput|null>(null);
 const lock=useRef(false),epoch=useRef(0);
 const load=useCallback(async()=>{
  const e=++epoch.current;setReading(true);setReadError("");
  try{const d=await call<{role:Role;items:Exchange[]}>();if(d.role!==role)throw new Error("La sesión activa corresponde a otro rol.");if(e===epoch.current)setItems(d.items);}
  catch(e2){if(e===epoch.current){setItems(null);setReadError(e2 instanceof Error?e2.message:"No se pudo recuperar.");}}
  finally{if(e===epoch.current)setReading(false);}
 },[role]);
 useEffect(()=>{let live=true;void Promise.resolve().then(()=>{if(live)return load();});return()=>{live=false;epoch.current++;};},[load]);
 const valid=share&&(owner?!!sample&&!!observation.trim()&&!!nextStep.trim():!!word.trim());
 const send=async()=>{
  if(lock.current||(!pending&&!valid))return;
  const input:ExchangeInput=pending||(owner?{kind:"feedback",requestId:crypto.randomUUID(),sampleId:sample,observation:observation.trim(),nextStep:nextStep.trim(),action}:{kind:"word",requestId:crypto.randomUUID(),sampleId:sample||null,word:word.trim(),context:context.trim()});
  lock.current=true;setPending(input);setSaving(true);setError("");setNotice("");
  try{
   const r=await call<{item:Exchange}>({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,share:true})});
   if(r.item.requestId!==input.requestId||r.item.kind!==input.kind)throw new Error("No se recibió un comprobante coincidente.");
   setPending(null);setSample("");setWord("");setContext("");setObservation("");setNextStep("");setShare(false);setNotice(owner?"Devolución publicada y recuperada.":"Palabra compartida y recuperada.");await load();
  }catch(e){setError(e instanceof Error?e.message:"No se confirmó. Reintenta la misma publicación.");}
  finally{setSaving(false);lock.current=false;}
 };
 const disabled=saving||!!pending;
 const linked=(id:string|null)=>{const s=samples?.find(x=>x.id===id);return s?new Date(s.createdAt).toLocaleString("es-MX"):id?"Muestra vinculada":"Sin muestra vinculada";};
 return <section className="pilot-panel" aria-labelledby="exchange-heading">
  <div className="pilot-panel-head"><div><span className="eyebrow">Intercambio privado</span><h2 id="exchange-heading">{owner?"Devolución y vocabulario":"La palabra que te hizo falta"}</h2><p>{owner?"Escucha la evidencia antes de publicar tu comentario.":"Si una palabra te llegó en inglés, anótala. No hace falta inventar una dificultad."}</p></div><button className="button-secondary" disabled={reading||saving} onClick={()=>void load()}><RefreshCw size={16}/> Actualizar</button></div>
  <form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();void send();}}>
   <div className="field"><label htmlFor="exchange-sample">{owner?"Muestra escuchada (obligatoria)":"Relacionar con una muestra (opcional)"}</label><select id="exchange-sample" disabled={disabled} value={sample} onChange={e=>setSample(e.target.value)} required={owner}><option value="">{owner?"Selecciona la evidencia":"Sin vincular"}</option>{samples?.map(s=><option key={s.id} value={s.id}>{new Date(s.createdAt).toLocaleString("es-MX")}</option>)}</select></div>
   {owner?<><div className="field"><label htmlFor="exchange-observation">Comentario sobre lo que escuchaste</label><textarea id="exchange-observation" disabled={disabled} value={observation} onChange={e=>setObservation(e.target.value)} maxLength={1800} required/></div><div className="field"><label htmlFor="exchange-action">Siguiente decisión</label><select id="exchange-action" disabled={disabled} value={action} onChange={e=>setAction(e.target.value as "continue"|"more-evidence")}><option value="continue">Acordar siguiente práctica</option><option value="more-evidence">Solicitar más evidencia</option></select></div><div className="field"><label htmlFor="exchange-next">Próximo paso concreto</label><textarea id="exchange-next" disabled={disabled} value={nextStep} onChange={e=>setNextStep(e.target.value)} maxLength={600} required/></div></>:<><div className="field"><label htmlFor="exchange-word">Palabra o expresión (español o inglés)</label><input id="exchange-word" disabled={disabled} value={word} onChange={e=>setWord(e.target.value)} maxLength={120} required/></div><div className="field"><label htmlFor="exchange-context">¿Qué querías decir? (opcional)</label><textarea id="exchange-context" disabled={disabled} value={context} onChange={e=>setContext(e.target.value)} maxLength={500}/></div></>}
   <label className="pilot-check"><input type="checkbox" disabled={disabled} checked={share} onChange={e=>setShare(e.target.checked)}/>{owner?"Confirmo que quiero publicar este comentario para el estudiante.":"Quiero compartir esta palabra y su contexto con mi docente."}</label>
   <div className="pilot-actions"><button className="button-primary" disabled={saving||(!pending&&!valid)}><MessageSquare size={17}/>{saving?"Comprobando…":pending?"Reintentar misma publicación":owner?"Publicar devolución":"Compartir palabra"}</button></div>
  </form>
  {pending&&!saving?<p className="pilot-muted">Se conserva el mismo identificador para evitar publicaciones repetidas. No edites el texto hasta confirmar el resultado.</p>:null}
  {error?<p role="alert" className="notice error">{error}</p>:null}{notice?<p role="status" className="notice success"><CheckCircle2 size={17}/> {notice}</p>:null}
  {reading?<p role="status">Consultando mensajes compartidos…</p>:null}{readError?<p className="notice error" role="alert">{readError}</p>:null}
  {items?.length===0&&!reading?<p className="notice">Todavía no hay palabras ni devoluciones compartidas.</p>:null}
  {items?.map(x=><article className="pilot-sample pilot-exchange-item" key={x.id}><div className="pilot-panel-head"><strong>{x.kind==="word"?<><BookOpen size={17}/> Palabra del estudiante</>:<><MessageSquare size={17}/> Devolución del docente</>}</strong><span className="pilot-muted">{new Date(x.createdAt).toLocaleString("es-MX")}</span></div>{x.kind==="word"?<><h3>{x.word}</h3>{x.context?<p>{x.context}</p>:null}</>:<><p>{x.observation}</p><strong>{x.action==="more-evidence"?"Más evidencia":"Siguiente práctica"}</strong><p>{x.nextStep}</p></>}<p className="pilot-muted">{linked(x.sampleId)}</p></article>)}
 </section>;
}
