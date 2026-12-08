import {previewOwner,previewRoster,previewHeaders} from "@/lib/pilot-preview";
import {listD02} from "@/lib/pilot-drive";
import {ownerCatalogCut,ownerCatalogView} from "@/lib/d02-catalog.mjs";
export const maxDuration=60;
export async function GET(r:Request){
 const start=Date.now();
 try{
  if(!await previewOwner())return Response.json({error:"Consulta docente no autorizada."},{status:401,headers:previewHeaders});
  const params=new URL(r.url).searchParams;
  if([...params.keys()].some(k=>k!=="studentId")||params.getAll("studentId").length>1)return Response.json({error:"Filtro inválido."},{status:400,headers:previewHeaders});
  const filter=params.get("studentId"),roster=previewRoster();
  if(filter!==null&&!roster.some(s=>s.id===filter))return Response.json({error:"Asignación no autorizada."},{status:404,headers:previewHeaders});
  const assigned=filter===null?roster:roster.filter(s=>s.id===filter);
  const read=async(s:{id:string;name:string})=>{
   try{return ownerCatalogCut(s,await listD02(s.id));}
   catch{return {studentId:s.id,name:s.name,status:"unavailable",pendingSources:null,runId:null,runCreatedAt:null,rows:[],published:{status:"unavailable"}};}
  };
  const cuts:Awaited<ReturnType<typeof read>>[]=[];
  // Limit concurrency against the already authorized private store.
  for(let i=0;i<assigned.length;i+=3)cuts.push(...await Promise.all(assigned.slice(i,i+3).map(read)));
  return Response.json({actor:"owner",filter,roster,...ownerCatalogView(cuts,start,Date.now())},{headers:previewHeaders});
 }catch{return Response.json({error:"No se confirmó el catálogo privado."},{status:503,headers:previewHeaders});}
}
