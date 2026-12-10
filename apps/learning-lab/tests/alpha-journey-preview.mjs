import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve,join} from "node:path";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
const require=createRequire(import.meta.url);
const source=readFileSync("src/app/components/PilotJourney.tsx","utf8");
const out=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
const mod={exports:{}};new Function("require","module","exports",out.outputText)(require,mod,mod.exports);
const css=readFileSync("src/app/globals.css","utf8").replace('@import "tailwindcss";',"").replace(/url\("\/abdf\/([^"]+)"\)/g,(_,p)=>'url("data:image/svg+xml;base64,'+readFileSync(resolve("public/abdf",p)).toString("base64")+'")');
const dir=process.argv[2];mkdirSync(dir,{recursive:true});
for(const role of ["student","owner"]){
 const journey=renderToStaticMarkup(React.createElement(mod.exports.PilotJourney,{role}));
 const title=role==="student"?"Tu laboratorio personal":"Expediente de aprendizaje";
 const anchors=["goals-heading","practice-evidence","exchange-heading","history-heading",role==="student"?"report-heading":"d02-heading"];
 const html='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ABDF - vista aislada</title><style>'+css+'</style><body><main class="pilot-shell"><header class="pilot-top"><div class="abdf-brand-art" role="img" aria-label="ABDF Language Lab"></div><span class="pilot-muted">Vista de composición · cuenta sintética</span></header><h1 class="pilot-workspace-title">'+title+'</h1>'+journey+'<section class="pilot-panel"><h2>Vista previa de composición</h2><p>Los módulos reales se conservan en el producto. Esta página no contiene datos ni resultados de estudiantes.</p>'+anchors.map(a=>'<div id="'+a+'"></div>').join("")+'</section></main></body></html>';
 writeFileSync(join(dir,role+".html"),html);
}
