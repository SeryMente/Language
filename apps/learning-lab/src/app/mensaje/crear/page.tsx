import type {Metadata} from "next";
import {PrivateNoteComposer} from "../../components/PrivateNote";
export const metadata:Metadata={title:"ABDF | Private message",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){return <PrivateNoteComposer/>;}
