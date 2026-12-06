// Explicit operator-only preparation. No build hook, no writes to learner records.
import {inspectPedagogy,reservePedagogyAnchor} from "../src/lib/pilot-drive.ts";
import {createHash} from "node:crypto";
const mode=process.argv[2],report={mode,status:"BLOCKED",learnerWrites:false,activated:false};
try{
 if(process.env.VERCEL!=="1"||process.env.ABDF_PEDAGOGY_BOOTSTRAP_ONESHOT!=="20261206-abdf-pedagogy-atomic-v2"||!["inspect","reserve","verify"].includes(mode))throw Error("EXPLICIT_RUNTIME_GATE");
 const student=process.env.ABDF_PEDAGOGY_STUDENT_ID||process.env.ABDF_STUDENT_ID;
 const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 const extra=JSON.parse(process.env.ABDF_ADDITIONAL_STUDENTS_JSON||"[]");
 if(!Array.isArray(extra)||extra.length>30)throw Error("ASSIGNMENT_CONFIG_INVALID");
 const ids=[process.env.ABDF_STUDENT_ID,...extra.map(a=>a?.id)].filter(x=>x!==undefined);
 if(ids.some(x=>!uuid(x))||new Set(ids.map(x=>x.toLowerCase())).size!==ids.length||!uuid(student)||!ids.includes(student))throw Error("ASSIGNMENT_NOT_CONFIGURED");
 const state=await inspectPedagogy(student);
 Object.assign(report,{legacyDigest:state.legacyDigest,goalCount:state.goalCount,exchangeCount:state.exchangeCount,writeMode:state.writeMode});
 if(mode==="reserve"){
  if(process.env.ABDF_PEDAGOGY_PROVIDER_ATTESTED!=="1"||process.env.ABDF_PEDAGOGY_EXPECTED_PREFIX!==state.legacyDigest||state.writeMode!=="anchor-required")throw Error("PREFIX_OR_PROVIDER_GATE");
  const a=await reservePedagogyAnchor(student,state.legacyDigest);
  const json=JSON.stringify(a);
  report.anchorSha256=createHash("sha256").update(json).digest("hex");report.status="PASS_RESERVED_NOT_ACTIVATED";
  console.log("ABDF_PEDAGOGY_DERIVED_ANCHOR_BASE64:"+Buffer.from(json).toString("base64"));
 }else if(mode==="verify"){
  if(state.writeMode!=="atomic-v2")throw Error("ANCHOR_NOT_ACTIVE");
  report.status="PASS_READ_ONLY_VERIFY";
 }else report.status="PASS_INSPECT";
}catch(e){report.reason=typeof e?.message==="string"&&/^[A-Z0-9_]{4,80}$/.test(e.message)?e.message:"OPERATION_NOT_CONFIRMED";process.exitCode=1;}
console.log("ABDF_PEDAGOGY_BOOTSTRAP_REPORT:"+JSON.stringify(report));
