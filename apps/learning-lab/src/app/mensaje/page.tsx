import type {Metadata} from "next";
import {SecureDeliveryReader} from "../components/SecureDelivery";
export const metadata:Metadata={title:"ABDF Secure Delivery",description:"One-time secure delivery from ABDF Language Lab.",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){return <SecureDeliveryReader/>;}
