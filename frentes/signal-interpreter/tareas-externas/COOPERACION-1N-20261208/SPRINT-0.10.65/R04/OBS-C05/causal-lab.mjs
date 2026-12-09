// R04 diagnostic lab: synthetic witness and paired inference only.
// No audio device, browser hooks, external IO, or natural-call claims.
const valid=(v,min=0,max=1e12)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
export function detectSyntheticGaps(expected,delivered,{frameMs=10,minGapMs=20}={}){
  if(!Array.isArray(expected)||!Array.isArray(delivered)||!valid(frameMs,1,1000)||!valid(minGapMs,frameMs,60000)||!expected.length||expected.length>100000||expected.length!==new Set(expected).size||expected.some((x,i)=>!Number.isSafeInteger(x)||i>0&&x!==expected[i-1]+1))return {status:"INVALID_EXPECTED"};
  if(delivered.length!==new Set(delivered).size||delivered.some((x,i)=>!Number.isSafeInteger(x)||i>0&&x<=delivered[i-1]||x<expected[0]||x>expected[expected.length-1]))return {status:"INVALID_DELIVERY"};
  const have=new Set(delivered);let run=0,count=0,totalMs=0,shortMissingMs=0;
  const flush=()=>{if(run*frameMs>=minGapMs){count++;totalMs+=run*frameMs;}else shortMissingMs+=run*frameMs;run=0;};
  for(const i of expected){if(!have.has(i))run++;else flush();}flush();
  return {status:"FIXTURE_SIGNAL_ONLY",count,totalMs,shortMissingMs,exposureMs:expected.length*frameMs};
}
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
// Two-sided Student-t critical values at 95%, df 5..30.
// Beyond 30 conservatively reuse t30; this does not fix non-independent samples.
const t95=[2.571,2.447,2.365,2.306,2.262,2.228,2.201,2.179,2.160,2.145,2.131,2.120,2.110,2.101,2.093,2.086,2.080,2.074,2.069,2.064,2.060,2.056,2.052,2.048,2.045,2.042];
export function pairedContrast(pairs,{margin,minimumPairs=6,independentBlocks=false,detectorCalibrated=false,scope="FIXTURE",preRegistered=false}={}){
  const unavailable=reason=>({status:"INDETERMINATE",reason,n:Array.isArray(pairs)?pairs.length:0});
  if(scope!=="FIXTURE"||!preRegistered||!independentBlocks||!detectorCalibrated||!valid(margin,Number.EPSILON)||!Number.isInteger(minimumPairs)||minimumPairs<6||!Array.isArray(pairs)||pairs.length<minimumPairs||pairs.length>1000)return unavailable("INSUFFICIENT_PREREGISTERED_DESIGN");
  const ids=new Set();
  for(const p of pairs){if(!p||typeof p.id!=="string"||!p.id||ids.has(p.id)||!valid(p.a)||!valid(p.b)||p.valid!==true||p.matched!==true)return unavailable("INVALID_OR_DUPLICATE_BLOCK");ids.add(p.id);}
  const n=pairs.length,d=pairs.map(p=>p.b-p.a),estimate=mean(d);
  if(pairs.every(p=>p.a===0&&p.b===0))return unavailable("ZERO_EVENTS_NOT_PROOF_OF_EQUIVALENCE");
  const variance=d.reduce((v,x)=>v+(x-estimate)**2,0)/(n-1);
  // Degenerate measured variance is not a calibrated confidence interval.
  if(variance===0)return unavailable("DEGENERATE_VARIANCE");
  const h=t95[Math.min(n-1,30)-5]*Math.sqrt(variance/n),low=estimate-h,high=estimate+h;
  const status=low>margin?"MATERIAL_INCREASE":high< -margin?"MATERIAL_DECREASE":low> -margin&&high<margin?"EQUIVALENT_WITHIN_MARGIN":"INDETERMINATE";
  return {status,n,estimate,low,high,margin,method:"paired-t-95%; independent blocks assumed",scope};
}
export function factorialContrasts(blocks,options){
  if(!Array.isArray(blocks))return {status:"INDETERMINATE",reason:"INVALID_BLOCKS"};
  const pair=(a,b)=>blocks.map(x=>({id:x.id,a:x[a],b:x[b],matched:x.matched,valid:x.valid}));
  const interactions=blocks.map(x=>({id:x.id,a:x.e64h0-x.e0h0,b:x.e64h1-x.e0h1,matched:x.matched,valid:x.valid}));
  // Interaction is signed, use a shifted pair preserving difference and non-negative rates.
  const safeInteraction=interactions.map(x=>({...x,a:x.a-Math.min(0,x.a,x.b),b:x.b-Math.min(0,x.a,x.b)}));
  const invalid=blocks.some(b=>!b||!["e0h0","e0h1","e64h0","e64h1","e65h0","e65h1"].every(k=>valid(b[k])));
  if(invalid)return {status:"INDETERMINATE",reason:"MISSING_OR_INVALID_CELL"};
  return {status:"CONTRASTS_ONLY_NO_CAUSAL_DICTAMEN",extensionLow:pairedContrast(pair("e0h0","e64h0"),options),extensionHigh:pairedContrast(pair("e0h1","e64h1"),options),hostWithoutSI:pairedContrast(pair("e0h0","e0h1"),options),interaction:pairedContrast(safeInteraction,options),candidateLow:pairedContrast(pair("e64h0","e65h0"),options),candidateHigh:pairedContrast(pair("e64h1","e65h1"),options)};
}
