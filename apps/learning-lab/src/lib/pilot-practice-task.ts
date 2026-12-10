// Shared stable capture identities. Only a published and agreed plan may use a plan-* task.
export const INITIAL_TASK="john4-well-v1";
export const QUESTION_TASK="language-question-v1";
export function isFreeCaptureTask(task:string){return task===INITIAL_TASK||task===QUESTION_TASK;}
export function practiceTaskLabel(task:string){return task===QUESTION_TASK?"Duda lingüística":task===INITIAL_TASK?"Relato de la escena del pozo":"Práctica del plan acordado";}

export type StudentJourneyState =
 "consult" | "initial" | "initial-shared" | "report" | "review-plan" |
 "plan-revision" | "agreed" | "agreed-shared" | "check-practice" | "check-report";
type JourneySample = {id:string;studentId:string;task:string;sha256:string;sizeBytes:number;planAgreementId?:string};
type JourneyReport = {status:string;planId?:string;exercise?:string};
type JourneyDecision = {id:string;planId:string;decision:"agree"|"request-change"};
type JourneyInput = {
 studentId?:string;
 samples:readonly JourneySample[]|null;
 samplesChecking?:boolean;
 samplesFailed?:boolean;
 reportView:{report:JourneyReport;planDecision:JourneyDecision|null}|null;
 reportChecking?:boolean;
 reportFailed?:boolean;
};
/** Presentation only. A confirmed receipt is not a review, a score or a mandate to repeat a task. */
export function studentJourneyState(input:JourneyInput):StudentJourneyState {
 const {studentId,samples,reportView}=input;
 const sampleReady=!!studentId&&!input.samplesChecking&&!input.samplesFailed&&Array.isArray(samples)&&
  samples.every(s=>s&&s.studentId===studentId&&typeof s.id==="string"&&!!s.id.trim()&&
    typeof s.task==="string"&&!!s.task.trim()&&/^[a-f0-9]{64}$/.test(s.sha256)&&
    Number.isSafeInteger(s.sizeBytes)&&s.sizeBytes>0)&&
  new Set(samples.map(s=>s.id)).size===samples.length;
 const initialShared=sampleReady&&samples!.some(s=>s.task===INITIAL_TASK&&!s.planAgreementId);
 if(input.reportChecking||input.reportFailed||!reportView?.report||!["empty","review-required","published"].includes(reportView.report.status)){
  return initialShared?"check-report":"consult";
 }
 const {report,planDecision:d}=reportView;
 if(report.status==="published"){
  const planId=typeof report.planId==="string"?report.planId:"";
  if(d&&(!planId||d.planId!==planId||typeof d.id!=="string"||!d.id.trim()||!["agree","request-change"].includes(d.decision)))return "check-report";
  if(!planId.trim()||typeof report.exercise!=="string"||!report.exercise.trim())return "report";
  if(!d)return "review-plan";
  if(d.decision==="request-change")return "plan-revision";
  if(!sampleReady)return "check-practice";
  return samples!.some(s=>s.task==="plan-"+planId&&s.planAgreementId===d.id)?"agreed-shared":"agreed";
 }
 if(!sampleReady)return "consult";
 return initialShared?"initial-shared":"initial";
}
