import type {Metadata} from "next";
import {RecoveryComplete} from "../components/PilotEmailRecovery";
export const metadata:Metadata={title:"Restablecer contraseña · ABDF",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){return <RecoveryComplete/>;}
