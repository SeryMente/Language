"use client";
import { useCallback, useEffect, useState } from "react";
import { Activity, AudioLines, CheckCircle2, ChevronRight, CircleUserRound, Cloud, FileAudio, FileBarChart2, Home, KeyRound, LogOut, Plus, RefreshCw, ShieldCheck, Sparkles, UserRound, Users, Waves } from "lucide-react";
import type { Analysis, Criterion, Segment, Session, Student } from "@/lib/domain";

type Setup = { authConfigured: boolean; driveConfigured: boolean; groqConfigured: boolean; maxAudioBytes: number };
type Tab = "overview" | "student" | "sessions" | "analysis" | "report";
type StudentForm = { name: string; targetLanguage: string; nativeLanguage: string; level: string; purpose: string; objectives: string; interests: string; criteria: Criterion[]; recording: boolean; storage: boolean; external: boolean };
const nav: Array<{ id: Tab; label: string; icon: typeof Home }> = [
  { id: "overview", label: "Resumen", icon: Home }, { id: "student", label: "Onboarding", icon: UserRound },
  { id: "sessions", label: "Sesiones", icon: AudioLines }, { id: "analysis", label: "Análisis", icon: Activity }, { id: "report", label: "Progreso", icon: FileBarChart2 },
];
async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) }, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "La operación no pudo completarse.");
  return data;
}
function Brand() {
  return <div className="brand"><div className="brand-mark">L</div><div><div className="brand-title">LEARNING LAB</div><div className="brand-subtitle">Evidence-based English</div></div></div>;
}
function Pill({ ok, label }: { ok: boolean; label: string }) {
  return <span className={"status-pill " + (ok ? "ok" : "warn")}>{ok ? "●" : "○"} {label}</span>;
}
export default function HomePage() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState("walter");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [forceChange, setForceChange] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [student, setStudent] = useState<Student | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [speakerEdits, setSpeakerEdits] = useState<Record<string, Record<string, "student" | "teacher" | "unknown">>>({});
  const [form, setForm] = useState<StudentForm>({
    name: "", targetLanguage: "", nativeLanguage: "", level: "Sin evaluar",
    purpose: "", objectives: "", interests: "", criteria: [],
    recording: false, storage: false, external: false,
  });
  const [sessionMeta, setSessionMeta] = useState<Record<1 | 2, { task: string; comparableGroup: string; recordedAt: string }>>({
    1: { task: "", comparableGroup: "conversacion-libre", recordedAt: "" },
    2: { task: "", comparableGroup: "conversacion-libre", recordedAt: "" },
  });
  const refresh = useCallback(async () => {
    const status = await api("/api/setup/status");
    setSetup(status);
    try {
      const me = await api("/api/auth/me");
      setAuthenticated(true); setUsername(me.username); setForceChange(Boolean(me.forcePasswordChange));
      const data = await api("/api/students");
      setStudents(data.students || []); setSessions(data.sessions || []); setAnalyses(data.analyses || []);
      const current = data.students?.[0] || null; setStudent(current);
      if (current) setForm({
        name: current.name, targetLanguage: current.targetLanguage, nativeLanguage: current.nativeLanguage,
        level: current.selfAssessedLevel, purpose: current.purpose, objectives: current.objectives.join("\n"),
        interests: current.interests.join(", "), criteria: current.criteria,
        recording: current.consent.recording, storage: current.consent.storage, external: current.consent.externalProcessing,
      });
    } catch { setAuthenticated(false); }
  }, []);
  // Initial async hydration; updates happen after the network response.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Error inesperado."); }
    finally { setBusy(false); }
  };
  const login = () => run(async () => {
    const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
    setAuthenticated(true); setPassword(""); setForceChange(Boolean(result.forcePasswordChange));
    if (!result.forcePasswordChange) await refresh();
  });
  const changePassword = () => run(async () => {
    await api("/api/auth/change-password", { method: "POST", body: JSON.stringify({ newPassword }) });
    setNewPassword(""); setForceChange(false); setMessage("Contraseña rotada y guardada en Drive."); await refresh();
  });
  const logout = () => run(async () => {
    await api("/api/auth/logout", { method: "POST" }); setAuthenticated(false);
    setStudent(null); setSessions([]); setAnalyses([]);
  });
  const testDrive = () => run(async () => {
    const result = await api("/api/drive/test", { method: "POST" });
    setMessage("Drive verificado: " + result.folder + ". Escritura, lectura y borrado de prueba completados."); await refresh();
  });
  const saveStudent = () => run(async () => {
    const result = await api("/api/students", {
      method: "POST",
      body: JSON.stringify({
        id: student?.id, name: form.name, targetLanguage: form.targetLanguage, nativeLanguage: form.nativeLanguage || "No especificado",
        selfAssessedLevel: form.level, purpose: form.purpose,
        objectives: form.objectives.split("\n").map((v) => v.trim()).filter(Boolean),
        interests: form.interests.split(",").map((v) => v.trim()).filter(Boolean),
        criteria: form.criteria,
        consent: { recording: form.recording, storage: form.storage, externalProcessing: form.external, acceptedAt: new Date().toISOString(), noticeVersion: "learning-lab-consent-1" },
      }),
    });
    setStudent(result.student); setMessage("Perfil y criterios persistidos en Google Drive."); await refresh();
  });
  const uploadAudio = (sequence: 1 | 2, file: File) => run(async () => {
    if (!student) throw new Error("Guarda el perfil antes de cargar audios.");
    const meta = sessionMeta[sequence];
    if (!meta.task.trim()) throw new Error("Describe la conversación o actividad de esa sesión.");
    const init = await api("/api/sessions/upload-init", { method: "POST", body: JSON.stringify({
      studentId: student.id, sequence, title: "Sesión " + sequence, task: meta.task,
      comparableGroup: meta.comparableGroup, recordedAt: meta.recordedAt || new Date().toISOString().slice(0,10), fileName: file.name,
      mimeType: file.type || "audio/mpeg", sizeBytes: file.size,
    }) });
    const chunkBytes = init.chunkBytes as number;
    let fileId: string | null = null;
    for (let start = 0; start < file.size; start += chunkBytes) {
      const end = Math.min(file.size, start + chunkBytes);
      const res = await fetch("/api/sessions/upload-part", {
        method: "POST", headers: {
          "Content-Type": "application/octet-stream", "x-upload-token": init.uploadToken,
          "x-range-start": String(start), "x-range-total": String(file.size),
        }, body: file.slice(start, end),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "El bloque de audio no se pudo guardar.");
      if (data.done && data.file?.id) fileId = data.file.id;
    }
    if (!fileId) throw new Error("Drive no confirmó la recepción del audio completo.");
    await api("/api/sessions/complete", { method: "POST", body: JSON.stringify({
      sessionId: init.sessionId, studentId: student.id, sequence, title: "Sesión " + sequence,
      task: meta.task, comparableGroup: meta.comparableGroup, recordedAt: meta.recordedAt || new Date().toISOString().slice(0,10),
      fileId, fileName: file.name, mimeType: file.type || "audio/mpeg", expectedSize: file.size,
    }) });
    setMessage("Audio de Sesión " + sequence + " cargado, descargado de vuelta y cotejado por SHA-256."); await refresh();
  });
  const transcribeSession = (id: string) => run(async () => {
    await api("/api/sessions/" + id + "/transcribe", { method: "POST", body: "{}" });
    setMessage("Whisper devolvió una transcripción real. Revisa la atribución de hablantes."); await refresh();
  });
  const confirmSpeakers = (session: Session) => run(async () => {
    const edits = speakerEdits[session.id] || {};
    await api("/api/sessions/" + session.id + "/speakers", {
      method: "POST", body: JSON.stringify({
        confirmReview: true,
        assignments: session.segments.map((s) => ({ segmentId: s.id, speaker: edits[s.id] || s.speaker })),
      }),
    });
    setMessage("Atribución de hablantes guardada."); await refresh();
  });
  const analyzeSession = (id: string) => run(async () => {
    await api("/api/sessions/" + id + "/analyze", { method: "POST", body: "{}" });
    setMessage("Análisis Groq persistido. Requiere revisión humana antes de alimentar la curva."); await refresh();
    setTab("analysis");
  });
  const updateAnalysisDraft = (analysisId: string, update: (analysis: Analysis) => Analysis) => {
    setAnalyses((current) => current.map((analysis) => analysis.id === analysisId ? update(analysis) : analysis));
  };
  const reviewAnalysis = (id: string) => run(async () => {
    const draft = analyses.find((analysis) => analysis.sessionId === id);
    if (!draft) throw new Error("No se encontró el análisis que vas a revisar.");
    if (!draft.lessonRecommendations.length) throw new Error("Añade al menos una actividad para la próxima lección.");
    await api("/api/sessions/" + id + "/review", {
      method: "POST",
      body: JSON.stringify({
        approved: true,
        findings: draft.findings.map((finding, index) => ({ index, suggested: finding.suggested, explanation: finding.explanation })),
        lessonRecommendations: draft.lessonRecommendations,
      }),
    });
    setMessage("La revisión de este caso quedó registrada. No modifica las reglas generales del método."); await refresh();
  });
  const currentSessions = sessions.filter((s) => s.studentId === student?.id).sort((a,b) => a.sequence-b.sequence);
  const currentAnalyses = analyses.filter((a) => a.studentId === student?.id);
  const page: Record<Tab, { title: string; description: string }> = {
    overview: { title: "Aprendizaje visible, evidencia primero.", description: "Solo datos persistidos y mediciones con fuente verificable." },
    student: { title: "Un plan alrededor del estudiante.", description: "Objetivos, intereses y criterios acordados con la persona." },
    sessions: { title: "Cada conversación deja evidencia.", description: "Conserva ambas sesiones, revisa hablantes y después mide." },
    analysis: { title: "De la transcripción a los hallazgos.", description: "El modelo propone; la evidencia respalda; el docente revisa." },
    report: { title: "Evidencia y próxima lección.", description: "Informe basado en hallazgos revisados; sin tasas no validadas." },
  };
  if (!authenticated) return <main className="login-screen"><section className="login-card">
    <Brand /><div className="eyebrow">Acceso privado · piloto</div><h1 className="page-title" style={{fontSize:32}}>Medir para aprender mejor.</h1>
    <p className="page-description" style={{marginBottom:24}}>Acceso del operador al expediente individual y a la evidencia de cada sesión.</p>
    <form onSubmit={(e) => { e.preventDefault(); login(); }}>
      <div className="field"><label>Usuario</label><input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></div>
      <div className="field" style={{marginTop:14}}><label>Contraseña</label><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <button className="button-primary" style={{width:"100%",marginTop:18}} disabled={busy || !password}><KeyRound size={15}/>{busy ? "Verificando…" : "Entrar"}</button>
    </form>
    <div className="notice" style={{marginTop:18}}>Sin datos de demostración. El acceso y los expedientes requieren secretos de servidor y conexión real a Drive.</div>
    {setup ? <div className="small-muted" style={{marginTop:12}}>Cuenta: {setup.authConfigured ? "configurada" : "pendiente"} · Drive: {setup.driveConfigured ? "configurado" : "pendiente"} · Groq: {setup.groqConfigured ? "configurado" : "pendiente"}</div> : null}
    {error ? <div className="notice error" style={{marginTop:12}}>{error}</div> : null}
  </section></main>;
  if (forceChange) return <main className="login-screen"><section className="login-card">
    <Brand /><div className="eyebrow">Protección de cuenta</div><h1 className="page-title" style={{fontSize:30}}>Cambia la clave inicial.</h1>
    <p className="page-description" style={{marginBottom:20}}>La contraseña temporal debe sustituirse por una clave de al menos 14 caracteres antes de abrir expedientes.</p>
    <div className="field"><label>Nueva contraseña</label><input type="password" autoComplete="new-password" value={newPassword} onChange={(e)=>setNewPassword(e.target.value)} /></div>
    <button className="button-primary" style={{width:"100%",marginTop:18}} disabled={busy || newPassword.length<14} onClick={changePassword}>Guardar contraseña nueva</button>
    <p className="small-muted" style={{marginTop:12}}>El cambio requiere escritura en el Drive privado. No se guarda localmente si Drive no está conectado.</p>
    {error ? <div className="notice error" style={{marginTop:12}}>{error}</div> : null}
  </section></main>;
  return <main className="app-shell">
    <aside className="sidebar"><Brand/><div><div className="nav-label">Espacio de trabajo</div><nav className="nav-list">{nav.map((item)=>{const Icon=item.icon;return <button key={item.id} className={"nav-button "+(tab===item.id?"active":"")} onClick={()=>setTab(item.id)}><Icon size={16}/>{item.label}</button>;})}</nav></div>
      <div className="sidebar-bottom"><div className="small-muted" style={{color:"#9fb2b3"}}>ABDF · Pilot workspace</div><div className="small-muted" style={{color:"#71888c",marginTop:5}}>Sin métricas sin fuente.</div></div>
    </aside>
    <section className="main-area">
      <header className="topbar"><div><div className="eyebrow">Learning Lab / {nav.find((n)=>n.id===tab)?.label}</div><h1 className="page-title">{page[tab].title}</h1><p className="page-description">{page[tab].description}</p></div>
        <div className="user-chip"><div className="avatar">{username.slice(0,1).toUpperCase()}</div><span>{username}</span><button aria-label="Cerrar sesión" className="button-secondary" style={{padding:8}} onClick={logout}><LogOut size={14}/></button></div>
      </header>
      <div className="no-print" style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:18}}>
        <Pill ok={Boolean(setup?.driveConfigured)} label={setup?.driveConfigured?"Drive configurado":"Drive pendiente"}/>
        <Pill ok={Boolean(setup?.groqConfigured)} label={setup?.groqConfigured?"Groq configurado":"Groq pendiente"}/>
        <Pill ok={Boolean(student?.consent.externalProcessing)} label={student?.consent.externalProcessing?"Consentimiento guardado":"Consentimiento pendiente"}/>
      </div>
      {error ? <div className="notice error" style={{marginBottom:16}}>{error}</div> : null}
      {message ? <div className="notice success" style={{marginBottom:16}}>{message}</div> : null}
      {tab==="overview" ? <>
        <div className="grid-3">
          <div className="card"><div className="card-title"><Users size={17}/>Estudiante</div><div className="metric-value">{student?.name||"Pendiente"}</div><div className="metric-label">{students.length} perfil(es) en expediente</div></div>
          <div className="card"><div className="card-title"><FileAudio size={17}/>Sesiones</div><div className="metric-value">{currentSessions.length} / 2</div><div className="metric-label">Audios originales registrados</div></div>
          <div className="card"><div className="card-title"><ShieldCheck size={17}/>Análisis revisados</div><div className="metric-value">{currentAnalyses.filter((a)=>a.reviewed).length}</div><div className="metric-label">Aprobados por docente</div></div>
        </div>
        <div className="section-heading"><div><h2>Infraestructura</h2><p>Los estados de conexión no equivalen a una prueba end-to-end.</p></div><button className="button-secondary" disabled={busy||!setup?.driveConfigured} onClick={testDrive}><RefreshCw size={14}/>Probar Drive</button></div>
        <div className="grid-2">
          <div className="card"><div className="card-title"><Cloud size={17}/>Almacenamiento privado</div><p className="card-copy">{setup?.driveConfigured?"Las credenciales OAuth están presentes. Ejecuta la prueba para comprobar acceso real.":"Faltan credenciales OAuth de Google Drive; no se declara persistencia operativa."}</p><Pill ok={Boolean(setup?.driveConfigured)} label={setup?.driveConfigured?"Credenciales presentes":"Sin conexión"}/></div>
          <div className="card"><div className="card-title"><Sparkles size={17}/>Motor de IA</div><p className="card-copy">{setup?.groqConfigured?"Clave Groq detectada en el servidor; falta probar con un audio autorizado.":"API key pendiente; no se ejecuta ninguna transcripción ficticia."}</p><Pill ok={Boolean(setup?.groqConfigured)} label={setup?.groqConfigured?"Secreto presente":"Pendiente"}/></div>
        </div>
        <div className="section-heading"><div><h2>Secuencia del piloto</h2><p>Completa el onboarding antes de cargar audios.</p></div><button className="button-primary" onClick={()=>setTab("student")}>Abrir onboarding <ChevronRight size={15}/></button></div>
        <div className="card">
          <div className="list-row"><div><div className="list-title">1. Objetivos y criterios</div><div className="list-subtitle">Propósito, intereses y criterios elegidos.</div></div><Pill ok={Boolean(student)} label={student?"Perfil existente":"Pendiente"}/></div>
          <div className="list-row"><div><div className="list-title">2. Sesión 1 y Sesión 2</div><div className="list-subtitle">Carga privada y cotejo de original.</div></div><Pill ok={currentSessions.length===2} label={currentSessions.length+" / 2"}/></div>
          <div className="list-row"><div><div className="list-title">3. Transcripción y hablantes</div><div className="list-subtitle">Whisper + revisión manual de intervenciones.</div></div><Pill ok={currentSessions.length>0&&currentSessions.every((s)=>s.speakerReviewed)} label={currentSessions.filter((s)=>s.speakerReviewed).length+" revisadas"}/></div>
        </div>
      </> : null}
      {tab==="student" ? <>
        <div className="card"><div className="card-title"><CircleUserRound size={18}/>Ficha del estudiante</div><p className="card-copy">Los objetivos expresados por el estudiante determinan qué observamos y cómo priorizamos la retroalimentación.</p>
          <div className="form-grid" style={{marginTop:18}}>
            <div className="field"><label>Nombre</label><input value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})}/></div>
            <div className="field"><label>Idioma objetivo</label><input value={form.targetLanguage} onChange={(e)=>setForm({...form,targetLanguage:e.target.value})}/></div>
            <div className="field"><label>Idioma nativo</label><input value={form.nativeLanguage} onChange={(e)=>setForm({...form,nativeLanguage:e.target.value})} placeholder="Por definir con el estudiante"/></div>
            <div className="field"><label>Nivel autoestimado</label><select value={form.level} onChange={(e)=>setForm({...form,level:e.target.value})}>{["Sin evaluar","Principiante","Básico","Intermedio","Intermedio alto","Avanzado"].map((v)=><option key={v}>{v}</option>)}</select></div>
            <div className="field full"><label>¿Qué quiere lograr con las conversaciones?</label><textarea value={form.purpose} onChange={(e)=>setForm({...form,purpose:e.target.value})} placeholder="Situaciones concretas en las que quiere comunicarse mejor…"/></div>
            <div className="field full"><label>Objetivos medibles (uno por línea)</label><textarea value={form.objectives} onChange={(e)=>setForm({...form,objectives:e.target.value})} placeholder={"Ejemplo: explicar mis responsabilidades en reuniones.\nEjemplo: sostener una conversación informal de 10 minutos."}/></div>
            <div className="field full"><label>Intereses y temas (separados por coma)</label><input value={form.interests} onChange={(e)=>setForm({...form,interests:e.target.value})} placeholder="Trabajo, viajes, música, tecnología…"/></div>
          </div>
        </div>
        <div className="section-heading"><div><h2>Criterios acordados con el alumno</h2><p>El sistema no propone categorías, escalas, prioridades ni unidades. Registra únicamente las que ustedes definan.</p></div><button className="button-secondary" onClick={()=>setForm({...form,criteria:[...form.criteria,{id:"custom-"+Date.now().toString(36),title:"",definition:"",priority:"",unit:""}]})}><Plus size={14}/>Añadir criterio</button></div>
        <div className="grid-2">{form.criteria.map((criterion)=><div className="card" key={criterion.id}>
          <div className="field"><label>Nombre</label><input value={criterion.title} onChange={(e)=>setForm({...form,criteria:form.criteria.map((c)=>c.id===criterion.id?{...c,title:e.target.value}:c)})}/></div>
          <div className="field" style={{marginTop:10}}><label>Definición y evidencia a observar</label><textarea value={criterion.definition} onChange={(e)=>setForm({...form,criteria:form.criteria.map((c)=>c.id===criterion.id?{...c,definition:e.target.value}:c)})}/></div>
          <div className="form-grid" style={{marginTop:10}}><div className="field"><label>Prioridad acordada</label><input value={criterion.priority} onChange={(e)=>setForm({...form,criteria:form.criteria.map((c)=>c.id===criterion.id?{...c,priority:e.target.value}:c)})} /></div><div className="field"><label>Unidad</label><input value={criterion.unit} onChange={(e)=>setForm({...form,criteria:form.criteria.map((c)=>c.id===criterion.id?{...c,unit:e.target.value}:c)})}/></div></div>
        </div>)}</div>
        <div className="section-heading"><div><h2>Consentimiento y custodia</h2><p>Marca cada aceptación después de obtenerla del estudiante.</p></div></div>
        <div className="card">
          <label className="list-row"><span><div className="list-title">Grabación y evaluación de sesiones</div><div className="list-subtitle">El estudiante conoce y acepta el propósito.</div></span><input type="checkbox" checked={form.recording} onChange={(e)=>setForm({...form,recording:e.target.checked})}/></label>
          <label className="list-row"><span><div className="list-title">Almacenamiento privado en Google Drive</div><div className="list-subtitle">Audios y reportes no serán públicos ni subidos a Git.</div></span><input type="checkbox" checked={form.storage} onChange={(e)=>setForm({...form,storage:e.target.checked})}/></label>
          <label className="list-row"><span><div className="list-title">Transcripción y análisis mediante Groq</div><div className="list-subtitle">Audio enviado a tercero para los procesos aceptados.</div></span><input type="checkbox" checked={form.external} onChange={(e)=>setForm({...form,external:e.target.checked})}/></label>
          <div className="notice" style={{marginTop:14}}>No marques aceptaciones que no hayan sido otorgadas explícitamente.</div>
          <div className="form-actions"><button className="button-primary" disabled={busy||!form.name.trim()||!form.targetLanguage.trim()||!form.storage||!form.criteria.length||form.criteria.some((c)=>!c.title.trim()||!c.definition.trim()||!c.priority.trim()||!c.unit.trim())} onClick={()=>run(saveStudent)}>Guardar perfil en Drive <ChevronRight size={15}/></button></div>
        </div>
      </> : null}
      {tab==="sessions" ? <>
        {!student ? <div className="empty-state"><strong>Primero crea el perfil</strong>Los audios se asocian a un expediente y su consentimiento.</div> : <>
          <div className="notice">Carga cada original a Drive privado. El servidor descarga el archivo y coteja tamaño y SHA-256 antes de registrar la sesión. Bloques de 4 MB.</div>
          <div className="grid-2" style={{marginTop:16}}>{([1,2] as const).map((sequence)=>{
            const existing=currentSessions.find((s)=>s.sequence===sequence); const meta=sessionMeta[sequence];
            return <div className="card" key={sequence}>
              <div className="card-title"><FileAudio size={18}/>Sesión {sequence}<Pill ok={Boolean(existing)} label={existing?"Original registrado":"Pendiente"}/></div>
              {!existing ? <>
                <div className="field" style={{marginTop:14}}><label>Descripción de la conversación</label><textarea value={meta.task} onChange={(e)=>setSessionMeta({...sessionMeta,[sequence]:{...meta,task:e.target.value}})} placeholder="¿Qué actividad o conversación realizaron?"/></div>
                <div className="field" style={{marginTop:10}}><label>Grupo de comparabilidad</label><input value={meta.comparableGroup} onChange={(e)=>setSessionMeta({...sessionMeta,[sequence]:{...meta,comparableGroup:e.target.value}})}/></div>
                <div className="field" style={{marginTop:10}}><label>Fecha de grabación</label><input type="date" value={meta.recordedAt} onChange={(e)=>setSessionMeta({...sessionMeta,[sequence]:{...meta,recordedAt:e.target.value}})}/></div>
                <div className="field" style={{marginTop:14}}><label>Audio original</label><input type="file" accept="audio/*" disabled={busy||!setup?.driveConfigured||!student.consent.recording||!student.consent.storage} onChange={(e)=>{const f=e.target.files?.[0];if(f)uploadAudio(sequence,f);e.currentTarget.value="";}}/><div className="small-muted">Límite configurado: {Math.round((setup?.maxAudioBytes||0)/1048576)} MB.</div></div>
              </> : <>
                <div className="list-title" style={{marginTop:16}}>{existing.fileName}</div><div className="list-subtitle">{(existing.sizeBytes/1048576).toFixed(2)} MB · SHA-256 {existing.sha256.slice(0,16)}…</div>
                <div className="form-actions"><Pill ok={Boolean(existing.transcriptText)} label={existing.transcriptText?"Transcrito":"Pendiente de Whisper"}/><Pill ok={existing.speakerReviewed} label={existing.speakerReviewed?"Hablantes revisados":"Hablantes pendientes"}/></div>
                {!existing.transcriptText ? <button className="button-primary" style={{marginTop:12}} disabled={busy||!setup?.groqConfigured||!student.consent.externalProcessing} onClick={()=>transcribeSession(existing.id)}><Waves size={14}/>Transcribir con Whisper</button>:null}
              </>}
            </div>;
          })}</div>
          <div className="section-heading"><div><h2>Revisión de hablantes</h2><p>Whisper no atribuye de forma fiable cada intervención.</p></div></div>
          {currentSessions.filter((s)=>s.transcriptText).map((session)=><div className="card" key={session.id} style={{marginBottom:14}}>
            <div className="card-title">Sesión {session.sequence} · {session.segments.length} segmentos</div>
            <div className="notice" style={{marginTop:10}}>Asigna cada intervención a estudiante, docente o desconocido. Lo desconocido queda fuera de las métricas del estudiante.</div>
            {session.segments.map((segment:Segment)=><div className="segment-row" key={segment.id}>
              <div className="segment-time">{segment.start.toFixed(1)}s</div><div className="segment-text">{segment.text}</div>
              <select value={speakerEdits[session.id]?.[segment.id]||segment.speaker} onChange={(e)=>setSpeakerEdits({...speakerEdits,[session.id]:{...(speakerEdits[session.id]||{}),[segment.id]:e.target.value as "student"|"teacher"|"unknown"}})}>
                <option value="unknown">Sin atribuir</option><option value="student">Estudiante</option><option value="teacher">Docente</option>
              </select>
            </div>)}
            <div className="form-actions"><button className="button-primary" disabled={busy} onClick={()=>confirmSpeakers(session)}><CheckCircle2 size={14}/>Confirmar hablantes</button><Pill ok={session.speakerReviewed} label={session.speakerReviewed?"Confirmado":"Pendiente"}/></div>
          </div>)}
        </>}
      </> : null}
      {tab==="analysis" ? <>
        {currentSessions.map((session)=>{
          const analysis=currentAnalyses.find((a)=>a.sessionId===session.id);
          return <div className="card" key={session.id} style={{marginBottom:14}}>
            <div className="card-title">Sesión {session.sequence}<Pill ok={Boolean(analysis?.reviewed)} label={analysis?.reviewed?"Revisado":analysis?"Revisión pendiente":"Sin analizar"}/></div>
            {analysis ? <>
              <p className="card-copy">{analysis.summary}</p>
              <div className="grid-3" style={{marginTop:14}}>{student?.criteria.map((criterion)=><div className="card" style={{boxShadow:"none"}} key={criterion.id}><div className="small-muted">{criterion.title}</div><div className="metric-value">{analysis.findings.filter((f)=>f.criterionId===criterion.id).length}</div><div className="metric-label">hallazgos propuestos en esta muestra</div></div>)}</div>
              <div className="section-heading"><div><h2>Hallazgos con evidencia</h2><p>{analysis.findings.length} observaciones propuestas por IA, vinculadas a segmentos y citas.</p></div></div>
              <div className="section-heading"><div><h2>Revisión docente de este caso</h2><p>La IA no clasifica el hallazgo. Revisa el fragmento y edita la observación antes de confirmarla.</p></div></div>
              {analysis.findings.map((f,i)=><div className="card" key={i} style={{marginTop:10,boxShadow:"none"}}>
                <div className="list-title">{f.observed}</div>
                <div className="list-subtitle">{session.segments.find((s)=>s.id===f.segmentId)?.text || "Segmento no disponible"} · {f.timestamp.toFixed(1)} s</div>
                <div className="form-grid" style={{marginTop:12}}>
                  <div className="field"><label>Propuesta descriptiva · sin categoría metodológica</label><div className="small-muted">La IA no decide si esta observación constituye un error ni cómo debe clasificarse.</div></div>
                  <div className="field"><label>Alternativa sugerida · editable</label><input disabled={analysis.reviewed} value={f.suggested} onChange={(e)=>updateAnalysisDraft(analysis.id,(a)=>({...a,findings:a.findings.map((item,index)=>index===i?{...item,suggested:e.target.value}:item)}))}/></div>
                  <div className="field full"><label>Explicación provisional · editable por el docente</label><textarea disabled={analysis.reviewed} value={f.explanation} onChange={(e)=>updateAnalysisDraft(analysis.id,(a)=>({...a,findings:a.findings.map((item,index)=>index===i?{...item,explanation:e.target.value}:item)}))}/></div>
                </div>
              </div>)}
              <div className="section-heading"><div><h2>Borrador para la próxima lección</h2><p>Propuesta editable para este alumno; el formato no constituye una plantilla didáctica ratificada.</p></div><button className="button-secondary" disabled={analysis.reviewed} onClick={()=>updateAnalysisDraft(analysis.id,(a)=>({...a,lessonRecommendations:[...a.lessonRecommendations,{title:"",description:"",criterionIds:[],successMeasure:""}]}))}>Añadir borrador en blanco</button></div>
              {analysis.lessonRecommendations.map((lesson,i)=><div className="card" key={i} style={{marginTop:10,boxShadow:"none"}}>
                <div className="field"><label>Título del borrador</label><input disabled={analysis.reviewed} value={lesson.title} onChange={(e)=>updateAnalysisDraft(analysis.id,(a)=>({...a,lessonRecommendations:a.lessonRecommendations.map((item,index)=>index===i?{...item,title:e.target.value}:item)}))}/></div>
                <div className="field" style={{marginTop:10}}><label>Descripción del borrador</label><textarea disabled={analysis.reviewed} value={lesson.description} onChange={(e)=>updateAnalysisDraft(analysis.id,(a)=>({...a,lessonRecommendations:a.lessonRecommendations.map((item,index)=>index===i?{...item,description:e.target.value}:item)}))}/></div>
                <div className="field" style={{marginTop:10}}><label>Medida de éxito (opcional; definir solo si aplica)</label><input disabled={analysis.reviewed} value={lesson.successMeasure} onChange={(e)=>updateAnalysisDraft(analysis.id,(a)=>({...a,lessonRecommendations:a.lessonRecommendations.map((item,index)=>index===i?{...item,successMeasure:e.target.value}:item)}))}/></div>
                <div className="small-muted" style={{marginTop:8}}>Criterios: {lesson.criterionIds.map((id)=>student?.criteria.find((criterion)=>criterion.id===id)?.title || id).join(", ") || "Sin criterio asignado"}</div>
              </div>)}
              {!analysis.reviewed ? <button className="button-primary" style={{marginTop:14}} disabled={busy||!analysis.lessonRecommendations.length||analysis.lessonRecommendations.some((lesson)=>lesson.title.trim().length<2||lesson.description.trim().length<5)} onClick={()=>reviewAnalysis(session.id)}>Guardar revisión de este caso</button>:<Pill ok={true} label="Hallazgos y lección aprobados"/>}
            </> : <div style={{marginTop:14}}><p className="card-copy">Requiere transcripción, revisión de hablantes y criterios guardados.</p><button className="button-primary" disabled={busy||!session.speakerReviewed||!setup?.groqConfigured||!student?.consent.externalProcessing} onClick={()=>analyzeSession(session.id)}><Sparkles size={14}/>Analizar con Groq</button></div>}
          </div>;
        })}
        {!currentSessions.length ? <div className="empty-state"><strong>No hay sesiones</strong>Carga los audios para comenzar el análisis.</div>:null}
      </> : null}
      {tab==="report" ? <>
        <div className="card" style={{marginBottom:18}}>
          <div className="card-title"><FileBarChart2 size={18}/>Informe de sesión y próxima lección<button className="button-secondary no-print" onClick={()=>window.print()}>Imprimir / PDF</button></div>
          <p className="card-copy">Incluye hallazgos y borradores revisados para este caso. No presenta tasas ni progreso longitudinal sin reglas de medición aprobadas.</p>
          <div className="grid-3" style={{marginTop:18}}><div><div className="metric-value">{student?.name||"—"}</div><div className="metric-label">Estudiante</div></div><div><div className="metric-value">{currentSessions.length}</div><div className="metric-label">Sesiones</div></div><div><div className="metric-value">{currentAnalyses.filter((a)=>a.reviewed).length}</div><div className="metric-label">Análisis aprobados</div></div></div>
          <div className="only-print small-muted">Learning Lab · Reporte basado en evidencia revisada</div>
        </div>
        {currentAnalyses.filter((a)=>a.reviewed).map((analysis)=><div className="card" key={analysis.id} style={{marginBottom:16}}><div className="card-title">Sesión {currentSessions.find((s)=>s.id===analysis.sessionId)?.sequence} · Evidencia revisada</div><p className="card-copy">{analysis.summary}</p><div className="section-heading"><div><h2>Hallazgos revisados</h2><p>Observaciones con cita y referencia temporal.</p></div></div>{analysis.findings.map((finding,i)=><div className="list-row" key={i}><div><div className="list-title">{finding.observed} → {finding.suggested || "Sin corrección"}</div><div className="list-subtitle">{finding.explanation} · {finding.timestamp.toFixed(1)}s · {currentSessions.find((s)=>s.id===analysis.sessionId)?.segments.find((segment)=>segment.id===finding.segmentId)?.text || "Segmento no disponible"}</div></div></div>)}<div className="section-heading"><div><h2>Propuesta revisada para este caso</h2><p>Derivada de evidencia revisada y objetivos del alumno.</p></div></div>{analysis.lessonRecommendations.map((lesson,i)=><div className="list-row" key={i}><div><div className="list-title">{lesson.title}</div><div className="list-subtitle">{lesson.description} · Éxito: {lesson.successMeasure}</div></div></div>)}</div>)}
        <div className="notice">La comparación longitudinal y las tasas están deshabilitadas hasta validar denominadores y muestras comparables. El informe muestra hallazgos y planes revisados.</div>
      </> : null}
      <footer className="small-muted" style={{marginTop:30,borderTop:"1px solid var(--line)",paddingTop:16}}>Learning Lab · Datos privados · Sin resultados cuando faltan fuentes, denominadores o revisión humana.</footer>
    </section>
    {busy ? <div className="toast">Procesando operación. No cierres la ventana.</div>:null}
  </main>;
}
