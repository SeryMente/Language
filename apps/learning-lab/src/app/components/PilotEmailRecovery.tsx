"use client";
import Link from "next/link";
import {ArrowLeft,ArrowRight,CheckCircle,Circle,Eye,EyeOff,Lock,Mail,ShieldCheck} from "lucide-react";
import {useEffect,useRef,useState,type ReactNode} from "react";

type Role="owner"|"student";
type Lang="es"|"en";
type Availability="checking"|"enabled"|"disabled";
const rolePath=(role:Role)=>role==="owner"?"/expediente":"/practica";
const text={
 es:{security:"Centro de seguridad",step1:"01 · Verificación",step2:"02 · Nueva contraseña",requestTitle:"Recupera tu acceso",requestIntro:"Introduce tu usuario o correo registrado. Te enviaremos un enlace seguro para elegir una nueva contraseña.",owner:"Acceso docente",student:"Acceso estudiante",identifier:"Usuario o correo registrado",send:"Enviar enlace seguro",sending:"Enviando solicitud…",sentTitle:"Revisa tu correo",sent:"Si existe una cuenta habilitada con estos datos, recibirás un enlace de recuperación. Revisa también la carpeta de correo no deseado.",sentHint:"El enlace caduca en 15 minutos. No compartas el código.",another:"Usar otros datos",resend:"Solicitar otro enlace",wait:"Espera",haveCode:"Ya tengo un enlace o código",back:"Volver al inicio de sesión",checking:"Comprobando disponibilidad…",unavailable:"La recuperación por correo no está disponible en este momento. Contacta con el administrador de ABDF.",resetTitle:"Elige una nueva contraseña",resetIntro:"Crea una contraseña personal que no utilices en otros servicios. Tus sesiones anteriores se cerrarán.",code:"Código de recuperación",codeHint:"Pega el código recibido por correo.",linkReady:"Enlace de recuperación recibido",linkHint:"Puedes continuar sin volver a introducir el código.",otherCode:"Usar otro código",password:"Nueva contraseña",confirm:"Confirmar contraseña",show:"Mostrar contraseña",hide:"Ocultar contraseña",min:"Al menos 8 caracteres",match:"Las contraseñas coinciden",tip:"Recomendamos una frase larga y única. No uses nombres, contraseñas conocidas ni datos personales.",submit:"Restablecer contraseña",submitting:"Restableciendo…",done:"Contraseña actualizada",doneHint:"Tu nueva contraseña está lista. Las sesiones anteriores ya no son válidas. Inicia sesión de nuevo.",login:"Ir al inicio de sesión",newRequest:"Solicitar otro enlace",genericError:"No se pudo completar la operación. Inténtalo de nuevo.",weak:"Esta contraseña es demasiado común o fácil de adivinar. Elige una frase única y más larga.",invalid:"El enlace o código no es válido, ha caducado o ya se utilizó. Solicita otro enlace si es necesario.",rate:"Demasiados intentos. Espera antes de volver a intentar.",private:"El código y tu contraseña nunca se muestran en el correo como contraseña nueva ni se registran en esta página.",privacy:"Recuperación privada · Enlaces de un solo uso"},
 en:{security:"Security centre",step1:"01 · Verification",step2:"02 · New password",requestTitle:"Recover your access",requestIntro:"Enter your registered username or email. We'll send a secure link so you can choose a new password.",owner:"Teacher access",student:"Student access",identifier:"Registered username or email",send:"Send secure link",sending:"Requesting link…",sentTitle:"Check your inbox",sent:"If an eligible account matches these details, you'll receive a recovery link. Check your spam folder too.",sentHint:"The link expires in 15 minutes. Keep the code private.",another:"Use different details",resend:"Request another link",wait:"Wait",haveCode:"I already have a link or code",back:"Back to sign in",checking:"Checking availability…",unavailable:"Email recovery is currently unavailable. Contact your ABDF administrator.",resetTitle:"Choose a new password",resetIntro:"Create a personal password you don't use anywhere else. Your previous sessions will be signed out.",code:"Recovery code",codeHint:"Paste the code from your email.",linkReady:"Recovery link received",linkHint:"You can continue without typing the code again.",otherCode:"Use a different code",password:"New password",confirm:"Confirm password",show:"Show password",hide:"Hide password",min:"At least 8 characters",match:"Passwords match",tip:"A long, unique passphrase is best. Avoid names, common passwords and personal details.",submit:"Reset password",submitting:"Resetting…",done:"Password updated",doneHint:"Your new password is ready. Previous sessions are no longer valid. Sign in again.",login:"Go to sign in",newRequest:"Request another link",genericError:"We couldn't complete the operation. Please try again.",weak:"This password is too common or easy to guess. Choose a longer, unique passphrase.",invalid:"This link or code is invalid, expired or already used. Request another link if needed.",rate:"Too many attempts. Wait before trying again.",private:"Only choose your new password here. Never send it by email or share your recovery code.",privacy:"Private recovery · One-time links"}
} as const;

class HttpError extends Error{constructor(readonly status:number){super("Recovery request failed");}}
async function post(path:string,data:unknown){
 const r=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
 const v=await r.json();if(!r.ok||!v.ok)throw new HttpError(r.status);return v;
}
function useRecoveryAvailability(){
 const [state,setState]=useState<Availability>("checking");
 useEffect(()=>{const controller=new AbortController();fetch("/api/auth/recovery/request",{cache:"no-store",signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();const v=await r.json();if(!controller.signal.aborted)setState(v.enabled===true?"enabled":"disabled");}).catch(()=>{if(!controller.signal.aborted)setState("disabled");});return()=>controller.abort();},[]);
 return state;
}
function errorText(e:unknown,lang:Lang){
 const t=text[lang];if(!(e instanceof HttpError))return t.genericError;
 return e.status===422?t.weak:e.status===429?t.rate:e.status===403?t.invalid:e.status===503?t.unavailable:t.genericError;
}
function Shell({lang,setLang,step,children,back}:{lang:Lang;setLang:(v:Lang)=>void;step:1|2;children:ReactNode;back:string}){
 const t=text[lang];
 return <main className="recovery-shell" lang={lang}><section className="recovery-card" data-step={step} aria-labelledby="recovery-title">
  <header className="recovery-header"><Link href="/" className="recovery-logo" aria-label="ABDF Language Lab"><span className="abdf-brand-art" aria-hidden="true"/></Link><div className="recovery-languages" aria-label={lang==="es"?"Idioma":"Language"}><button type="button" aria-pressed={lang==="es"} onClick={()=>setLang("es")}>ES</button><button type="button" aria-pressed={lang==="en"} onClick={()=>setLang("en")}>EN</button></div></header>
  <div className="recovery-kicker"><ShieldCheck size={16} aria-hidden="true"/><span>{t.security}</span></div>
  <div className="recovery-steps" aria-label={lang==="es"?"Progreso de recuperación":"Recovery progress"}><span className={step===1?"current":"complete"} aria-current={step===1?"step":undefined}>{t.step1}</span><span className={step===2?"current":""} aria-current={step===2?"step":undefined}>{t.step2}</span></div>
  {children}
  <footer className="recovery-footer"><Link href={back} className="recovery-back"><ArrowLeft size={16} aria-hidden="true"/>{t.back}</Link><span><Lock size={13} aria-hidden="true"/>{t.privacy}</span></footer>
 </section></main>;
}
function Status({children,kind="info"}:{children:ReactNode;kind?:"info"|"error"|"success"}){
 return <div className={"recovery-status "+kind} role={kind==="error"?"alert":"status"}>{children}</div>;
}
function AvailabilityNotice({state,lang}:{state:Availability;lang:Lang}){
 return state==="enabled"?null:<Status kind={state==="disabled"?"error":"info"}>{state==="checking"?text[lang].checking:text[lang].unavailable}</Status>;
}
export function RecoveryRequest({role}:{role:Role}){
 const [lang,setLang]=useState<Lang>(role==="student"?"en":"es"),[identifier,setIdentifier]=useState(""),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[seconds,setSeconds]=useState(0);
 const availability=useRecoveryAvailability(),lock=useRef(false),t=text[lang];
 useEffect(()=>{if(!seconds)return;const timer=window.setTimeout(()=>setSeconds(v=>Math.max(0,v-1)),1000);return()=>window.clearTimeout(timer);},[seconds]);
 async function send(){
  if(lock.current||availability!=="enabled"||!identifier.trim()||seconds>0)return;
  lock.current=true;setBusy(true);setError("");
  try{await post("/api/auth/recovery/request",{role,identifier});setSent(true);setSeconds(45);}catch(e){setError(errorText(e,lang));}
  finally{lock.current=false;setBusy(false);}
 }
 return <Shell lang={lang} setLang={setLang} step={1} back={rolePath(role)}>
  <div className="recovery-intro"><div className="recovery-icon"><Mail size={25} aria-hidden="true"/></div><div className="recovery-role">{role==="owner"?t.owner:t.student}</div><h1 id="recovery-title">{sent?t.sentTitle:t.requestTitle}</h1><p>{sent?t.sent:t.requestIntro}</p></div>
  <AvailabilityNotice state={availability} lang={lang}/>
  {availability==="enabled"&&(!sent?<form className="recovery-form" onSubmit={e=>{e.preventDefault();void send();}}>
    <div className="recovery-field"><label htmlFor="recovery-identifier">{t.identifier}</label><input id="recovery-identifier" value={identifier} onChange={e=>setIdentifier(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} required disabled={busy}/></div>
    <button className="recovery-primary" disabled={busy||!identifier.trim()||seconds>0}>{busy?t.sending:seconds>0?t.wait+" "+seconds+" s":t.send}<ArrowRight size={17} aria-hidden="true"/></button>
   </form>:<div className="recovery-sent"><Status kind="success"><CheckCircle size={20} aria-hidden="true"/><span>{t.sentHint}</span></Status><button type="button" className="recovery-secondary" disabled={busy||seconds>0} onClick={()=>void send()}>{busy?t.sending:seconds>0?t.wait+" "+seconds+" s":t.resend}</button><button type="button" className="recovery-text-button" onClick={()=>{setSent(false);setIdentifier("");setError("");}}>{t.another}</button></div>)}
  {error&&<Status kind="error">{error}</Status>}
  {availability==="enabled"&&<Link href={"/restablecer?lang="+lang+"&role="+role} className="recovery-alt">{t.haveCode}<ArrowRight size={15} aria-hidden="true"/></Link>}
 </Shell>;
}
function PasswordField({id,label,value,onChange,disabled,lang}:{id:string;label:string;value:string;onChange:(v:string)=>void;disabled:boolean;lang:Lang}){
 const [visible,setVisible]=useState(false),t=text[lang];
 return <div className="recovery-field"><label htmlFor={id}>{label}</label><div className="recovery-password"><input id={id} type={visible?"text":"password"} autoComplete="new-password" spellCheck={false} value={value} onChange={e=>onChange(e.target.value)} minLength={8} maxLength={200} required disabled={disabled}/><button type="button" className="recovery-eye" aria-label={visible?t.hide:t.show} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>}</button></div></div>;
}
export function RecoveryComplete(){
 const [lang,setLang]=useState<Lang>("es"),[roleHint,setRoleHint]=useState<Role>("student"),[token,setToken]=useState(""),[linked,setLinked]=useState(false),[pw,setPw]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[done,setDone]=useState<Role|null>(null),[error,setError]=useState("");
 const lock=useRef(false),generation=useRef(0),availability=useRecoveryAvailability(),t=text[lang];
 useEffect(()=>{
  let live=true;
  const readLink=()=>{const raw=window.location.hash.slice(1),params=new URLSearchParams(window.location.search),language=params.get("lang"),role=params.get("role");
   if(raw||language||role)window.history.replaceState(null,"",window.location.pathname);
   if(!live)return;
   if(language==="en"||language==="es")setLang(language);
   if(role==="owner"||role==="student")setRoleHint(role);
   if(raw){generation.current++;setPw("");setConfirm("");setDone(null);setBusy(false);lock.current=false;setError("");if(/^[A-Za-z0-9_-]{43}$/.test(raw)){setToken(raw);setLinked(true);}else{setToken("");setLinked(false);}}
  };
  const clear=()=>{generation.current++;lock.current=false;setToken("");setLinked(false);setPw("");setConfirm("");setBusy(false);};
  queueMicrotask(readLink);window.addEventListener("hashchange",readLink);window.addEventListener("pagehide",clear);
  return()=>{live=false;generation.current++;window.removeEventListener("hashchange",readLink);window.removeEventListener("pagehide",clear);};
 },[]);
 async function finish(){
  if(lock.current||availability!=="enabled"||pw.length<8||pw!==confirm||!/^[A-Za-z0-9_-]{43}$/.test(token.trim()))return;
  lock.current=true;setBusy(true);setError("");const epoch=generation.current;
  try{const v=await post("/api/auth/recovery/complete",{token:token.trim(),newPassword:pw,confirmPassword:confirm});if(epoch===generation.current){setDone(v.role==="owner"?"owner":"student");setToken("");setLinked(false);}}
  catch(e){if(epoch===generation.current){setError(errorText(e,lang));if(e instanceof HttpError&&e.status===403){setToken("");setLinked(false);}}}
  finally{if(epoch===generation.current){setPw("");setConfirm("");setBusy(false);lock.current=false;}}
 }
 const ready=pw.length>=8&&pw===confirm&&/^[A-Za-z0-9_-]{43}$/.test(token.trim());
 return <Shell lang={lang} setLang={setLang} step={2} back={rolePath(done??roleHint)}>
  <div className="recovery-intro"><div className={"recovery-icon"+(done?" success":"")}>{done?<CheckCircle size={26} aria-hidden="true"/>:<Lock size={25} aria-hidden="true"/>}</div><h1 id="recovery-title">{done?t.done:t.resetTitle}</h1><p>{done?t.doneHint:t.resetIntro}</p></div>
  {done?<Link href={rolePath(done)} className="recovery-primary">{t.login}<ArrowRight size={17} aria-hidden="true"/></Link>:<>
   <AvailabilityNotice state={availability} lang={lang}/>
   {availability==="enabled"&&<form className="recovery-form" onSubmit={e=>{e.preventDefault();void finish();}}>
    {linked?<Status kind="success"><CheckCircle size={20} aria-hidden="true"/><div><strong>{t.linkReady}</strong><p>{t.linkHint}</p><button type="button" className="recovery-text-button" disabled={busy} onClick={()=>{setLinked(false);setToken("");}}>{t.otherCode}</button></div></Status>:<div className="recovery-field"><label htmlFor="recovery-code">{t.code}</label><input id="recovery-code" type="password" value={token} onChange={e=>setToken(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={43} required disabled={busy} aria-describedby="recovery-code-hint"/><small id="recovery-code-hint">{t.codeHint}</small></div>}
    <PasswordField id="recovery-password" label={t.password} value={pw} onChange={setPw} disabled={busy} lang={lang}/>
    <PasswordField id="recovery-confirm" label={t.confirm} value={confirm} onChange={setConfirm} disabled={busy} lang={lang}/>
    <div className="recovery-checklist" aria-live="polite"><span className={pw.length>=8?"met":""}>{pw.length>=8?<CheckCircle size={15} aria-hidden="true"/>:<Circle size={15} aria-hidden="true"/>}{t.min}</span><span className={!!pw&&pw===confirm?"met":""}>{!!pw&&pw===confirm?<CheckCircle size={15} aria-hidden="true"/>:<Circle size={15} aria-hidden="true"/>}{t.match}</span></div>
    <p className="recovery-tip">{t.tip}</p>
    <button className="recovery-primary" disabled={busy||!ready}>{busy?t.submitting:t.submit}<ArrowRight size={17} aria-hidden="true"/></button>
   </form>}
   {error&&<Status kind="error">{error}</Status>}
   <Link href={"/recuperar?role="+roleHint} className="recovery-alt">{t.newRequest}<ArrowRight size={15} aria-hidden="true"/></Link>
  </>}
 </Shell>;
}
