// Async transactional fixture, not a browser IndexedDB implementation.
export function fixtureMetadata(){
 const rows=new Map(),stats={transactions:0,gets:0,counts:0,commits:0,aborts:0,maxReads:0};
 let failCommit=false,revision=0;
 const clone=x=>structuredClone(x);
 const keyRange={bound:(lower,upper)=>({lower,upper})};
 const db={transaction(name,mode){
  if(name!=="metadata"||!["readonly","readwrite"].includes(mode))throw Error("unexpected store");
  stats.transactions++;const staged=new Map([...rows].map(([k,v])=>[k,clone(v)])),base=revision;
  let closed=false,gets=0;
  const tx={error:null,abort(){
   if(closed)return;closed=true;stats.aborts++;tx.error=Error("abort");queueMicrotask(()=>tx.onabort?.());
  },objectStore(n){if(n!=="metadata")throw Error("wrong store");
   function req(fn){if(closed)throw Error("inactive");const r={result:undefined,error:null};
    queueMicrotask(()=>{if(closed){r.error=Error("inactive");r.onerror?.();return}try{r.result=clone(fn());r.onsuccess?.()}catch(e){r.error=e;r.onerror?.();tx.abort()}});return r}
   function write(v,add){if(mode!=="readwrite")throw Error("readonly");if(add&&staged.has(v.key))throw Error("constraint");staged.set(v.key,clone(v));return v.key}
   return {get:k=>req(()=>{stats.gets++;gets++;return staged.get(k)}),
    count:r=>req(()=>{stats.counts++;return [...staged.keys()].filter(k=>k>=r.lower&&k<=r.upper).length}),
    put:v=>req(()=>write(v,false)),add:v=>req(()=>write(v,true))};
  }};
  setImmediate(()=>{if(closed)return;closed=true;stats.maxReads=Math.max(stats.maxReads,gets);
   if(mode==="readwrite"&&(failCommit||revision!==base)){failCommit=false;stats.aborts++;tx.error=Error("fixture-commit-abort");tx.onabort?.();return}
   if(mode==="readwrite"){rows.clear();for(const [k,v] of staged)rows.set(k,clone(v));revision++;stats.commits++}
   tx.oncomplete?.();
  });
  return tx;
 }};
 return {rows,stats,keyRange,open:async()=>db,abortNextCommit:()=>{failCommit=true},overwrite:(k,v)=>{rows.set(k,clone(v));revision++},remove:k=>{rows.delete(k);revision++},clear:()=>{rows.clear();revision++}};
}
