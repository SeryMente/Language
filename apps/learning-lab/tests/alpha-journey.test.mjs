import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
const require=createRequire(import.meta.url);
const path=new URL("../src/app/components/PilotJourney.tsx",import.meta.url);
const source=readFileSync(path,"utf8");
const emitted=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(emitted.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
const mod={exports:{}};
new Function("require","module","exports",emitted.outputText)(require,mod,mod.exports);
const render=(role,studentState)=>renderToStaticMarkup(React.createElement(mod.exports.PilotJourney,{role,studentState}));
const hrefs=html=>[...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
const panel=(name)=>readFileSync(new URL("../src/app/components/"+name+".tsx",import.meta.url),"utf8");
test("student guided entry has exact role-local anchors and one primary action",()=>{
 const html=render("student"),links=hrefs(html);
 assert.deepEqual(links,["#practice-evidence","#goals-heading","#practice-evidence","#exchange-heading","#history-heading","#report-heading"]);
 assert.equal((html.match(/class="pilot-journey-primary"/g)||[]).length,1);
 assert.ok(html.includes("Tu voz, tu aprendizaje."));
 assert.ok(!html.includes("#d02-heading"));
});
test("teacher starts with sessions, then evaluation; no student impersonation action",()=>{
 const html=render("owner");
 assert.deepEqual(hrefs(html),["#history-heading","#history-heading","#d02-heading","#goals-heading","#practice-evidence","#exchange-heading"]);
 assert.ok(html.includes("Los resultados privados no se publican sin revisión."));
 assert.ok(!html.includes("#report-heading"));
});
test("all destination anchors remain in existing workspaces and panels",()=>{
 const all=["PilotWorkspace","PilotGoalsPanel","PilotHistoryPanel","PilotExchangePanel","PilotD02Panel","PilotReportPanel"].map(panel).join("\n");
 for(const href of new Set([...hrefs(render("student")),...hrefs(render("owner"))])){
  assert.ok(all.includes('id="'+href.slice(1)+'"'),href);
 }
 assert.ok(panel("PilotWorkspace").includes("<PilotJourney role={role} studentState={isStudent?studentJourneyState("));
 assert.ok(panel("PilotStudentPreview").includes('<PilotJourney role="student" studentState={studentJourneyState('));
 assert.ok(panel("PilotStudentPreview").includes('<div id="practice-evidence"><Capture onSaved={async()=>{}} readOnly'));
 assert.ok(panel("PilotWorkspace").includes('inert={access!=="verified"}'));
});
test("no synthetic performance metrics, external destinations or report publication in entry",()=>{
 for(const role of ["student","owner"]){
  const html=render(role);assert.ok(hrefs(html).every(x=>x.startsWith("#")));assert.ok(!/\d+\s*%|puntuación|https?:\/\//i.test(html));
  assert.ok(!html.includes("Publicar informe"));
 }
});

const taskSource=readFileSync(new URL("../src/lib/pilot-practice-task.ts",import.meta.url),"utf8");
const taskCode=ts.transpileModule(taskSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
const lib={exports:{}};
new Function("require","module","exports",taskCode.outputText)(require,lib,lib.exports);
const {studentJourneyState:select,INITIAL_TASK,QUESTION_TASK}=lib.exports;
const studentId="fixture-student",sample=(task=INITIAL_TASK,patch={})=>({id:"fixture-receipt",studentId,task,sha256:"a".repeat(64),sizeBytes:128,...patch});
const reportView=(status="empty",report={},decision=null)=>({report:{status,...report},planDecision:decision});
const input=(patch={})=>({studentId,samples:[],reportView:reportView(),...patch});
const plan={planId:"fixture-plan",exercise:"Synthetic exercise"};
const agreement={id:"fixture-agreement",planId:plan.planId,decision:"agree"};
test("confirmed initial task and question-only records differ",()=>{
 assert.equal(select(input()),"initial");
 assert.equal(select(input({samples:[sample(QUESTION_TASK)]})),"initial");
 assert.equal(select(input({samples:[sample()]})),"initial-shared");
 assert.equal(select(input({samples:[sample(INITIAL_TASK,{planAgreementId:"wrong"})]})),"initial");
});
test("unknown or incoherent receipt state never proves submission or absence",()=>{
 for(const patch of [{samples:null},{samplesChecking:true},{samplesFailed:true},{studentId:undefined},{samples:[sample(INITIAL_TASK,{studentId:"different"})]},{samples:[sample(INITIAL_TASK,{sha256:"bad"})]},{samples:[sample(),sample()]}]){
  assert.equal(select(input(patch)),"consult");
 }
});
test("published report takes precedence over first practice",()=>{
 assert.equal(select(input({reportView:reportView("published")})),"report");
 assert.equal(select(input({reportView:reportView("published",plan)})),"review-plan");
 assert.equal(select(input({reportView:reportView("published",plan,{...agreement,decision:"request-change"})})),"plan-revision");
});
test("only exact current plan and agreement can credit a shared practice",()=>{
 const report=reportView("published",plan,agreement),same=sample("plan-"+plan.planId,{planAgreementId:agreement.id});
 assert.equal(select(input({reportView:report})),"agreed");
 assert.equal(select(input({reportView:report,samples:[sample()]})),"agreed");
 assert.equal(select(input({reportView:report,samples:[{...same,planAgreementId:"old"}]})),"agreed");
 assert.equal(select(input({reportView:report,samples:[{...same,task:"plan-other"}]})),"agreed");
 assert.equal(select(input({reportView:report,samples:[same]})),"agreed-shared");
 assert.equal(select(input({reportView:report,samples:[same],samplesChecking:true})),"check-practice");
});
test("stale or invalid reports do not recommend an unconfirmed agreement",()=>{
 const report=reportView("published",plan,agreement);
 assert.equal(select(input({reportView:report,reportChecking:true})),"consult");
 assert.equal(select(input({reportView:report,reportFailed:true,samples:[sample()]})),"check-report");
 assert.equal(select(input({reportView:reportView("published",plan,{...agreement,planId:"other"})})),"check-report");
 assert.equal(select(input({reportView:reportView("review-required"),samples:[sample()]})),"initial-shared");
});
test("all recommendation states render one primary action and no write or external link",()=>{
 const cases={consult:"#practice-evidence",initial:"#practice-evidence","initial-shared":"#exchange-heading",report:"#report-heading","review-plan":"#report-heading","plan-revision":"#report-heading",agreed:"#practice-evidence","agreed-shared":"#exchange-heading","check-practice":"#practice-evidence","check-report":"#report-heading"};
 for(const [state,href] of Object.entries(cases)){
  const html=render("student",state);
  assert.equal(hrefs(html)[0],href,state);
  assert.equal((html.match(/class="pilot-journey-primary"/g)||[]).length,1,state);
  assert.equal(hrefs(html).length,6,state);
  assert.ok(!/<button|<form|https?:\/\/|\d+\s*%/i.test(html),state);
 }
 assert.deepEqual(hrefs(render("owner","agreed-shared")),hrefs(render("owner")));
});
