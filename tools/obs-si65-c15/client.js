// All measurements and IDs are synthetic; journal and message API are real.
const R=SignalObsRpcRuntime,epoch="00000000000000000000000000000901";
let now=0,j,cuts;
window.prepare=()=>{
 j=R.createRotatingRpcJournal({source:"CLIENT",processEpoch:epoch,clock:()=>now});
 for(let n=1;n<=2;n++){
  const base=(n-1)*1000,traceRef=n.toString(16).padStart(32,"0"),h=j.begin({traceRef,hop:"VALIDATE",ordinal:n});if(!h)throw Error("begin");
  const mark=(t,s,o,d=null)=>{now=base+t;if(!h.mark(s,o,d===null?null:base+d))throw Error("mark "+s)};
  mark(0,"BEGIN","UNKNOWN",400);mark(1,"SEND","UNKNOWN");mark(2,"TIMER_ARMED","UNKNOWN",400);
  if(n===1){mark(400,"TIMER_FIRED","TIMEOUT");mark(400,"RESOLVED","TIMEOUT");mark(550,"RAW_CALLBACK","LATE")}else{mark(20,"RAW_CALLBACK","OK");mark(20,"RESOLVED","OK")}
  if(!h.attachSummary({startedMonoMs:base,budgetMs:400,deadlineMonoMs:base+400,sendReturnedMonoMs:base+2,timerFiredMonoMs:n===1?base+400:null,expiredMonoMs:n===1?base+400:null,callbackMonoMs:base+(n===1?550:20),finishedMonoMs:base+(n===1?400:20),pendingAtStart:0,outcome:n===1?"authorization-ipc-timeout":"OK"}))throw Error("attach");
  h.close();j.retire();
 }
 cuts=j.pending();if(cuts.length!==2)throw Error("cuts");return cuts;
};
window.bind=()=>chrome.runtime.sendMessage({kind:"BIND",epoch});
window.sendFixture=m=>chrome.runtime.sendMessage(m);
window.accept=a=>({ok:j.acknowledge(a),releasedThrough:j.health().releasedThrough});
