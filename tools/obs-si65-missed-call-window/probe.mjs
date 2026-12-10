{

const tick=()=>new Promise(r=>setImmediate(r)),stale=g=>({...g.sender,url:g.sender.url+'/statistics'});
const cases=[
 {name:"fresh-fast",release:0,auth:20,validate:20,want:1},
 {name:"fresh-just-within-window",release:109,auth:20,validate:20,want:1},
 {name:"offer-expires-at-retry",release:110,auth:20,validate:20,want:0},
 {name:"slow-release-inside-own-cap",release:119,auth:20,validate:20,want:0},
 {name:"release-cap-exceeded",release:121,auth:20,validate:20,want:0},
 {name:"slow-fresh-validation",release:0,auth:80,validate:80,want:0},
 {name:"already-validated-late-response",release:0,auth:20,validate:20,lateValid:true,want:0},
 {name:"offer-withdrawn-at-timeout",release:0,auth:20,validate:20,withdraw:true,want:0}
];
const rows=[];
for(const spec of cases){
 const wall=Date.now();let mono=0,expires=141+550+150;
 const g=H({}, {}, undefined,true);g.setNow(wall);await g.guard.arm(60);await g.intervals[1]();
 const h=C();h.ctx.presenceState=g.guard.snapshot();h.ctx.chrome.runtime.id='id';h.ctx.performance={now:()=>mono};h.ctx.Date=class extends Date{static now(){return wall+mono;}};
 function advance(n){mono+=n;g.setNow(wall+mono);if(mono>=expires){h.dialogVisible(false);h.button.isConnected=false}}
 let auths=0,validates=0,releases=0,firstResponse,requestIds=[];
 g.chrome.scripting={executeScript:async()=>[{documentId:g.sender.documentId,frameId:0,result:true}]};
 h.ctx.chrome.runtime.sendMessage=async m=>{
  if(m.type==='SIGNAL_PRESENCE_AUTHORIZE'){auths++;requestIds.push(m.requestId);const x=await g.message(m,stale(g));advance(auths===1?141:spec.auth);return x}
  if(m.type==='SIGNAL_PRESENCE_VALIDATE'){
   validates++;
   if(validates===1){
    if(spec.lateValid){const x=await g.message(m,stale(g));assert.equal(x.ok,true);advance(550);return x}
    return new Promise(r=>firstResponse=r);
   }
   advance(spec.validate);return g.message(m,stale(g));
  }
  if(m.type==='SIGNAL_PRESENCE_RELEASE'){releases++;advance(spec.release);return g.message(m,stale(g))}
  throw Error('unexpected RPC '+m.type)
 };
 const run=h.ctx.run();
 if(!spec.lateValid){
  for(let i=0;i<40&&!firstResponse;i++)await tick();
  assert.equal(typeof firstResponse,'function');advance(550);
  if(spec.withdraw){h.dialogVisible(false);h.button.isConnected=false}
  const timer=h.timers().find(x=>!x.cleared&&x.ms===400);assert.ok(timer);timer.fn();await run;
  firstResponse({ok:true,generation:g.guard.snapshot().generation,armIdentity:g.guard.snapshot().armIdentity,expiresAt:wall+600});await tick()
 }else await run;
 await tick();
 const clicks=h.clicks(),clickEvents=h.events().filter(x=>x.action==='CONNECT_CLICKED').length,distinct=new Set(requestIds).size===requestIds.length;
 rows.push({name:spec.name,releaseMs:spec.release,freshAuthorizeMs:spec.auth,freshValidateMs:spec.validate,clicks,expected:spec.want,auths,validates,releases,elapsedMs:mono,offerExpiryMs:expires,pass:clicks===spec.want&&clickEvents===clicks&&distinct&&clicks<=1&&(!clicks||mono<expires)});
}
const pass=rows.every(r=>r.pass);
console.log("OBS_MISSED_WINDOW="+JSON.stringify({status:pass?"PASS":"FAIL",rows,scope:"Synthetic 150 ms residual offer window, delayed timer, exact AC C09-R02 functional code and owner harness. No production timings, calls or acoustic claim."}));
if(!pass)process.exitCode=1;

}
