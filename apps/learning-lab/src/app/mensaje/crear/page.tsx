import type {Metadata} from "next";
import {SecureDeliveryComposer} from "../../components/SecureDelivery";
export const metadata:Metadata={title:"ABDF Secure Delivery | Entrega segura",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){return <SecureDeliveryComposer/>;}
