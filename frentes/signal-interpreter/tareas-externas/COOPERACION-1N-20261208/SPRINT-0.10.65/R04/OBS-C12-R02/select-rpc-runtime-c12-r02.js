function selectRpcRuntime(){
  const d=Object.getOwnPropertyDescriptor(global,"SignalObsRpcRuntime"),r=d?.value;
  if(!d||d.writable!==false||d.configurable!==false||!r||!Object.isFrozen(r)||r.buildId!=="567a2dcf8c82f2def3aafbe9a77d7b21cf6fd4abe55c7c0f2f1763826f86858e"||typeof r.createIndexedRpcCustodian!=="function"||typeof r.projectRpcCut!=="function")return null;
  return r;
}
