import type {Metadata} from "next";
import {RecoveryRequest} from "../components/PilotEmailRecovery";
export const metadata:Metadata={title:"Recuperar acceso · ABDF",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Page({searchParams}:{searchParams:Promise<{role?:string}>}){const q=await searchParams;return <RecoveryRequest role={q.role==="owner"?"owner":"student"}/>;}
