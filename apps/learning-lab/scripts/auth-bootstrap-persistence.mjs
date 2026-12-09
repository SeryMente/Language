import {constants} from "node:fs";
import {lstat,open,realpath} from "node:fs/promises";
import {basename,dirname,isAbsolute,join,relative} from "node:path";
import {fileURLToPath} from "node:url";

const repositoryRoot=fileURLToPath(new URL("../../../",import.meta.url));
const denied=()=>{throw Error("Private enrollment configuration unavailable");};
const within=(root,path)=>{
 const rel=relative(root,path);
 return rel===""||(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+(process.platform==="win32"?"\\":"/")));
};
const safeStat=s=>s.isFile()&&s.nlink===1n&&(process.platform==="win32"||(s.mode&0o077n)===0n);
async function readExact(path,text){
 // Never accept an output symlink, hard link, or another enrollment's file.
 const before=await lstat(path,{bigint:true});
 if(!safeStat(before))denied();
 const fh=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
 try{
  const opened=await fh.stat({bigint:true});
  // Windows lstat may report dev=0 while fstat reports the volume serial.
  const sameVolume=opened.dev===before.dev||(process.platform==="win32"&&before.dev===0n);
  if(!safeStat(opened)||!sameVolume||before.ino===0n||opened.ino!==before.ino)denied();
  if(await fh.readFile("utf8")!==text)denied();
 }finally{await fh.close();}
}
export async function prepareAndSeedAuthConfig(output,config,seed,{repoRoot=repositoryRoot}={}){
 if(typeof output!=="string"||!isAbsolute(output)||typeof seed!=="function")denied();
 const root=await realpath(repoRoot),parent=await realpath(dirname(output)),path=join(parent,basename(output));
 if(within(root,path))denied();
 if(process.platform!=="win32"&&((await lstat(parent,{bigint:true})).mode&0o077n)!==0n)denied();
 const text=JSON.stringify(config);
 let fh;
 try{fh=await open(path,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY,0o600);}
 catch(e){if(e?.code!=="EEXIST")throw e;}
 if(fh){
  try{await fh.writeFile(text,"utf8");await fh.sync();}
  finally{await fh.close();}
 }
 await readExact(path,text);
 // Persist the directory entry before the database transaction on POSIX.
 // On Windows the operator must use a protected local directory with durable ACLs.
 if(process.platform!=="win32"){
  const dir=await open(parent,constants.O_RDONLY);
  try{await dir.sync();}finally{await dir.close();}
 }
 // The callback is the existing atomic, idempotent seed; a failed or
 // ambiguous commit leaves the exact private config available for reconciliation.
 // A prepared file alone NEVER constitutes successful enrollment.
 await seed();
 await readExact(path,text);
}
