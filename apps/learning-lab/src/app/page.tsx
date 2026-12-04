import Link from "next/link";
export default function Home(){
 return <main className="login-screen"><section className="login-card pilot-entry">
  <div className="abdf-brand-art" role="img" aria-label="ABDF Language Lab"/>
  <div className="eyebrow">Español · Aprendizaje individual</div>
  <h1 className="page-title">Aprender a partir de tus propias historias.</h1>
  <p className="page-description">Accede a tu espacio de trabajo privado.</p>
  <Link href="/practica" className="button-primary">Estudiante · Práctica de hoy</Link>
  <Link href="/expediente" className="button-secondary">Docente · Expediente</Link>
 </section></main>;
}