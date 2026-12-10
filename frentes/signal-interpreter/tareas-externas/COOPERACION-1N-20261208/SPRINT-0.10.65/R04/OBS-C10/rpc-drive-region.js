// OBS C09: private single-writer RPC custody on the existing Drive relay.
// No listener, new permission, endpoint, auth prompt or automatic trigger.
const RPC_ARCHIVE_KIND="rpc-journal-v1",RPC_ARCHIVE_BIND="siDriveRpcArchiveBindingV1",RPC_ARCHIVE_RECORD="siDriveRpcArchiveRecordV1";
let rpcCustodyInstance=null;
async function archiveRpcCut(cut,expected){
  const runtime=global.SignalObsRpcRuntime;
  const x=runtime?.projectRpcCut(cut);
  if(!x?.closed||JSON.stringify(x)!==JSON.stringify(cut))fail("rpc-archive-invalid-cut");
  const body=JSON.stringify(x),logicalId="rpc-"+await hash(x.source+":"+x.processEpoch+":"+x.segment),digest=await hash(body);
  if(expected?.logicalId!==logicalId||expected?.sha256!==digest||new TextEncoder().encode(body).length>MAX_HISTORY_BYTES)fail("rpc-archive-frozen-integrity");
  const b=await get(BIND);
  if(!b?.enabled||!b.subject)fail("rpc-archive-binding-required");
  await historyGuard({subject:b.subject});
  let pinned=await get(RPC_ARCHIVE_BIND);
  if(pinned&&pinned.subject!==b.subject)fail("rpc-archive-subject-mismatch");
  if(!pinned){
    pinned={schema:1,subject:b.subject};
    await set(RPC_ARCHIVE_BIND,pinned);
    if(!same(await get(RPC_ARCHIVE_BIND),pinned))fail("rpc-archive-binding-readback");
  }
  if(pinned.schema!==1)fail("rpc-archive-binding-invalid");
  await historyGuard({subject:b.subject});
  const s={...await session(),legacyCustodyGuard:true};
  if(s.subject!==pinned.subject)fail("rpc-archive-subject-mismatch");
  await historyGuard(s);
  const parent=await existingEventsFolder(s);
  if(!parent)fail("rpc-archive-existing-folder-required");
  const find=()=>historyList(s,parent,RPC_ARCHIVE_KIND,2,null,logicalId);
  let found=await find();
  if(found.nextPageToken||found.files.length>1)fail("rpc-archive-duplicate");
  let id;
  const rec=await get(RPC_ARCHIVE_RECORD);
  if(rec&&(rec.subject!==s.subject||rec.logicalId===logicalId&&(rec.sha256!==digest||rec.parent!==parent)||rec.logicalId!==logicalId&&!rec.verified))fail("rpc-archive-pending-conflict");
  if(found.files.length===1){
    id=found.files[0].id;
    if(found.files[0].sha256Checksum.toLowerCase()!==digest||rec?.logicalId===logicalId&&rec.id!==id)fail("rpc-archive-remote-conflict");
  }else{
    const r=await writeRecord(s,{key:RPC_ARCHIVE_RECORD,logicalId,name:logicalId+".json",parent,kind:RPC_ARCHIVE_KIND,serialized:body});
    if(r.verified!==true||r.sha256!==digest)fail("rpc-archive-write-unverified");
    id=r.fileId;
  }
  // Metadata checksums alone are insufficient: historyById reads alt=media,
  // checks byte size and SHA-256, and verifies private ownership/parent/kind.
  const remote=await historyById(s,id,parent,RPC_ARCHIVE_KIND,digest);
  if(remote.file.appProperties.logicalId!==logicalId||JSON.stringify(remote.body)!==body)fail("rpc-archive-remote-readback");
  found=await find();
  if(found.nextPageToken||found.files.length!==1||found.files[0].id!==id)fail("rpc-archive-duplicate");
  await historyGuard(s);
  const verified={subject:s.subject,logicalId,sha256:digest,parent,id,verified:true,verifiedAt:ISO()};
  await set(RPC_ARCHIVE_RECORD,verified);
  if(!same(await get(RPC_ARCHIVE_RECORD),verified))fail("rpc-archive-receipt-readback");
  return {verified:true,fileId:id,sha256:digest,logicalId};
}
function createRpcCustody({admit,releaseProof,freshInstallId}={}){
  if(rpcCustodyInstance)fail("rpc-custody-single-writer");
  if(typeof admit!=="function"||typeof releaseProof!=="function"||!global.SignalObsRpcRuntime?.createIndexedRpcCustodian||typeof global.KhoraTelemetryDB?.open!=="function")fail("rpc-custody-integration-required");
  rpcCustodyInstance=global.SignalObsRpcRuntime.createIndexedRpcCustodian({open:()=>global.KhoraTelemetryDB.open(),storage:chrome.storage.local,keyRange:global.IDBKeyRange,freshInstallId,admit,releaseProof,archive:archiveRpcCut});
  return rpcCustodyInstance;
}
