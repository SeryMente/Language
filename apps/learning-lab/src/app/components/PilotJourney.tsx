type Role = "student" | "owner";

const studentLinks = [
  {href:"#goals-heading",glyph:"objetivo",title:"Objetivos",description:"Conoce lo que trabajas con tu docente."},
  {href:"#practice-evidence",glyph:"grabar",title:"Prácticas y grabaciones",description:"Practica, escucha y comparte tus propias historias."},
  {href:"#exchange-heading",glyph:"mensajes",title:"Conversación",description:"Consulta tus dudas y las respuestas de tu docente."},
  {href:"#history-heading",glyph:"expediente",title:"Sesiones",description:"Consulta las evidencias de tu aprendizaje."},
  {href:"#report-heading",glyph:"seguimiento",title:"Informe",description:"Consulta los resultados que tu docente haya publicado."},
] as const;

const ownerLinks = [
  {href:"#history-heading",glyph:"expediente",title:"Sesiones",description:"Revisa las grabaciones originales y su procedencia."},
  {href:"#d02-heading",glyph:"laboratorio",title:"Evaluación",description:"Revisa evidencia, calcula resultados y prepara el informe."},
  {href:"#goals-heading",glyph:"objetivo",title:"Objetivos",description:"Define y revisa los criterios de aprendizaje."},
  {href:"#practice-evidence",glyph:"muestras",title:"Prácticas y grabaciones",description:"Escucha las aportaciones del estudiante."},
  {href:"#exchange-heading",glyph:"mensajes",title:"Conversación",description:"Responde dudas y comparte retroalimentación."},
] as const;

/** Composition only: no new routes, data access, permissions or measurement. */
export function PilotJourney({role}:{role:Role}) {
  const student=role==="student";
  const links=student?studentLinks:ownerLinks;
  return <section className="pilot-journey" aria-label={student?"Inicio de aprendizaje":"Inicio de evaluación"}>
    <div className="pilot-journey-hero">
      <div className="pilot-journey-copy">
        <span className="pilot-journey-kicker">{student?"APRENDIZAJE PERSONAL":"LABORATORIO DOCENTE"}</span>
        <h2>{student?"Tu voz, tu aprendizaje.":"De la conversación a la evidencia."}</h2>
        <p>{student?"Avanza a partir de tus propias historias, con objetivos claros y el acompañamiento de tu docente.":"Escucha los originales, revisa las observaciones y prepara resultados que puedas explicar con evidencia."}</p>
        <a className="pilot-journey-primary" href={student?"#practice-evidence":"#history-heading"}>
          <span aria-hidden="true" className="abdf-icon" data-glyph={student?"grabar":"expediente"}/>
          {student?"Ir a prácticas":"Revisar sesiones"}
          <span aria-hidden="true">→</span>
        </a>
      </div>
      <div className="pilot-journey-note">
        <span className="pilot-journey-orbit" aria-hidden="true"><span className="abdf-icon" data-glyph={student?"objetivo":"laboratorio"}/></span>
        <span>{student?"Un paso a la vez":"Evidencia antes de medición"}</span>
        <small>{student?"Tus resultados se muestran cuando han sido revisados.":"Los resultados privados no se publican sin revisión."}</small>
      </div>
    </div>
    <nav aria-label="Secciones de aprendizaje" className="pilot-section-nav pilot-journey-nav">
      {links.map(link=><a key={link.href} href={link.href}>
        <span className="pilot-journey-icon" aria-hidden="true"><span className="abdf-icon" data-glyph={link.glyph}/></span>
        <span className="pilot-journey-link-text"><strong>{link.title}</strong><small>{link.description}</small></span>
        <span className="pilot-journey-arrow" aria-hidden="true">→</span>
      </a>)}
    </nav>
  </section>;
}
