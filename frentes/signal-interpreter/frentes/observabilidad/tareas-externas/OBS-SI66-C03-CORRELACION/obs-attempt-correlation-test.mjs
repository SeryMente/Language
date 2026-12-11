import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const mode=process.argv[2], source=fs.readFileSync('extension/background.js','utf8');
function exactSection(start,end){const i=source.indexOf(start),j=source.indexOf(end,i+start.length);assert(i>=0&&j>i&&source.indexOf(start,i+1)===-1,'unique production section '+start);return source.slice(i,j);}
const incoming=exactSection('  function markIncoming(event) {','  async function applyPendingHotloadAfterCall(');
const click=exactSection('  function alertOnConnect(event) {','  function rememberCallEnd(');
const a=source.indexOf('    if(alarm.name!=="effectif-pending-call")return;');
assert(a>=0&&source.indexOf('    if(alarm.name!=="effectif-pending-call")return;',a+1)===-1);
const b=source.indexOf('\n  });',a);
assert(b>a);
const alarm=source.slice(a,b);
function make(){
  const epoch=Date.UTC(2025,0,1), at=ms=>new Date(epoch+ms).toISOString();
  let now=epoch+18000, i=0, tail=Promise.resolve(), alarms=[], logs=[];
  const state={pendingCall:null,callId:null,lastConnectAt:null,autoAnswerTelemetry:{}};
  const DateMock=class extends Date{static now(){return now;}};
  const box={Date:DateMock,Number,Math,String,Object,Promise,uid:()=>String(++i),iso:()=>new Date(now).toISOString(),
    record:(action,payload)=>logs.push({action,payload:JSON.parse(JSON.stringify(payload))}),
    mutateState:fn=>{tail=tail.then(()=>fn(state)).then(()=>state);return tail;},
    chrome:{alarms:{create:(name,options)=>alarms.push({name,options})}},
    applyPendingHotloadAfterCall:async()=>false};
  vm.createContext(box);
  vm.runInContext(incoming+click+'\nfunction firePending(alarm){\n'+alarm+'\n}',box);
  const dispatch=async(fn,event)=>{box[fn](event);await tail;await Promise.resolve();};
  return {state,logs,alarms,at,
    offer:(id,ms,tab=11)=>dispatch('markIncoming',{timestamp:at(ms),tabId:tab,payload:{attemptId:id,modality:'OPI',connectFound:true,connectDisabled:false}}),
    click:(id,ms,tab=11)=>dispatch('alertOnConnect',{timestamp:at(ms),tabId:tab,payload:{attemptId:id,modality:'OPI',flowId:'synthetic-flow'}}),
    close:(id,ms)=>dispatch('markIncomingDialogClosed',{timestamp:at(ms),payload:{attemptId:id,reason:'dialog-removed'}}),
    fire:()=>dispatch('firePending',{name:'effectif-pending-call'}),
    setNow:ms=>{now=epoch+ms;}};
}
const classify=h=>h.logs.filter(x=>['CONNECT_FLOW_FAILED_NO_CALL_ROUTE','INCOMING_ATTEMPT_UNCONFIRMED'].includes(x.action));
const tests=[];
async function test(name,fn){await fn();tests.push(name);console.log('PASS '+name);}
async function consecutive(){const h=make();await h.offer('A',0);await h.click('A',100);await h.close('A',600);await h.offer('B',1000);await h.close('B',1700);await h.fire();return h;}
if(mode==='baseline'){
  await test('reproduce false cross-attempt click attribution in original production handler',async()=>{
    const h=await consecutive(),e=classify(h);assert.equal(e.length,1);assert.equal(e[0].action,'CONNECT_FLOW_FAILED_NO_CALL_ROUTE');assert.equal(e[0].payload.attemptId,'B');assert.equal(e[0].payload.clickedAt,h.at(100));assert(Date.parse(e[0].payload.clickedAt)<Date.parse(e[0].payload.detectedAt));
  });
}else if(mode==='candidate'){
  await test('consecutive offer B is not attributed A click',async()=>{const h=await consecutive(),e=classify(h);assert.equal(e.length,1);assert.equal(e[0].action,'INCOMING_ATTEMPT_UNCONFIRMED');assert.equal(e[0].payload.attemptId,'B');assert.equal(e[0].payload.clickedAt,null);assert.equal(e[0].payload.status,'unconfirmed');assert.equal(h.state.lastConnectAt,h.at(100));});
  await test('own validated-identity click remains a route failure if never confirmed',async()=>{const h=make();await h.offer('A',0);await h.click('A',100);await h.close('A',600);await h.fire();const e=classify(h);assert.equal(e.length,1);assert.equal(e[0].action,'CONNECT_FLOW_FAILED_NO_CALL_ROUTE');assert.equal(e[0].payload.clickedAt,h.at(100));});
  await test('delayed click from distinct attempt cannot populate current offer',async()=>{const h=make();await h.offer('B',1000);await h.click('A',100);assert.equal(h.state.pendingCall.clickedAt,null);await h.close('B',1700);await h.fire();assert.equal(classify(h)[0].action,'INCOMING_ATTEMPT_UNCONFIRMED');});
  await test('missing attempt identity cannot populate known offer',async()=>{const h=make();await h.offer('B',0);await h.click(null,100);assert.equal(h.state.pendingCall.clickedAt,null);await h.close('B',500);await h.fire();assert.equal(classify(h)[0].action,'INCOMING_ATTEMPT_UNCONFIRMED');});
  await test('other tab cannot populate known offer',async()=>{const h=make();await h.offer('B',0,11);await h.click('B',100,12);assert.equal(h.state.pendingCall.clickedAt,null);});
  await test('click before detection cannot populate offer even with matching id',async()=>{const h=make();await h.offer('B',1000);await h.click('B',100);assert.equal(h.state.pendingCall.clickedAt,null);});
  await test('matching click first preserves conservative pending state',async()=>{const h=make();await h.click('A',100);assert.equal(h.state.pendingCall.attemptId,'A');await h.offer('A',0);assert.equal(h.state.pendingCall.clickedAt,h.at(100));await h.close('A',600);await h.fire();assert.equal(classify(h)[0].action,'CONNECT_FLOW_FAILED_NO_CALL_ROUTE');});
  await test('confirmed active call is never classified by pending alarm',async()=>{const h=make();await h.offer('A',0);await h.click('A',100);h.state.callId='active';await h.fire();assert.equal(classify(h).length,0);});
  await test('open unclicked offer stays pending',async()=>{const h=make();h.setNow(1000);await h.offer('A',0);await h.fire();assert.equal(classify(h).length,0);assert.equal(h.state.pendingCall.attemptId,'A');assert(h.alarms.some(x=>x.name==='effectif-pending-call'));});
  await test('contaminated legacy pending click before detection is not claimed',async()=>{const h=make();await h.offer('B',1000);h.state.pendingCall.clickedAt=h.at(100);await h.close('B',1700);await h.fire();assert.equal(classify(h)[0].action,'INCOMING_ATTEMPT_UNCONFIRMED');});
  await test('unrelated alarm no effect',async()=>{const h=make();await h.offer('A',0);assert.equal(classify(h).length,0);});
}else throw Error('mode');
console.log('OBS_ATTEMPT_CORRELATION='+JSON.stringify({mode,passed:tests.length,failed:0,synthetic:true,productionSections:true}));
