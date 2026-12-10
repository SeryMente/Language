// Chrome MV3 adapter: one worker writer and one dedicated storage.local key.
// No listener, privilege, timer or network is installed here. Invoked only
// by the authorized integration; never await drain from AUTHORIZE/VALIDATE.
import {createRpcCustodian} from "./rpc-custody.mjs";
export const KEY="signalObsRpcCustodyV1";
export function createChromeRpcCustodian({storage,admit,releaseProof,archive}={}){
 if(!storage||typeof storage.get!=="function"||typeof storage.set!=="function"||typeof admit!=="function")throw Error("missing authorized storage adapter");
 return createRpcCustodian({
  admit,releaseProof,archive,
  async load(){
   const r=await storage.get([KEY]);
   if(!r||typeof r!=="object"||Array.isArray(r))throw Error("invalid storage read");
   if(!Object.prototype.hasOwnProperty.call(r,KEY))return null;
   const value=r[KEY];if(value===null||value===undefined)throw Error("invalid stored value");
   return value;
  },
  async save(value){await storage.set({[KEY]:value})}
 });
}
