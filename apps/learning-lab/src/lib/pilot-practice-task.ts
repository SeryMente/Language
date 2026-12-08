// Shared stable capture identities. Only a published and agreed plan may use a plan-* task.
export const INITIAL_TASK="john4-well-v1";
export const QUESTION_TASK="language-question-v1";
export function isFreeCaptureTask(task:string){return task===INITIAL_TASK||task===QUESTION_TASK;}
export function practiceTaskLabel(task:string){return task===QUESTION_TASK?"Duda lingüística":task===INITIAL_TASK?"Relato de la escena del pozo":"Práctica del plan acordado";}
