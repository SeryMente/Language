// Structural duration only: original bytes must already be size/hash verified.
// Opus mono/stereo mapping 0. No decode-quality, speech, or capture-completeness claim.
// RFC 6716 packet framing, RFC 7845 Ogg granules, Matroska/WebM Opus delay/padding.
const RATE=48000,MAX=86400*RATE,MAX_BYTES=25*1024*1024;
const fail=()=>{throw new Error("Opus: contenedor, trama o duración estructural no acreditada.");};
function input(bytes){const b=Buffer.from(bytes);if(!b.length||b.length>MAX_BYTES)fail();return b;}
function finish(samples){if(!Number.isSafeInteger(samples)||samples<48||samples>MAX)fail();return Math.floor(samples/48);}
function head(p){
 if(p.length!==19||p.toString("ascii",0,8)!=="OpusHead"||p[8]!==1||![1,2].includes(p[9])||p[18]!==0)fail();
 return{channels:p[9],pre:p.readUInt16LE(10)};
}
export function opusPacketSamples(p){
 if(!p.length)fail();
 const config=p[0]>>3,code=p[0]&3;
 const per=config<12?[480,960,1920,2880][config&3]:config<16?[480,960][config&1]:[120,240,480,960][config&3];
 let off=1,end=p.length,count=code===0?1:2;
 function length(){if(off>=end)fail();const a=p[off++];if(a<252)return a;if(off>=end)fail();return a+4*p[off++];}
 const frame=n=>{if(!Number.isInteger(n)||n<0||n>1275)fail();};
 if(code===0)frame(end-off);
 else if(code===1)frame((end-off)/2);
 else if(code===2){const n=length();frame(n);frame(end-off-n);}
 else {
  if(off>=end)fail();const ctl=p[off++];count=ctl&63;
  if(!count||count>48||count*per>5760)fail();
  if(ctl&64){let pad=0,k;do{if(off>=end)fail();k=p[off++];pad+=k===255?254:k;if(pad>end-off)fail();}while(k===255);end-=pad;}
  if(ctl&128){let used=0;for(let i=1;i<count;i++){const n=length();frame(n);used+=n;}frame(end-off-used);}
  else frame((end-off)/count);
 }
 if(count*per>5760)fail();return count*per;
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let r=i<<24;for(let j=0;j<8;j++)r=(r<<1)^((r&0x80000000)?0x04c11db7:0);return r>>>0;});
function pageCRC(b,a,z){let r=0;for(let i=a;i<z;i++){const x=i>=a+22&&i<a+26?0:b[i];r=((r<<8)^crcTable[((r>>>24)^x)&255])>>>0;}return r;}
function tags(p){
 if(p.length<16||p.toString("ascii",0,8)!=="OpusTags")fail();let a=8;
 function uint(){if(a+4>p.length)fail();const v=p.readUInt32LE(a);a+=4;return v;}
 function skip(){const n=uint();if(n>p.length-a)fail();a+=n;}
 skip();const count=uint();if(count>Math.floor((p.length-a)/4))fail();for(let i=0;i<count;i++)skip();
 // Optional trailing tags padding is not interpreted as audio.
}
export function oggOpusDuration(bytes){
 const b=input(bytes);let pos=0,serial=null,seq=0,phase=0,pre=0,pending=[],pendingSize=0,total=0,previous=0,last=0,eos=false,audioPackets=0;
 while(pos<b.length){
  if(eos||pos+27>b.length||b.toString("ascii",pos,pos+4)!=="OggS"||b[pos+4]!==0)fail();
  const flags=b[pos+5],granule=b.readBigUInt64LE(pos+6),sn=b.readUInt32LE(pos+14),n=b[pos+26];
  if(flags&~7||!n||pos+27+n>b.length||b.readUInt32LE(pos+18)!==seq)fail();
  if(serial===null){serial=sn;if(flags!==2)fail();}else if(sn!==serial||(flags&2))fail();
  if(Boolean(flags&1)!==Boolean(pending.length))fail();
  const tab=pos+27;let at=tab+n,z=at;for(let i=0;i<n;i++)z+=b[tab+i];
  if(z>b.length||pageCRC(b,pos,z)!==b.readUInt32LE(pos+22))fail();
  let completed=0,pageAudio=0;const startPhase=phase;
  for(let i=0;i<n;i++){
   const len=b[tab+i];pending.push(b.subarray(at,at+len));pendingSize+=len;at+=len;
   if(pendingSize>65536)fail();
   if(len<255){const p=Buffer.concat(pending,pendingSize);pending=[];pendingSize=0;completed++;
    if(phase===0){pre=head(p).pre;phase=1;}
    else if(phase===1){tags(p);phase=2;}
    else {last=opusPacketSamples(p);total+=last;audioPackets++;pageAudio++;if(total>MAX+65536)fail();}
   }
  }
  if(seq===0&&(completed!==1||phase!==1||pending.length||granule!==0n))fail();
  if(startPhase<2&&pageAudio)fail(); // header-only pages supported
  if(pageAudio){
   if(granule>BigInt(total)||granule<BigInt(previous))fail();
   if(flags&4){if(granule<BigInt(total-last)||pending.length)fail();eos=true;}
   else if(granule!==BigInt(total))fail();
   previous=Number(granule);
  }else{
   if(flags&4)fail();
   if(phase<2||completed){if(granule!==0n)fail();}
   else if(granule!==0xffffffffffffffffn)fail();
  }
  seq++;pos=z;
 }
 if(!eos||phase!==2||pending.length||!audioPackets)fail();return finish(previous-pre);
}
// EBML bounded element reads. Unknown-size Segment/Cluster allowed; other unknown sizes rejected.
function vint(b,p,z,id=false){
 if(p>=z||!b[p])fail();let mark=128,n=1;while(!(b[p]&mark)){mark>>=1;n++;}
 if(n>(id?4:8)||p+n>z)fail();let v=BigInt(id?b[p]:b[p]& (mark-1));
 for(let i=1;i<n;i++)v=(v<<8n)|BigInt(b[p+i]);
 const unknown=!id&&v===(1n<<BigInt(7*n))-1n;if(!unknown&&v>BigInt(Number.MAX_SAFE_INTEGER))fail();
 return{n,v:unknown?null:Number(v)};
}
function elem(b,p,z){const i=vint(b,p,z,true),s=vint(b,p+i.n,z),a=p+i.n+s.n;if(s.v!==null&&s.v>z-a)fail();return{id:i.v,a,z:s.v===null?z:a+s.v,unknown:s.v===null};}
function elements(b,a,z){const out=[];while(a<z){const e=elem(b,a,z);if(e.unknown)fail();out.push(e);if(out.length>10000)fail();a=e.z;}return out;}
function one(xs,id,required=true){const r=xs.filter(x=>x.id===id);if(r.length>1||required&&!r.length)fail();return r[0];}
function uint(b,e){const n=e.z-e.a;if(n<1||n>8)fail();let v=0n;for(let i=e.a;i<e.z;i++)v=(v<<8n)|BigInt(b[i]);if(v>BigInt(Number.MAX_SAFE_INTEGER))fail();return Number(v);}
function sint(b,e){const n=e.z-e.a;if(n<1||n>8)fail();let v=0n;for(let i=e.a;i<e.z;i++)v=(v<<8n)|BigInt(b[i]);if(b[e.a]&128)v-=1n<<BigInt(n*8);if(v<BigInt(Number.MIN_SAFE_INTEGER)||v>BigInt(Number.MAX_SAFE_INTEGER))fail();return Number(v);}
function ascii(b,e){return b.toString("ascii",e.a,e.z);}
function sampleNs(ns){const v=ns*RATE/1e9,k=Math.round(v);if(!Number.isSafeInteger(k)||Math.abs(k-v)>.001)fail();return k;}
const top=new Set([0x114d9b74,0x1549a966,0x1654ae6b,0x1f43b675,0x1c53bb6b,0x1254c367,0x1043a770]);
const harmless=new Set([0xec,0xbf]);
export function webmOpusDuration(bytes){
 const b=input(bytes),hdr=elem(b,0,b.length);if(hdr.id!==0x1a45dfa3||hdr.unknown||ascii(b,one(elements(b,hdr.a,hdr.z),0x4282))!=="webm")fail();
 const seg=elem(b,hdr.z,b.length);if(seg.id!==0x18538067||seg.z!==b.length)fail();
 let p=seg.a,scale=null,track=null,total=0,last=0,pad=0,first=null,previous=-Infinity,clusters=0;
 function block(e,clock,discard=0){
  if(!track||scale===null||clock===null||pad)fail();
  const tr=vint(b,e.a,e.z);if(tr.v!==track.number||e.a+tr.n+3>=e.z)fail();
  const a=e.a+tr.n,relative=b.readInt16BE(a),flags=b[a+2];
  if(flags&0x06)fail(); // no lacing in this bounded subset
  const stamp=(clock+relative)*scale;if(!Number.isSafeInteger(stamp)||stamp<previous)fail();
  if(first===null){first=stamp;if(Math.abs(first)>Math.max(3000000,scale*2))fail();}
  if(Math.abs(stamp-first-total*1e9/RATE)>Math.max(3000000,scale*2))fail();
  previous=stamp;last=opusPacketSamples(b.subarray(a+3,e.z));total+=last;
  if(total>MAX+65536||discard<0||discard>=last)fail();pad=discard;
 }
 function cluster(e){
  let a=e.a,clock=null,blocks=0;
  while(a<e.z){
   const c=elem(b,a,e.z);if(e.unknown&&top.has(c.id))break;
   if(c.unknown)fail();
   if(c.id===0xe7){if(clock!==null||blocks)fail();clock=uint(b,c);}
   else if(c.id===0xa3){block(c,clock);blocks++;}
   else if(c.id===0xa0){
    const xs=elements(b,c.a,c.z),blk=one(xs,0xa1),dp=one(xs,0x75a2,false);
    if(xs.some(x=>![0xa1,0x75a2,0x9b,0xec,0xbf].includes(x.id)))fail();
    block(blk,clock,dp?sampleNs(sint(b,dp)):0);blocks++;
   }else if(!harmless.has(c.id)&&![0xa7,0xab].includes(c.id))fail();
   a=c.z;
  }
  if(clock===null||!blocks)fail();return a;
 }
 while(p<seg.z){
  const e=elem(b,p,seg.z);if(e.unknown&&e.id!==0x1f43b675)fail();
  if(e.id===0x1549a966){if(scale!==null||clusters)fail();const t=one(elements(b,e.a,e.z),0x2ad7b1,false);scale=t?uint(b,t):1000000;if(scale<1||scale>1000000)fail();}
  else if(e.id===0x1654ae6b){
   if(track||clusters)fail();const rows=elements(b,e.a,e.z);if(rows.some(x=>x.id!==0xae&&!harmless.has(x.id)))fail();
   const xs=elements(b,one(rows,0xae).a,one(rows,0xae).z);
   if(uint(b,one(xs,0x83))!==2||ascii(b,one(xs,0x86))!=="A_OPUS"||xs.some(x=>[0x6d80,0x23314f,0x537f,0x55ee,0xe0].includes(x.id)))fail();
   const cp=one(xs,0x63a2),h=head(b.subarray(cp.a,cp.z)),number=uint(b,one(xs,0xd7)),delay=one(xs,0x56aa,false);
   if(number<1||number>126||sampleNs(delay?uint(b,delay):0)!==h.pre)fail();
   const a=one(xs,0xe1),channels=one(elements(b,a.a,a.z),0x9f,false);
   if((channels?uint(b,channels):1)!==h.channels)fail();track={number,pre:h.pre};
  }else if(e.id===0x1f43b675){clusters++;p=cluster(e);continue;}
  else if(!top.has(e.id)&&!harmless.has(e.id))fail();
  p=e.z;
 }
 if(!track||scale===null||!clusters||!total)fail();
 return finish(total-track.pre-pad);
}
