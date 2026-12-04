import type {Metadata} from "next";
import {Suspense} from "react";
import {RecoveryRequest} from "../components/PilotEmailRecovery";
export const metadata:Metadata={title:"Recuperar acceso · ABDF",robots:{index:false,follow:false},referrer:"no-referrer"};
type Props={searchParams:Promise<{role?:string}>};
async function RecoveryRole({searchParams}:Props){const q=await searchParams;return <RecoveryRequest role={q.role==="owner"?"owner":"student"}/>;}
export default function Page(props:Props){return <Suspense fallback={<main className="login-screen"><section className="login-card"><p role="status">Cargando recuperación…</p></section></main>}><RecoveryRole {...props}/></Suspense>;}
