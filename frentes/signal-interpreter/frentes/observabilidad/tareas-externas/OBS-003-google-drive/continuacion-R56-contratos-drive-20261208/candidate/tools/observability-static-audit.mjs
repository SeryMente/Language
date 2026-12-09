import fs from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";
import {webcrypto} from "node:crypto";

// Report every independent contract, then fail closed. Labels are source-only, never data.
const failures=[];let checks=0;
function check(label,fn){checks++;try{fn();}catch(error){failures.push(label);}}

const read=(p)=>fs.readFileSync(p,"utf8");
const exists=(p)=>fs.existsSync(p);
const manifest=JSON.parse(read("manifest.json"));
const background=read("extension/background.js");
const offscreen=read("extension/offscreen.js");
const micGuard=read("extension/mic-guard-main.js");
const globalMouse=read("extension/global-mouse-gesture.js");
const micGuardTest=read("tools/microphone-guard-test.mjs");
const globalMouseTest=read("tools/global-mouse-gesture-test.mjs");
const platformScreenshot=read("extension/platform-screenshot.js");
const platformScreenshotTest=read("tools/platform-screenshot-test.mjs");
const content=read("extension/content.js");
const popup=read("extension/ui/popup.js");
const popupHtml=read("extension/ui/popup.html");
const timeFormat=read("extension/ui/time-format.js");
const observationSync=read("extension/observation-sync.js");
const relay=read("extension/observability-relay.js");
const screenshotRelay=read("tools/observability-relay/api/screenshot.js");
const screenshotRelayTest=read("tools/observability-screenshot-relay-test.mjs");
const workflow=read(".github/workflows/observability-build.yml");
const auditWorkflow=read(".github/workflows/observability-audit.yml");
const packageAudit=read("tools/observability-package-audit.mjs");
const packageAuditTest=read("tools/observability-package-audit-test.mjs");
const cycleDelta=read("tools/observability-cycle-delta.mjs");
const cycleDeltaTest=read("tools/observability-cycle-delta-test.mjs");
const githubPipeline=read("tools/observability-github-pipeline.mjs");
const githubPipelineTest=read("tools/observability-github-pipeline-test.mjs");
const platformLearning=read("tools/observability/platform-learning.mjs");
const platformLearningTest=read("tools/observability/platform-learning-test.mjs");
const incomingCallWindow=read("tools/observability/incoming-call-window.mjs");
const incomingCallWindowTest=read("tools/observability/incoming-call-window-test.mjs");
const freshnessAudit=read("tools/observability-freshness-audit.mjs");
const freshnessAuditTest=read("tools/observability-freshness-audit-test.mjs");
const relayBatchAuditTest=read("tools/observability-relay-batch-test.mjs");
const callLifecycleSyncTest=read("tools/observability-call-lifecycle-sync-test.mjs");
const relayBatchApi=read("tools/observability-relay/api/batch.js");
const branchConfig=read("tools/observability-relay/api/branch-config.mjs");
const branchConfigTest=read("tools/observability-branch-config-test.mjs");
const modelContextAccess=read("tools/observability-model-context-access.mjs");
const freshnessWorkflow=read(".github/workflows/observability-freshness.yml");

check("baseline:45 assert.equal(manifest.version,\"0.10.63\");",()=>{assert.equal(manifest.version,"0.10.63");});
check("baseline:46 assert.equal(manifest.permissions.includes(\"nativeMessaging\"),false);",()=>{assert.equal(manifest.permissions.includes("nativeMessaging"),false);});
check("baseline:47 assert.ok(manifest.permissions.includes(\"storage\"));",()=>{assert.ok(manifest.permissions.includes("storage"));});
check("baseline:48 assert.ok(manifest.permissions.includes(\"alarms\"));",()=>{assert.ok(manifest.permissions.includes("alarms"));});
check("baseline:49 assert.ok(manifest.permissions.includes(\"unlimitedStorage\"));",()=>{assert.ok(manifest.permissions.includes("unlimitedStorage"));});
check("baseline:50 assert.ok(manifest.permissions.includes(\"scripting\"));",()=>{assert.ok(manifest.permissions.includes("scripting"));});
check("baseline:51 assert.ok(manifest.host_permissions.includes(\"https://app.cloudinterpreter.com/*\"));",()=>{assert.ok(manifest.host_permissions.includes("https://app.cloudinterpreter.com/*"));});
check("baseline:52:1 assert.ok(manifest.host_permissions.includes(\"https://www.googleapis.com/*\"));",()=>{assert.ok(manifest.host_permissions.includes("https://www.googleapis.com/*"));});
check("baseline:52:2 assert.ok(manifest.host_permissions.includes(\"https://openidconnect.googleapis.com/*\"));",()=>{assert.ok(manifest.host_permissions.includes("https://openidconnect.googleapis.com/*"));});
check("baseline:52:3 assert.ok(!manifest.host_permissions.some(p=>p.includes(\"signal-interpreter-observability-re.vercel.app\")));",()=>{assert.ok(!manifest.host_permissions.some(p=>p.includes("signal-interpreter-observability-re.vercel.app")));});
check("baseline:52:4 assert.ok(manifest.permissions.includes(\"identity\"));",()=>{assert.ok(manifest.permissions.includes("identity"));});
check("baseline:52:5 assert.deepEqual([...manifest.oauth2.scopes].sort(),[\"openid\",\"https://www.googleapis.com/auth/userinfo.email\",\"https://www.googleapis.com/auth/drive.file\"].sort());",()=>{assert.deepEqual([...manifest.oauth2.scopes].sort(),["openid","https://www.googleapis.com/auth/userinfo.email","https://www.googleapis.com/auth/drive.file"].sort());});
check("baseline:53 assert.ok(manifest.commands[\"toggle-extension-microphone\"].description.includes(\"Ctrl+Shift+.\"));",()=>{assert.ok(manifest.commands["toggle-extension-microphone"].description.includes("Ctrl+Shift+."));});
check("baseline:54 assert.equal(manifest.commands[\"toggle-extension-microphone\"].suggested_key.default,\"Ctrl+Shift+Period\");",()=>{assert.equal(manifest.commands["toggle-extension-microphone"].suggested_key.default,"Ctrl+Shift+Period");});
check("baseline:55:1 assert.match(manifest.content_security_policy.extension_pages,/https:\\/\\/www\\.googleapis\\.com(?:\\s|;|$)/);",()=>{assert.match(manifest.content_security_policy.extension_pages,/https:\/\/www\.googleapis\.com(?:\s|;|$)/);});
check("baseline:55:2 assert.match(manifest.content_security_policy.extension_pages,/https:\\/\\/openidconnect\\.googleapis\\.com(?:\\s|;|$)/);",()=>{assert.match(manifest.content_security_policy.extension_pages,/https:\/\/openidconnect\.googleapis\.com(?:\s|;|$)/);});
check("baseline:55:3 assert.doesNotMatch(manifest.content_security_policy.extension_pages,/signal-interpreter-observability-re\\.vercel\\.app/);",()=>{assert.doesNotMatch(manifest.content_security_policy.extension_pages,/signal-interpreter-observability-re\.vercel\.app/);});

check("baseline:57 assert.ok(background.includes('importScripts(\"presence-guard.js\",\"transcription-disabled.js\",\"dialogue-engine.js\",\"telemetry-db.js\",\"observability-relay.js\",\"observation-sync.js\",\"platform-screenshot.js\",\"auth-bootstrap.js\",\"missed-call-observation.js\")'));",()=>{assert.ok(background.includes('importScripts("presence-guard.js","transcription-disabled.js","dialogue-engine.js","telemetry-db.js","observability-relay.js","observation-sync.js","platform-screenshot.js","auth-bootstrap.js","missed-call-observation.js")'));});
check("baseline:58 assert.ok(background.includes('alarm.name===\"signal-observation-sync\"'));",()=>{assert.ok(background.includes('alarm.name==="signal-observation-sync"'));});
check("baseline:59 assert.ok(background.includes('alarm.name===\"signal-observation-sync-retry\"'));",()=>{assert.ok(background.includes('alarm.name==="signal-observation-sync-retry"'));});
check("baseline:60 assert.ok(background.includes('SignalObservationSync.flush(\"startup\"'));",()=>{assert.ok(background.includes('SignalObservationSync.flush("startup"'));});
check("baseline:61 automatic alarm flush with same checkpoint drain",()=>{assert.ok(background.includes('SignalObservationSync.flushAutomatic("alarm"'));});
check("baseline:61a automatic single-flight coalesces",()=>{assert.ok(observationSync.includes("if(automaticFlight)return automaticFlight"));});
check("baseline:61b automatic flush delegates to serialized checkpoint path",()=>{assert.ok(observationSync.includes("var run=flush(reason);automaticFlight=run;"));assert.ok(observationSync.includes("flushAutomatic:requestAutomaticFlush"));assert.ok(observationSync.includes("flushThroughInternal(target,state.pendingCheckpointReason"));});
check("baseline:62 assert.ok(content.includes(\"PLATFORM_INTEGRITY_CHECK\"));",()=>{assert.ok(content.includes("PLATFORM_INTEGRITY_CHECK"));});
check("baseline:63 assert.ok(background.includes(\"readOfficialStatsViaTrpc\"));",()=>{assert.ok(background.includes("readOfficialStatsViaTrpc"));});
check("baseline:64 assert.ok(background.includes(\"SignalCaptionBridge\"));",()=>{assert.ok(background.includes("SignalCaptionBridge"));});
check("baseline:65 assert.ok(background.includes(\"no-tab-create-no-navigation-no-reload\"));",()=>{assert.ok(background.includes("no-tab-create-no-navigation-no-reload"));});

check("baseline:67 assert.ok(content.includes(\"PLATFORM_SURFACE_SNAPSHOT\"));",()=>{assert.ok(content.includes("PLATFORM_SURFACE_SNAPSHOT"));});
check("baseline:68 assert.ok(content.includes('portalStructureSnapshot(\"call-rating-stars-confirmed\", true, callId)'), \"rating-screen surface evidence stays correlated to the ended call\");",()=>{assert.ok(content.includes('portalStructureSnapshot("call-rating-stars-confirmed", true, callId)'), "rating-screen surface evidence stays correlated to the ended call");});
check("baseline:69 assert.ok(content.includes(\"callId: associatedCallId || currentCallId() || null\"), \"forced platform surface snapshots preserve call correlation\");",()=>{assert.ok(content.includes("callId: associatedCallId || currentCallId() || null"), "forced platform surface snapshots preserve call correlation");});
check("baseline:70 assert.ok(content.includes(\"PLATFORM_URL_CHANGED\"));",()=>{assert.ok(content.includes("PLATFORM_URL_CHANGED"));});
check("baseline:71 assert.ok(content.includes(\"extractPortalStructure\"));",()=>{assert.ok(content.includes("extractPortalStructure"));});
check("baseline:72 assert.ok(content.includes(\"stylesheetSurface\"));",()=>{assert.ok(content.includes("stylesheetSurface"));});
check("baseline:73 assert.ok(content.includes(\"scriptSurface\"));",()=>{assert.ok(content.includes("scriptSurface"));});
check("baseline:74 assert.ok(content.includes(\"resourceSurface\"));",()=>{assert.ok(content.includes("resourceSurface"));});
check("baseline:75 assert.ok(content.includes(\"textFingerprint\"));",()=>{assert.ok(content.includes("textFingerprint"));});
check("baseline:76 assert.ok(content.includes(\"computedStyleSurface\"));",()=>{assert.ok(content.includes("computedStyleSurface"));});
check("baseline:77 assert.ok(content.includes(\"inlineFingerprint\"));",()=>{assert.ok(content.includes("inlineFingerprint"));});
check("baseline:78 assert.ok(content.includes(\"safePlatformUrl\"));",()=>{assert.ok(content.includes("safePlatformUrl"));});
check("baseline:79 assert.ok(content.includes(\"normalizePlatformPath\"));",()=>{assert.ok(content.includes("normalizePlatformPath"));});
check("baseline:80 assert.ok(content.includes(\"CALL_END_CONTROL_INTERACTION\"));",()=>{assert.ok(content.includes("CALL_END_CONTROL_INTERACTION"));});
check("baseline:81 assert.ok(content.includes(\"EFFECTIF_REFRESH_OVERLAY\"));",()=>{assert.ok(content.includes("EFFECTIF_REFRESH_OVERLAY"));});
check("baseline:82 assert.ok(content.includes(\"requestOverlayEarnings(\\\"today\\\")\"));",()=>{assert.ok(content.includes("requestOverlayEarnings(\"today\")"));});
check("baseline:83 assert.ok(content.includes(\"requestOverlayEarnings(\\\"currentMonth\\\")\"));",()=>{assert.ok(content.includes("requestOverlayEarnings(\"currentMonth\")"));});
check("baseline:84 assert.ok(content.includes(\"requestOverlayChart(\\\"currentMonth\\\")\"));",()=>{assert.ok(content.includes("requestOverlayChart(\"currentMonth\")"));});
check("baseline:85 assert.ok(content.includes(\"installNavigationObservers\"));",()=>{assert.ok(content.includes("installNavigationObservers"));});
check("baseline:86 assert.ok(background.includes(\"checkpointCallObservability(\\\"call-answered\\\"\"));",()=>{assert.ok(background.includes("checkpointCallObservability(\"call-answered\""));});
check("baseline:87 assert.ok(background.includes(\"checkpointCallObservability(\\\"call-ended\\\"\"));",()=>{assert.ok(background.includes("checkpointCallObservability(\"call-ended\""));});
check("baseline:88 assert.ok(content.includes(\"CALL_RATING_STARS_CONFIRMED\"), \"rating stars must produce an explicit per-call confirmation\");",()=>{assert.ok(content.includes("CALL_RATING_STARS_CONFIRMED"), "rating stars must produce an explicit per-call confirmation");});
check("baseline:89 assert.ok(content.includes(\"readRatingStarsEvidence\"), \"star confirmation includes bounded structural evidence\");",()=>{assert.ok(content.includes("readRatingStarsEvidence"), "star confirmation includes bounded structural evidence");});
check("baseline:90 assert.ok(background.includes(\"flushThrough(sequence, checkpoint)\"), \"call-ended checkpoint must drain the event stream through its own sequence\");",()=>{assert.ok(background.includes("flushThrough(sequence, checkpoint)"), "call-ended checkpoint must drain the event stream through its own sequence");});
check("baseline:91 assert.ok(observationSync.includes(\"flushThrough\"), \"observation sync persists and drains checkpoint targets\");",()=>{assert.ok(observationSync.includes("flushThrough"), "observation sync persists and drains checkpoint targets");});
check("baseline:92 assert.ok(githubPipeline.includes(\"signal-interpreter-call-report/v1\"), \"GitHub pipeline builds durable per-call reports\");",()=>{assert.ok(githubPipeline.includes("signal-interpreter-call-report/v1"), "GitHub pipeline builds durable per-call reports");});
check("baseline:93 assert.ok(githubPipeline.includes(\"latest-call-report.json\"), \"the latest finalized call report is exposed in the package\");",()=>{assert.ok(githubPipeline.includes("latest-call-report.json"), "the latest finalized call report is exposed in the package");});
check("baseline:94 assert.ok(githubPipeline.includes(\"rawTranscriptIncluded:false\"), \"call report explicitly excludes raw transcripts\");",()=>{assert.ok(githubPipeline.includes("rawTranscriptIncluded:false"), "call report explicitly excludes raw transcripts");});
check("baseline:95 assert.ok(auditWorkflow.includes(\"call-observability-report-test.mjs\"), \"CI executes the call report regression fixture\");",()=>{assert.ok(auditWorkflow.includes("call-observability-report-test.mjs"), "CI executes the call report regression fixture");});
check("baseline:96 assert.ok(background.includes(\"SignalObservationSync.flush(checkpoint)\"));",()=>{assert.ok(background.includes("SignalObservationSync.flush(checkpoint)"));});
check("baseline:97 assert.ok(background.includes(\"CALL_ANSWERED_OVERLAY_REFRESH_REQUESTED\"));",()=>{assert.ok(background.includes("CALL_ANSWERED_OVERLAY_REFRESH_REQUESTED"));});
check("baseline:98 assert.ok(background.includes(\"event.action === \\\"CALL_ROUTE_ENTERED\\\" || event.action === \\\"ANSWER_FLOW_ROUTE_CONFIRMED\\\"\"));",()=>{assert.ok(background.includes("event.action === \"CALL_ROUTE_ENTERED\" || event.action === \"ANSWER_FLOW_ROUTE_CONFIRMED\""));});
check("baseline:99 assert.ok(background.includes(\"async function hotloadExistingCloudTabs\"));",()=>{assert.ok(background.includes("async function hotloadExistingCloudTabs"));});
check("baseline:100 assert.ok(!background.includes('scheduleSafeRuntimeReload(\"update-available-active-call\"'));",()=>{assert.ok(!background.includes('scheduleSafeRuntimeReload("update-available-active-call"'));});
check("baseline:101 assert.ok(background.includes('phase: \"deferred-protected-call\"')&&background.includes('phase: \"applying\"'));",()=>{assert.ok(background.includes('phase: "deferred-protected-call"')&&background.includes('phase: "applying"'));});
check("baseline:102 assert.ok(background.includes(\"HOTLOAD_UPDATE_APPLYING_SAFE\")&&background.includes(\"HOTLOAD_RELOAD_BLOCKED_PROTECTED_CALL_CONTEXT\"));",()=>{assert.ok(background.includes("HOTLOAD_UPDATE_APPLYING_SAFE")&&background.includes("HOTLOAD_RELOAD_BLOCKED_PROTECTED_CALL_CONTEXT"));});
check("baseline:103 assert.ok(background.includes('captureExpected: false')&&background.includes('captureScope: \"transcription-temporarily-disabled\"'));",()=>{assert.ok(background.includes('captureExpected: false')&&background.includes('captureScope: "transcription-temporarily-disabled"'));});
check("baseline:104 assert.ok(offscreen.includes('message.type===\"SIGNAL_GET_GROQ_CAPTURE_STATE\"'));",()=>{assert.ok(offscreen.includes('message.type==="SIGNAL_GET_GROQ_CAPTURE_STATE"'));});
check("baseline:105 assert.ok(background.includes(\"chrome.tabs.query({ url: [AUTHORIZED_ORIGIN + \\\"/*\\\"]\"));",()=>{assert.ok(background.includes("chrome.tabs.query({ url: [AUTHORIZED_ORIGIN + \"/*\"]"));});
check("baseline:106 assert.ok(background.includes(\"HOTLOAD_EXISTING_CLOUD_TABS_DEFERRED\")&&background.includes(\"no-call-page-injection-no-microphone-command\"));",()=>{assert.ok(background.includes("HOTLOAD_EXISTING_CLOUD_TABS_DEFERRED")&&background.includes("no-call-page-injection-no-microphone-command"));});
check("baseline:107 assert.ok(background.includes(\"preserve-existing-call-page-without-reinjection\"));",()=>{assert.ok(background.includes("preserve-existing-call-page-without-reinjection"));});
check("baseline:108 assert.ok(background.includes(\"HOTLOAD_PROFILE_AUTOANSWER_WIDGET_REHYDRATED\"));",()=>{assert.ok(background.includes("HOTLOAD_PROFILE_AUTOANSWER_WIDGET_REHYDRATED"));});
check("baseline:109 assert.ok(background.includes(\"HOTLOAD_EXISTING_TABS_SCAN_COMPLETED\"));",()=>{assert.ok(background.includes("HOTLOAD_EXISTING_TABS_SCAN_COMPLETED"));});
check("baseline:110 assert.ok(background.includes('readHotloadSafetySnapshot(\"profile-widget-hotload-tab\")')&&background.includes(\"hotloadSnapshotBlocked(freshSnapshot)\"));",()=>{assert.ok(background.includes('readHotloadSafetySnapshot("profile-widget-hotload-tab")')&&background.includes("hotloadSnapshotBlocked(freshSnapshot)"));});
check("baseline:111 assert.ok(background.includes(\"hotloadExistingCloudTabs(\\\"runtime-start\\\")\"));",()=>{assert.ok(background.includes("hotloadExistingCloudTabs(\"runtime-start\")"));});
check("baseline:112 assert.ok(background.includes(\"hotloadExistingCloudTabs(\\\"onInstalled\\\")\"));",()=>{assert.ok(background.includes("hotloadExistingCloudTabs(\"onInstalled\")"));});
check("baseline:113 assert.ok(background.includes(\"hotloadExistingCloudTabs(\\\"onStartup\\\")\"));",()=>{assert.ok(background.includes("hotloadExistingCloudTabs(\"onStartup\")"));});
check("baseline:114 assert.ok(content.includes(\"function deactivateForHotload\"));",()=>{assert.ok(content.includes("function deactivateForHotload"));});
check("baseline:115 assert.ok(content.includes(\"function autoAnswerReadiness()\"));",()=>{assert.ok(content.includes("function autoAnswerReadiness()"));});
check("baseline:116 assert.ok(content.includes(\"attemptId: incomingAttemptId || null\"));",()=>{assert.ok(content.includes("attemptId: incomingAttemptId || null"));});
check("baseline:117 assert.ok(content.includes(\"AUTO_ANSWER_BLOCKED\"));",()=>{assert.ok(content.includes("AUTO_ANSWER_BLOCKED"));});
check("baseline:118 assert.ok(content.includes(\"presenceReason\"));",()=>{assert.ok(content.includes("presenceReason"));});
check("baseline:119 assert.ok(content.includes('if (readinessTimer) { clearInterval(readinessTimer); readinessTimer = null; }'));",()=>{assert.ok(content.includes('if (readinessTimer) { clearInterval(readinessTimer); readinessTimer = null; }'));});
check("baseline:120 assert.ok(background.includes('event.action === \"INCOMING_DIALOG_CLOSED\") markIncomingDialogClosed(event)'));",()=>{assert.ok(background.includes('event.action === "INCOMING_DIALOG_CLOSED") markIncomingDialogClosed(event)'));});
check("baseline:121 assert.ok(background.includes('INCOMING_ATTEMPT_ANSWERED'));",()=>{assert.ok(background.includes('INCOMING_ATTEMPT_ANSWERED'));});
// OBS-08 and OBS-003/05: only a dated official notice is a missed call.
// Do not treat an unconfirmed attempt as an official loss.
const mcSource=read("extension/missed-call-observation.js");
check("baseline:122 official dated notice and independent unconfirmed attempt",()=>{
  assert.ok(background.includes('record("INCOMING_ATTEMPT_UNCONFIRMED", missed'));
  assert.ok(!background.includes('record("MISSED_CALL_CLASSIFIED", missed'));
  assert.ok(background.includes("SignalMissedCallObservation.createMonitor"));
  assert.ok(background.includes("missedCallMonitor.receive(message.report,sender)"));
  assert.ok(mcSource.includes('event("MISSED_CALL_OFFICIAL_OBSERVED",r.payload'));
  assert.ok(mcSource.includes("Object.values(s.notices).filter(x=>x.confirmed)"));
  assert.ok(mcSource.includes("st.missedCalls=records.length"));
});
checks++;
try{
  const box={crypto:webcrypto,TextEncoder,URL,console};box.self=box;
  vm.runInNewContext(mcSource,box);
  const obs=box.SignalMissedCallObservation;
  const state={effectifState:{totalCalls:13,missedCalls:4},effectifEvents:[]};
  const port={runtime:{id:"fixture-extension"},storage:{local:{
    async get(keys){return structuredClone(Object.fromEntries(keys.map(k=>[k,state[k]])));},
    async set(data){Object.assign(state,structuredClone(data));}
  }}};
  const monitor=obs.createMonitor({
    chrome:port,
    append(e,done){const row={...e,sequence:state.effectifEvents.length+1};state.effectifEvents.push(row);done(row);},
    async mutate(fn){fn(state.effectifState);return structuredClone(state.effectifState);}
  });
  const url="https://app.cloudinterpreter.com/profile/synthetic-account";
  const sender={id:port.runtime.id,tab:{id:7,url},frameId:0,url};
  const report=(reportId,notices,status="OBSERVED_NO_NOTICE")=>({
    reportId,pageId:"fixture-page-01",screen:"PROFILE",revision:obs.REV,
    observedAt:new Date().toISOString(),method:"poll",scanScope:"DOCUMENT",
    scanComplete:true,scanError:false,unresolved:0,mainRuntimeActive:true,
    mutationActive:true,pollActive:true,pollGapMs:10,notices,status
  });
  const official=()=>state.effectifEvents.filter(e=>e.action==="MISSED_CALL_OFFICIAL_OBSERVED");
  assert.equal(obs.stamp("Missed Call"),null);
  assert.equal(obs.stamp("Connect timeout 2026-12-08 08:00"),null);
  assert.equal(obs.stamp("Missed Calls 2026-12-08 08:00"),null);
  assert.equal(obs.stamp("Missed Call 2026-02-30 08:00"),null);
  await monitor.receive(report("fixture-empty-01",[]),sender);
  assert.equal(state.effectifState.missedCalls,0);
  assert.equal(state.effectifState.missedLegacy.count,4);
  assert.equal(official().length,0);
  const attempt={action:"INCOMING_ATTEMPT_UNCONFIRMED",timestamp:new Date().toISOString(),sequence:state.effectifEvents.length+1,payload:{attemptId:"fixture-attempt-01"},tabId:7};
  state.effectifEvents.push(attempt);
  await monitor.observe(attempt);
  assert.equal(state.effectifState.missedCalls,0);
  assert.equal(official().length,0);
  await monitor.receive(report("fixture-invalid-01",[{stampText:"not-a-dated-notice",surface:"SEMANTIC"}],"NOTICE_VISIBLE"),sender);
  assert.equal(official().length,0);
  const parsed=obs.stamp("Missed Call 2026-12-08 08:15:20");
  assert.ok(parsed);
  const notice={...parsed,surface:"SEMANTIC",nativeId:"fixture-notice-01"};
  await assert.rejects(monitor.receive(report("fixture-untrusted-01",[notice],"NOTICE_VISIBLE"),{...sender,frameId:1}),/untrusted-observer-report/);
  assert.equal(official().length,0);
  await monitor.receive(report("fixture-positive-01",[notice],"NOTICE_VISIBLE"),sender);
  assert.equal(state.effectifState.missedCalls,1);
  assert.equal(official().length,1);
  assert.equal(official()[0].payload.official,true);
  assert.equal(state.effectifState.dailyMissedCalls["2026-12-08"],1);
  assert.equal(state.effectifState.totalCalls,13,"not redefining statistics denominator");
  await monitor.receive(report("fixture-duplicate-01",[notice],"NOTICE_VISIBLE"),sender);
  assert.equal(state.effectifState.missedCalls,1);
  assert.equal(official().length,1);
}catch(e){console.error("OFFICIAL_NOTICE_SYNTHETIC_ERROR",e?.message);failures.push("baseline:122a official notice behavior: absence, invalid date, unconfirmed, untrusted, positive, duplicate");}
check("baseline:123 assert.ok(observationSync.includes(\"callLifecycleCritical\"));",()=>{assert.ok(observationSync.includes("callLifecycleCritical"));});
check("baseline:124 assert.ok(observationSync.includes(\"var callLifecycleReason = reason === \\\"call-lifecycle\\\"\"));",()=>{assert.ok(observationSync.includes("var callLifecycleReason = reason === \"call-lifecycle\""));});
check("baseline:125 assert.ok(observationSync.includes(\"!callLifecycleReason\"));",()=>{assert.ok(observationSync.includes("!callLifecycleReason"));});
check("baseline:126 assert.ok(callLifecycleSyncTest.includes(\"OBSERVABILITY_CALL_LIFECYCLE_SYNC_TEST=PASS\"));",()=>{assert.ok(callLifecycleSyncTest.includes("OBSERVABILITY_CALL_LIFECYCLE_SYNC_TEST=PASS"));});
check("baseline:127 assert.ok(incomingCallWindow.includes(\"signal-interpreter-incoming-call-window/v1\"));",()=>{assert.ok(incomingCallWindow.includes("signal-interpreter-incoming-call-window/v1"));});
check("baseline:128 assert.ok(incomingCallWindow.includes(\"relay-receipt-corrected\"));",()=>{assert.ok(incomingCallWindow.includes("relay-receipt-corrected"));});
check("baseline:129 assert.ok(incomingCallWindowTest.includes(\"INCOMING_CALL_WINDOW_TEST=PASS\"));",()=>{assert.ok(incomingCallWindowTest.includes("INCOMING_CALL_WINDOW_TEST=PASS"));});
check("baseline:130 assert.ok(githubPipeline.includes(\"incoming-calls-10m.json\"));",()=>{assert.ok(githubPipeline.includes("incoming-calls-10m.json"));});
check("baseline:131 assert.ok(githubPipeline.includes(\"freshnessStatus\"));",()=>{assert.ok(githubPipeline.includes("freshnessStatus"));});
check("baseline:132 assert.ok(githubPipeline.includes(\"runtimeVersionMismatch\"));",()=>{assert.ok(githubPipeline.includes("runtimeVersionMismatch"));});
check("baseline:133 assert.ok(relayBatchApi.includes(\"relayReceivedAt\"));",()=>{assert.ok(relayBatchApi.includes("relayReceivedAt"));});
check("baseline:134 assert.ok(relayBatchAuditTest.includes(\"OBSERVABILITY_RELAY_BATCH_TEST=PASS\"));",()=>{assert.ok(relayBatchAuditTest.includes("OBSERVABILITY_RELAY_BATCH_TEST=PASS"));});
check("baseline:135 assert.ok(freshnessAudit.includes(\"OBSERVABILITY_STALE\"));",()=>{assert.ok(freshnessAudit.includes("OBSERVABILITY_STALE"));});
check("baseline:136 assert.ok(freshnessAuditTest.includes(\"OBSERVABILITY_FRESHNESS_AUDIT_TEST=PASS\"));",()=>{assert.ok(freshnessAuditTest.includes("OBSERVABILITY_FRESHNESS_AUDIT_TEST=PASS"));});
check("baseline:137 assert.ok(freshnessWorkflow.includes('cron: \"*/2 * * * *\"'));",()=>{assert.ok(freshnessWorkflow.includes('cron: "*/2 * * * *"'));});
check("baseline:138 assert.ok(content.includes(\"EFFECTIF_HOTLOAD_REPLACE\"));",()=>{assert.ok(content.includes("EFFECTIF_HOTLOAD_REPLACE"));});

check("baseline:140 assert.ok(observationSync.includes(\"SignalObservabilityRelay.uploadBatch\"));",()=>{assert.ok(observationSync.includes("SignalObservabilityRelay.uploadBatch"));});
check("baseline:141 assert.ok(observationSync.includes(\"signal-observation-sync-retry\"));",()=>{assert.ok(observationSync.includes("signal-observation-sync-retry"));});
check("baseline:142 assert.ok(observationSync.includes(\"EVENT_THRESHOLD\"));",()=>{assert.ok(observationSync.includes("EVENT_THRESHOLD"));});
check("baseline:143 assert.ok(observationSync.includes(\"checkpointReason\"));",()=>{assert.ok(observationSync.includes("checkpointReason"));});
check("baseline:144 assert.ok(observationSync.includes(\"reason === \\\"call-answered\\\" || reason === \\\"call-ended\\\"\"));",()=>{assert.ok(observationSync.includes("reason === \"call-answered\" || reason === \"call-ended\""));});
check("baseline:145 assert.ok(observationSync.includes(\"safeEventUrl\"));",()=>{assert.ok(observationSync.includes("safeEventUrl"));});
check("baseline:146 assert.equal(/127\\.0\\.0\\.1:\\d+/.test(observationSync),false);",()=>{assert.equal(/127\.0\.0\.1:\d+/.test(observationSync),false);});
check("baseline:147 assert.equal(observationSync.includes(\"sendNativeMessage\"),false);",()=>{assert.equal(observationSync.includes("sendNativeMessage"),false);});
check("baseline:148 assert.ok(observationSync.includes(\"lastRelayAcceptedAt\"));",()=>{assert.ok(observationSync.includes("lastRelayAcceptedAt"));});

check("baseline:150:1 assert.ok(relay.includes('const DRIVE=\"https://www.googleapis.com/drive/v3\"'));",()=>{assert.ok(relay.includes('const DRIVE="https://www.googleapis.com/drive/v3"'));});
check("baseline:150:2 assert.ok(relay.includes('const UPLOAD=\"https://www.googleapis.com/upload/drive/v3\"'));",()=>{assert.ok(relay.includes('const UPLOAD="https://www.googleapis.com/upload/drive/v3"'));});
check("baseline:150:3 assert.ok(relay.includes('const USERINFO=\"https://openidconnect.googleapis.com/v1/userinfo\"'));",()=>{assert.ok(relay.includes('const USERINFO="https://openidconnect.googleapis.com/v1/userinfo"'));});
check("baseline:150:4 assert.doesNotMatch(relay,/https:\\/\\/signal-interpreter-observability-re\\.vercel\\.app/);",()=>{assert.doesNotMatch(relay,/https:\/\/signal-interpreter-observability-re\.vercel\.app/);});
check("baseline:150:5 assert.ok(relay.includes(\"who.email_verified!==true\"));",()=>{assert.ok(relay.includes("who.email_verified!==true"));});
check("baseline:150:6 assert.ok(relay.includes(\"developer-subject-mismatch\"));",()=>{assert.ok(relay.includes("developer-subject-mismatch"));});
check("baseline:150:7 assert.ok(relay.includes(\"f.ownedByMe===true && f.shared===false && f.trashed!==true\"));",()=>{assert.ok(relay.includes("f.ownedByMe===true && f.shared===false && f.trashed!==true"));});
check("baseline:150:8 assert.ok(relay.includes(\"drive-record-identity-mismatch\"));",()=>{assert.ok(relay.includes("drive-record-identity-mismatch"));});
check("baseline:150:9 assert.ok(relay.includes(\"drive-record-sha256-mismatch\"));",()=>{assert.ok(relay.includes("drive-record-sha256-mismatch"));});
check("baseline:150:10 assert.ok(relay.includes(\"verified=await verifyRecord\"));",()=>{assert.ok(relay.includes("verified=await verifyRecord"));});
check("baseline:150:11 assert.ok(relay.includes(\"projection-membership-incomplete\"));",()=>{assert.ok(relay.includes("projection-membership-incomplete"));});
check("baseline:150:12 assert.ok(relay.includes(\"projection-receipt-mismatch\"));",()=>{assert.ok(relay.includes("projection-receipt-mismatch"));});
check("baseline:150:13 assert.ok(observationSync.includes(\"drive-write-not-verified\"));",()=>{assert.ok(observationSync.includes("drive-write-not-verified"));});
check("baseline:150:14 assert.ok(observationSync.includes(\"drive-membership-not-verified\"));",()=>{assert.ok(observationSync.includes("drive-membership-not-verified"));});
check("baseline:150:15 assert.ok(observationSync.includes(\"recordProjectionMembership\"));",()=>{assert.ok(observationSync.includes("recordProjectionMembership"));});
check("baseline:150:16 assert.ok(observationSync.includes(\"pendingDriveBatch\"));",()=>{assert.ok(observationSync.includes("pendingDriveBatch"));});
check("baseline:151 assert.ok(relay.includes(\"uploadBatch\"));",()=>{assert.ok(relay.includes("uploadBatch"));});
check("baseline:152 assert.ok(relay.includes(\"getStatus\"));",()=>{assert.ok(relay.includes("getStatus"));});
check("baseline:153 assert.ok(relay.includes(\"publishHistory\"));",()=>{assert.ok(relay.includes("publishHistory"));});
check("baseline:154 assert.ok(relay.includes(\"modelContextAccess\"));",()=>{assert.ok(relay.includes("modelContextAccess"));});
check("baseline:155 assert.ok(relay.includes(\"uploadScreenshot\"));",()=>{assert.ok(relay.includes("uploadScreenshot"));});
check("baseline:156 assert.ok(relay.includes(\"screenshotEndpoint\"));",()=>{assert.ok(relay.includes("screenshotEndpoint"));});
check("baseline:157 assert.equal(/client_secret|device.?flow|githubApp/i.test(relay),false);",()=>{assert.equal(/client_secret|device.?flow|githubApp/i.test(relay),false);});
check("baseline:158 assert.equal(/127\\.0\\.0\\.1/.test(relay),false);",()=>{assert.equal(/127\.0\.0\.1/.test(relay),false);});

check("baseline:160 assert.equal(popup.includes(\"sendNativeMessage\"),false);",()=>{assert.equal(popup.includes("sendNativeMessage"),false);});
check("baseline:161 assert.equal(popup.includes(\"native messaging\"),false);",()=>{assert.equal(popup.includes("native messaging"),false);});
check("baseline:162 assert.ok(popup.includes(\"SignalObservabilityRelay\"));",()=>{assert.ok(popup.includes("SignalObservabilityRelay"));});
check("baseline:163 assert.equal(popup.includes(\"githubClientId\"),false);",()=>{assert.equal(popup.includes("githubClientId"),false);});
check("baseline:164 assert.equal(popup.includes(\"githubConnect\"),false);",()=>{assert.equal(popup.includes("githubConnect"),false);});
check("baseline:165 assert.ok(popup.includes(\"Publicando observabilidad pendiente\"));",()=>{assert.ok(popup.includes("Publicando observabilidad pendiente"));});
check("baseline:166 assert.ok(popup.includes(\"lastAutomaticPublish\"));",()=>{assert.ok(popup.includes("lastAutomaticPublish"));});
check("baseline:167 assert.ok(popup.includes(\"lastManualPublish\"));",()=>{assert.ok(popup.includes("lastManualPublish"));});
check("baseline:168 assert.ok(popup.includes(\"lastModelContextAccess\"));",()=>{assert.ok(popup.includes("lastModelContextAccess"));});
check("baseline:169 assert.ok(popup.includes(\"micToggle\"));",()=>{assert.ok(popup.includes("micToggle"));});
check("baseline:170 assert.ok(popupHtml.includes(\"Ctrl+Shift+.\"));",()=>{assert.ok(popupHtml.includes("Ctrl+Shift+."));});
check("baseline:171 assert.ok(popup.includes(\"SignalInterpreterTime\"));",()=>{assert.ok(popup.includes("SignalInterpreterTime"));});
check("baseline:172 assert.ok(timeFormat.includes(\"hace \") && timeFormat.includes(\"ayer\"));",()=>{assert.ok(timeFormat.includes("hace ") && timeFormat.includes("ayer"));});

check("baseline:174 assert.ok(workflow.includes(\"find observations/inbox\"));",()=>{assert.ok(workflow.includes("find observations/inbox"));});
check("baseline:175 assert.ok(background.includes(\"SIGNAL_EXTENSION_MICROPHONE_TOGGLE\"));",()=>{assert.ok(background.includes("SIGNAL_EXTENSION_MICROPHONE_TOGGLE"));});
check("baseline:176 assert.ok(background.includes(\"setExtensionMicrophoneMuted\"));",()=>{assert.ok(background.includes("setExtensionMicrophoneMuted"));});
check("baseline:177 assert.ok(background.includes(\"toggleExtensionMicrophoneMuted\"));",()=>{assert.ok(background.includes("toggleExtensionMicrophoneMuted"));});
check("baseline:178 assert.ok(background.includes('requestKeyboardMicrophoneToggle(\"keyboard-command\")'));",()=>{assert.ok(background.includes('requestKeyboardMicrophoneToggle("keyboard-command")'));});
check("baseline:179 assert.ok(background.includes(\"checkMicrophoneCommandShortcut\"));",()=>{assert.ok(background.includes("checkMicrophoneCommandShortcut"));});
check("baseline:180 assert.ok(background.includes(\"toggle-extension-microphone\"));",()=>{assert.ok(background.includes("toggle-extension-microphone"));});
check("baseline:181 assert.ok(background.includes(\"EXTENSION_MICROPHONE_MUTE_APPLIED\"));",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_MUTE_APPLIED"));});
check("baseline:182 assert.ok(background.includes(\"EXTENSION_MICROPHONE_MUTE_ERROR\"));",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_MUTE_ERROR"));});
check("baseline:183 assert.ok(background.includes(\"microphoneMuted: !!state.microphoneMuted\"));",()=>{assert.ok(background.includes("microphoneMuted: !!state.microphoneMuted"));});
check("baseline:184 assert.ok(offscreen.includes('message.type===\"SIGNAL_SET_MICROPHONE_MUTED\"') || offscreen.includes('message.type === \"SIGNAL_SET_MICROPHONE_MUTED\"'));",()=>{assert.ok(offscreen.includes('message.type==="SIGNAL_SET_MICROPHONE_MUTED"') || offscreen.includes('message.type === "SIGNAL_SET_MICROPHONE_MUTED"'));});
check("baseline:185 assert.ok(content.includes(\"id=\\\"mic\\\"\"));",()=>{assert.ok(content.includes("id=\"mic\""));});
check("baseline:186 assert.ok(content.includes(\"SIGNAL_EXTENSION_MICROPHONE_TOGGLE\"));",()=>{assert.ok(content.includes("SIGNAL_EXTENSION_MICROPHONE_TOGGLE"));});
check("baseline:187 assert.ok(content.includes(\"state.microphoneMuted\"));",()=>{assert.ok(content.includes("state.microphoneMuted"));});
check("baseline:188 assert.equal(/getUserMedia\\(\\{\\s*audio:\\s*true/.test(offscreen),false,\"transcription must not acquire microphone\");",()=>{assert.equal(/getUserMedia\(\{\s*audio:\s*true/.test(offscreen),false,"transcription must not acquire microphone");});
check("baseline:189 assert.ok(fs.readFileSync(\"extension/mic-guard-main.js\",\"utf8\").includes(\"recoveryBaselineAttempted\"),\"call mute safety remains independently implemented\");",()=>{assert.ok(fs.readFileSync("extension/mic-guard-main.js","utf8").includes("recoveryBaselineAttempted"),"call mute safety remains independently implemented");});
check("baseline:190 assert.ok(background.includes(\"microphoneMuteQueue\"));",()=>{assert.ok(background.includes("microphoneMuteQueue"));});
check("baseline:191 assert.ok(background.includes(\"setExtensionMicrophoneMutedInternal\"));",()=>{assert.ok(background.includes("setExtensionMicrophoneMutedInternal"));});
check("baseline:192 assert.ok(background.includes(\"EXTENSION_MICROPHONE_MUTE_QUEUE_ERROR\"));",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_MUTE_QUEUE_ERROR"));});
check("baseline:193 assert.ok(content.includes(\"MIC ERR\"));",()=>{assert.ok(content.includes("MIC ERR"));});
check("baseline:194 assert.ok(content.includes(\"state.groqCapture.microphoneMuted\"));",()=>{assert.ok(content.includes("state.groqCapture.microphoneMuted"));});
check("baseline:195 assert.ok(offscreen.includes(\"SIGNAL_SET_MICROPHONE_MUTED\"));",()=>{assert.ok(offscreen.includes("SIGNAL_SET_MICROPHONE_MUTED"));});
check("baseline:196 assert.ok(manifest.content_scripts.some(function(e){return e.world===\"MAIN\"&&e.js.includes(\"extension/mic-guard-main.js\")&&e.run_at===\"document_start\";}));",()=>{assert.ok(manifest.content_scripts.some(function(e){return e.world==="MAIN"&&e.js.includes("extension/mic-guard-main.js")&&e.run_at==="document_start";}));});
check("baseline:197 assert.ok(manifest.content_scripts.some(function(e){return e.js.includes(\"extension/global-mouse-gesture.js\")&&e.run_at===\"document_start\";}));",()=>{assert.ok(manifest.content_scripts.some(function(e){return e.js.includes("extension/global-mouse-gesture.js")&&e.run_at==="document_start";}));});
check("baseline:198 assert.ok(manifest.content_scripts.some(function(e){return e.js.includes(\"extension/hotkey-fallback.js\")&&e.all_frames===true;}));",()=>{assert.ok(manifest.content_scripts.some(function(e){return e.js.includes("extension/hotkey-fallback.js")&&e.all_frames===true;}));});
check("baseline:199 assert.ok(offscreen.includes('String(message.cue||\"\")'));",()=>{assert.ok(offscreen.includes('String(message.cue||"")'));});
check("baseline:200 assert.ok(manifest.host_permissions.includes(\"http://*/*\"));",()=>{assert.ok(manifest.host_permissions.includes("http://*/*"));});
check("baseline:201 assert.ok(manifest.host_permissions.includes(\"https://*/*\"));",()=>{assert.ok(manifest.host_permissions.includes("https://*/*"));});
check("baseline:202 assert.ok(background.includes(\"executeMainMicrophoneCommand\"));",()=>{assert.ok(background.includes("executeMainMicrophoneCommand"));});
check("baseline:203 assert.ok(background.includes(\"setMainClientMicrophoneMuted\"));",()=>{assert.ok(background.includes("setMainClientMicrophoneMuted"));});
check("baseline:204 assert.ok(background.includes(\"probeMainClientMicrophone\"));",()=>{assert.ok(background.includes("probeMainClientMicrophone"));});
check("baseline:205 assert.ok(background.includes(\"EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFIED\"));",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFIED"));});
check("baseline:206 assert.ok(background.includes(\"EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFY_DEFERRED\"));",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_OUTPUT_HEARTBEAT_VERIFY_DEFERRED"));});
check("baseline:207 assert.ok(background.includes(\"verify-only-no-state-change\"));",()=>{assert.ok(background.includes("verify-only-no-state-change"));});
check("baseline:208 assert.ok(background.includes(\"fail-closed-on-explicit-mute\"));",()=>{assert.ok(background.includes("fail-closed-on-explicit-mute"));});
check("baseline:209 assert.ok(background.includes(\"microphoneOutputStatus\"));",()=>{assert.ok(background.includes("microphoneOutputStatus"));});
check("baseline:210 assert.ok(background.includes(\"files: [\\\"mic-guard-main.js\\\"]\"));",()=>{assert.ok(background.includes("files: [\"mic-guard-main.js\"]"));});
check("baseline:211 assert.ok(content.includes(\"requestMainMicrophoneMute\"));",()=>{assert.ok(content.includes("requestMainMicrophoneMute"));});
check("baseline:212 assert.ok(content.includes(\"SIGNAL_MAIN_MICROPHONE_SET\"));",()=>{assert.ok(content.includes("SIGNAL_MAIN_MICROPHONE_SET"));});
check("baseline:213 assert.ok(content.includes(\"SIGNAL_MAIN_MICROPHONE_PROBE\"));",()=>{assert.ok(content.includes("SIGNAL_MAIN_MICROPHONE_PROBE"));});
check("baseline:214 assert.ok(micGuard.includes(\"RTCPeerConnection\"));",()=>{assert.ok(micGuard.includes("RTCPeerConnection"));});
check("baseline:215 assert.ok(micGuard.includes(\"RTCRtpSender\"));",()=>{assert.ok(micGuard.includes("RTCRtpSender"));});
check("baseline:216 assert.ok(micGuard.includes(\"replaceTrack\"));",()=>{assert.ok(micGuard.includes("replaceTrack"));});
check("baseline:217 assert.ok(micGuard.includes(\"setInterval\"));",()=>{assert.ok(micGuard.includes("setInterval"));});
check("baseline:218 assert.ok(micGuard.includes(\"stableReport\"));",()=>{assert.ok(micGuard.includes("stableReport"));});
check("baseline:219 assert.ok(micGuard.includes(\"stableSamples\"));",()=>{assert.ok(micGuard.includes("stableSamples"));});
check("baseline:220 assert.match(micGuard,/},\\s*50\\);/,\"the MAIN microphone guard must retain its 50 ms enforcement interval\");",()=>{assert.match(micGuard,/},\s*50\);/,"the MAIN microphone guard must retain its 50 ms enforcement interval");});
check("baseline:221 assert.ok(globalMouse.includes(\"left+right-hold\"));",()=>{assert.ok(globalMouse.includes("left+right-hold"));});
check("baseline:222 assert.ok(globalMouse.includes(\"__SIGNAL_INTERPRETER_GLOBAL_MOUSE_GESTURE_V2__\"));",()=>{assert.ok(globalMouse.includes("__SIGNAL_INTERPRETER_GLOBAL_MOUSE_GESTURE_V2__"));});
check("baseline:223 assert.ok(globalMouse.includes(\"240\"));",()=>{assert.ok(globalMouse.includes("240"));});
check("baseline:224 assert.ok(offscreen.includes('\"mute-on\"'));",()=>{assert.ok(offscreen.includes('"mute-on"'));});
check("baseline:225 assert.ok(offscreen.includes('\"mute-off\"'));",()=>{assert.ok(offscreen.includes('"mute-off"'));});
check("baseline:226 assert.ok(offscreen.includes('function tone(frequency, at, duration)'));",()=>{assert.ok(offscreen.includes('function tone(frequency, at, duration)'));});
check("baseline:227 assert.ok(platformScreenshot.includes(\"captureVisibleTab\"));",()=>{assert.ok(platformScreenshot.includes("captureVisibleTab"));});
check("baseline:228 assert.ok(platformScreenshot.includes(\"PLATFORM_SCREENSHOT_CHANGED\"));",()=>{assert.ok(platformScreenshot.includes("PLATFORM_SCREENSHOT_CHANGED"));});
check("baseline:229 assert.ok(platformScreenshot.includes(\"PLATFORM_SCREENSHOT_UNCHANGED\"));",()=>{assert.ok(platformScreenshot.includes("PLATFORM_SCREENSHOT_UNCHANGED"));});
check("baseline:230 assert.ok(platformScreenshot.includes(\"sha256\"));",()=>{assert.ok(platformScreenshot.includes("sha256"));});
check("baseline:231 assert.ok(platformScreenshot.includes(\"MAX_RAW_BYTES\"));",()=>{assert.ok(platformScreenshot.includes("MAX_RAW_BYTES"));});
check("baseline:232 assert.ok(platformScreenshot.includes(\"EFFECTIF_SCREENSHOT_PREPARE\"));",()=>{assert.ok(platformScreenshot.includes("EFFECTIF_SCREENSHOT_PREPARE"));});
check("baseline:233 assert.ok(platformScreenshot.includes(\"EFFECTIF_SCREENSHOT_RESTORE\"));",()=>{assert.ok(platformScreenshot.includes("EFFECTIF_SCREENSHOT_RESTORE"));});
check("baseline:234 assert.ok(platformScreenshot.includes(\"base64:b64\"));",()=>{assert.ok(platformScreenshot.includes("base64:b64"));});
check("baseline:235 assert.equal(platformScreenshot.includes(\"imageBase64:b64\"),false);",()=>{assert.equal(platformScreenshot.includes("imageBase64:b64"),false);});
check("baseline:236 screenshot upload denies pending privacy review",()=>{assert.match(relay,/async function uploadScreenshot\(\)\{fail\("screenshots-disabled-pending-privacy-review"\);\}/);});
check("baseline:237 no active screenshot destination",()=>{assert.ok(relay.includes("screenshotEndpoint:null"));});
check("baseline:238 early denial before capture or transfer",()=>{assert.match(platformScreenshot,/async function captureActive\(reason\)\{\s*return \{ok:true,skipped:"screenshots-disabled-pending-privacy-review",results:\[\]\};/);assert.match(platformScreenshot,/function start\(\)\{\s*try\{chrome\.alarms\.clear\(ALARM_NAME\);\}catch\(_\)\{\}\s*\}/);});
check("baseline:239 assert.equal(relay.match(/async function uploadScreenshot\\(/g)?.length||0,1);",()=>{assert.equal(relay.match(/async function uploadScreenshot\(/g)?.length||0,1);});
check("baseline:240 assert.ok(screenshotRelay.includes(\"createHash\"));",()=>{assert.ok(screenshotRelay.includes("createHash"));});
check("baseline:241 assert.ok(screenshotRelay.includes(\"computedHash\"));",()=>{assert.ok(screenshotRelay.includes("computedHash"));});
check("baseline:242 assert.ok(screenshotRelay.includes(\"Invalid JPEG screenshot bytes\"));",()=>{assert.ok(screenshotRelay.includes("Invalid JPEG screenshot bytes"));});
check("baseline:243 assert.ok(screenshotRelayTest.includes(\"OBSERVABILITY_SCREENSHOT_RELAY_TEST=PASS\"));",()=>{assert.ok(screenshotRelayTest.includes("OBSERVABILITY_SCREENSHOT_RELAY_TEST=PASS"));});
check("baseline:244 assert.ok(background.includes(\"SignalPlatformScreenshot.start()\"));",()=>{assert.ok(background.includes("SignalPlatformScreenshot.start()"));});
check("baseline:245 assert.ok(background.includes(\"SIGNAL_PLATFORM_SCREENSHOT_REQUEST\"));",()=>{assert.ok(background.includes("SIGNAL_PLATFORM_SCREENSHOT_REQUEST"));});
check("baseline:246 assert.ok(platformScreenshotTest.includes(\"PLATFORM_SCREENSHOT_TEST=PASS\"));",()=>{assert.ok(platformScreenshotTest.includes("PLATFORM_SCREENSHOT_TEST=PASS"));});
check("baseline:247 assert.ok(auditWorkflow.includes(\"node tools/platform-screenshot-test.mjs\"));",()=>{assert.ok(auditWorkflow.includes("node tools/platform-screenshot-test.mjs"));});
check("baseline:248 assert.ok(auditWorkflow.includes(\"node tools/observability-screenshot-relay-test.mjs\"));",()=>{assert.ok(auditWorkflow.includes("node tools/observability-screenshot-relay-test.mjs"));});
check("baseline:249 assert.ok(globalMouse.includes('type: \"SIGNAL_EXTENSION_MICROPHONE_TOGGLE\"'));",()=>{assert.ok(globalMouse.includes('type: "SIGNAL_EXTENSION_MICROPHONE_TOGGLE"'));});
check("baseline:250 assert.ok(background.includes(\"fail-closed-on-unmute-verification-error\"), \"unmute verification errors must reapply mute\");",()=>{assert.ok(background.includes("fail-closed-on-unmute-verification-error"), "unmute verification errors must reapply mute");});
check("baseline:251 assert.equal(background.includes(\"never-reapply-stale-mute-on-unmute-failure\"), false, \"unsafe unmute recovery must remain absent\");",()=>{assert.equal(background.includes("never-reapply-stale-mute-on-unmute-failure"), false, "unsafe unmute recovery must remain absent");});
check("baseline:252 assert.ok(background.includes(\"EXTENSION_MICROPHONE_PRECALL_INTENT_SAVED\"), \"manual pre-call toggle intent must remain available\");",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_PRECALL_INTENT_SAVED"), "manual pre-call toggle intent must remain available");});
check("baseline:253 assert.ok(background.includes(\"microphoneOutputMuted: true,\"), \"effective output must remain muted without an active call\");",()=>{assert.ok(background.includes("microphoneOutputMuted: true,"), "effective output must remain muted without an active call");});
check("baseline:254 assert.ok(background.includes('setExtensionMicrophoneMuted(true, \"call-start-safe\")'), \"every new call must start muted\");",()=>{assert.ok(background.includes('setExtensionMicrophoneMuted(true, "call-start-safe")'), "every new call must start muted");});
check("baseline:255 assert.ok(!background.includes('setExtensionMicrophoneMuted(false, \"call-accepted\")'), \"call acceptance must not auto-unmute\");",()=>{assert.ok(!background.includes('setExtensionMicrophoneMuted(false, "call-accepted")'), "call acceptance must not auto-unmute");});
check("baseline:256 assert.ok(background.includes(\"EXTENSION_MICROPHONE_TOGGLE_RECOVERY_RETRY\"));",()=>{assert.ok(background.includes("EXTENSION_MICROPHONE_TOGGLE_RECOVERY_RETRY"));});
check("baseline:257 assert.ok(content.includes(\"EXTENSION_MICROPHONE_KEYBOARD_FALLBACK_TRIGGERED\"));",()=>{assert.ok(content.includes("EXTENSION_MICROPHONE_KEYBOARD_FALLBACK_TRIGGERED"));});
check("baseline:258 assert.ok(content.includes(\"SIGNAL_EXTENSION_MICROPHONE_KEYBOARD_FALLBACK\"));",()=>{assert.ok(content.includes("SIGNAL_EXTENSION_MICROPHONE_KEYBOARD_FALLBACK"));});
check("baseline:259 assert.ok(micGuardTest.includes(\"MICROPHONE_MAIN_GUARD_TEST=PASS\"));",()=>{assert.ok(micGuardTest.includes("MICROPHONE_MAIN_GUARD_TEST=PASS"));});
check("baseline:260 assert.ok(globalMouseTest.includes(\"GLOBAL_MOUSE_TOGGLE_TEST=PASS\"));",()=>{assert.ok(globalMouseTest.includes("GLOBAL_MOUSE_TOGGLE_TEST=PASS"));});
check("baseline:261 assert.equal(workflow.includes(\"workflow_run\"),false);",()=>{assert.equal(workflow.includes("workflow_run"),false);});
check("baseline:262 assert.ok(workflow.includes(\"concurrency:\\n  group: signal-observability-build-observations\"));",()=>{assert.ok(workflow.includes("concurrency:\n  group: signal-observability-build-observations"));});
check("baseline:263 assert.ok(workflow.includes(\"node tools/observability-github-pipeline.mjs\"));",()=>{assert.ok(workflow.includes("node tools/observability-github-pipeline.mjs"));});
check("baseline:264 assert.ok(workflow.includes(\"node tools/observability-package-audit.mjs observations\"));",()=>{assert.ok(workflow.includes("node tools/observability-package-audit.mjs observations"));});
check("baseline:265 assert.ok(workflow.includes(\"node tools/observability-cycle-delta-test.mjs\"));",()=>{assert.ok(workflow.includes("node tools/observability-cycle-delta-test.mjs"));});
check("baseline:266 assert.ok(workflow.includes(\"node tools/observability-github-pipeline-test.mjs\"));",()=>{assert.ok(workflow.includes("node tools/observability-github-pipeline-test.mjs"));});
check("baseline:267 assert.ok(workflow.includes(\"git -C .observations-data push origin HEAD:observations\"));",()=>{assert.ok(workflow.includes("git -C .observations-data push origin HEAD:observations"));});
check("baseline:268 assert.ok(workflow.includes(\"ref: observations\"));",()=>{assert.ok(workflow.includes("ref: observations"));});
check("baseline:269 assert.ok(workflow.includes(\"path: .observations-data\"));",()=>{assert.ok(workflow.includes("path: .observations-data"));});
check("baseline:270 assert.equal(workflow.includes(\"HEAD:main\"),false,\"observability build must never push derived data to main\");",()=>{assert.equal(workflow.includes("HEAD:main"),false,"observability build must never push derived data to main");});
check("baseline:271 assert.ok(freshnessWorkflow.includes(\"ref: observations\"));",()=>{assert.ok(freshnessWorkflow.includes("ref: observations"));});
check("baseline:272 assert.ok(freshnessWorkflow.includes(\".observations-data/observations/health/github-build.json\"));",()=>{assert.ok(freshnessWorkflow.includes(".observations-data/observations/health/github-build.json"));});
check("baseline:273 assert.ok(relayBatchApi.includes(\"getObservationsBranch()\"));",()=>{assert.ok(relayBatchApi.includes("getObservationsBranch()"));});
check("baseline:274 assert.ok(screenshotRelay.includes(\"getObservationsBranch()\"));",()=>{assert.ok(screenshotRelay.includes("getObservationsBranch()"));});
check("baseline:275 assert.ok(branchConfig.includes(\"OBSERVATIONS_BRANCH\"));",()=>{assert.ok(branchConfig.includes("OBSERVATIONS_BRANCH"));});
check("baseline:276 assert.ok(branchConfig.includes('branch.toLowerCase() === \"main\"'));",()=>{assert.ok(branchConfig.includes('branch.toLowerCase() === "main"'));});
check("baseline:277 assert.ok(branchConfigTest.includes(\"OBSERVABILITY_BRANCH_CONFIG_TEST=PASS\"));",()=>{assert.ok(branchConfigTest.includes("OBSERVABILITY_BRANCH_CONFIG_TEST=PASS"));});
check("baseline:278 Drive context source verification and explicit acknowledgment",()=>{assert.ok(modelContextAccess.includes("verifyContextSource"));assert.ok(modelContextAccess.includes("explicit-model-read-ack-required"));assert.ok(modelContextAccess.includes("model-context-read-v1"));assert.ok(modelContextAccess.includes("model-context-access-v1"));assert.equal(/getObservationsBranch|execFileSync|api\.github\.com/.test(modelContextAccess),false);});
check("baseline:279 assert.equal(modelContextAccess.includes(\"?ref=main\"),false,\"context reader must not read main\");",()=>{assert.equal(modelContextAccess.includes("?ref=main"),false,"context reader must not read main");});
check("baseline:280 assert.equal(modelContextAccess.includes(\"branch=main\"),false,\"context writer must not write main\");",()=>{assert.equal(modelContextAccess.includes("branch=main"),false,"context writer must not write main");});
check("baseline:281 assert.ok(auditWorkflow.includes(\"node tools/observability-branch-config-test.mjs\"));",()=>{assert.ok(auditWorkflow.includes("node tools/observability-branch-config-test.mjs"));});
check("baseline:282 assert.equal(workflow.includes(\"setup-dotnet\"),false);",()=>{assert.equal(workflow.includes("setup-dotnet"),false);});
check("baseline:283 assert.equal(workflow.includes(\"shell: pwsh\"),false);",()=>{assert.equal(workflow.includes("shell: pwsh"),false);});

check("baseline:285 assert.ok(packageAudit.includes(\"signal-interpreter-observability-package/v1\"));",()=>{assert.ok(packageAudit.includes("signal-interpreter-observability-package/v1"));});
check("baseline:286 assert.ok(packageAuditTest.includes(\"OBSERVABILITY_PACKAGE_AUDIT_TEST\"));",()=>{assert.ok(packageAuditTest.includes("OBSERVABILITY_PACKAGE_AUDIT_TEST"));});
check("baseline:287 assert.ok(cycleDelta.includes(\"signal-interpreter-cycle-delta/v1\"));",()=>{assert.ok(cycleDelta.includes("signal-interpreter-cycle-delta/v1"));});
check("baseline:288 assert.ok(cycleDeltaTest.includes(\"OBSERVABILITY_CYCLE_DELTA_TEST\"));",()=>{assert.ok(cycleDeltaTest.includes("OBSERVABILITY_CYCLE_DELTA_TEST"));});
check("baseline:289 assert.ok(githubPipeline.includes(\"buildObservabilityPackage\"));",()=>{assert.ok(githubPipeline.includes("buildObservabilityPackage"));});
check("baseline:290 assert.ok(githubPipeline.includes(\"const inbox=path.join(obs,\\\"inbox\\\")\"));",()=>{assert.ok(githubPipeline.includes("const inbox=path.join(obs,\"inbox\")"));});
check("baseline:291 assert.ok(githubPipeline.includes(\"semanticPlatformDelta\"));",()=>{assert.ok(githubPipeline.includes("semanticPlatformDelta"));});
check("baseline:292 assert.ok(githubPipeline.includes(\"observability-build-health/v1\"));",()=>{assert.ok(githubPipeline.includes("observability-build-health/v1"));});
check("baseline:293 assert.ok(githubPipeline.includes(\"derivePublishHistory\"));",()=>{assert.ok(githubPipeline.includes("derivePublishHistory"));});
check("baseline:294 assert.ok(githubPipeline.includes(\"updatePublishHistory\"));",()=>{assert.ok(githubPipeline.includes("updatePublishHistory"));});
check("baseline:295 assert.ok(githubPipelineTest.includes(\"OBSERVABILITY_GITHUB_PIPELINE_TEST\"));",()=>{assert.ok(githubPipelineTest.includes("OBSERVABILITY_GITHUB_PIPELINE_TEST"));});
check("baseline:296 assert.ok(platformLearning.includes(\"semanticPlatformDelta\"));",()=>{assert.ok(platformLearning.includes("semanticPlatformDelta"));});
check("baseline:297 assert.ok(platformLearningTest.includes(\"PLATFORM_LEARNING_TEST=PASS\"));",()=>{assert.ok(platformLearningTest.includes("PLATFORM_LEARNING_TEST=PASS"));});

for(const forbidden of [
  "tools/observation-reporter/server.mjs",
  "tools/observation-reporter/install-autostart.ps1",
  "tools/observation-reporter/watchdog.ps1",
  "tools/observation-reporter/run-supervised.ps1",
  "tools/observability-native-host/SignalInterpreterObservabilityHost.cs",
  "tools/observability-native-host/SignalInterpreterObservabilityHost.csproj",
  "tools/install-observability-host.ps1"
]){
  check("baseline:308 assert.equal(exists(forbidden),false,\"Windows/local observability artifact remains: \"+forbidden);",()=>{assert.equal(exists(forbidden),false,"Windows/local observability artifact remains: "+forbidden);});
}

for(const value of [content,popup,observationSync,relay]){
  check("baseline:312 assert.equal(value.includes(\"127.0.0.1:8788\"),false,\"Local observability endpoint remains.\");",()=>{assert.equal(value.includes("127.0.0.1:8788"),false,"Local observability endpoint remains.");});
  check("baseline:313 assert.equal(value.includes(\"sendNativeMessage\"),false,\"Native messaging observability path remains.\");",()=>{assert.equal(value.includes("sendNativeMessage"),false,"Native messaging observability path remains.");});
  check("baseline:314 assert.equal(value.includes(\"connectNative(\"),false,\"Native messaging observability path remains.\");",()=>{assert.equal(value.includes("connectNative("),false,"Native messaging observability path remains.");});
}
check("baseline:316 assert.equal(observationSync.includes(\"com.signalinterpreter.captionhost\"),false,\"Live Caption host leaked into observability sync.\");",()=>{assert.equal(observationSync.includes("com.signalinterpreter.captionhost"),false,"Live Caption host leaked into observability sync.");});
check("baseline:317 assert.equal(relay.includes(\"com.signalinterpreter.captionhost\"),false,\"Live Caption host leaked into observability relay.\");",()=>{assert.equal(relay.includes("com.signalinterpreter.captionhost"),false,"Live Caption host leaked into observability relay.");});


check("baseline:321 assert.equal(/getUserMedia|MediaRecorder|createMediaStreamSource/.test(offscreen),false);",()=>{assert.equal(/getUserMedia|MediaRecorder|createMediaStreamSource/.test(offscreen),false);});
check("baseline:322 assert.ok(offscreen.includes('captureScope:\"transcription-temporarily-disabled\"'));",()=>{assert.ok(offscreen.includes('captureScope:"transcription-temporarily-disabled"'));});

// Synthetic negative test: deny all privileged APIs; no actual capture, tab, network, or storage.
checks++;
try {
  let privileged=0,cleared=0;
  const forbid=()=>{privileged++;throw new Error("unexpected privileged operation");};
  const root={chrome:{tabs:{query:forbid,captureVisibleTab:forbid,sendMessage:forbid},storage:{local:{get:forbid,set:forbid}},alarms:{clear(){cleared++;},create:forbid}},fetch:forbid,console};
  root.self=root;vm.runInNewContext(platformScreenshot,root);
  const api=root.SignalPlatformScreenshot;
  api.configure({record:forbid,relay:{uploadScreenshot:forbid}});
  api.start();
  for(const result of [await api.captureActive("manual"),await api.request("alarm")]){
    assert.equal(result.skipped,"screenshots-disabled-pending-privacy-review");
    assert.equal(result.results.length,0);
  }
  assert.equal(cleared,1);assert.equal(privileged,0);
}catch(_){failures.push("baseline:238a synthetic screenshot denial before privileged calls");}
checks++;
try{await import("./observability-drive-context-test.mjs");}catch(e){failures.push("Drive history and context receipt functional regressions: "+String(e.message||e).slice(0,160));}
console.log("OBSERVABILITY_STATIC_COUNTS="+JSON.stringify({checks,passed:checks-failures.length,failed:failures.length}));
for(const label of failures)console.error("OBSERVABILITY_STATIC_FAIL "+label);
assert.equal(failures.length,0,"Independent observability contracts failed; no PASS emitted");
console.log("OBSERVABILITY_STATIC_AUDIT=PASS");
