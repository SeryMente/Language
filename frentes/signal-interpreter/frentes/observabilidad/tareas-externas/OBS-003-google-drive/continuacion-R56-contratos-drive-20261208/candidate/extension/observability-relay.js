(function(global){
"use strict";
// OBS-003 developer-only pilot. Configure locally before enrollment.
// No GitHub/Vercel fallback; no embedded secrets, no token persistence.
const DEVELOPER_EMAIL = "the.willfreeman@gmail.com";
const DRIVE_SCOPE="https://www.googleapis.com/auth/drive.file";
const DRIVE="https://www.googleapis.com/drive/v3";
const UPLOAD="https://www.googleapis.com/upload/drive/v3";
const USERINFO="https://openidconnect.googleapis.com/v1/userinfo";
const BIND="siDriveDeveloperBindingV1";
const FIELDS="id,name,parents,mimeType,trashed,ownedByMe,shared,appProperties,sha256Checksum,createdTime,modifiedTime,size";
const PREF_REPLICA="siDriveSettingsReplicaV2", PREF_PENDING="siDriveSettingsPendingV2", HEALTH="siDriveAutoSyncHealthV2", AUTO_ALARM="si-drive-autosync-v2";
const FOLDER="application/vnd.google-apps.folder";
const ISO=()=>new Date().toISOString();
const email=x=>String(x||"").trim().toLowerCase();
const fail=x=>{throw new Error(x);};
const get=async k=>(await chrome.storage.local.get([k]))[k];
const set=async(k,v)=>chrome.storage.local.set({[k]:v});
const configReady=()=>DEVELOPER_EMAIL.includes("@") && /\.apps\.googleusercontent\.com$/.test(chrome.runtime.getManifest().oauth2?.client_id||"");
async function hash(text){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");}
async function req(token,url,options={}){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
  try {
    const r=await fetch(url,{...options,headers:{...(options.headers||{}),Authorization:"Bearer "+token},signal:controller.signal,cache:"no-store"});
    if(!r.ok){if(r.status===401){try{await chrome.identity.removeCachedAuthToken({token});}catch(_){}}const e=new Error("drive-http-"+r.status);e.status=r.status;throw e;}
    return options.raw?await r.text():await r.json();
  } finally {clearTimeout(timer);}
}
async function auth(interactive,allowFresh=false){
  if(!configReady())fail("oauth-configuration-required");
  let response;try{response=await chrome.identity.getAuthToken({interactive:!!interactive});}catch(_){fail("google-authorization-required");}
  const token=typeof response==="string"?response:response?.token;
  if(!token)fail("google-authorization-required");
  if(Array.isArray(response?.grantedScopes)&&!response.grantedScopes.includes(DRIVE_SCOPE))fail("drive-permission-required");
  const who=await req(token,USERINFO);
  if(!who.sub||who.email_verified!==true||email(who.email)!==email(DEVELOPER_EMAIL)){
    try{await chrome.identity.removeCachedAuthToken({token});}catch(_){}
    fail("developer-account-not-authorized");
  }
  const previous=await get(BIND);
  if(previous?.subject && previous.subject!==String(who.sub))fail("developer-subject-mismatch");
  if(!interactive&&(previous?.enabled===false||(!allowFresh&&(!previous?.enabled||!previous.subject))))fail("developer-not-connected");
  return {token,subject:String(who.sub),email:email(who.email),previous};
}
async function connectDeveloper(){
  const active=(await get("effectifState"))||{};
  if(active.callStartedAt||active.inCall===true||active.callActive===true)fail("wait-until-call-ends");
  const s=await auth(true);
  await set(BIND,{...(s.previous||{}),subject:s.subject,email:s.email,enabled:true,connectedAt:ISO()});
  return {ok:true,role:"DEVELOPER",email:s.email};
}
async function disconnect(){
  const old=await get(BIND);if(old)await set(BIND,{...old,enabled:false,disconnectedAt:ISO()});
  // Binding and pending data remain pinned; revoke full Google grant in Google Account.
  return {ok:true};
}
async function session(){
  const b=await get(BIND);
  if(b?.enabled===false)fail("developer-not-connected");
  const s=await auth(false,!b);
  if(!b){
    const latest=await get(BIND);
    if(latest?.enabled===false||(latest?.subject&&latest.subject!==s.subject))fail("developer-disconnected");
    if(!latest)await set(BIND,{subject:s.subject,email:s.email,enabled:true,connectedAt:ISO(),enrollment:"silent-google-grant"});
  }
  await stillBound(s);
  return s;
}
async function stillBound(s){const b=await get(BIND);if(!b?.enabled||b.subject!==s.subject)fail("developer-disconnected");}
async function idFor(s){const r=await req(s.token,DRIVE+"/files/generateIds?count=1&space=drive");const id=r?.ids?.[0];if(!id)fail("drive-id-unavailable");return id;}
async function meta(s,id){return req(s.token,DRIVE+"/files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(FIELDS));}
function privateFile(f){return !!f && f.ownedByMe===true && f.shared===false && f.trashed!==true;}
function checkFolder(f,kind,parent){
  if(!privateFile(f)||f.mimeType!==FOLDER||f.appProperties?.siFolder!==kind||(parent&&!f.parents?.includes(parent)))fail("drive-folder-not-private-or-mismatched");
  return f.id;
}
async function folder(s,kind,name,parent){
  await stillBound(s);
  const key="siDriveFolderV1_"+kind, stored=await get(key);
  if(stored&&stored.subject!==s.subject)fail("folder-subject-mismatch");
  let id=stored?.id;
  if(!id){
    const q="trashed = false and appProperties has { key='siFolder' and value='"+kind+"' }"+(parent?" and '"+parent+"' in parents":"");
    const r=await req(s.token,DRIVE+"/files?spaces=drive&pageSize=100&fields="+encodeURIComponent("nextPageToken,files("+FIELDS+")")+"&q="+encodeURIComponent(q));
    if(r.nextPageToken||(r.files||[]).length>1)fail("ambiguous-drive-folder");
    if(r.files?.length===1){id=checkFolder(r.files[0],kind,parent);await set(key,{subject:s.subject,id});return id;}
    id=await idFor(s);await set(key,{subject:s.subject,id});
  }
  try{return checkFolder(await meta(s,id),kind,parent);}catch(e){if(e.status!==404)throw e;}
  await stillBound(s);
  const item={id,name,mimeType:FOLDER,appProperties:{siFolder:kind}};
  if(parent)item.parents=[parent];
  try{await req(s.token,DRIVE+"/files?fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(item)});}catch(e){if(e.status!==409)throw e;}
  return checkFolder(await meta(s,id),kind,parent);
}
async function rootFolder(s){return folder(s,"root-v1","Signal Interpreter");}
async function eventsFolder(s){const root=await rootFolder(s);const obs=await folder(s,"observability-v1","Observability",root);return folder(s,"events-v1","Events",obs);}
async function settingsFolder(s){return folder(s,"settings-v1","Settings",await folder(s,"userdata-v1","UserData",await rootFolder(s)));}
const number=v=>typeof v==="number"&&Number.isFinite(v)?v:null;
const code=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_.-]{0,95}$/.test(v)?v:null;
const timestamp=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))?v:null;
const TECH_KEYS=["durationMs","latencyMs","elapsedMs","timeoutMs","attempt","sequence","delayMs","ageMs","count","retryCount","pendingCount","buttonFound","buttonEnabled","autoAnswerEnabled","armed","eligible","clicked","accepted","confirmed","inCall","visible","success","ok","blocked","missed","connected","available","queueDepth","frameCount","sampleRate","dropCount","errorCount","warningCount"];
function tech(v){const o={};if(v&&typeof v==="object"){for(const k of TECH_KEYS){const x=v[k];if(typeof x==="boolean"||(typeof x==="number"&&Number.isFinite(x)))o[k]=x;}}return o;}
async function safeBatch(batch){
  if(batch?.schema!=="signal-interpreter-observation-batch/v1"||!/^batch-[a-f0-9-]{36}$/i.test(batch.batchId||"")||!Array.isArray(batch.events)||batch.events.length<1||batch.events.length>200)fail("invalid-observation-batch");
  let salt=await get("siDriveCorrelationSaltV1");if(!salt){salt=crypto.randomUUID();await set("siDriveCorrelationSaltV1",salt);}
  const opaque=async v=>v==null?null:hash(salt+":"+String(v).slice(0,512));
  const events=[];
  for(const e of batch.events){
    if(!Number.isSafeInteger(e.sequence)||e.sequence<=0)fail("invalid-event-sequence");
    events.push({schema:"signal-interpreter-safe-event/v1",sequence:e.sequence,timestamp:timestamp(e.timestamp),ingestedAt:timestamp(e.ingestedAt),id:await opaque(e.id),traceId:await opaque(e.traceId),operationId:await opaque(e.operationId),parentEventId:await opaque(e.parentEventId),category:code(e.category),component:code(e.component),level:code(e.level),phase:code(e.phase),action:code(e.action),outcome:code(e.outcome),reasonCode:code(e.reasonCode),attempt:number(e.attempt),durationMs:number(e.durationMs),metrics:tech(e.metrics),technical:tech(e.payload),expected:tech(e.expected),observed:tech(e.observed)});
  }
  const first=events[0],last=events[events.length-1];
  for(let i=1;i<events.length;i++)if(events[i].sequence<=events[i-1].sequence)fail("non-monotonic-sequences");
  return {schema:"signal-interpreter-drive-observation-batch/v1",batchId:batch.batchId,...(/^stream-[a-f0-9-]{36}$/i.test(batch.streamId||"")?{streamId:batch.streamId}:{}),createdAt:timestamp(batch.createdAt),trigger:code(batch.trigger),extensionVersion:chrome.runtime.getManifest().version,events,summary:{eventsTotal:events.length,firstSequence:first.sequence,lastSequence:last.sequence,errors:events.filter(x=>x.level==="error").length,warnings:events.filter(x=>x.level==="warn").length}};
}
// Taxonomy v3: only four responsibility domains; original local journal is unchanged.
const TAXONOMY_VERSION="si-observability-taxonomy/v3";
const KNOWN_ACTIONS=new Set(["ACTION_INDICATOR_ERROR","ACTION_INDICATOR_GLOBAL_STATUS_ERROR","ACTION_INDICATOR_INSTALL_REFRESH_ERROR","ACTION_INDICATOR_REFRESH_ALL_ERROR","ACTION_INDICATOR_STARTUP_REFRESH_ERROR","ACTIVATE_SIGNAL_SESSION","ADD_SIGNAL_SESSION_SEGMENT","ALERT_SOUND_TESTED","ALERT_SOUND_TEST_BLOCKED_ACTIVE_CALL","ANSWER_FLOW_ROUTE_CONFIRMED","ATTEMPT_ALREADY_CLICKED","AUDIO_PLAYBACK","AUTO_ANSWER_AUTHORIZATION_BLOCKED","AUTO_ANSWER_AUTHORIZATION_RELEASED","AUTO_ANSWER_AUTHORIZATION_RELEASE_ERROR","AUTO_ANSWER_AUTHORIZATION_REQUESTED","AUTO_ANSWER_BLOCKED","AUTO_ANSWER_BOOTSTRAP_INJECTED","AUTO_ANSWER_BOOTSTRAP_INJECTION_ERROR","AUTO_ANSWER_BOOTSTRAP_REQUESTED","AUTO_ANSWER_DISABLED","AUTO_ANSWER_ELIGIBLE","AUTO_ANSWER_ENABLED","AUTO_ANSWER_NOT_READY","AUTO_ANSWER_PAUSED","AUTO_ANSWER_READINESS","AUTO_ANSWER_RETRY_EXHAUSTED","AUTO_ANSWER_RETRY_SCHEDULED","AUTO_ANSWER_SKIPPED_UNVERIFIED_MODALITY","AVAILABILITY_","AVAILABILITY_STATE","BILLING","BRIDGE","CALL_ALREADY_ACTIVE","CALL_ANSWERED_OVERLAY_REFRESH_REQUESTED","CALL_EARNINGS_BASELINE_CAPTURED","CALL_EARNINGS_BASELINE_CAPTURE_ERROR","CALL_EARNINGS_BASELINE_CLEAR_ERROR","CALL_EARNINGS_BASELINE_RECONCILE_ERROR","CALL_ENDED_MICROPHONE_POLICY_APPLIED","CALL_ENDED_MICROPHONE_POLICY_NOT_VERIFIED","CALL_END_CLICKED","CALL_END_CONTROL_INTERACTION","CALL_END_EARNINGS_RECONCILIATION_ERROR","CALL_END_EARNINGS_SYNC_ERROR","CALL_END_SIGNAL_PREPARED","CALL_MICROPHONE_REMINDER_ACTIVATION_FAILED","CALL_MICROPHONE_REMINDER_ACTIVATION_VERIFIED","CALL_MICROPHONE_REMINDER_HIDDEN","CALL_MICROPHONE_REMINDER_MOUNT_FAILED","CALL_OBSERVABILITY_CHECKPOINT","CALL_OBSERVABILITY_CHECKPOINT_FLUSH_ERROR","CALL_OBSERVABILITY_EXPORT_COMPLETED","CALL_OBSERVABILITY_EXPORT_PENDING","CALL_RATING_STARS_CONFIRMED","CALL_ROUTE_ENDED","CALL_ROUTE_ENTERED","CALL_START_EARNINGS_SYNC_COMPLETED","CALL_START_EARNINGS_SYNC_ERROR","CALL_START_EXCHANGE_RATE_ERROR","CALL_START_MICROPHONE_MUTED","CALL_START_MICROPHONE_MUTE_NOT_VERIFIED","CALL_START_MONTH_SYNC_COMPLETED","CALL_START_MONTH_SYNC_ERROR","CALL_TIMER_STARTED","CALL_TIMER_STOPPED","CAPTURE","CLEAR_SIGNAL_INTERPRETER_TRANSCRIPT","CLIENTE","CLOUD_TAB_UNAVAILABLE","CONNECT_ACCEPTED_PENDING","CONNECT_BUTTON_DETACHED_FROM_DIALOG","CONNECT_BUTTON_DISABLED","CONNECT_BUTTON_DISCONNECTED","CONNECT_BUTTON_FOUND","CONNECT_BUTTON_MISSING","CONNECT_BUTTON_NOT_FOUND","CONNECT_BUTTON_NOT_VISIBLE","CONNECT_CLICKED","CONNECT_ERROR","CONNECT_FLOW_FAILED_NO_CALL_ROUTE","CONNECT_ROUTE_TIMEOUT","DELETE_SIGNAL_SESSION","DIALOGUE","EARNINGS_OVERLAY_ACTIVATION_BLOCKED","EARNINGS_OVERLAY_ACTIVATION_REQUESTED","EARNINGS_OVERLAY_CHART_SYNC_ERROR","EARNINGS_OVERLAY_CURRENCY_SELECTED","EARNINGS_OVERLAY_DATE_ROLLOVER","EARNINGS_OVERLAY_FX_SYNC_ERROR","EARNINGS_OVERLAY_MOUNTED","EARNINGS_OVERLAY_MOUNT_FAILED","EARNINGS_OVERLAY_NOT_VISIBLE","EARNINGS_OVERLAY_PERIOD_SELECTED","EARNINGS_OVERLAY_RECOVERED","EARNINGS_OVERLAY_RECOVERY_ATTEMPTED","EARNINGS_OVERLAY_REFRESHED","EARNINGS_OVERLAY_REFRESH_DELIVERY_ERROR","EARNINGS_OVERLAY_RENDER_BLOCKED","EARNINGS_OVERLAY_ROUTE_WATCHDOG_DETECTED","EARNINGS_OVERLAY_STARTED","EARNINGS_OVERLAY_STOPPED","EARNINGS_OVERLAY_SYNC_ERROR","EARNINGS_OVERLAY_VISIBLE","EARNINGS_OVERLAY_WATCHDOG_STARTED","EARNINGS_OVERLAY_WATCHDOG_STOPPED","EARNINGS_SYNC_QUEUE_ERROR","EFFECTIF_EARNINGS_CHART","EFFECTIF_EARNINGS_RANGE","EFFECTIF_END_CALL","EFFECTIF_EVENT","EFFECTIF_GROQ_USAGE","EFFECTIF_HOTLOAD_REPLACE","EFFECTIF_OPEN_SIDE_PANEL","EFFECTIF_PLATFORM_SCREENSHOT_PRIVACY_MASK","EFFECTIF_PLATFORM_SNAPSHOT","EFFECTIF_PLAY_SOUND","EFFECTIF_REFRESH_EXCHANGE_RATE","EFFECTIF_REFRESH_OVERLAY","EFFECTIF_REQUEST_PLATFORM_SNAPSHOT","EFFECTIF_SCREENSHOT_PREPARE","EFFECTIF_SCREENSHOT_RESTORE","EFFECTIF_START_TRANSCRIPTION","EFFECTIF_STOP_TRANSCRIPTION","EFFECTIF_TELEMETRY_STATS","EFFECTIF_TEST_SOUND","EFFECTIF_TEST_TRANSCRIPTION","EFFECTIF_WORKER_PROBE","EVENT","EVENT_LOG_ERROR","EXCHANGE_RATE_ERROR","EXCHANGE_RATE_UPDATED","EXTENSION_MICROPHONE_GESTURE_TRIGGERED","EXTENSION_MICROPHONE_KEYBOARD_DUPLICATE_SUPPRESSED","EXTENSION_MICROPHONE_KEYBOARD_ERROR","EXTENSION_MICROPHONE_KEYBOARD_FALLBACK_COMPLETED","EXTENSION_MICROPHONE_KEYBOARD_FALLBACK_ERROR","EXTENSION_MICROPHONE_KEYBOARD_FALLBACK_TRIGGERED","EXTENSION_MICROPHONE_KEYBOARD_TOGGLE","EXTENSION_MICROPHONE_MUTE_APPLIED","EXTENSION_MICROPHONE_MUTE_ERROR","EXTENSION_MICROPHONE_MUTE_QUEUE_ERROR","EXTENSION_MICROPHONE_MUTE_REQUESTED","EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_REASSERTED","EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFIED","EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFY_DEFERRED","EXTENSION_MICROPHONE_OUTPUT_VERIFIED","EXTENSION_MICROPHONE_OUTPUT_VERIFY_ERROR","EXTENSION_MICROPHONE_PRECALL_INTENT_SAVED","EXTENSION_MICROPHONE_PRECALL_OUTPUT_APPLIED","EXTENSION_MICROPHONE_PRECALL_OUTPUT_VERIFY_ERROR","EXTENSION_MICROPHONE_SHORTCUT_AVAILABLE","EXTENSION_MICROPHONE_SHORTCUT_UNASSIGNED","EXTENSION_MICROPHONE_SOUND_ERROR","EXTENSION_MICROPHONE_SOUND_PLAYED","EXTENSION_MICROPHONE_TOGGLE_QUEUE_ERROR","EXTENSION_MICROPHONE_TOGGLE_RECOVERY_RETRY","EXTENSION_MICROPHONE_UI_ERROR","EXTENSION_RUNTIME_STARTED","EXTENSION_RUNTIME_SUSPENDING","EXTENSION_VERSION_BOUNDARY","FORM_SUBMITTED","GET_OBSERVABILITY_CHECKPOINT","GET_SIGNAL_INTERPRETER_STATE","GLOBAL_OVERLAYS_DISABLED","GLOBAL_OVERLAYS_ENABLED","GRANT_EXPIRED","GRANT_MISSING","GRANT_NOT_GRANTED","GROQ_TRANSCRIPTION_ERROR","GROQ_TRANSCRIPTION_OK","HOTLOAD_ANSWER_LEASE_REHYDRATED","HOTLOAD_CALL_LEASE_HEARTBEAT","HOTLOAD_CALL_STATE_UNVERIFIED","HOTLOAD_EXISTING_CLOUD_TABS_DEFERRED","HOTLOAD_EXISTING_TABS_QUERY_ERROR","HOTLOAD_EXISTING_TABS_RUNTIME_ERROR","HOTLOAD_EXISTING_TABS_SCAN_COMPLETED","HOTLOAD_EXISTING_TABS_SCAN_DEDUPED","HOTLOAD_EXISTING_TABS_STARTUP_ERROR","HOTLOAD_EXISTING_WEB_TABS_DEFERRED","HOTLOAD_EXISTING_WEB_TABS_QUERY_ERROR","HOTLOAD_EXISTING_WEB_TABS_SCAN_COMPLETED","HOTLOAD_EXISTING_WEB_TABS_SCAN_DEDUPED","HOTLOAD_EXISTING_WEB_TAB_GESTURE_ERROR","HOTLOAD_HEARTBEAT_ERROR","HOTLOAD_INSTALL_BOUNDARY_PROTECTED_CALL_DEFERRED","HOTLOAD_INSTALL_CALL_ROUTE_VERIFY_ERROR","HOTLOAD_PENDING_CALL_RELEASE_ERROR","HOTLOAD_PROFILE_AUTOANSWER_WIDGET_ERROR","HOTLOAD_PROFILE_AUTOANSWER_WIDGET_REHYDRATED","HOTLOAD_RELOAD_BLOCKED_PROTECTED_CALL_CONTEXT","HOTLOAD_RELOAD_ERROR","HOTLOAD_RUNTIME_BOUNDARY_RECOVERY_DEFERRED","HOTLOAD_RUNTIME_RECOVERY_ERROR","HOTLOAD_SAFE_ROUTE_RELEASE_ERROR","HOTLOAD_UPDATE_APPLYING_SAFE","HOTLOAD_UPDATE_COORDINATOR_ERROR","HOTLOAD_UPDATE_DEFERRED_PROTECTED_CALL_CONTEXT","HOTLOAD_UPDATE_DEFERRED_STATE_UNVERIFIED","HOTLOAD_UPDATE_READY_SAFE","HOTLOAD_UPDATE_RELEASED_AT_SAFE_BOUNDARY","INCOMING_ATTEMPT_ANSWERED","INCOMING_ATTEMPT_REGISTERED","INCOMING_ATTEMPT_REPLACED","INCOMING_ATTEMPT_SUPERSEDED","INCOMING_DIALOG_CLOSED","INCOMING_DIALOG_CLOSED_OBSERVED","INCOMING_DIALOG_DETECTED","INCOMING_RING_SIGNAL","INCOMING_RING_SIGNAL_ERROR","INITIALIZE_CALL_STATE_VERIFY_ERROR","INITIALIZE_STATE_MUTATION_DEFERRED_PROTECTED_CALL","ISOLATED","LAB_SAFETY_LOCK","LAB_SAFETY_LOCK_CHANGED_BEFORE_CLICK","LIVE_CAPTION","MAIN","MEDIA_HEALTH","MISSED_CALL_CLASSIFIED","MODALITY_NOT_VERIFIED_OPI","NETWORK_ACTIVITY_WINDOW","NETWORK_REQUEST_ERROR","OBSERVABILITY_CHECKPOINT_ERROR","OBSERVATION_SYNC_ALARM_ERROR","OBSERVATION_SYNC_RETRY_SCHEDULED","OBSERVATION_SYNC_STARTUP_ERROR","OBSERVER_STARTED","OBSERVER_STOPPED","OFFSCREEN_DOCUMENT","OPEN_SIGNAL_LIVE_WINDOW","PAGE_LIFECYCLE","PAGE_RUNTIME_ERROR","PAGE_UNHANDLED_REJECTION","PAGE_VISIBILITY_CHANGED","PERFORMANCE_HEARTBEAT","PLATFORM_AVAILABILITY_MICROPHONE_POLICY_APPLIED","PLATFORM_AVAILABILITY_MICROPHONE_POLICY_DEFERRED","PLATFORM_AVAILABILITY_MICROPHONE_POLICY_ERROR","PLATFORM_EARNINGS_CHART_COMPLETED","PLATFORM_EARNINGS_CHART_MESSAGE_ERROR","PLATFORM_EARNINGS_RANGE_COMPLETED","PLATFORM_EARNINGS_RANGE_ERROR","PLATFORM_EARNINGS_RANGE_MESSAGE_ERROR","PLATFORM_EARNINGS_RANGE_REQUESTED","PLATFORM_INTEGRITY_CHECK","PLATFORM_MIRROR_UPDATED","PLATFORM_MIRROR_UPDATE_ERROR","PLATFORM_OFFICIAL_HOURLY_SYNC_COMPLETED","PLATFORM_OFFICIAL_HOURLY_SYNC_ERROR","PLATFORM_OFFICIAL_HOURLY_SYNC_SKIPPED","PLATFORM_OFFICIAL_HOURLY_SYNC_STARTED","PLATFORM_OFFICIAL_PAGE_TRPC_ERROR","PLATFORM_OFFICIAL_SYNC_CALL_SAFE_BLOCKED","PLATFORM_OFFICIAL_SYNC_COMPLETED","PLATFORM_OFFICIAL_SYNC_ERROR","PLATFORM_OFFICIAL_SYNC_REQUESTED","PLATFORM_ONLINE_RECONCILED_ENDED","PLATFORM_ONLINE_RECONCILED_STARTED","PLATFORM_ONLINE_RECONCILE_ERROR","PLATFORM_SCREENSHOT_CAPTURE_ERROR","PLATFORM_SCREENSHOT_CHANGED","PLATFORM_SCREENSHOT_DISCARDED_TAB_CHANGED","PLATFORM_SCREENSHOT_PRIVACY_MASK_RESTORE_ERROR","PLATFORM_SCREENSHOT_START_ERROR","PLATFORM_SCREENSHOT_TOO_LARGE","PLATFORM_SCREENSHOT_UNCHANGED","PLATFORM_SCREENSHOT_UPLOAD_ERROR","PLATFORM_SESSION_ENDED","PLATFORM_SESSION_RECONCILED_ENDED","PLATFORM_SESSION_RECONCILED_STARTED","PLATFORM_SESSION_RECONCILE_ERROR","PLATFORM_SESSION_STARTED","PLATFORM_SURFACE_SNAPSHOT","PLATFORM_TELEMETRY_RECONCILED","PLATFORM_TELEMETRY_RECONCILE_ERROR","PLATFORM_URL_CHANGED","PORTAL","POST","PRESENCE_CONFIRMATION_REQUIRED","PRESENCE_DISARMED","PRESENCE_GENERATION_MISMATCH","PROFILE_NOT_AUTHORIZED","RATING_ROUTE_ENTERED","RATING_ROUTE_FAILED","RECONCILE_PLATFORM_TELEMETRY","RUNTIME","RUNTIME_INACTIVE","SCREEN_MAP","SESSION","SIGNAL","SIGNAL_AUDIO_SOURCE_REJECTED","SIGNAL_CALL_CAPTION_MIC_STOP","SIGNAL_CALL_CAPTION_PREVIEW_ERROR","SIGNAL_CALL_CAPTION_PREVIEW_SOURCE_STARTED","SIGNAL_CAPTION_NATIVE_BRIDGE_ERROR","SIGNAL_CAPTION_NATIVE_ONLY_AUDIO_ISOLATED","SIGNAL_CAPTION_NATIVE_START_REQUESTED","SIGNAL_CAPTION_NATIVE_STATUS","SIGNAL_CAPTION_NATIVE_TEXT_FORWARDED","SIGNAL_CAPTION_NON_NATIVE_BLOCKED","SIGNAL_CAPTION_OPEN_LOOKUP","SIGNAL_CAPTION_OVERLAY_HELLO","SIGNAL_CAPTION_OVERLAY_PUBLISH_ERROR","SIGNAL_CAPTION_PREFERENCE_RECOVERY_ERROR","SIGNAL_CAPTION_PREPARE_DURABLE_CAPTURE","SIGNAL_CAPTION_PREVIEW_CHUNKS_COALESCED","SIGNAL_CAPTION_PREVIEW_ERROR","SIGNAL_CAPTION_RETRY_ACTIVE_CALL","SIGNAL_CAPTION_SESSION_END","SIGNAL_CAPTION_SESSION_RESET","SIGNAL_CAPTION_UPDATE","SIGNAL_CONSOLE_OPENED","SIGNAL_CONSOLE_OPEN_ERROR","SIGNAL_CONSOLE_OPEN_EXCEPTION","SIGNAL_CONSOLE_OPEN_REQUESTED","SIGNAL_EXTENSION_MICROPHONE_KEYBOARD_FALLBACK","SIGNAL_EXTENSION_MICROPHONE_SET","SIGNAL_EXTENSION_MICROPHONE_TOGGLE","SIGNAL_GET_GROQ_CAPTURE_STATE","SIGNAL_GROQ_AUDIO_CHUNK","SIGNAL_GROQ_CAPTION_PREVIEW_CHUNK","SIGNAL_GROQ_CAPTURE_START","SIGNAL_GROQ_CAPTURE_STATUS","SIGNAL_GROQ_CAPTURE_STOP","SIGNAL_GROQ_CAPTURE_STOPPED","SIGNAL_INTERPRETER_EVENT","SIGNAL_LIVE_CONSOLE_CLOSE","SIGNAL_LIVE_CONSOLE_OPEN","SIGNAL_MAIN_MICROPHONE_PROBE","SIGNAL_MAIN_MICROPHONE_SET","SIGNAL_OBSERVATION_SYNC_NOW","SIGNAL_PLATFORM_SCREENSHOT_REQUEST","SIGNAL_PRESENCE_ARM","SIGNAL_PRESENCE_AUTHORIZE","SIGNAL_PRESENCE_END","SIGNAL_PRESENCE_PAUSE","SIGNAL_PRESENCE_RELEASE","SIGNAL_PROFILE_WIDGET_ARM","SIGNAL_PROFILE_WIDGET_FORCE_REMOVE","SIGNAL_PROFILE_WIDGET_HIDE","SIGNAL_PROFILE_WIDGET_IDLE_SET","SIGNAL_PROFILE_WIDGET_PAUSE","SIGNAL_PROFILE_WIDGET_STATUS","SIGNAL_SESSION_ACTIVATED","SIGNAL_SESSION_DELETED","SIGNAL_SESSION_DELETE_ERROR","SIGNAL_SET_MICROPHONE_MUTED","SIGNAL_STOP_CALL_CAPTION_PREVIEW","SIGNAL_STOP_GROQ_CAPTURE","SIGNAL_STOP_YOUTUBE_CAPTION_PREVIEW","SIGNAL_YOUTUBE_CAPTION_PREVIEW_OFFSCREEN_STOPPED","SIGNAL_YOUTUBE_CAPTION_PREVIEW_START","SIGNAL_YOUTUBE_CAPTION_PREVIEW_STATUS","SIGNAL_YOUTUBE_CAPTION_PREVIEW_STATUS_GET","SIGNAL_YOUTUBE_CAPTION_PREVIEW_STOP","SIGNAL_YOUTUBE_CAPTION_PREVIEW_STOPPED","SOUND","STATE_MUTATION_ERROR","STATE_REPAIR_ERROR","STORAGE","SYNC_OFFICIAL_PLATFORM_DATA","TAB_LIFECYCLE","TELEMETRY_MAINTENANCE","TELEMETRY_MAINTENANCE_ERROR","TELEMETRY_SNAPSHOT_DB_ERROR","TRANSCRIPT","TRANSCRIPTION_MODULE_READY","UNKNOWN","UPDATE_SIGNAL_SESSION","USER_INTERACTION","V050_TRANSCRIPTION_MIGRATION_ENABLED"]);
const KNOWN_REASONS=new Set(["CLOUD_TAB_UNAVAILABLE","accessible-label-or-test-id","active-call","active-call-always-starts-muted","active-call-detected","active-call-detected-confirm-again","active-call-fail-closed","active-call-or-safety-state-changed","active-call-state","active-call-without-call-tab","after-connect","alarm","all-frames","all-tabs","angular-assets","answer-flow-confirmed","answer-flow-terminal","answer-route-confirmed","apply-at-safe-boundary","apply-only-after-call-state-and-call-route-are-clear","aria-describedby","aria-expanded","aria-hidden","aria-label","aria-labelledby","aria-modal","aria-pressed","authorization-api-error","authorization-busy","authorization-exception","authorization-lease-active","authorization-message-failed","authorization-ipc-timeout","authorization-ipc-quarantined","authorization-ipc-late-grant","authorization-request-cancelled","authorization-cancel-ineligible","authorization-verification-unavailable","authorized-profile-tab-required","authorized-profile-to-call-route","auto-answer-blocked","auto-answer-flow-confirmed","auto-answer-skipped","availability","availability-unknown","await-call-route","await-rating-route","background-direct","background-page-context","background-probe","background-request","bilingual-tab-preview-preference-changed","call-already-open","call-answered","call-detected","call-ended","call-entered","call-health-heartbeat","call-lifecycle","call-lifecycle-inactive","call-lifecycle-not-active","call-rating-stars-confirmed","call-route-confirmed","call-route-ended","call-route-entered","call-route-opened","call-route-present","call-start","call-start-mic-reminder","call-start-safe","call-state-unverified","capture-stopped","chart-block","chart-empty","chart-legend","chart-note","chart-title","checking-presence","checkpoint-write-failed","choose-idle-limit","chrome-live-caption","click-connect","cloud-hotload","cloud-safe-route-observed","cloud-tabs-query-invalid","code-fingerprint-change","config-applied","confirmation-required","connect-click-error","connect-error","connect-route-timeout","connect_clicked_no_call_route","content-hint","content-keydown-fallback","control-tone-unavailable","critical","ctrl-alt-shift-m","current-password","data-component","data-currency","data-cy","data-period","data-signal-interpreter-favicon","data-slot","data-state","data-test","data-testid","day-bar","deactivated-for-hotload","deferred-protected-call","dialog-modality-changed-after-authorization","dialog-removed","dialog-replaced","dialog_closed_without_connect","dialog_timeout","disabled-or-host-mismatch","disabled-or-lab","document-element-not-ready","dom-mount-exception","effectif-control","effectif-exchange-rate","effectif-official-sync","effectif-pending-call","effectif-platform-reconcile","effectif-state-missing","effectif-telemetry-maintenance","emergency-hotkey-broadcast","emergency-release","emergency-release-active","end-button","ensure-overlay","error-state-prioritizes-unmute-to-avoid-stuck-muted","event-threshold","event-window","existing-platform-tab","explicit-arm","explicit-availability","explicit-availability-resumed","explicit-offline-observation","export-error","extension-config-ready","fail-closed-after-unmute-error","fail-closed-explicit-mute","fail-closed-on-explicit-mute","fail-closed-on-unmute-verification-error","fallback-route","first-authenticated-observation","global-content-hotkey-fallback","global-overlays-enabled","global-overlays-hidden","groq-audio-2p","groq-whisper","guard-not-installed","has-error","heartbeat","heartbeat-reaffirm-muted","host-mismatch","host-not-visible","hotload-heartbeat","hotload-replace","idle-api-unavailable","idle-confirm-again","idle-safe","idle-unavailable","income-bar","income-key","incoming-attempt-replaced-before-click","incoming-dialog-closed","initial-route","interpreter-preview-preference-changed","keyboard-command","keyboard-content-fallback","lab-isolation-active","lab-operation-failed","lab-or-state-changed","lab-safety-lock-before-click","lab-sender-denied","laboratory-lock","layout-shift","lease-mismatch","live-console-sender-required","live-ui","local-completed-calls","local-date-rollover","locked-confirm-again","manual","manual-emergency","manual-pause","media-elements-present","mic-icon","mic-toggle","microphone-output-verified-on","microphone-state-applied","microphone-state-error","minute-bar","minute-key","missing-call-source-tab","missing-request-id","modality-not-eligible","module-or-js","mount-failed","mouse-chord-global","mute-off","mute-on","native-bridge-error","native-live-caption","native-only-startup","native-status","new-incoming-dialog-before-previous-attempt-terminal","nextjs-assets","no-active-lease","no-authenticated-cloud-tab","no-authorized-cloud-tab-no-output-to-control","no-call","no-call-page-injection-no-microphone-command","no-cloud-tabs","no-media-elements-observed-in-dom","no-offscreen-close-no-page-injection-no-microphone-command","no-page-injection-while-any-cloud-call-route-is-open","no-reload-when-call-state-cannot-be-verified","no-runtime-reload-no-page-injection-until-confirmed-safe-boundary","no-second-click","no-store","not-active-target","not-claimed","not-observed","not-rating-route","nuxt-assets","official-sync-fallback","official-today","offline","offline-microphone-on","one-toggle-per-physical-hotkey","online","operator-must-unmute-explicitly","os-state-change","overlay-button","overlay-host-missing-or-detached","overlay-not-visible","overlay-route-watchdog","overlay-stale-fx","overlay-start-stale-fx","page-context-authenticated-no-tab-create-no-navigation-no-reload","page-dom","page-time-origin","page-trpc","page-trpc-call-safe","page-trpc-silent","pagehide-fallback","parallel-read-only-checks","pending-call-resolved","pending-retry","periodic-query","permitted-connect-only","platform-end-call","platform-page-context","platform-screenshot","platform-surface-change","platform-timer-backdated","platform-url-change","popup-only","popup-open","popup-sync","popup-user-activation","post-authorization-revalidation-failed","pre-call-platform-mirror","pre-call-toggle","pre-scheduled","preference-disabled","preference-enabled","presence-check-unavailable","presence-disarmed","presence-state-changed","presence-unavailable-confirm-again","presence-verification-pending","preserve-call-and-defer-page-hotload","preserve-current-call-and-wait-for-safe-boundary","preserve-existing-call-page-without-reinjection","preserve-user-intent-until-verified","preview-processing-error","pro_rata_by_second_assumed","profile-only-no-call-page-no-microphone-command","profile-route-not-authorized","profile-widget-hotload-tab","protected-call-context","query-error","query-exception","query-timeout","rating-route","rating-route-direct","rating-route-left-before-confirmation","rating-route-left-before-stars","rating-stars","rating-stars-confirmed","rating-stars-not-observed","rating-stars-route","rating-stars-timeout","rating-stars-visible","react-root-candidate","read-only-except-validated-connect","ready-safe","recent-scan","reconcile-no-call-route","reconcile-platform-telemetry","release-message-failed","remote-accepted","render-confirmed","request-body-and-headers-not-captured","request-id-required","response_format","route-changed","route-detection","route-fallback","route-fallback-no-rating","route-not-call","runtime-boundary","runtime-start","runtime-startup","runtime-stopped","runtime-upgrade-replaced","safe-boundary","scheduled","screenshots-disabled-pending-privacy-review","sender-not-authorized","session-delete","session-ended-confirm-again","session-persistence-unavailable-confirm-again","session-reset","session-restore","session-restore-api-error","session-restore-exception","session-state-invalid-confirm-again","session-storage-unavailable","settings-changed-confirm-again","shadow-root-unavailable","signal-interpreter-call-mic-reminder","signal-interpreter-earnings-overlay","signal-interpreter-quick-autoanswer-widget","signal-interpreter-quick-autoanswer-widget-style","signal-interpreter-telemetry","signal-live-console","signal-network-window","signal-observation-sync","signal-observation-sync-retry","signal-platform-screenshot","signal-presence-restore-retry","signin-opened","signin-opened-fallback","siq-details","siq-dot","siq-head","siq-idle","siq-title","siq-toggle","siq-visibility","source-only","source-tab-closed","spa-route-change","stale-or-used","star-class-or-title-heuristic","startup","state-check","structural-id-surface","svelte-assets","tab-activated","tab-changed","tab-closed","tab-complete","tab-loaded","tab-removed","tab-update","tab-url-change","tab-url-changed","telemetry-start","toggle-auto-answer","toggle-extension-microphone","toggle-global-overlays","transcription-temporarily-disabled","unexpected-query-state","unknown","unmute-errors-revert-to-mute-and-verify-again","unsupported-widget-message","update-available","update-available-no-call","url-change","user-interaction-observer","user-stop","verbose_json","verification-error-confirm-again","verification-failed","verification-pending","verify-only-no-state-change","version-changes-with-development","video-navigation","vite-assets","vue-assets","waiting-for-call-muted","watchdog-remount","web-hotload","web-hotload-tab","webpack-assets","whisper-large-v3-turbo"]);
const DOMAIN_NAMES=["OPERACION","EXPERIENCIA","SALUD_TECNICA","ECONOMIA"];
function classifyAction(a){
  if(a==="CALL_OBSERVABILITY_CHECKPOINT")return ["OPERACION","LLAMADAS"];
  if(/EARNINGS_OVERLAY/.test(a))return ["EXPERIENCIA","OVERLAYS"];
  if(/EARNINGS|EXCHANGE_RATE|BILLING|REVENUE|PLATFORM_OFFICIAL|PLATFORM_MIRROR/.test(a))return ["ECONOMIA",/EXCHANGE_RATE/.test(a)?"TIPO_CAMBIO":/OFFICIAL|MIRROR|RECONCIL/.test(a)?"CONCILIACION":"FACTURACION"];
  if(/OBSERVATION_SYNC|OBSERVABILITY|TELEMETRY_MAINTENANCE|STORAGE|PERSIST|DB_ERROR/.test(a))return ["SALUD_TECNICA","PERSISTENCIA"];
  if(/MICROPHONE|MEDIA_HEALTH|AUDIO|ALERT_SOUND|SOUND|CAPTION|TRANSCRIPTION/.test(a))return ["EXPERIENCIA",/CAPTION|TRANSCRIPTION/.test(a)?"TRANSCRIPCION":"AUDIO"];
  if(/OVERLAY|PROFILE_WIDGET/.test(a))return ["EXPERIENCIA","OVERLAYS"];
  if(/AUTO_ANSWER|CONNECT_|ANSWER_FLOW|ATTEMPT_ALREADY_CLICKED|GRANT_|LAB_SAFETY_LOCK/.test(a))return ["OPERACION","AUTO_ANSWER"];
  if(/INCOMING|MISSED_CALL|CALL_ROUTE|CALL_TIMER|CALL_END_|CALL_START_|RATING_|CALL_ALREADY_ACTIVE/.test(a))return ["OPERACION","LLAMADAS"];
  if(/AVAILABILITY|PRESENCE|PLATFORM_SESSION|PLATFORM_ONLINE|PLATFORM_TELEMETRY_RECONCILED|SIGNAL_SESSION/.test(a))return ["OPERACION","DISPONIBILIDAD"];
  if(/NETWORK/.test(a))return ["SALUD_TECNICA","RED"];
  if(/PERFORMANCE/.test(a))return ["SALUD_TECNICA","RENDIMIENTO"];
  if(/INTEGRITY|INVARIANT|SCOPE|AUTHORIZATION|SECURITY/.test(a))return ["SALUD_TECNICA","INTEGRIDAD"];
  if(/SCREEN_MAP|SCREENSHOT|PLATFORM_SURFACE|PLATFORM_URL|USER_INTERACTION|FORM_SUBMITTED|PAGE_VISIBILITY|CONSOLE_OPEN|ACTION_INDICATOR/.test(a))return ["EXPERIENCIA","INTERFAZ"];
  if(/PAGE_RUNTIME_ERROR|PAGE_UNHANDLED_REJECTION|PAGE_LIFECYCLE|HOTLOAD|RUNTIME|STATE_|OBSERVER_|WORKER|TAB_LIFECYCLE/.test(a))return ["SALUD_TECNICA","RUNTIME"];
  return ["SALUD_TECNICA","RUNTIME"];
}
const BOOL_KEYS=new Set(("ready authorizedProfile configEnabled labSafetyLock presenceArmed connectFound connectDisabled buttonDisabledAtClick grantOk eligible clicked accepted confirmed inCall visible success ok blocked missed connected available armed autoAnswerEnabled observationEnabled performanceTelemetryEnabled interactionTelemetryEnabled microphoneMuted microphoneOutputMuted muted paused ended enabled focused online persisted ratingStarsVisible ratingPromptVisible ratingValueObserved ratingSubmissionObserved callReportExpected ratingStarsConfirmationExpected countedInEarnings automatic routeConfirmed disabled found hasAudio hasVideo senderEnabled trackEnabled outputMuted hasCallRoute callActive routePresent").split(" "));
const NUM_KEYS=new Set(("durationMs latencyMs elapsedMs timeoutMs attempt attempts sequence delayMs ageMs count retryCount pendingCount queueDepth frameCount sampleRate dropCount errorCount warningCount statusCode clickLatencyMs authorizationLatencyMs authorizationVerificationMs grantGeneration currentPresenceGeneration presenceGeneration revalidationSchemaVersion retryMs targetSequence ackedSequence batches tabCount authenticatedCount onlineCount callCount probeErrors microphoneOutputTrackCount microphoneOutputSenderCount trackCount senderCount windowSeconds endpointCount totalDurationMs maxDurationMs avgDurationMs observedSeconds platformSeconds billableSecondsAssumed ratePerMinute estimatedRevenue estimatedAmount earnedUsd dailyCallsToday completedToday unfinishedToday totalCalls missedCalls callLength rate todayBaselineUsd currentMonthBaselineUsd localEstimateUsd deltaUsd summaryFields tableCount visibleLines nodeCount newResources transferBytes uptimeMs monotonicMs width height devicePixelRatio domInteractiveMs domContentLoadedMs loadMs downlinkMbps rttMs usedBytes totalBytes limitBytes longTasks longTaskTotalMs longestTaskMs layoutShifts layoutShiftScore addedNodes removedNodes attributes textChanges nodes buttons dialogs audio video iframes inputs selects mediaElementsFound currentTime readyState networkState volume permittedConnectClicks prohibitedClicks callCount seconds usdMxnRate fxRate maxEvents dbWrites dbErrors").split(" "));
const TIME_KEYS=["detectedAt","clickedAt","closedAt","dialogClosedAt","classifiedAt","confirmedAt","startedAt","endedAt","ratingConfirmationAt","capturedAt","checkpointAt","lastHeartbeatAt"];
const ENUMS={
  modality:new Set(["OPI","VRI","unknown"]),
  availability:new Set(["online","offline","busy","away","unknown","available","unavailable"]),
  state:new Set(["online","offline","busy","away","unknown","available","unavailable","active","closed","idle"]),
  callState:new Set(["active","closed","idle"]),
  status:new Set(["missed","completed","unfinished","answered","active","closed","idle","unknown","ok","error","pending","prepared","applied","unapplied"]),
  checkpoint:new Set(["call-answered","call-ended"]),
  visibility:new Set(["visible","hidden","prerender","unloaded"]),
  effectiveType:new Set(["slow-2g","2g","3g","4g"]),
  readyState:new Set(["loading","interactive","complete"]),
  method:new Set(["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"]),
  type:new Set(["main_frame","sub_frame","stylesheet","script","image","font","object","xmlhttprequest","ping","csp_report","media","websocket","other","fetch","navigation","audio","video"]),
  currency:new Set(["USD","MXN","EUR","CAD","GBP"]),
  period:new Set(["today","currentMonth","previousMonth","week","month","year","custom"]),
  microphoneOutputStatus:new Set(["idle","idle-safe","prepared","verified","applied","unapplied","error","unknown","muted","unmuted"]),
  updatePhase:new Set(["steady","pending","ready","deferred","applying","error"]),
  transport:new Set(["all-frames","main-frame","offscreen"]),
  event:new Set(["focus","blur","online","offline","pageshow","pagehide","freeze","resume"]),
  billingRule:new Set(["pro_rata_by_second_assumed"]),
  endSource:new Set(["rating-route","call-route","platform","manual","unknown"])
};
const NESTED_KEYS=["readiness","postAuthorizationReadiness","metrics","document","navigation","connection","memory","performance","mutations","resources","controls","counters","guarantees","dialog","finalCall","evidence","ratingEvidence","telemetry","summary","expected","observed"];
const SOURCE_NAMES=new Set(["background","content","runtime","alarm","webRequest","microphone","popup","presence","offscreen","platform","overlay","storage","network","UI","ui"]);
const PHASES=new Set(["start","started","completed","error","blocked","timeout","aborted","event"]);
const OUTCOMES=new Set(["error","blocked","timeout","success","observed"]);
const levels=new Set(["info","warn","error","debug"]);
function errorKind(v){
  if(!v)return null;const s=String(v).toLowerCase();
  if(/sender.not.authorized|permission|unauthori|forbidden|access.denied/.test(s))return "AUTHORIZATION";
  if(/context.invalidated|context.lost|receiving.end.does.not.exist/.test(s))return "RUNTIME_CONTEXT";
  if(/timeout|timed.out|abort/.test(s))return "TIMEOUT";
  if(/network|offline|fetch|net::err/.test(s))return "NETWORK";
  if(/quota|rate.limit|429/.test(s))return "QUOTA";
  if(/sha256|hash|integrity|mismatch/.test(s))return "INTEGRITY";
  return "OTHER";
}
function reasonEnum(v){return typeof v==="string"&&((KNOWN_REASONS.has(v)||KNOWN_ACTIONS.has(v))||/^AVAILABILITY_(ONLINE|OFFLINE|BUSY|AWAY|UNKNOWN)$/.test(v))?v:null;}
function routeClass(raw){
  let s=typeof raw==="object"&&raw?raw.route||raw.path||raw.url:raw;if(typeof s!=="string")return null;
  try{if(/^https?:\/\//.test(s)){const u=new URL(s);if(u.hostname!=="app.cloudinterpreter.com")return "EXTERNAL";s=u.pathname;}}catch(_){return "OTHER";}
  s=s.split(/[?#]/)[0];
  if(/^\/call(?:\/|$)/.test(s))return "CALL";
  if(/^\/(?:rating|rate)(?:\/|$)/.test(s))return "RATING";
  if(/^\/profile\/[^/]+\/logs\/scheduled(?:\/|$)/.test(s))return "SCHEDULED";
  if(/^\/profile\/[^/]+\/logs(?:\/|$)/.test(s))return "STATISTICS";
  if(/^\/profile\/[^/]+\/appointments(?:\/|$)/.test(s))return "APPOINTMENTS";
  if(/^\/profile\/[^/]+\/finance(?:\/|$)/.test(s))return "FINANCE";
  if(/^\/profile(?:\/|$)/.test(s))return "PROFILE";
  if(/^\/selfcheck(?:\/|$)/.test(s))return "SELFCHECK";
  if(/^\/(?:login|signin|auth)(?:\/|$)/.test(s))return "AUTH";
  return "OTHER";
}
function cleanFields(o,depth=0){
  const out={};if(!o||typeof o!=="object"||Array.isArray(o)||depth>3)return out;
  for(const k of BOOL_KEYS)if(typeof o[k]==="boolean")out[k]=o[k];
  for(const k of NUM_KEYS)if(typeof o[k]==="number"&&Number.isFinite(o[k]))out[k]=o[k];
  for(const k of TIME_KEYS){const t=timestamp(o[k]);if(t)out[k]=t;}
  for(const [k,vals] of Object.entries(ENUMS))if(vals.has(o[k]))out[k]=o[k];
  for(const k of ["reasonCode","reason","presenceReason","confirmation","endSignal","checkpointReason"]){const v=reasonEnum(o[k]);if(v)out[k]=v;}
  if(Array.isArray(o.blockedReasons)){const reasons=[...new Set(o.blockedReasons.map(reasonEnum).filter(Boolean))].sort().slice(0,12);if(reasons.length)out.blockedReasons=reasons;if(o.blockedReasons.some(x=>!reasonEnum(x)))out.unknownBlockedReasonCount=o.blockedReasons.filter(x=>!reasonEnum(x)).length;}
  const rc=routeClass(o.route||o.expectedRoute||o.current);if(rc)out.route=rc;
  if(o.previous){const c=routeClass(o.previous);if(c)out.previousRoute=c;}
  for(const k of NESTED_KEYS){const sub=cleanFields(o[k],depth+1);if(Object.keys(sub).length)out[k]=sub;}
  return out;
}
async function endpointSummary(v,opaque){
  if(!v||typeof v!=="object")return null;
  const out=cleanFields(v);const u=v.url||v.name;
  if(typeof u==="string"&&u.length<=1200){out.endpoint=await opaque(u.split(/[?#]/)[0]);out.route=routeClass(u);}
  return out;
}
const PASSIVE=new Set(["SCREEN_MAP","PLATFORM_SURFACE_SNAPSHOT","USER_INTERACTION","FORM_SUBMITTED","PLATFORM_SCREENSHOT_UNCHANGED"]);
const REPEATING=new Set(["AUTO_ANSWER_READINESS","PLATFORM_TELEMETRY_RECONCILED","PAGE_VISIBILITY_CHANGED","HOTLOAD_CALL_LEASE_HEARTBEAT","EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFIED"]);
const isPriority=(a,e)=>/MISSED_CALL|INCOMING|CONNECT_|ANSWER_FLOW|AUTO_ANSWER_(?:AUTHORIZATION|BLOCKED|ELIGIBLE|RETRY|NOT_READY)|CALL_ROUTE|CALL_RATING|CALL_OBSERVABILITY_CHECKPOINT/.test(a)||e.level==="error"||e.level==="warn"||/ERROR|FAILED|TIMEOUT|BLOCKED|REJECTED|INVARIANT/.test(a);
function addRange(ranges,seq){const last=ranges.at(-1);if(last&&last[1]===seq-1)last[1]=seq;else ranges.push([seq,seq]);}

const MC_ACTIONS=new Set(["MISSED_CALL_OFFICIAL_OBSERVED","INCOMING_ATTEMPT_UNCONFIRMED","MC_NOTICE_CORROBORATED","MC_NOTICE_IDENTITY_AMBIGUOUS","MC_OBSERVER_HEALTH","MC_WATCHDOG_COVERAGE","MC_WATCHDOG_ERROR","MC_CONNECT_DISPATCH_OBSERVED","MC_ATTEMPT_TIMELINE","MC_INCIDENT_CONTEXT"]);
const MC_NUMBERS=["documentTimeOriginMs","dispatchMonotonicMs","scanDurationMs","scanned","pollGapMs","sendFailures","unresolvedNotices","noticeCount","coverageGapMs","coveredTabs","uncoveredTabs","contextFirstSequence","contextLastSequence","contextEvents","attemptCandidates","terminalSequence","ringCandidates","ringToDialogMs","dialogToAuthMs","authToEligibleMs","dialogToClickMs","clickToRouteMs","clickDispatchMs","blockedCount","observerBlindMs","pendingReportCount","clockDeltaMs","readinessAgeMs"];
const MC_BOOLEANS=["official","scanComplete","scanError","mutationActive","pollActive","mainRuntimeActive","nativeIdentityAvailable","trusted","dispatchObserved","dispatchTrusted","timingMonotonic","recoveredFromOutbox","contextWindowComplete","readinessFresh"];
const MC_ENUMS={screen:["PROFILE","APPOINTMENTS","STATISTICS","CALL","RATING","OTHER"],observerRevision:["mc-1"],method:["mutation","poll","watchdog","startup","visibility"],scanScope:["DOCUMENT","MUTATION","DISPATCH"],observerState:["INDETERMINATE","NOTICE_VISIBLE","OBSERVED_NO_NOTICE","PROBE_RESPONSIVE"],association:["TEMPORAL_CANDIDATE","AMBIGUOUS","NONE"],associationTimeBasis:["OBSERVED_AT","PLATFORM_TIMESTAMP"],dedupQuality:["UNSCOPED","NATIVE_ID","TIMESTAMP_ONLY"],noticeDateOrder:["YMD","MDY","DMY","AMBIGUOUS"],noticePrecision:["MINUTE","SECOND"],noticeSurface:["SEMANTIC","POSITIONED"],attemptOutcome:["ANSWERED","UNCONFIRMED"],terminalAction:["ANSWER_FLOW_ROUTE_CONFIRMED","INCOMING_ATTEMPT_ANSWERED","INCOMING_ATTEMPT_UNCONFIRMED","CONNECT_FLOW_FAILED_NO_CALL_ROUTE","CONNECT_ROUTE_TIMEOUT","CONNECT_ERROR"]};
function mcFields(p){
  const out={};for(const k of MC_NUMBERS)if(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=0)out[k]=p[k];
  for(const k of MC_BOOLEANS)if(typeof p[k]==="boolean")out[k]=p[k];
  for(const [k,values] of Object.entries(MC_ENUMS))if(values.includes(p[k]))out[k]=p[k];
  for(const k of ["observedAt","dispatchAt","answeredAt","contextWindowStartAt","contextWindowEndAt"]){const v=timestamp(p[k]);if(v)out[k]=v;}
  if(typeof p.noticeDedupKey==="string"&&/^[a-f0-9]{64}$/.test(p.noticeDedupKey))out.noticeDedupKey=p.noticeDedupKey;
  if(typeof p.platformStamp==="string"&&/^(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}) \d{2}:\d{2}(?::\d{2})?(?: (?:Z|[+-]\d{2}:\d{2}))?$/.test(p.platformStamp))out.platformStamp=p.platformStamp;
  if(typeof p.platformDay==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.platformDay))out.platformDay=p.platformDay;
  if(typeof p.noticeZone==="string"&&/^(?:UNSPECIFIED|Z|[+-]\d{2}:\d{2})$/.test(p.noticeZone))out.noticeZone=p.noticeZone;
  if(Array.isArray(p.revalidationFailureCodes))out.revalidationFailureCodes=p.revalidationFailureCodes.filter(x=>KNOWN_ACTIONS.has(x)).slice(0,20);
  return out;
}

async function projectTaxonomy(batch,forensic=false){
  if(batch?.schema!=="signal-interpreter-observation-batch/v1"||!/^batch-[a-f0-9-]{36}$/i.test(batch.batchId||"")||!Array.isArray(batch.events)||batch.events.length<1||batch.events.length>200)fail("invalid-observation-batch");
  let salt=await get("siDriveCorrelationSaltV1");if(!salt){salt=crypto.randomUUID();await set("siDriveCorrelationSaltV1",salt);}
  const memo=new Map();
  async function opaque(v){
    if(v==null||!["string","number"].includes(typeof v)||String(v).length===0||/^\[(?:REDACTED|PHONE|EMAIL|OMITTED|MAX_DEPTH)\]$/.test(String(v)))return null;
    const key=String(v).slice(0,512);if(!memo.has(key))memo.set(key,await hash(salt+":"+key));return memo.get(key);
  }
  const mc11=batch.projectionRevision===11,mc10=batch.projectionRevision===10||mc11,mc9=batch.projectionRevision===9||mc10,mc8=batch.projectionRevision===8||mc9,mc7=batch.projectionRevision===7||mc8,mc6=batch.projectionRevision===6||mc7,mc5=batch.projectionRevision===5||mc6,mc4=batch.projectionRevision===4||mc5,mc=batch.projectionRevision===3||mc4;
  const events=[],counts=Object.fromEntries(DOMAIN_NAMES.map(x=>[x,0])),byAction={},aggregateIndex=new Map();
  let previous=0,aggregated=0,unknown=0;
  for(const e of batch.events){
    if(!Number.isSafeInteger(e.sequence)||e.sequence<=previous)fail("invalid-event-sequence");previous=e.sequence;
    const raw=typeof e.action==="string"?e.action:"UNKNOWN",known=KNOWN_ACTIONS.has(raw)||(mc&&MC_ACTIONS.has(raw))||(mc4&&["MC_INCIDENT_ARCHIVE_VERIFIED","MC_INCIDENT_ARCHIVE_PENDING"].includes(raw))||(mc5&&raw==="MC_TAB_LIFECYCLE")||(mc6&&["AUTO_ANSWER_PREPARATION_PROBE","AUTO_ANSWER_PREPARATION_RESULT","AUTO_ANSWER_PREPARATION_INCOMPLETE"].includes(raw))||(mc7&&raw==="OBSERVABILITY_CAPACITY_SAMPLE");
    const action=known?raw:"UNMAPPED_EVENT";
    const [domain,responsibility]=mc&&/^MC_(?:OBSERVER|WATCHDOG)/.test(action)?["SALUD_TECNICA","RUNTIME"]:mc&&/^MC_(?:CONNECT|ATTEMPT)/.test(action)?["OPERACION","AUTO_ANSWER"]:mc&&/^MC_(?:NOTICE|INCIDENT)/.test(action)?["OPERACION","LLAMADAS"]:classifyAction(action);
    counts[domain]++;byAction[action]=(byAction[action]||0)+1;if(!known)unknown++;
    const p=e.payload||{}, cor=e.correlation||{}, sess=e.session||{}, ctx=e.context||{};
    const correlation={};
    for(const [k,v] of Object.entries({
      eventId:e.id,traceId:e.traceId,operationId:e.operationId,parentEventId:e.parentEventId,
      attemptId:cor.attemptId??p.attemptId,pendingId:cor.pendingId??p.pendingId??(raw==="MISSED_CALL_CLASSIFIED"?p.id:null),
      callId:cor.callId??p.callId??sess.callId??ctx.callId??p.finalCall?.callId,
      previousCallId:cor.previousCallId??p.previousCallId,flowId:cor.flowId??p.flowId,
      leaseId:cor.leaseId??p.leaseId,sessionId:cor.sessionId??sess.sessionId??p.sessionId,
      pageId:cor.pageId??sess.pageLifecycleId??ctx.pageLifecycleId,
      tabId:cor.tabId??e.tabId??p.tabId??p.sourceTabId??sess.sourceTabId,
      windowId:cor.windowId??p.windowId??p.sourceWindowId??sess.sourceWindowId
    })){const h=await opaque(v);if(h)correlation[k]=h;}
    if(mc){const incident=await opaque(cor.incidentId??p.incidentId);if(incident)correlation.incidentId=incident;}
    const details=cleanFields(p);
    if(mc)Object.assign(details,mcFields(p));
    if(mc4){if(p.observerRevision==="mc-2")details.observerRevision="mc-2";for(const k of ["responsiveTabs","contextRecordCount","contextPartCount","indeterminateEvents","blindMs"])if(Number.isSafeInteger(p[k])&&p[k]>=0)details[k]=p[k];if(["COMPLETE_RECORDED_CONTEXT","INCOMPLETE_CONTEXT","PENDING"].includes(p.archiveStatus))details.archiveStatus=p.archiveStatus;if(["WINDOW_NOT_MATURE","DB_UNAVAILABLE","DRIVE_PENDING","ARCHIVE_RETRY"].includes(p.archiveReason))details.archiveReason=p.archiveReason;if(typeof p.manifestId==="string"&&/^[A-Za-z0-9_-]{10,128}$/.test(p.manifestId))details.manifestId=p.manifestId;if(typeof p.manifestSha256==="string"&&/^[a-f0-9]{64}$/.test(p.manifestSha256))details.manifestSha256=p.manifestSha256;}
    if(mc5){if(p.observerRevision==="mc-3")details.observerRevision="mc-3";if(["DISCARDED","FROZEN","LOADING","RESUMED"].includes(p.tabLifecycle))details.tabLifecycle=p.tabLifecycle;for(const k of ["frozen","discarded","autoDiscardable"])if(typeof p[k]==="boolean")details[k]=p[k];}
    if(mc6){
      if(p.observerRevision==="mc-4")details.observerRevision="mc-4";
      for(const k of ["readinessCheckMs","detectedToReadinessMs","readyToRequestMs","detectedToRequestMs","detectedToFirstReadyMs","lastBlockedOffsetMs","blockedObservations","previousAuthorizationAttempts","runtimeAgeMs","bootstrapMonoMs","bootstrapWorkerOriginMs","bootstrapElapsedMs","rpcAuthorizeOutsideHandlerMs","rpcValidateOutsideHandlerMs","networkTraceRepeated","rpcBeforeSendMs","rpcAuthorizeRttMs","rpcAuthorizeHandlerMs","rpcAuthorizeStartupMs","rpcAuthorizeWorkerOriginMs","rpcBetweenMs","rpcValidateRttMs","rpcValidateHandlerMs","rpcValidateStartupMs","rpcValidateWorkerOriginMs","rpcPreparedAgeMs","rpcPostValidateMs","clickInvokeMonoMs","clickReturnMonoMs","networkTraceDropped","networkTraceEvicted","networkTraceUnmatched","networkTracePending","networkTraceStartEpochMs","networkTraceEndEpochMs","networkTraceWorkerOriginMs"])if(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=0)details[k]=p[k];
      for(const k of ["rpcMeasurementComplete","rpcWorkerRestarted","clickReturned","dispatchCaptureSeen","networkTraceEnabled"])if(typeof p[k]==="boolean")details[k]=p[k];
      if(["prepared","live"].includes(p.rpcVerificationSource))details.rpcVerificationSource=p.rpcVerificationSource;
      if(["ABSENT","ACTIVE_NOT_READY","PREPARED","UNVERIFIED"].includes(p.runtimeState))details.runtimeState=p.runtimeState;
      if(["probe","result"].includes(p.preparationStage))details.preparationStage=p.preparationStage;
      if(["missing","present","incompatible-active","route-invalid","not-eligible","protected-or-ineligible","probe-unavailable","document-or-safety-changed","unconfirmed","api-error"].includes(p.preparationOutcome))details.preparationOutcome=p.preparationOutcome;
      for(const k of ["preparationObserverActive","preparationReady"])if(typeof p[k]==="boolean")details[k]=p[k];
      if(["profile-hotload","coverage-watchdog","profile-navigation","operator-arm"].includes(p.trigger))details.preparationTrigger=p.trigger;
      if(["ROUTE_OBSERVED","CLICK_WITHOUT_ROUTE","NO_CLICK_OBSERVED","EVIDENCE_INCOMPLETE"].includes(p.causalBoundary))details.causalBoundary=p.causalBoundary;
      const origin=await opaque(ctx.browserDocumentRef);if(origin)correlation.browserDocument=origin;
      const boot=await opaque(p.bootstrapRef);if(boot)correlation.bootstrapRef=boot;
      if(["presence-load","presence-change","authorization-retry","mutation","observer-start","config-apply","release-retry","attempt-replaced","unknown"].includes(p.attemptTrigger))details.attemptTrigger=p.attemptTrigger;
      if(["ring.mp3-start","ring.mp3-completed"].includes(p.trigger))details.bootstrapTrigger=p.trigger;
      const ingested=timestamp(e.ingestedAt);if(ingested&&(isPriority(raw,e)||raw==="NETWORK_ACTIVITY_WINDOW"||/^MC_|^AUTO_ANSWER_BOOTSTRAP/.test(raw)||correlation.attemptId))details.ingestedAt=ingested;
      if(raw==="NETWORK_ACTIVITY_WINDOW"&&Array.isArray(p.networkTrace))details.networkTrace=await Promise.all(p.networkTrace.slice(0,96).map(async n=>{
        const out={};for(const k of ["browserEpochMs","receivedEpochMs","workerMonoMs","workerOriginMs","durationBrowserMs","statusCode","frameId","requestSegment"])if(typeof n[k]==="number"&&Number.isFinite(n[k])&&n[k]>=0)out[k]=n[k];
        for(const [k,allowed] of Object.entries({kind:["RING_ASSET","WS_HANDSHAKE","RPC_HTTP","XHR_FETCH","NAVIGATION"],phase:["START","END","ERROR"],requestMethod:["GET","POST","PUT","PATCH","DELETE","OPTIONS","HEAD","OTHER"]}))if(allowed.includes(n[k]))out[k]=n[k];
        for(const [k,v] of Object.entries({requestRef:n.requestRef,endpointRef:n.endpointRef,documentRef:n.documentRef,tabId:n.tabId})){const h=await opaque(v);if(h)out[k]=h;}return out;
      }));
    }
    if(mc7){
      for(const k of ["sourceAgeMs","reportQueueMs"])if(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=0)details[k]=p[k];if(typeof p.reportFresh==="boolean")details.reportFresh=p.reportFresh;
      if(raw==="OBSERVABILITY_CAPACITY_SAMPLE"&&p.metaSchema==="capacity-v1"){
        details.metaSchema="capacity-v1";
        if(["DEMONSTRATED_LOCAL","DEGRADED","UNKNOWN","UNAVAILABLE"].includes(p.metaEvidenceState))details.metaEvidenceState=p.metaEvidenceState;
        for(const k of ["metaWorkerOriginMs","metaSampleEpochMs","metaSuppressed","metaTabCount","metaTabOverflow","metaProbeAgeMs","metaProbeCompletionAgeMs","metaProbeSkipped","metaProbeFailures","metaProbeEligible","metaProbeCovered","metaProbeResponsive","metaProbeSchedulerLagMs","metaEventQueueDepth","metaEventQueueOldestMs","metaEventQueueFailures","metaSequenceHighWater","metaSyncSequenceDistance","metaLastDbWriteMs","metaLastRingWriteMs","metaSyncQueueDepth","metaSyncQueueEnqueued","metaSyncActiveAgeMs","metaSyncAckSequence","metaSyncBacklog","metaSyncFailures","metaSyncSampleAgeMs","metaSyncAckAgeMs"])if(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=0)details[k]=p[k];
        for(const k of ["metaProbeBusy","metaLastDbSucceeded","metaLastRingSucceeded"])if(typeof p[k]==="boolean")details[k]=p[k];
        if(Array.isArray(p.metaRows))details.metaRows=await Promise.all(p.metaRows.slice(0,20).map(async v=>{const o={};for(const k of ["tabId","documentRef"]){const h=await opaque(v[k]);if(h)o[k]=h;}for(const k of ["readinessAgeMs","coverageAgeMs","probeRoundtripMs","probeHandlerMs","probeOutsideHandlerMs","preflightAgeMs","preflightRemainingMs","preflightGeneration","preflightRevision","preflightFlightAgeMs","preflightRawPending","preflightStarts","preflightCompleted","preflightTimeouts","preflightHits","preflightMisses","preflightInvalidations","preflightLastCompletionAgeMs","preflightStorageMs","preflightIdleMs","preflightTabsMs","preflightTimerGapMs","preflightWorkerOriginMs","coldAuthPending","coldAuthStarts","coldAuthTimeouts","coldAuthQuarantined","coldAuthLastElapsedMs"])if(typeof v[k]==="number"&&Number.isFinite(v[k])&&v[k]>=0)o[k]=v[k];for(const k of ["runtimeFresh","sameDocument","preflightValid","preflightArmed","preflightBusy"])if(typeof v[k]==="boolean")o[k]=v[k];for(const [k,a] of Object.entries({capabilityState:["DEMONSTRATED_LOCAL","DEGRADED","UNKNOWN","UNAVAILABLE"],capabilityReason:["RUNTIME_OR_CLOCK_UNKNOWN","INTENTIONALLY_DISARMED","LOCAL_GUARD_BLOCKED","FRESH_LOCAL_PREDICATES","PREFLIGHT_NOT_FRESH_OR_GENERATION","RUNTIME_ABSENT_AT_PROBE"],notificationCoverage:["FRESH_SAMPLE","INDETERMINATE","UNKNOWN"],transportState:["UNKNOWN"],adjudicationState:["NO_OBSERVABLE"],preflightState:["DISARMED","UNAVAILABLE","FRESH","PENDING_OR_QUARANTINED","STALE","UNKNOWN"],preflightLastOutcome:["UNKNOWN","RUNNING","INVALIDATED","INELIGIBLE","COMPLETED","TIMEOUT","API_ERROR"],preflightLastInvalidation:["prepared-check-timeout","prepared-api-unavailable","prepared-check-unavailable-or-ineligible","prepared-profile-unavailable","tab-created","tab-removed","tab-replaced","tab-state-changed","policy-changed","session-restore"]}))if(a.includes(v[k]))o[k]=v[k];return o;}));
      }
    }
    if(mc11&&raw==="OBSERVABILITY_CAPACITY_SAMPLE"&&p.metaSchema==="capacity-v1"){
      for(const k of ["metaRingCustodySampleAgeMs","metaRingOnlyCount","metaRingBlockedCount","metaRetentionProofRecorded","metaRetentionProofUnbound"])if(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=0)details[k]=p[k];
      if(typeof p.metaRingCustodyDurable==="boolean")details.metaRingCustodyDurable=p.metaRingCustodyDurable;
      if(["TRACKED","RING_ONLY","LEGACY_UNVERIFIED","BLOCKED","BLOCKED_VOLATILE","UNKNOWN"].includes(p.metaRingCustodyState))details.metaRingCustodyState=p.metaRingCustodyState;
      if(["VERIFIED_LAST_BATCH","PARTIAL_IDENTITY","DEGRADED","UNKNOWN"].includes(p.metaRetentionProofState))details.metaRetentionProofState=p.metaRetentionProofState;
    }
    if(mc11&&raw==="TELEMETRY_MAINTENANCE"&&p.pruned&&typeof p.pruned==="object"){
      const c=p.pruned,d={};
      for(const k of ["retentionRemoteCursor","retentionAckedSequence","retentionFirstRingSequence","retentionDeferredExpired","retentionDeferredExcess","expiredEvents","excessEvents"])if(Number.isSafeInteger(c[k])&&c[k]>=0)d[k]=c[k];
      if(["FENCED","NO_VERIFIED_CURSOR","RING_UNKNOWN","STORAGE_UNAVAILABLE","JOURNAL_UNKNOWN"].includes(c.retentionFenceStatus))d.retentionFenceStatus=c.retentionFenceStatus;
      if(Object.keys(d).length)details.retention=d;
    }
    if(mc8&&raw==="OBSERVABILITY_CAPACITY_SAMPLE"&&p.metaSchema==="capacity-v1"){
      if(["COHERENT_POINT_SAMPLE","INDETERMINATE"].includes(p.metaScopeState))details.metaScopeState=p.metaScopeState;
      if(Number.isSafeInteger(p.metaCachedOutside)&&p.metaCachedOutside>=0)details.metaCachedOutside=p.metaCachedOutside;
      if(typeof p.metaCacheOverflow==="boolean")details.metaCacheOverflow=p.metaCacheOverflow;
      if(Array.isArray(details.metaRows))for(let i=0;i<details.metaRows.length;i++){const v=p.metaRows[i],o=details.metaRows[i];for(const k of ["probeScanWaitMs","probeReportedScanMs","probeReportWaitMs","probeReportCount","probeReportCoalesced","probeQueueMaxMs","probeDeliveryMaxMs","probeHandlerResidualMs"])if(typeof v?.[k]==="number"&&Number.isFinite(v[k])&&v[k]>=0)o[k]=v[k];if(typeof v?.probeSharedScan==="boolean")o.probeSharedScan=v.probeSharedScan;}
    }
    if(mc8&&raw==="OBSERVABILITY_CAPACITY_SAMPLE"&&p.topologySchema==="call-topology-v1"){
      details.topologySchema="call-topology-v1";
      for(const k of ["topologyWorkerOriginMs","topologyEpoch","topologySnapshotEpochMs","topologySnapshotAgeMs","topologySnapshotThroughSeq","topologyEventsLost","topologyThroughSeq","topologyRaceCount","topologyTabCount","topologyCallTabs","topologyCallWindows","topologyDistinctRoutes","topologyRepeatedRouteTabs","topologyUnidentifiedCallTabs","topologyRowOverflow"])if(typeof p[k]==="number"&&Number.isFinite(p[k])&&p[k]>=0)details[k]=p[k];
      if(["UNKNOWN","STALE","FRESH_POINT_SAMPLE","INDETERMINATE_RACE","CHANGED_SINCE_SAMPLE"].includes(p.topologySnapshotState))details.topologySnapshotState=p.topologySnapshotState;
      if(["LOSS_RECORDED","WORKER_LOCAL_ONLY"].includes(p.topologyHistoryState))details.topologyHistoryState=p.topologyHistoryState;
      const screens=["CALL","CALL_UNIDENTIFIED","PROFILE","APPOINTMENTS","STATISTICS","RATING","OTHER","OUTSIDE"];
      const topMemo=new Map();const topOpaque=v=>{if(v==null||!["string","number"].includes(typeof v))return opaque(v);const k=String(v).slice(0,512);if(!topMemo.has(k))topMemo.set(k,opaque(v));return topMemo.get(k);};
      const projectRow=async v=>{const o={};if(!v||typeof v!=="object")return o;
        for(const k of ["tabId","windowId","openerTabId","callId"]){const h=await topOpaque(v[k]);if(h)o[k]=h;}
        for(const k of ["screen","previousScreen"])if(screens.includes(v[k]))o[k]=v[k];
        for(const k of ["active","frozen","discarded"])if(typeof v[k]==="boolean")o[k]=v[k];
        for(const k of ["topologyEventSeq","eventEpochMs","eventMonoMs"])if(typeof v[k]==="number"&&Number.isFinite(v[k])&&v[k]>=0)o[k]=v[k];
        if(["CREATED","FIRST_SEEN","CHANGED","LEFT_PORTAL","REMOVED","MOVED","REPLACED","ABSENT_AT_SNAPSHOT"].includes(v.kind))o.kind=v.kind;return o;};
      if(Array.isArray(p.topologyRows))details.topologyRows=await Promise.all(p.topologyRows.slice(0,20).map(projectRow));
      if(Array.isArray(p.topologyEvents))details.topologyEvents=await Promise.all(p.topologyEvents.slice(0,32).map(projectRow));
    }
    const metric=cleanFields(e.metrics);if(Object.keys(metric).length)details.metrics={...(details.metrics||{}),...metric};
    const expected=cleanFields(e.expected);if(Object.keys(expected).length)details.expected=expected;
    const observed=cleanFields(e.observed);if(Object.keys(observed).length)details.observed=observed;
    const context=cleanFields(ctx);if(mc)Object.assign(context,mcFields(ctx));if(mc6)for(const k of ["ingestReceivedEpochMs","ingestWorkerOriginMs","ingestQueueWaitMs","ingestReadMs","ingestQueueFailures","sequenceRecoveryMs","sequenceRecoveredAboveLocal","previousPersistedSequence","previousDbWriteMs","previousRingWriteMs","monotonicMs"])if(typeof ctx[k]==="number"&&Number.isFinite(ctx[k])&&ctx[k]>=0)context[k]=ctx[k];if(mc6)for(const k of ["previousDbSucceeded","previousRingSucceeded"])if(typeof ctx[k]==="boolean")context[k]=ctx[k];if(Object.keys(context).length)details.context=context;
    const route=routeClass(p.route||ctx.route||e.url);if(route)details.route=route;
    const reasons=[e.reasonCode,p.reasonCode,p.reason,p.presenceReason].filter(x=>typeof x==="string"&&x);
    const reason=reasonEnum(reasons[0]);if(reason)details.reasonCode=reason;
    else if(reasons.length){const h=await opaque(reasons[0]);if(h)details.reasonFingerprint=h;}
    const error=e.error||p.error||p.message;
    const err=errorKind(error);if(err)details.errorClass=err;
    if(raw==="NETWORK_ACTIVITY_WINDOW"&&Array.isArray(p.endpoints))details.endpoints=(await Promise.all(p.endpoints.slice(0,120).map(x=>endpointSummary(x,opaque)))).filter(Boolean);
    if(raw==="NETWORK_REQUEST_ERROR"){const endpoint=await endpointSummary(p,opaque);if(endpoint)details.network=endpoint;}
    if(raw==="PERFORMANCE_HEARTBEAT"&&Array.isArray(p.resources?.slowest))details.slowestResources=(await Promise.all(p.resources.slowest.slice(0,12).map(x=>endpointSummary(x,opaque)))).filter(Boolean);
    if(raw==="MEDIA_HEALTH"&&Array.isArray(p.media))details.media=p.media.slice(0,16).map(x=>cleanFields(x));
    // Revision 9: retain only typed, already-emitted diagnostic facts. No new
    // runtime listener, platform query, media operation or UI mutation.
    if(mc10&&raw==="PERFORMANCE_HEARTBEAT"&&p.surfacePoint?.schema==="si-surface-point/v1"){
      const q=p.surfacePoint,s={schema:"si-surface-point/v1",scope:"UNKNOWN",surfaces:[]};
      if(["TOP_DOCUMENT_POINT","OUTSIDE_TOP_FRAME","DOCUMENT_NOT_READY","UNKNOWN"].includes(q.scope))s.scope=q.scope;
      if(["visible","hidden","prerender"].includes(q.documentVisibility))s.documentVisibility=q.documentVisibility;
      if(["loading","interactive","complete"].includes(q.documentReadyState))s.documentReadyState=q.documentReadyState;
      if(typeof q.sampleElapsedMs==="number"&&Number.isFinite(q.sampleElapsedMs)&&q.sampleElapsedMs>=0&&q.sampleElapsedMs<=60000)s.sampleElapsedMs=q.sampleElapsedMs;
      if(s.scope==="TOP_DOCUMENT_POINT"&&Array.isArray(q.surfaces)){
        const allowed=["EARNINGS","MIC_REMINDER","QUICK_WIDGET"];
        for(const id of allowed){const rows=q.surfaces.filter(v=>v&&v.surface===id);const row={surface:id,presence:"UNKNOWN"};
          if(rows.length===1){const v=rows[0];if(["ABSENT_AT_SAMPLE","CONNECTED_AT_SAMPLE","DISCONNECTED_AT_SAMPLE","UNKNOWN"].includes(v.presence))row.presence=v.presence;
            if(row.presence==="CONNECTED_AT_SAMPLE"||row.presence==="DISCONNECTED_AT_SAMPLE"){
              if(typeof v.hiddenAttribute==="boolean")row.hiddenAttribute=v.hiddenAttribute;
              if(["UNSPECIFIED","none","block","flex","inline","inline-block","grid","inline-flex","contents"].includes(v.inlineDisplay))row.inlineDisplay=v.inlineDisplay;
              if(["UNSPECIFIED","hidden","visible","collapse"].includes(v.inlineVisibility))row.inlineVisibility=v.inlineVisibility;
            }
          }s.surfaces.push(row);
        }
      }details.surfacePoint=s;
    }
    if(mc10&&raw==="PLATFORM_INTEGRITY_CHECK"){
      const q=p.counters,obs={scope:"CONTENT_COUNTERS_PARTIAL",independentVerification:"UNKNOWN",counters:{}};
      for(const k of ["extensionDomWrites","extensionMediaApiCalls","extensionTrackMutations","permittedConnectClicks","forbiddenPlatformActions"])if(Number.isSafeInteger(q?.[k])&&q[k]>=0)obs.counters[k]=q[k];
      details.integrityEvidence=obs;
    }
    if(mc9&&/^(?:EARNINGS_OVERLAY_|CALL_MICROPHONE_REMINDER_|GLOBAL_OVERLAYS_)/.test(raw)){
      const o={};
      for(const k of ["documentVisible","overlayEnabled","lifecycleActive","hostConnected","shadowRootReady","lifecycleCallMatchesRoute","observerActive","autoAnswerEnabled","observationEnabled","controlsReady","independentOfObserver"])if(typeof p[k]==="boolean")o[k]=p[k];
      for(const k of ["hostWidth","hostHeight","attempt","intervalMs"])if(Number.isSafeInteger(p[k])&&p[k]>=0&&p[k]<=1000000)o[k]=p[k];
      for(const [k,values] of Object.entries({documentReadyState:["loading","interactive","complete","unknown"],visibilityState:["visible","hidden","prerender","unknown"],hostDisplay:["default","unmounted","none","block","flex","inline","inline-block","grid","inline-flex","contents"]}))if(values.includes(p[k]))o[k]=p[k];
      if(typeof p.runtimeVersion==="string"&&/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(p.runtimeVersion))o.runtimeVersion=p.runtimeVersion;
      for(const k of ["activeRoute","previousRoute","currentRoute"]){const c=routeClass(p[k]);if(c)o[k]=c;}
      if(typeof p.requestedCallId==="string"||typeof p.requestedCallId==="number"){const v=await opaque(p.requestedCallId);if(v)correlation.requestedCallId=v;}
      // Visibility is a source-reported DOM state, not measured unobscured pixels.
      if(raw==="EARNINGS_OVERLAY_VISIBLE"||raw==="EARNINGS_OVERLAY_NOT_VISIBLE")o.visibilityEvidence="SOURCE_REPORTED_DOM";
      if(raw==="GLOBAL_OVERLAYS_ENABLED"||raw==="GLOBAL_OVERLAYS_DISABLED")o.globalOverlayPreference=raw==="GLOBAL_OVERLAYS_ENABLED"?"ENABLED":"DISABLED";
      if(Object.keys(o).length)details.overlayEvidence=o;
    }
    if(mc9&&/^(?:EXTENSION_MICROPHONE_|CALL_START_MICROPHONE_|CALL_ENDED_MICROPHONE_|CALL_MICROPHONE_REMINDER_|PLATFORM_AVAILABILITY_MICROPHONE_)/.test(raw)){
      const o={};
      for(const k of ["desired","requestedMuted","muted","activeCall","activeCapture","captureVerified","outputVerified","recoveredBaseline","verified","inactive"])if(typeof p[k]==="boolean")o[k]=p[k];
      if(typeof p.source==="string"){const allowed=["overlay-button","keyboard-command","keyboard-content-fallback","mouse-chord-global","call-start-safe","call-start-mic-reminder","call-ended","availability","heartbeat-reaffirm-muted","heartbeat","pre-call-toggle","pre-call-platform-mirror","background","ui","toggle","manual","unknown","emergency-release","emergency-hotkey-broadcast"];o.commandSource=allowed.includes(p.source)?p.source:"UNCLASSIFIED";}
      // Output verification is the functional command's own evidence, not a
      // measurement of acoustic reception at either endpoint.
      if(raw==="EXTENSION_MICROPHONE_OUTPUT_VERIFIED"||raw==="EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFIED"||raw==="CALL_MICROPHONE_REMINDER_ACTIVATION_VERIFIED")o.verificationEvidence="SOURCE_REPORTED_OUTPUT_STATE";
      if(Object.keys(o).length)details.microphoneEvidence=o;
    }
    if(mc8&&raw==="MEDIA_HEALTH"&&Array.isArray(p.media)){
      details.mediaEvidence="DOM_ATTACHED_DIRECTION_UNKNOWN";
      details.audioQualityInbound="UNVERIFIED";details.audioQualityOutbound="UNVERIFIED";
      details.media=p.media.slice(0,16).map(v=>{const o=cleanFields(v);if(["audio","video"].includes(v?.tag))o.tag=v.tag;if(typeof v?.hasSrcObject==="boolean")o.hasSrcObject=v.hasSrcObject;
        if(Array.isArray(v?.tracks))o.tracks=v.tracks.slice(0,16).map(t=>{const r={};if(["audio","video"].includes(t?.kind))r.kind=t.kind;if(["live","ended"].includes(t?.readyState))r.readyState=t.readyState;
          for(const k of ["enabled","muted","echoCancellation","noiseSuppression","autoGainControl"])if(typeof t?.[k]==="boolean")r[k]=t[k];
          for(const k of ["sampleRate","channelCount"])if(Number.isSafeInteger(t?.[k])&&t[k]>0&&t[k]<=1000000)r[k]=t[k];return r;});return o;});
      details.mediaOverflow=Math.max(0,p.media.length-16);
    }

    if(raw==="PLATFORM_SURFACE_SNAPSHOT"&&p.platformSurface&&typeof p.platformSurface==="object"){
      const surface=p.platformSurface,c=surface.controls||{};
      details.surfaceCounts={};
      for(const k of ["buttons","links","fields","headings"])if(Array.isArray(c[k]))details.surfaceCounts[k]=c[k].length;
      if(Number.isFinite(surface.page?.nodeCount))details.surfaceCounts.nodes=surface.page.nodeCount;
      if(Number.isFinite(surface.javascript?.scriptCount))details.surfaceCounts.scripts=surface.javascript.scriptCount;
      if(Array.isArray(surface.css?.stylesheets))details.surfaceCounts.stylesheets=surface.css.stylesheets.length;
      const rc=routeClass(surface.page?.route);if(rc)details.route=rc;
    }
    if(domain==="ECONOMIA"){
      if(typeof p.earned==="string"){
        const m=p.earned.trim().match(/^(?:US\$|\$)\s*(\d+(?:[.,]\d{1,4})?)$/);
        if(m){const value=Number(m[1].replace(",","."));if(Number.isFinite(value))details.officialEarnedUsd=value;}
      }
      if(typeof p.callCount==="string"&&/^\d{1,7}$/.test(p.callCount.trim()))details.officialCallCount=Number(p.callCount);
      if(typeof p.callLength==="string"&&/^\d{1,4}:[0-5]\d:[0-5]\d$/.test(p.callLength.trim())){const [h,m,s]=p.callLength.trim().split(":").map(Number);details.officialCallSeconds=h*3600+m*60+s;}
      if(p.pair==="USD/MXN")details.pair="USD/MXN";
      if(typeof p.rateDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.rateDate)&&Number.isFinite(Date.parse(p.rateDate)))details.rateDate=p.rateDate;
    }

    if(!known){details.actionFingerprint=await opaque(raw);}
    const critical=isPriority(raw,e)||(mc&&MC_ACTIONS.has(raw));
    const priority=/MISSED_CALL|INCOMING|CONNECT_|ANSWER_FLOW|AUTO_ANSWER_(?:AUTHORIZATION|BLOCKED|ELIGIBLE|RETRY|NOT_READY)|CALL_ROUTE|CALL_RATING|CALL_OBSERVABILITY_CHECKPOINT/.test(raw)||(mc&&/^MC_(?:NOTICE|INCIDENT|ATTEMPT|CONNECT)/.test(raw))?"P0":"P1";
    const level=levels.has(e.level)?e.level:"info";
    const at=timestamp(e.timestamp);
    const item={sequence:e.sequence,timestamp:at,domain,responsibility,priority,action,level,phase:PHASES.has(e.phase)?e.phase:"event",outcome:OUTCOMES.has(e.outcome)?e.outcome:"observed",source:SOURCE_NAMES.has(e.component)?e.component:null,correlation,details};
    if(Number.isFinite(e.durationMs))item.durationMs=e.durationMs;
    if(forensic||!known||critical||correlation.attemptId||correlation.operationId||correlation.parentEventId){events.push(item);aggregateIndex.clear();continue;}
    // Passive UI traffic is represented as counts, not labels, text or DOM inventories.
    // Identical heartbeat states coalesce; a changed state starts a new interval.
    if(PASSIVE.has(action)||REPEATING.has(action)){
      const stableScope={tabId:correlation.tabId||null,pageId:correlation.pageId||null,sessionId:correlation.sessionId||null,callId:correlation.callId||null};
      const d=PASSIVE.has(action)?{route:details.route||null,...(details.controls?{controls:details.controls}:{}),...(details.surfaceCounts?{surfaceCounts:details.surfaceCounts}:{})}:Object.fromEntries(Object.entries(details).filter(([k,v])=>k!=="context"&&!((k==="reason"||k==="reasonCode")&&["heartbeat","availability","startup","state-check"].includes(v))));
      const group=action+"|"+JSON.stringify(stableScope), signature=JSON.stringify(d), old=aggregateIndex.get(group);
      if(old&&old.signature===signature){old.record.count++;old.record.lastSequence=e.sequence;old.record.lastTimestamp=at;addRange(old.record.sequenceRanges,e.sequence);aggregated++;continue;}
      const record={sequence:e.sequence,timestamp:at,lastSequence:e.sequence,lastTimestamp:at,sequenceRanges:[[e.sequence,e.sequence]],count:1,domain,responsibility,priority,action,level,source:item.source,correlation:stableScope,details:d,representation:"aggregate"};
      events.push(record);aggregateIndex.set(group,{signature,record});continue;
    }
    events.push(item);
  }
  return {schema:"signal-interpreter-drive-observation-batch/v3",taxonomyVersion:TAXONOMY_VERSION,batchId:batch.batchId,...(/^stream-[a-f0-9-]{36}$/i.test(batch.streamId||"")?{streamId:batch.streamId}:{}),createdAt:timestamp(batch.createdAt),trigger:reasonEnum(batch.trigger)||null,extensionVersion:chrome.runtime.getManifest().version,events,summary:{sourceEvents:batch.events.length,storedRecords:events.length,aggregatedEvents:aggregated,unmappedEvents:unknown,firstSequence:batch.events[0].sequence,lastSequence:previous,domains:counts,actions:byAction,priorityEvents:events.filter(x=>x.priority==="P0").length}};
}

async function verifyRecord(s,id,parent,kind,logicalId,digest){
  const f=await meta(s,id);
  if(!privateFile(f)||f.mimeType!=="application/json"||!f.parents?.includes(parent)||f.appProperties?.siKind!==kind||f.appProperties?.logicalId!==logicalId)fail("drive-record-identity-mismatch");
  const actual=f.sha256Checksum||await hash(await req(s.token,DRIVE+"/files/"+encodeURIComponent(id)+"?alt=media",{raw:true}));
  if(actual.toLowerCase()!==digest)fail("drive-record-sha256-mismatch");
  return f;
}
async function writeRecord(s,{key,logicalId,name,parent,kind,content,serialized}){
  await stillBound(s);
  const body=serialized===undefined?JSON.stringify(content):serialized, digest=await hash(body);
  let rec=await get(key);
  if(rec&&rec.subject!==s.subject)fail("record-subject-mismatch");
  if(rec?.logicalId===logicalId){if(rec.sha256!==digest||rec.parent!==parent)fail("pending-record-content-mismatch");}
  else{
    if(rec&&!rec.verified)fail("previous-record-unverified");
    rec={subject:s.subject,logicalId,sha256:digest,parent,id:await idFor(s),verified:false};
    await set(key,rec);
  }
  const md={id:rec.id,name,mimeType:"application/json",parents:[parent],appProperties:{siKind:kind,logicalId}};
  let verified;
  try{
    verified=await verifyRecord(s,rec.id,parent,kind,logicalId,digest);
  }catch(e){
    if(e.status!==404)throw e;
    await stillBound(s);
    const boundary="si_"+crypto.randomUUID().replace(/-/g,"");
    const multipart="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(md)+"\r\n--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+body+"\r\n--"+boundary+"--\r\n";
    try{await req(s.token,UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body:multipart});}
    catch(e2){if(e2.status!==409)throw e2;}
    verified=await verifyRecord(s,rec.id,parent,kind,logicalId,digest);
  }
  await set(key,{...rec,verified:true,verifiedAt:ISO()});
  return {ok:true,fileId:rec.id,sha256:digest,relayReceivedAt:ISO(),remotePath:"drive://"+rec.id,remoteCreatedAt:timestamp(verified?.createdTime),verified:true};
}
const OBS_PROJECTION="siDrivePendingObservationProjectionV2";
function canonical(v){
  if(v===null||typeof v!=="object")return v;
  if(Array.isArray(v))return v.map(canonical);
  const out=Object.create(null);for(const k of Object.keys(v).sort())out[k]=canonical(v[k]);return out;
}
// Prove membership in the exact frozen projection, not in its cursor interval.
function projectionMembership(batch,safe,digest){
  if(!/^stream-[a-f0-9-]{36}$/i.test(batch.streamId||""))return null; // legacy identity unavailable
  if(safe.batchId!==batch.batchId||safe.streamId!==batch.streamId||!/^[a-f0-9]{64}$/i.test(digest)||!Array.isArray(safe.events)||!Array.isArray(batch.events)||batch.events.length<1||batch.events.length>200||safe.events.length>batch.events.length)fail("projection-membership-identity");
  const expected=batch.events.map(e=>e.sequence),seen=new Set(),allowed=new Set(expected);
  if(expected.some((n,i)=>!Number.isSafeInteger(n)||n<=0||(i>0&&n<=expected[i-1])))fail("projection-membership-input");
  function include(n){if(!allowed.has(n)||seen.has(n))fail("projection-membership-mismatch");seen.add(n);}
  for(const row of safe.events){
    if(!row||!Number.isSafeInteger(row.sequence)||row.sequence<=0)fail("projection-membership-row");
    if(row.representation!=="aggregate"){
      if(row.sequenceRanges!==undefined)fail("projection-membership-unexpected-range");include(row.sequence);continue;
    }
    const ranges=row.sequenceRanges;let last=0,count=0;
    if(!Array.isArray(ranges)||!ranges.length||ranges.length>200)fail("projection-membership-range");
    for(const range of ranges){
      if(!Array.isArray(range)||range.length!==2||!Number.isSafeInteger(range[0])||!Number.isSafeInteger(range[1])||range[0]<=last||range[0]>range[1]||range[1]-range[0]>=200)fail("projection-membership-range");
      const n=range[1]-range[0]+1;count+=n;if(count>expected.length)fail("projection-membership-count");
      for(let i=0;i<n;i++)include(range[0]+i);last=range[1];
    }
    if(ranges[0][0]!==row.sequence||last!==row.lastSequence||count!==row.count)fail("projection-membership-count");
  }
  if(seen.size!==expected.length||safe.summary?.firstSequence!==expected[0]||safe.summary?.lastSequence!==expected.at(-1)||(safe.summary?.sourceEvents??safe.summary?.eventsTotal)!==expected.length||(safe.summary?.storedRecords!==undefined&&safe.summary.storedRecords!==safe.events.length))fail("projection-membership-incomplete");
  return {schema:1,streamId:batch.streamId,batchId:batch.batchId,projectionSha256:digest.toLowerCase(),sequences:expected};
}
async function freezeObservation(s,batch){
  const inputSha=await hash(JSON.stringify(canonical(batch)));
  const saved=await get(OBS_PROJECTION),prior=await get("siDrivePendingObservationV1");
  if(saved?.subject&&saved.subject!==s.subject)fail("projection-subject-mismatch");
  if(saved?.batchId===batch.batchId){
    if(saved.inputSha!==inputSha||typeof saved.body!=="string"||await hash(saved.body)!==saved.sha256)fail("pending-projection-integrity-mismatch");
    if(prior?.logicalId===saved.batchId&&prior.sha256!==saved.sha256)fail("pending-projection-record-mismatch");
    const safe=JSON.parse(saved.body);if(safe.batchId!==batch.batchId)fail("pending-projection-identity-mismatch");
    return {safe,body:saved.body,digest:saved.sha256};
  }
  if(saved&&(!prior?.verified||prior.logicalId!==saved.batchId))fail("previous-projection-unverified");
  const safe=await (batch.taxonomyVersion===TAXONOMY_VERSION?projectTaxonomy(batch):safeBatch(batch));
  if(batch.projectionRevision===2||batch.projectionRevision===3||batch.projectionRevision===4||batch.projectionRevision===5||batch.projectionRevision===6||batch.projectionRevision===7||batch.projectionRevision===8||batch.projectionRevision===9||batch.projectionRevision===10||batch.projectionRevision===11){
    const ack=batch.previousAckedSequence;
    if(!Number.isSafeInteger(ack)||ack<0||ack>=batch.events[0].sequence)fail("invalid-previous-ack");
    let previous=ack,missing=0;const ranges=[];
    for(const e of batch.events){if(e.sequence>previous+1){ranges.push([previous+1,e.sequence-1]);missing+=e.sequence-previous-1;}previous=e.sequence;}
    safe.projectionRevision=batch.projectionRevision;
    if(batch.projectionRevision>=3)safe.missedCallContract="official-notification/v1";
    safe.extensionVersion=/^d+(?:.d+){1,3}$/.test(batch.extensionVersion||"")?batch.extensionVersion:chrome.runtime.getManifest().version;
    if(batch.projectionRevision>=3&&/^\d+(?:\.\d+){1,3}$/.test(batch.extensionVersion||""))safe.extensionVersion=batch.extensionVersion;
    safe.summary.previousAckedSequence=ack;safe.summary.missingSequences=missing;safe.summary.sequenceGaps=ranges;
  }
  let body=JSON.stringify(safe),digest=await hash(body);
  // Older releases projected the runtime version before freezing. Reconstruct
  // only that historical field, and only when the stored receipt proves every byte.
  // Never infer identity from a matching logical ID alone or overwrite a record.
  if(prior?.logicalId===batch.batchId&&prior.sha256!==digest){
    const version=batch.extensionVersion;
    if(prior.subject!==s.subject||!(/^[a-f0-9]{64}$/i.test(prior.sha256||""))||typeof version!=="string"||!/^\d+(?:\.\d+){1,3}$/.test(version)||safe.extensionVersion===version)fail("pending-record-content-mismatch");
    const restored={...safe,extensionVersion:version},candidateBody=JSON.stringify(restored),candidateDigest=await hash(candidateBody);
    if(candidateDigest!==prior.sha256)fail("pending-record-content-mismatch");
    safe.extensionVersion=version;body=candidateBody;digest=candidateDigest;
  }
  await stillBound(s);
  await set(OBS_PROJECTION,{subject:s.subject,batchId:batch.batchId,inputSha,sha256:digest,body});
  return {safe,body,digest};
}
let ioQueue=Promise.resolve();
function uploadBatch(batch){
  const run=ioQueue.then(async()=>{
    const s=await session(), {safe,body,digest}=await freezeObservation(s,batch), membership=projectionMembership(batch,safe,digest), parent=await eventsFolder(s);
    const r=await writeRecord(s,{key:"siDrivePendingObservationV1",logicalId:safe.batchId,name:safe.batchId+".json",parent,kind:"observation-v1",serialized:body});
    if(!r||r.verified!==true||r.sha256!==digest||!r.fileId)fail("projection-receipt-mismatch");
    const delta=r.remoteCreatedAt&&safe.createdAt?Date.parse(r.remoteCreatedAt)-Date.parse(safe.createdAt):null;
    const remoteTimestampDeltaMs=Number.isFinite(delta)?delta:null;
    const last={subject:s.subject,fileId:r.fileId,sha256:r.sha256,at:r.relayReceivedAt,remoteCreatedAt:r.remoteCreatedAt,remoteTimestampDeltaMs,...(safe.taxonomyVersion?{taxonomyVersion:safe.taxonomyVersion,summary:safe.summary}:{})};
    const kind=publicationKind(safe.trigger),receipt={kind,fileId:r.fileId,batchId:safe.batchId,sha256:r.sha256,at:r.remoteCreatedAt};
    const writes={siDriveLastObservationV1:last};
    if(verifiedPublication(receipt)){
      const key="siDriveLastVerifiedPublication_"+kind,prior=await get(key);
      writes[key]={subject:s.subject,verifiedAt:r.relayReceivedAt,receipt:newerPublication(prior?.subject===s.subject?prior.receipt:null,receipt)};
    }
    await chrome.storage.local.set(writes);
    return {...r,batchId:safe.batchId,remoteTimestampDeltaMs,membership};
  });ioQueue=run.catch(()=>{});return run;
}
const PREF_BOOL=["soundEnabled","overlayEnabled","overlaysGlobalEnabled","quickAutoAnswerWidgetEnabled","overlayCompact"];
const PREF_NUM=["volume","opiRatePerMinute","vriRatePerMinute","usdMxnRate"];
const PREF_KEYS=[...PREF_BOOL,...PREF_NUM,"currency"];
function prefs(cfg){
  const out={};cfg=cfg||{};
  for(const k of PREF_BOOL)if(typeof cfg[k]==="boolean")out[k]=cfg[k];
  for(const k of PREF_NUM)if(typeof cfg[k]==="number"&&Number.isFinite(cfg[k])&&cfg[k]>=0&&(k!=="volume"||cfg[k]<=1))out[k]=cfg[k];
  if(typeof cfg.currency==="string"&&/^[A-Z]{3}$/.test(cfg.currency))out.currency=cfg.currency;
  return out;
}
function difference(current,base){const out={};for(const k of PREF_KEYS)if(Object.hasOwn(current,k)&&current[k]!==base?.[k])out[k]=current[k];return out;}
function same(a,b){return PREF_KEYS.every(k=>a?.[k]===b?.[k]);}
function activeCall(st){return !!(st?.callStartedAt||st?.inCall===true||st?.callActive===true);}
async function preferenceRecords(s,parent){
  const q="'"+parent+"' in parents and trashed = false and (appProperties has { key='siKind' and value='settings-v1' } or appProperties has { key='siKind' and value='settings-delta-v2' })";
  const all=[];let page=null;const pages=new Set();
  do{
    await stillBound(s);
    const url=DRIVE+"/files?spaces=drive&pageSize=100&fields="+encodeURIComponent("nextPageToken,incompleteSearch,files("+FIELDS+")")+"&q="+encodeURIComponent(q)+(page?"&pageToken="+encodeURIComponent(page):"");
    const result=await req(s.token,url);
    if(result.incompleteSearch)fail("incomplete-preference-search");
    all.push(...(result.files||[]));page=result.nextPageToken||null;
    if(page){if(pages.has(page))fail("preference-page-loop");pages.add(page);}
  }while(page);
  const ids=new Set();
  for(const f of all){
    if(!privateFile(f)||f.mimeType!=="application/json"||!f.parents?.includes(parent)||!f.id||ids.has(f.id)||!Number.isFinite(Date.parse(f.createdTime)))fail("invalid-preference-record");
    ids.add(f.id);
  }
  return all.sort((a,b)=>Date.parse(a.createdTime)-Date.parse(b.createdTime)||a.id.localeCompare(b.id));
}
async function readPreferences(s,parent,records,replica){
  const lastSnapshot=records.filter(f=>f.appProperties?.siKind==="settings-v1").at(-1);
  // Legacy full snapshots form the base; all newer immutable field updates are replayed.
  const relevant=records.filter(f=>f.appProperties?.siKind==="settings-delta-v2"||f.id===lastSnapshot?.id);
  const cache={}, prior=replica?.cache||{}, merged={};let legacyLocal=null;
  const lastLocal=await get("siDriveLastSettingsV1");
  for(const f of relevant){
    const kind=f.appProperties?.siKind, logical=f.appProperties?.logicalId;
    const cached=prior[f.id];let content;
    if(cached&&f.sha256Checksum&&cached.sha256===f.sha256Checksum&&cached.kind===kind)content=cached.content;
    else{
      const raw=await req(s.token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media",{raw:true});
      const digest=await hash(raw);
      if(f.sha256Checksum&&f.sha256Checksum.toLowerCase()!==digest)fail("preference-record-sha256-mismatch");
      if(kind==="settings-v1"&&logical!=="settings-"+digest)fail("legacy-preference-hash-mismatch");
      const p=JSON.parse(raw);
      if(kind==="settings-v1"&&p.schema==="signal-interpreter-user-settings/v1")content=prefs(p.settings);
      else if(kind==="settings-delta-v2"&&p.schema==="signal-interpreter-settings-delta/v2"&&p.operationId===logical)content=prefs(p.changes);
      else fail("preference-schema-mismatch");
    }
    cache[f.id]={sha256:f.sha256Checksum||null,kind,content};
    Object.assign(merged,content);
    if(f.id===lastLocal?.fileId&&lastLocal?.subject===s.subject)legacyLocal=content;
  }
  // An old local installation may have unshipped changes relative to its own last v1 write.
  if(!replica&&lastLocal?.subject===s.subject&&!legacyLocal){
    const f=records.find(x=>x.id===lastLocal.fileId&&x.appProperties?.siKind==="settings-v1");
    if(f){
      const raw=await req(s.token,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media",{raw:true});
      const digest=await hash(raw);
      if(digest!==lastLocal.sha256||f.appProperties.logicalId!=="settings-"+digest)fail("legacy-local-baseline-mismatch");
      const p=JSON.parse(raw);if(p.schema!=="signal-interpreter-user-settings/v1")fail("legacy-local-schema-mismatch");
      legacyLocal=prefs(p.settings);
    }
  }
  return {merged,cache,legacyLocal};
}
async function finishLegacyPending(s,parent){
  const item=await get("siDriveSettingsPendingContentV1");
  if(!item)return;
  if(item.subject!==s.subject||item.content?.schema!=="signal-interpreter-user-settings/v1")fail("legacy-pending-subject-or-schema");
  const r=await writeRecord(s,{key:"siDrivePendingSettingsV1",logicalId:item.logicalId,name:item.logicalId+".json",parent,kind:"settings-v1",content:item.content});
  await set("siDriveLastSettingsV1",{subject:s.subject,sha256:r.sha256,fileId:r.fileId,at:r.relayReceivedAt});
  await chrome.storage.local.remove("siDriveSettingsPendingContentV1");
}
async function saveSettings(){
  const s=await session();
  if(activeCall(await get("effectifState")))return {ok:true,deferred:"active-call"};
  const parent=await settingsFolder(s);
  let replica=await get(PREF_REPLICA);
  if(replica?.subject&&replica.subject!==s.subject)fail("preference-replica-subject-mismatch");
  await finishLegacyPending(s,parent);
  let records=await preferenceRecords(s,parent);
  // Do not treat a transient incomplete listing or a removed history as an empty cloud.
  if(replica?.cache){for(const id of Object.keys(replica.cache)){if(!records.some(x=>x.id===id)){const f=await meta(s,id);if(!privateFile(f)||f.mimeType!=="application/json"||!f.parents?.includes(parent)||!Number.isFinite(Date.parse(f.createdTime)))fail("preference-history-unavailable");records.push(f);}}records.sort((a,b)=>Date.parse(a.createdTime)-Date.parse(b.createdTime)||a.id.localeCompare(b.id));}
  let remote=await readPreferences(s,parent,records,replica);
  const cfg=(await get("effectifConfig"))||{}, before=prefs(cfg);
  let base=replica?.base||remote.legacyLocal;
  // Fresh installation never pushes defaults over existing cloud data.
  let dirty=base?difference(before,base):records.length?{}:before;
  let pending=await get(PREF_PENDING);
  if(pending&&pending.subject!==s.subject)fail("preference-pending-subject-mismatch");
  if(pending){
    // Retry the immutable operation before creating another. Do not replay fields
    // already sent if the server accepted the operation before a worker restart.
    const item=pending.content;
    if(item?.schema!=="signal-interpreter-settings-delta/v2"||item.operationId!==pending.logicalId)fail("preference-pending-schema");
    const r=await writeRecord(s,{key:"siDrivePendingSettingsWriteV2",logicalId:pending.logicalId,name:pending.logicalId+".json",parent,kind:"settings-delta-v2",content:item});
    if(!records.some(x=>x.id===r.fileId)){
      const f=await meta(s,r.fileId);records=[...records,f].sort((a,b)=>Date.parse(a.createdTime)-Date.parse(b.createdTime)||a.id.localeCompare(b.id));
    }
    remote=await readPreferences(s,parent,records,replica);
    for(const k of PREF_KEYS)if(Object.hasOwn(item.changes,k)&&dirty[k]===item.changes[k])delete dirty[k];
    base={...(base||{}),...prefs(item.changes)};
    await set(PREF_REPLICA,{subject:s.subject,base,cache:remote.cache,at:ISO()});
    await chrome.storage.local.remove(PREF_PENDING);
  }
  if(activeCall(await get("effectifState")))return {ok:true,deferred:"active-call"};
  const latestBefore=prefs((await get("effectifConfig"))||{});
  // Capture changes made while the network request was in flight.
  Object.assign(dirty,difference(latestBefore,before));
  for(const k of Object.keys(dirty))if(dirty[k]===remote.merged[k])delete dirty[k];
  let wrote=false;
  if(Object.keys(dirty).length){
    const operationId="pref-"+crypto.randomUUID(),content={schema:"signal-interpreter-settings-delta/v2",operationId,changes:prefs(dirty)};
    pending={subject:s.subject,logicalId:operationId,content};
    await set(PREF_PENDING,pending);
    const r=await writeRecord(s,{key:"siDrivePendingSettingsWriteV2",logicalId:operationId,name:operationId+".json",parent,kind:"settings-delta-v2",content});
    const f=await meta(s,r.fileId);
    records=[...records.filter(x=>x.id!==f.id),f].sort((a,b)=>Date.parse(a.createdTime)-Date.parse(b.createdTime)||a.id.localeCompare(b.id));
    remote=await readPreferences(s,parent,records,{cache:remote.cache});
    // Commit the local baseline first so a crash before removing the pending operation is safe.
    await set(PREF_REPLICA,{subject:s.subject,base:{...(base||{}),...content.changes},cache:remote.cache,at:ISO()});
    await chrome.storage.local.remove(PREF_PENDING);wrote=true;
  }
  await stillBound(s);
  if(activeCall(await get("effectifState")))return {ok:true,deferred:"active-call"};
  const current=(await get("effectifConfig"))||{}, currentPrefs=prefs(current);
  const desired={...remote.merged};
  // Never overwrite a local edit that arrived after we computed the upload.
  const concurrent=difference(currentPrefs,latestBefore);
  const applied={...desired,...concurrent};
  const mergedConfig={...current,...applied};
  const record={subject:s.subject,base:desired,cache:remote.cache,at:ISO()};
  const values={[PREF_REPLICA]:record};
  if(!same(currentPrefs,prefs(mergedConfig)))values.effectifConfig=mergedConfig;
  await chrome.storage.local.set(values);
  return {ok:true,verified:true,restored:!base&&records.length>0,wrote,unchanged:!wrote,records:records.length};
}
let settingsTask=null,debounce=null,autoRunning=false;
function syncSettings(){
  if(settingsTask)return settingsTask;
  const run=ioQueue.then(saveSettings);ioQueue=run.catch(()=>{});
  settingsTask=run.finally(()=>{settingsTask=null;});return settingsTask;
}
async function updateHealth(patch){const old=await get(HEALTH)||{};await set(HEALTH,{...old,...patch});}
async function automaticSync(){
  if(autoRunning)return;autoRunning=true;
  try{
    const b=await get(BIND);
    if(b?.enabled===false)return;
    if(!b)await session();
    const r=await syncSettings();
    if(r?.deferred)await updateHealth({lastAttemptAt:ISO(),deferred:r.deferred});
    else if(r?.verified){await updateHealth({lastAttemptAt:ISO(),lastSettingsAt:ISO(),error:null,deferred:null});refreshHistory().catch(()=>{});}
  }catch(e){await updateHealth({lastAttemptAt:ISO(),error:String(e?.message||e).slice(0,140)}).catch(()=>{});}
  finally{autoRunning=false;}
}
function scheduleAutomatic(){
  if(debounce)clearTimeout(debounce);
  debounce=setTimeout(()=>{debounce=null;automaticSync().catch(()=>{});},5000);
}
function armAutomatic(){
  Promise.resolve().then(async()=>{if(!chrome.alarms?.get||!await chrome.alarms.get(AUTO_ALARM))chrome.alarms?.create(AUTO_ALARM,{delayInMinutes:1,periodInMinutes:1});}).catch(()=>{});
  Promise.resolve().then(async()=>{const h=await get(HEALTH);if(!h?.lastAttemptAt||Date.now()-Date.parse(h.lastAttemptAt)>=30000)await automaticSync();}).catch(()=>{});
}
// Drive-only publication history and model context receipts. No credentials or event bodies in cache.
const HISTORY="siDriveVerifiedHistoryV1",HISTORY_ATTEMPT="siDriveHistoryAttemptV1",MAX_HISTORY_BYTES=8*1024*1024;
const publicationKind=t=>t==="manual"?"manual":typeof t==="string"&&/^(?:scheduled|startup|alarm|retry|critical|event-threshold|event-window|call-answered|call-ended|call-lifecycle|runtime-start|runtime-startup|heartbeat|periodic|automatic)$/.test(t)?"automatic":null;
const digestOk=x=>typeof x==="string"&&/^[a-f0-9]{64}$/i.test(x);
const driveId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{10,128}$/.test(x);
const batchIdOk=x=>typeof x==="string"&&/^batch-[a-f0-9-]{36}$/i.test(x);
const contextIdOk=x=>typeof x==="string"&&/^context-[a-f0-9-]{36}$/i.test(x);
function verifiedPublication(x){return !!(x&&driveId(x.fileId)&&digestOk(x.sha256)&&batchIdOk(x.batchId)&&timestamp(x.at)&&["automatic","manual"].includes(x.kind));}
function newerPublication(a,b){if(!verifiedPublication(a))return verifiedPublication(b)?b:null;if(!verifiedPublication(b))return a;return Date.parse(a.at)>=Date.parse(b.at)?a:b;}
async function historyGuard(s){const st=await get("effectifState");if(!st||activeCall(st))fail("history-deferred-active-or-unknown-call");await stillBound(s);}
async function historyReq(s,url,options){await historyGuard(s);const v=await req(s.token,url,options);await historyGuard(s);return v;}
async function historyFolder(s,kind,parent){
  if(parent&&!driveId(parent))fail("history-parent-invalid");
  const q="trashed = false and appProperties has { key='siFolder' and value='"+kind+"' }"+(parent?" and '"+parent+"' in parents":"");
  const r=await historyReq(s,DRIVE+"/files?spaces=drive&pageSize=2&fields="+encodeURIComponent("nextPageToken,incompleteSearch,files("+FIELDS+")")+"&q="+encodeURIComponent(q));
  if(r.incompleteSearch||r.nextPageToken||!Array.isArray(r.files)||r.files.length>1)fail("history-folder-ambiguous");
  return r.files.length?checkFolder(r.files[0],kind,parent):null;
}
async function existingEventsFolder(s){
  const root=await historyFolder(s,"root-v1",null);if(!root)return null;
  const obs=await historyFolder(s,"observability-v1",root);if(!obs)return null;
  return historyFolder(s,"events-v1",obs);
}
function historyMeta(f,parent,kind){
  if(!privateFile(f)||!driveId(f.id)||f.mimeType!=="application/json"||f.parents?.length!==1||f.parents[0]!==parent||f.appProperties?.siKind!==kind||!digestOk(f.sha256Checksum)||!timestamp(f.createdTime)||!Number.isSafeInteger(Number(f.size))||Number(f.size)<2||Number(f.size)>MAX_HISTORY_BYTES)fail("history-record-identity");
  return f;
}
async function checkedHistoryJson(s,f,parent,kind){
  historyMeta(f,parent,kind);
  const raw=await historyReq(s,DRIVE+"/files/"+encodeURIComponent(f.id)+"?alt=media",{raw:true});
  if(new TextEncoder().encode(raw).length!==Number(f.size)||await hash(raw)!==f.sha256Checksum.toLowerCase())fail("history-record-digest");
  return JSON.parse(raw);
}
async function historyList(s,parent,kind,pageSize,pageToken,logicalId){
  if(!driveId(parent)||!["observation-v1","model-context-access-v1","model-context-read-v1"].includes(kind))fail("history-query");
  if(logicalId&&!contextIdOk(logicalId)&&!/^context-[a-f0-9-]{36}-ack$/i.test(logicalId))fail("history-logical-id");
  const q="'"+parent+"' in parents and trashed = false and appProperties has { key='siKind' and value='"+kind+"' }"+(logicalId?" and appProperties has { key='logicalId' and value='"+logicalId+"' }":"");
  const r=await historyReq(s,DRIVE+"/files?spaces=drive&pageSize="+pageSize+"&orderBy=createdTime%20desc&fields="+encodeURIComponent("nextPageToken,incompleteSearch,files("+FIELDS+")")+"&q="+encodeURIComponent(q)+(pageToken?"&pageToken="+encodeURIComponent(pageToken):""));
  if(r.incompleteSearch||!Array.isArray(r.files)||r.files.length>pageSize||r.nextPageToken&&(typeof r.nextPageToken!=="string"||r.nextPageToken.length>2048||r.nextPageToken===pageToken))fail("history-list-incomplete");
  const ids=new Set();for(let i=0;i<r.files.length;i++){const f=historyMeta(r.files[i],parent,kind);if(ids.has(f.id)||i&&Date.parse(f.createdTime)>Date.parse(r.files[i-1].createdTime))fail("history-list-order");ids.add(f.id);}
  return r;
}
function checkSourceBatch(b,f){if(!["signal-interpreter-drive-observation-batch/v1","signal-interpreter-drive-observation-batch/v3"].includes(b?.schema)||!batchIdOk(b.batchId)||b.batchId!==f.appProperties.logicalId||!Array.isArray(b.events)||b.events.length<1||b.events.length>200)fail("history-source-batch");return b;}
async function historyById(s,id,parent,kind,sha){if(!driveId(id)||!digestOk(sha))fail("history-source-id");const f=await historyReq(s,DRIVE+"/files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(FIELDS));if(f.id!==id||f.sha256Checksum?.toLowerCase()!==sha.toLowerCase())fail("history-source-digest");return {file:f,body:await checkedHistoryJson(s,f,parent,kind)};}
async function readModelContextAccess(s,parent){
  const r=await historyList(s,parent,"model-context-access-v1",2,null,null);
  if(!r.files.length){if(r.nextPageToken)fail("history-context-incomplete");return null;}
  const f=r.files[0],ack=await checkedHistoryJson(s,f,parent,"model-context-access-v1"),subjectSha256=await hash(s.subject);
  if(ack?.schema!=="observability-model-context-access/v2"||ack.actor!=="constructor-model"||ack.action!=="context-enrichment"||ack.acknowledged!==true||ack.subjectSha256!==subjectSha256||!contextIdOk(ack.readId)||f.appProperties.logicalId!==ack.readId+"-ack"||!driveId(ack.readFileId)||!digestOk(ack.readSha256))fail("history-context-ack");
  const unique=await historyList(s,parent,"model-context-access-v1",2,null,ack.readId+"-ack");
  if(unique.nextPageToken||unique.files.length!==1||unique.files[0].id!==f.id)fail("history-context-duplicate");
  const proof=await historyById(s,ack.readFileId,parent,"model-context-read-v1",ack.readSha256),p=proof.body;
  if(p?.schema!=="observability-model-context-read/v1"||p.readId!==ack.readId||proof.file.appProperties.logicalId!==p.readId||p.subjectSha256!==subjectSha256||!driveId(p.sourceFileId)||!digestOk(p.sourceSha256)||!batchIdOk(p.sourceBatchId)||Date.parse(proof.file.createdTime)>Date.parse(f.createdTime))fail("history-context-proof");
  if(ack.sourceFileId!==p.sourceFileId||ack.sourceSha256!==p.sourceSha256||ack.sourceBatchId!==p.sourceBatchId)fail("history-context-source");
  const source=await historyById(s,p.sourceFileId,parent,"observation-v1",p.sourceSha256);checkSourceBatch(source.body,source.file);
  if(source.body.batchId!==p.sourceBatchId||Date.parse(source.file.createdTime)>Date.parse(proof.file.createdTime))fail("history-context-source-time");
  return {accessedAt:proof.file.createdTime,acknowledgedAt:f.createdTime,actor:ack.actor,action:ack.action,sourceBatchId:p.sourceBatchId,sourceSha256:p.sourceSha256,receiptFileId:f.id,receiptSha256:f.sha256Checksum.toLowerCase(),verified:true};
}
let historyFlight=null;
async function refreshHistoryOnce(){
  const b=await get(BIND),st=await get("effectifState"),now=Date.now();
  if(!b?.enabled||!b.subject||!st||activeCall(st))return {ok:false,deferred:"active-or-unverified"};
  const last=await get(HISTORY_ATTEMPT),old=await get(HISTORY);
  const cadence=old?.subject===b.subject&&!old.scan&&["VERIFIED_SCAN","NO_VERIFIED_HISTORY"].includes(old.state)?300000:60000;
  if(last?.subject===b.subject&&Number.isFinite(last.at)&&now>=last.at&&now-last.at<cadence)return {ok:true,deferred:"bounded-cadence"};
  // Persist attempt before network, so worker suspension cannot restart a request storm.
  await set(HISTORY_ATTEMPT,{subject:b.subject,at:now});
  let prior=old?.subject===b.subject?old:null;
  try{
    const s=await session();await historyGuard(s);const parent=await existingEventsFolder(s);
    if(!parent){await historyGuard(s);await set(HISTORY,{subject:s.subject,at:ISO(),state:"NO_VERIFIED_HISTORY",automatic:null,manual:null,model:null,scan:null,contextState:"NO_VERIFIED_RECEIPT"});return {ok:true};}
    if(prior?.parent!==parent)prior=null;
    // One bounded page per existing idle tick. Persist cursor across worker suspension.
    const resume=prior?.scan,validResume=resume&&resume.pages<256&&typeof resume.token==="string"&&resume.token.length<=2048;
    const scan=validResume?{...resume}:{token:null,pages:0,found:{automatic:null,manual:null},lastAt:null,unknown:false};
    const r=await historyList(s,parent,"observation-v1",4,scan.token,null);
    let previous=scan.lastAt;
    for(const f of r.files){
      if(previous&&Date.parse(f.createdTime)>Date.parse(previous))fail("history-page-order");previous=f.createdTime;
      const p=checkSourceBatch(await checkedHistoryJson(s,f,parent,"observation-v1"),f),kind=publicationKind(p.trigger);
      if(!kind){scan.unknown=true;continue;}
      const value={kind,fileId:f.id,batchId:p.batchId,sha256:f.sha256Checksum.toLowerCase(),at:f.createdTime};
      scan.found[kind]=newerPublication(scan.found[kind],value);
    }
    const done=!!(scan.found.automatic&&scan.found.manual)||!r.nextPageToken;
    const nextScan=done||scan.pages>=255?null:{token:r.nextPageToken,pages:scan.pages+1,found:scan.found,lastAt:previous,unknown:scan.unknown};
    let model=null,contextState="NO_VERIFIED_RECEIPT";
    try{model=await readModelContextAccess(s,parent);if(model)contextState="VERIFIED";}catch(_){contextState="UNVERIFIED";}
    await historyGuard(s);
    const result={subject:s.subject,parent,at:ISO(),state:done&&!scan.unknown?"VERIFIED_SCAN":"PARTIAL_SCAN",automatic:done&&!scan.unknown?scan.found.automatic:newerPublication(prior?.automatic,scan.found.automatic),manual:done&&!scan.unknown?scan.found.manual:newerPublication(prior?.manual,scan.found.manual),model,contextState,scan:nextScan};
    await set(HISTORY,result);return {ok:true,state:result.state,contextState};
  }catch(e){
    // Fail closed on account changes, failed search or tampered evidence. Do not
    // publish a false "never" or promote an old unverified local timestamp.
    const current=await get(BIND);
    if(current?.enabled&&current.subject===b.subject&&!activeCall(await get("effectifState")))await set(HISTORY,{subject:b.subject,parent:prior?.parent||null,at:ISO(),state:"UNVERIFIED",automatic:null,manual:null,model:null,contextState:"UNVERIFIED",scan:null});
    return {ok:false,error:"history-unverified"};
  }
}
function refreshHistory(){if(historyFlight)return historyFlight;historyFlight=refreshHistoryOnce().finally(()=>{historyFlight=null;});return historyFlight;}

async function getStatus(){
  const b=await get(BIND), last=await get("siDriveLastObservationV1"), folder=await get("siDriveFolderV1_root-v1"), health=await get(HEALTH)||{};
  const sync=await get("signalObservationSyncState")||{};
  const connected=!!(configReady()&&b?.enabled&&b.subject);
  const observationError=connected&&sync.lastError?"observation-sync-pending":null;
  const cached=await get(HISTORY), history=connected&&cached?.subject===b.subject?cached:null;
  const localAutomatic=await get("siDriveLastVerifiedPublication_automatic"),localManual=await get("siDriveLastVerifiedPublication_manual");
  function eligibleLocal(x){
    if(!connected||x?.subject!==b.subject||!verifiedPublication(x.receipt)||!timestamp(x.verifiedAt)||history?.state==="UNVERIFIED")return null;
    if(history&&["VERIFIED_SCAN","NO_VERIFIED_HISTORY"].includes(history.state)&&!(Date.parse(x.verifiedAt)>Date.parse(history.at)))return null;
    return x.receipt;
  }
  const automatic=newerPublication(history?.automatic,eligibleLocal(localAutomatic)),manual=newerPublication(history?.manual,eligibleLocal(localManual));
  const publishHistory={lastAutomaticPublishAt:automatic?.at||null,lastManualPublishAt:manual?.at||null,status:history?.state||"UNVERIFIED",verifiedAt:history?.at||null,automatic,manual};
  const modelContextAccess=history?.contextState==="VERIFIED"?history.model:null;
  return {publishHistory,modelContextAccess,modelContextAccessState:history?.contextState||"UNVERIFIED",configured:configReady(),connected,reachable:connected&&last?.subject===b.subject&&!observationError,observationError,pendingObservationCount:Number(sync.pendingCount)||0,lastObservationAttemptAt:sync.lastAttemptAt||null,role:connected?"DEVELOPER":"UNBOUND",email:connected?b.email:null,repository:"Google Drive",mode:"direct-drive-developer-auto-v2",lastSettingsAt:health.lastSettingsAt||null,settingsSyncError:health.error||null,settingsDeferred:health.deferred||null,folderId:connected&&folder?.subject===b.subject?folder.id:null,lastObservationAt:connected&&last?.subject===b.subject?last.at:null,error:connected?null:(configReady()?"Vincula tu cuenta Developer":"Falta configurar el cliente OAuth y la cuenta Developer")};
}
async function uploadScreenshot(){fail("screenshots-disabled-pending-privacy-review");}
if(typeof document==="undefined"&&chrome.storage?.onChanged){
  chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
    if(message?.type!=="SI_DRIVE_SYNC_SETTINGS")return;
    if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL("extension/ui/popup.html")){sendResponse({ok:false,error:"untrusted-settings-request"});return false;}
    syncSettings().then(sendResponse,e=>sendResponse({ok:false,error:String(e.message||e)}));return true;
  });
  chrome.storage.onChanged.addListener((changes,area)=>{if(area!=="local")return;if(changes.siDriveDeveloperBindingV1||changes.effectifConfig&&!same(prefs(changes.effectifConfig.oldValue),prefs(changes.effectifConfig.newValue)))scheduleAutomatic();});
  chrome.alarms?.onAlarm?.addListener(a=>{if(a?.name===AUTO_ALARM)automaticSync().catch(()=>{});});
  chrome.runtime.onStartup?.addListener(armAutomatic);
  chrome.runtime.onInstalled?.addListener(armAutomatic);
  armAutomatic();
}

async function uploadIncident(input){
  if(!/^[a-f0-9-]{36}$/i.test(input?.incidentId||""))fail("invalid-incident-identity");
  const key="si-incident-archive-v1:"+input.incidentId,db=global.KhoraTelemetryDB;
  let frozen=await db.getMetadata(key);
  if(!frozen){
    if(!Array.isArray(input.events)||input.events.length>40005||!Array.isArray(input.windows)||!input.windows.length)fail("invalid-incident-window");
    const binding=await get(BIND),salt=await get("siDriveCorrelationSaltV1");
    if(!binding?.subject||!salt||!/^stream-[a-f0-9-]{36}$/i.test(input.streamId||""))fail("incident-stream-not-ready");
    const incidentRef=await hash(salt+":"+input.incidentId);
    const rows=input.events.slice().sort((a,b)=>a.sequence-b.sequence),parts=[];
    for(let i=0;i<rows.length;i+=200){
      const subset=rows.slice(i,i+200),batch={schema:"signal-interpreter-observation-batch/v1",taxonomyVersion:TAXONOMY_VERSION,projectionRevision:10,batchId:"batch-"+crypto.randomUUID(),streamId:input.streamId,createdAt:input.observedAt,extensionVersion:chrome.runtime.getManifest().version,trigger:"manual",events:subset.map(global.SignalObservationSync.safeEvent)};
      const p=await projectTaxonomy(batch,true);
      const body=JSON.stringify({schema:"signal-interpreter-incident-evidence/v1",incidentId:incidentRef,streamId:p.streamId||null,partIndex:parts.length,events:p.events,firstSequence:p.summary.firstSequence,lastSequence:p.summary.lastSequence});
      parts.push({logicalId:incidentRef+"-part-"+parts.length,body,sha256:await hash(body),firstSequence:p.summary.firstSequence,lastSequence:p.summary.lastSequence,count:p.events.length,receipt:null});
    }
    const windows=input.windows.map(w=>{if(!["OBSERVED_AT","PLATFORM_TIMESTAMP"].includes(w.basis)||!timestamp(w.startAt)||!timestamp(w.endAt)||w.startAt>=w.endAt)fail("invalid-incident-window-metadata");const out={basis:w.basis,startAt:w.startAt,endAt:w.endAt,dbReadOk:w.dbReadOk===true,overflow:w.overflow===true,complete:w.complete===true};for(const k of ["beforeSequence","afterSequence","firstSequence","lastSequence","eventCount","gapCount"])out[k]=Number.isSafeInteger(w[k])&&w[k]>=0?w[k]:null;return out;});
    const status=windows.every(w=>w.complete&&w.dbReadOk&&!w.overflow&&w.gapCount===0)&&input.officialSequencePresent===true?"COMPLETE_RECORDED_CONTEXT":"INCOMPLETE_CONTEXT";
    const notice=mcFields(input.notice||{});
    frozen={schema:1,subject:binding.subject,incidentRef,streamId:input.streamId,observedAt:timestamp(input.observedAt),notice,officialSequence:input.officialSequence,officialSequencePresent:input.officialSequencePresent===true,windows,contextRecordCount:rows.length,indeterminateEvents:rows.filter(e=>e.payload?.observerState==="INDETERMINATE").length,status,parts,manifest:null};
    await db.putMetadata(key,frozen);
  }
  const s=await session();
  if(frozen.subject!==s.subject||frozen.schema!==1)fail("incident-archive-subject-mismatch");
  if(frozen.manifest?.verified===true)return frozen.manifest;
  const root=await rootFolder(s),obs=await folder(s,"observability-v1","Observability",root),parent=await folder(s,"incidents-v1","Incidents",obs);
  let uploaded=0;
  for(const part of frozen.parts){
    if(await hash(part.body)!==part.sha256)fail("incident-part-integrity-mismatch");
    if(part.receipt?.verified)continue;
    const result=await writeRecord(s,{key:"siIncidentPart_"+part.logicalId,logicalId:part.logicalId,name:part.logicalId+".json",parent,kind:"incident-part-v1",serialized:part.body});
    if(result.verified!==true||result.sha256!==part.sha256)fail("incident-part-unverified");
    part.receipt={verified:true,fileId:result.fileId,sha256:result.sha256};await db.putMetadata(key,frozen);
    if(++uploaded>=2&&frozen.parts.some(x=>!x.receipt?.verified))return {ok:false,pending:true};
  }
  for(const p of frozen.parts)await verifyRecord(s,p.receipt.fileId,parent,"incident-part-v1",p.logicalId,p.sha256);
  const manifest={schema:"signal-interpreter-incident-manifest/v1",incidentId:frozen.incidentRef,streamId:frozen.streamId,official:true,officialSequence:frozen.officialSequence,officialSequencePresent:frozen.officialSequencePresent,observedAt:frozen.observedAt,notice:frozen.notice,archiveStatus:frozen.status,contextRecordCount:frozen.contextRecordCount,indeterminateEvents:frozen.indeterminateEvents,windows:frozen.windows,parts:frozen.parts.map(p=>({fileId:p.receipt.fileId,sha256:p.sha256,firstSequence:p.firstSequence,lastSequence:p.lastSequence,count:p.count})),limitations:["Recorded technical evidence only","Sequence completeness does not certify uninterrupted capture","No raw clinical content"]};
  const logicalId=frozen.incidentRef+"-manifest",result=await writeRecord(s,{key:"siIncidentManifest_"+logicalId,logicalId,name:logicalId+".json",parent,kind:"incident-manifest-v1",content:manifest});
  if(result.verified!==true)fail("incident-manifest-unverified");
  frozen.manifest={verified:true,ok:true,fileId:result.fileId,sha256:result.sha256,archiveStatus:frozen.status,contextRecordCount:frozen.contextRecordCount,contextPartCount:frozen.parts.length,indeterminateEvents:frozen.indeterminateEvents};
  // Verified remote parts supersede the temporary local projection bodies.
  frozen.parts=frozen.parts.map(({body,...part})=>part);await db.putMetadata(key,frozen);
  return frozen.manifest;
}

global.SignalObservabilityRelay={getStatus,refreshHistory,connectDeveloper,disconnect,syncSettings,uploadBatch,uploadIncident,uploadScreenshot,repository:"Google Drive",endpoint:DRIVE,screenshotEndpoint:null};
})(typeof self!=="undefined"?self:window);
