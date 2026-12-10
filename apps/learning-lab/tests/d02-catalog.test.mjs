import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {resolveD02,prepareD02,normalizeD02,studentD02Report} from "../src/lib/d02-review.mjs";
import {frozenCatalog,lastCatalogPublication,ownerCatalogCut,ownerCatalogView,CATALOG_LABELS_V1} from "../src/lib/d02-catalog.mjs";
const goal={publication:{id:"goal-fixture"},version:1,proposal:{content:{targetLanguage:"es",supportLanguage:"en",objectives:[{criterion:"Relato revisado"}]}}};
const originals=[1,2,3].map(n=>({id:"original-"+n,sessionId:"session-"+n,kind:"formal-original",sha256:String(n).repeat(64),durationMs:30000,recordedDate:"2026-12-0"+n}));
const area={id:"criterion-narrative",goalIndex:0,criterion:"Relato con participantes",exercise:"Contar un relato nuevo.",relevance:2,practiceUtility:2,taxonomy:"narrative"};
function ledger(initialSources=originals.slice(0,2)){
 let sources=initialSources,events=[],state=resolveD02(events,goal,sources);
 function append(kind,fields={}){
  const request=normalizeD02({kind,requestId:randomUUID(),expectedHead:state.head,goalId:goal.publication.id,confirm:true,...fields});
  const payload=prepareD02(request,state);
  const e={id:"record-"+String(events.length+1).padStart(4,"0"),actor:"owner",createdAt:new Date(Date.UTC(2026,11,6,0,events.length)).toISOString(),request,payload};
  events.push(e);state=resolveD02(events,goal,sources);return e;
 }
 const rubric=(a=area)=>append("rubric",{baseId:state.rubric?.id??null,areas:[a]});
 const observation=(n,extra={})=>append("observation",{rubricId:state.rubric.id,logicalId:randomUUID(),baseId:null,sourceId:originals[n-1].id,areaId:state.rubric.payload.areas[0].id,productionId:"production-"+n,order:n,startMs:0,endMs:1000,taskClass:"relato",context:"sin ayuda",modality:"oral",comparisonKey:"relato-1",language:"es",help:"none",speaker:"student",attribution:"teacher-reviewed",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"difficulty",independent:true,impact:2,reason:"Revisión sintética",listened:true,...extra});
 const run=()=>append("run",{rubricId:state.rubric.id});
 const publish=r=>append("publication",{rubricId:state.rubric.id,baseId:state.publication?.id??null,runId:r.id,cohorts:r.payload.result.measurements.filter(m=>m.denominator>0).map(m=>m.cohort),teacherNote:"Revisión sintética",nextStep:"Siguiente paso sintético",reviewed:true,reportFormat:"longitudinal-v1",exercise:"Relato nuevo",successMeasure:"Mismo criterio"});
 return {rubric,observation,run,publish,append,get state(){return state;},get events(){return events;},setSources(next){sources=next;state=resolveD02(events,goal,sources);},withGoal(next){return resolveD02(events,next,sources);}};
}
function published(){
 const x=ledger();x.rubric();x.observation(1);x.observation(2);const run=x.run(),pub=x.publish(run);
 return {x,pub,run,old:structuredClone(x.state.catalog)};
}
test("LAN-53: new rubric, new goal and new evidence cannot silently replace approved category snapshot",()=>{
 const {x,pub,old}=published();
 assert.equal(old.status,"published");assert.equal(old.version,pub.id);assert.equal(old.items[0].label,CATALOG_LABELS_V1.narrative);
 assert.equal(old.author,"owner");assert.equal(old.createdAt,pub.createdAt);
 x.setSources(originals);x.observation(3);x.run();
 assert.deepEqual(x.state.catalog,old);
 x.rubric({...area,taxonomy:"grammar",criterion:"Nuevo criterio no publicado"});
 assert.equal(studentD02Report(x.state).status,"empty");
 assert.deepEqual(x.state.catalog,old);
 assert.deepEqual(x.withGoal({...goal,publication:{id:"next-goal"},version:2}).catalog,old);
});
test("LAN-53: explicit replacement changes category; withdrawal does not resurrect older approval",()=>{
 const {x,old}=published();
 x.rubric({...area,taxonomy:"grammar",criterion:"Nueva adscripción revisada"});x.observation(1);x.observation(2);
 const run=x.run();
 assert.deepEqual(x.state.catalog,old);
 const next=x.publish(run);
 assert.equal(x.state.catalog.version,next.id);assert.equal(x.state.catalog.items[0].category,"grammar");
 assert.equal(x.state.catalog.items[0].criterion,"Nueva adscripción revisada");
 x.append("withdraw-publication",{rubricId:x.state.rubric.id,baseId:next.id});
 assert.deepEqual(x.state.catalog,{status:"empty"});
 assert.equal(lastCatalogPublication(x.events).request.kind,"withdraw-publication");
});
test("LAN-53: source removal or correction fails closed, even for an older rubric",()=>{
 const {x,old}=published();
 x.rubric({...area,taxonomy:"grammar"});x.setSources(originals.slice(1,2));
 assert.equal(x.state.catalog.status,"review-required");assert.equal(x.state.catalog.version,old.version);
 assert.ok(!("items" in x.state.catalog));
 const second=published(),obs=second.x.state.observations[0];
 second.x.observation(1,{logicalId:obs.request.logicalId,baseId:obs.id,outcome:"success"});
 assert.equal(second.x.state.catalog.status,"review-required");
 second.x.rubric({...area,taxonomy:"grammar"});assert.equal(second.x.state.catalog.status,"review-required");
});
test("LAN-53: frozen projection contains only approved fields, not private evidence or scores",()=>{
 const {x,pub,old}=published(),s=JSON.stringify(old);
 for(const key of ["runId","sourceId","sourceSha256","teacherNote","trace","denominator","difficulties","observations","cohort"])assert.ok(!s.includes('"'+key+'"'));
 assert.deepEqual(frozenCatalog(pub),old);
 assert.throws(()=>frozenCatalog({...pub,actor:"student"}),/no acreditada/);
 assert.deepEqual(frozenCatalog(null),{status:"empty"});
 assert.equal(x.state.catalog.items.length,1);
});
test("LAN-51/52: owner projection preserves evidence scope, no diagnosis from unreviewed originals",()=>{
 const {x,old}=published();
 const first=ownerCatalogCut({id:"student-a",name:"A"},x.state);
 assert.equal(first.status,"reviewed-cut");assert.equal(first.rows.length,1);assert.equal(first.rows[0].evidenceIds.length,2);
 assert.equal(first.rows[0].category,"narrative");assert.deepEqual(first.published,old);
 x.setSources(originals);
 const pending=ownerCatalogCut({id:"student-a",name:"A"},x.state);
 assert.equal(pending.status,"pending-sources");assert.equal(pending.pendingSources,1);
 assert.deepEqual(pending.published,old);
 x.observation(3);
 const needsRun=ownerCatalogCut({id:"student-a",name:"A"},x.state);
 assert.equal(needsRun.status,"pending-review");assert.equal(needsRun.rows.length,0);
 const other=ownerCatalogCut({id:"student-b",name:"B"},ledger().state);
 const general=ownerCatalogView([first,other],1000,2000);
 assert.equal(general.status,"pending-review");assert.equal(general.students.length,2);
 assert.equal(ownerCatalogView([first],1000,61001).status,"lag");
 assert.equal(ownerCatalogView([{status:"unavailable"}],1000,2000).status,"unavailable");
 assert.equal(ownerCatalogView([first],1000,61000).status,"reviewed-cut");
});

test("LAN-53: historical still-visible approval is explicitly withdrawable, but not by stale or wrong scope",()=>{
 const {x,pub}=published();
 x.rubric({...area,taxonomy:"grammar"});
 const target={rubricId:pub.request.rubricId,baseId:pub.id,goalId:pub.request.goalId};
 assert.throws(()=>x.append("withdraw-publication",{...target,baseId:"stale-publication"}));
 assert.throws(()=>x.append("withdraw-publication",{...target,rubricId:x.state.rubric.id}));
 const withdrawal=x.append("withdraw-publication",target);
 assert.deepEqual(x.state.catalog,{status:"empty"});
 assert.equal(lastCatalogPublication(x.events).id,withdrawal.id);
 assert.throws(()=>x.append("withdraw-publication",target));
});
test("LAN-53: withdrawing an older report must not hide a later explicit category publication",()=>{
 const {x,pub}=published();
 const later={id:"later-publication",request:{kind:"publication"}};
 const withdrawal={id:"old-withdrawal",request:{kind:"withdraw-publication",baseId:pub.id}};
 assert.equal(lastCatalogPublication([...x.events,later,withdrawal]).id,later.id);
});
