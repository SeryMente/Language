import type {StudentJourneyState} from "@/lib/pilot-practice-task";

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

const studentActions:Record<StudentJourneyState,{href:string;glyph:string;label:string;description:string;note:string;detail:string}>={
 consult:{href:"#practice-evidence",glyph:"grabar",label:"Ir a prácticas",description:"Avanza a partir de tus propias historias, con objetivos claros y el acompañamiento de tu docente.",note:"Un paso a la vez",detail:"El estado de tu expediente puede estar pendiente de confirmación."},
 initial:{href:"#practice-evidence",glyph:"grabar",label:"Preparar mi relato",description:"Empieza con un relato breve en español. Puedes escucharlo antes de decidir si lo compartes con tu docente.",note:"Tu primera práctica",detail:"La grabación no se convierte automáticamente en una nota."},
 "initial-shared":{href:"#exchange-heading",glyph:"mensajes",label:"Consultar conversación",description:"Tu relato consta en el expediente. Puedes consultar la conversación con tu docente o compartir una duda cuando lo necesites.",note:"Relato recibido",detail:"La recepción de una toma no significa que ya haya sido evaluada."},
 report:{href:"#report-heading",glyph:"seguimiento",label:"Consultar mi informe",description:"Consulta el informe que tu docente ha publicado y las observaciones disponibles para orientar tu aprendizaje.",note:"Informe publicado",detail:"Consulta la evidencia y las recomendaciones que estén disponibles."},
 "review-plan":{href:"#report-heading",glyph:"objetivo",label:"Revisar la propuesta",description:"Tu docente ha publicado una propuesta de práctica. Revisa sus objetivos y decide si quieres acordarla o solicitar un ajuste.",note:"Tu decisión importa",detail:"La propuesta no se convierte en un acuerdo hasta que lo decidas."},
 "plan-revision":{href:"#report-heading",glyph:"objetivo",label:"Consultar la propuesta",description:"Consta tu solicitud de ajuste del plan. Puedes consultar la propuesta y continuar la conversación con tu docente.",note:"Ajuste solicitado",detail:"No se presume una nueva propuesta ni un acuerdo."},
 agreed:{href:"#practice-evidence",glyph:"grabar",label:"Ir a mi práctica acordada",description:"Elige «Práctica acordada» en Actividad para consultar los pasos y preparar tu toma cuando estés listo.",note:"Plan acordado",detail:"Tú decides cuándo practicar y qué compartir."},
 "agreed-shared":{href:"#exchange-heading",glyph:"mensajes",label:"Consultar conversación",description:"Consta una toma de tu práctica acordada. Consulta la conversación con tu docente para continuar cuando te resulte conveniente.",note:"Práctica recibida",detail:"No se presume revisión, corrección ni progreso hasta contar con evidencia."},
 "check-practice":{href:"#practice-evidence",glyph:"grabar",label:"Consultar mis prácticas",description:"Hay un plan acordado, pero aún no se ha confirmado el estado de tus grabaciones. Consulta el expediente antes de repetir una entrega.",note:"Comprobar expediente",detail:"No se afirma que falte una toma."},
 "check-report":{href:"#report-heading",glyph:"seguimiento",label:"Consultar informe",description:"El estado actual del informe o del acuerdo no está confirmado. Consulta y actualiza el informe antes de tomar una decisión.",note:"Comprobar informe",detail:"No se presentan resultados ni acuerdos sin confirmar."}
};

/** Composition only: no new routes, data access, permissions or measurement. */
export function PilotJourney({role,studentState="consult"}:{role:Role;studentState?:StudentJourneyState}) {
  const student=role==="student";
  const links=student?studentLinks:ownerLinks;
  const action=studentActions[studentState]??studentActions.consult;
  return <section className="pilot-journey" aria-label={student?"Inicio de aprendizaje":"Inicio de evaluación"}>
    <div className="pilot-journey-hero">
      <div className="pilot-journey-copy">
        <span className="pilot-journey-kicker">{student?"APRENDIZAJE PERSONAL":"LABORATORIO DOCENTE"}</span>
        <h2>{student?"Tu voz, tu aprendizaje.":"De la conversación a la evidencia."}</h2>
        <p>{student?action.description:"Escucha los originales, revisa las observaciones y prepara resultados que puedas explicar con evidencia."}</p>
        <a className="pilot-journey-primary" href={student?action.href:"#history-heading"}>
          <span aria-hidden="true" className="abdf-icon" data-glyph={student?action.glyph:"expediente"}/>
          {student?action.label:"Revisar sesiones"}
          <span aria-hidden="true">→</span>
        </a>
      </div>
      <div className="pilot-journey-note">
        <span className="pilot-journey-orbit" aria-hidden="true"><span className="abdf-icon" data-glyph={student?"objetivo":"laboratorio"}/></span>
        <span>{student?action.note:"Evidencia antes de medición"}</span>
        <small>{student?action.detail:"Los resultados privados no se publican sin revisión."}</small>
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
