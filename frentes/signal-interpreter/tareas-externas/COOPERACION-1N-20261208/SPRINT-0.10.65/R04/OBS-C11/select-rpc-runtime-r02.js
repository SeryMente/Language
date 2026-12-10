function selectRpcRuntime(){
  const d=Object.getOwnPropertyDescriptor(global,"SignalObsRpcRuntime"),r=d?.value;
  if(!d||d.writable!==false||d.configurable!==false||!r||!Object.isFrozen(r)||r.buildId!=="275931e31470fefb84743b57af2fc8d89a9f8e2f1ff08641947d9b8278ddf939"||typeof r.createIndexedRpcCustodian!=="function"||typeof r.projectRpcCut!=="function")return null;
  return r;
}
