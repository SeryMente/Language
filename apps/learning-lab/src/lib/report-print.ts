// Print only the authorized, already-rendered report. No external resources or
// unrelated workspace DOM. Preserve the textual quantities even without meters.
const allowed=new Set(["DIV","ARTICLE","SECTION","H2","H3","H4","P","SPAN","STRONG","UL","OL","LI","METER"]);
export function createReportPrintFrame(source:HTMLElement):HTMLIFrameElement{
 if(!source.isConnected||source.closest("[inert]")||source.getAttribute("data-abdf-print-content")!=="published")throw Error("El corte visible ya no está confirmado.");
 const frame=document.createElement("iframe");
 frame.title="Impresión del informe autorizado";frame.setAttribute("aria-hidden","true");frame.setAttribute("data-abdf-report-print-frame","");frame.setAttribute("sandbox","allow-same-origin allow-modals");
 Object.assign(frame.style,{position:"fixed",left:"-10000px",top:"0",width:"794px",height:"1123px",border:"0"});
 document.body.appendChild(frame);
 try{
  const doc=frame.contentDocument;if(!doc?.body||!frame.contentWindow)throw Error("No se pudo preparar la impresión.");
  doc.documentElement.lang="es";doc.title="ABDF · Informe de aprendizaje";
  const style=doc.createElement("style");
  style.textContent="@page{margin:16mm}*{box-sizing:border-box}body{font:11pt/1.5 system-ui,Arial,sans-serif;color:#142b45;background:#fff;margin:0;overflow-wrap:anywhere}h1{font-size:20pt;border-bottom:1px solid #142b45;padding-bottom:8pt}h2,h3,h4{break-after:avoid;margin:12pt 0 4pt}p{white-space:pre-wrap;margin:4pt 0}article{border-top:1px solid #b8c1ce;padding:7pt 0}span{display:inline-block;margin-right:5pt}meter{display:block;width:140pt;height:10pt}ol,ul{padding-left:18pt}li{margin:3pt 0}h4{font-size:11pt}strong{font-weight:650}";
  doc.head.appendChild(style);
  const copy=(node:Node):Node|null=>{
   if(node.nodeType===Node.TEXT_NODE)return doc.createTextNode(node.textContent??"");
   if(!(node instanceof HTMLElement)||node.hasAttribute("data-print-exclude")||!allowed.has(node.tagName))return null;
   const out=doc.createElement(node.tagName.toLowerCase());
   if(node instanceof HTMLMeterElement){out.setAttribute("min",String(node.min));out.setAttribute("max",String(node.max));out.setAttribute("value",String(node.value));out.setAttribute("aria-label",node.getAttribute("aria-label")??"");}
   for(const child of Array.from(node.childNodes)){const next=copy(child);if(next)out.appendChild(next);}
   return out;
  };
  const title=doc.createElement("h1");title.textContent="ABDF · Informe de aprendizaje";doc.body.appendChild(title);
  const report=copy(source);if(!report)throw Error("Contenido de impresión no confirmado.");doc.body.appendChild(report);
  return frame;
 }catch(e){frame.remove();throw e;}
}
