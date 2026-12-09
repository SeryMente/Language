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
const render=role=>renderToStaticMarkup(React.createElement(mod.exports.PilotJourney,{role}));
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
 assert.ok(panel("PilotWorkspace").includes("<PilotJourney role={role}/>"));
 assert.ok(panel("PilotWorkspace").includes('inert={access!=="verified"}'));
});
test("no synthetic performance metrics, external destinations or report publication in entry",()=>{
 for(const role of ["student","owner"]){
  const html=render(role);assert.ok(hrefs(html).every(x=>x.startsWith("#")));assert.ok(!/\d+\s*%|puntuación|https?:\/\//i.test(html));
  assert.ok(!html.includes("Publicar informe"));
 }
});
