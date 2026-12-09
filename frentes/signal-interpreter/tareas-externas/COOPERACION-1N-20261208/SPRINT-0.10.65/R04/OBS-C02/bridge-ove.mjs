// Joint OBS/OVE adapter proposal for same isolated content-script world.
// OVE owns mount/authorized scope and expiry timer; OBS owns producer.
export function bindObservationIndicator({producer,readProducer,authorized,clock,mount}={}){
  if(!producer||typeof producer.getSnapshot!=="function"||typeof producer.subscribe!=="function"||typeof mount!=="function")throw Error("producer-required");
  let indicator=null,disposed=false;
  const unknown=()=>({state:"UNAVAILABLE",capture:"UNKNOWN",localCustody:"UNKNOWN",remoteCustody:"UNKNOWN",sampleCommit:"UNKNOWN",nextRecheckMs:null});
  const evaluateHealth=()=>{
    try{
      if(disposed||typeof readProducer!=="function"||readProducer()!==producer||typeof authorized!=="function"||authorized()!==true||typeof clock!=="function")return unknown();
      const h=producer.getSnapshot(),now=clock();
      if(h?.schema!=="si-call-observation-health/v1"||!["ACTIVE","DEGRADED","UNAVAILABLE"].includes(h.state)||!Number.isFinite(now)||now<0||h.state==="UNAVAILABLE"||!Number.isFinite(h.expiresMonoMs)||h.expiresMonoMs<=now||h.expiresMonoMs-now>120000)return unknown();
      if(h.state==="ACTIVE"&&(h.capture!=="LIVE"||h.localCustody!=="VERIFIED"||!["browser","host","media","geometry","components","custody"].every(k=>h.coverage?.[k]==="DIRECT")))return unknown();
      return {state:h.state,capture:h.capture==="LIVE"?"LIVE":"UNKNOWN",sampleCommit:["VERIFIED","DEGRADED"].includes(h.sampleCommit)?h.sampleCommit:"UNKNOWN",localCustody:["VERIFIED","DEGRADED"].includes(h.localCustody)?h.localCustody:"UNKNOWN",remoteCustody:["VERIFIED","DEGRADED"].includes(h.remoteCustody)?h.remoteCustody:"UNKNOWN",nextRecheckMs:Math.max(1,h.expiresMonoMs-now+1)};
    }catch{return unknown()}
  };
  indicator=mount(evaluateHealth);
  // Ignore any supplied snapshot: always ask the exact authenticated producer.
  const off=producer.subscribe(()=>{if(!disposed)indicator.update(null)});
  return Object.freeze({evaluateHealth,update:()=>indicator.update(null),destroy(){if(disposed)return;disposed=true;try{off()}finally{indicator.destroy()}}});
}
