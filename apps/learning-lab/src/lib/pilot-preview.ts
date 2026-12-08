import {currentUser,isOwner} from "./security";
import {assignedStudents,currentStudent,isAssignedStudent} from "./pilot-student";
import {listPractice,listGoals,listExchanges,listHistory,listStudentReportView,recordPreviewConsultation} from "./pilot-drive";
export const previewHeaders={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function previewOwner(){
 const [owner,student]=await Promise.all([currentUser(),currentStudent()]);
 return isOwner(owner)&&!student?owner:null;
}
export function previewRoster(){return assignedStudents();}
export function mayPreview(studentId:string){return isAssignedStudent(studentId);}
export async function previewSnapshot(studentId:string,actor:string,requestId:string){
 if(!mayPreview(studentId))throw new Error("Asignación no autorizada.");
 const [samples,goals,items,sessions,view]=await Promise.all([listPractice(studentId),listGoals(studentId),listExchanges(studentId),listHistory(studentId),listStudentReportView(studentId).catch(()=>({report:{status:"unavailable" as const},planDecision:null,catalog:{status:"unavailable" as const}}))]);
 const audit=await recordPreviewConsultation(studentId,actor,requestId);
 // Only the same shared resources as a student; no D02, credentials or private local data.
 return{studentId,samples,goals,items,sessions,report:view.report,planDecision:view.planDecision,catalog:view.catalog,auditId:audit.id};
}
