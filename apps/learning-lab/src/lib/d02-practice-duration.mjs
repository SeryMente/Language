// Conservative duration proof from complete, hash-verified PCM/IEEE-float RIFF/WAVE.
// Unsupported or ambiguous containers remain playable but ineligible for D02.
export function pcmWaveDuration(bytes){
 const b=Buffer.from(bytes),bad=()=>{throw new Error("WAV incompleto o formato PCM no acreditado.");};
 if(b.length<44||b.toString("ascii",0,4)!=="RIFF"||b.toString("ascii",8,12)!=="WAVE"||b.readUInt32LE(4)+8!==b.length)bad();
 let fmt=null,data=null,p=12;
 while(p<b.length){
  if(p+8>b.length)bad();const tag=b.toString("ascii",p,p+4),n=b.readUInt32LE(p+4),start=p+8,end=start+n,next=end+(n%2);
  if(end>b.length||next>b.length)bad();
  if(tag==="fmt "){if(fmt||n<16)bad();fmt={format:b.readUInt16LE(start),channels:b.readUInt16LE(start+2),rate:b.readUInt32LE(start+4),byteRate:b.readUInt32LE(start+8),align:b.readUInt16LE(start+12),bits:b.readUInt16LE(start+14)};}
  if(tag==="data"){if(data!==null||n===0)bad();data=n;}
  p=next;
 }
 if(!fmt||!data||![1,3].includes(fmt.format)||fmt.channels<1||fmt.channels>8||fmt.rate<8000||fmt.rate>192000||!(fmt.format===1?[8,16,24,32]:[32,64]).includes(fmt.bits)||fmt.align!==fmt.channels*fmt.bits/8||fmt.byteRate!==fmt.rate*fmt.align||data%fmt.align!==0)bad();
 const ms=Math.floor(data/fmt.byteRate*1000);
 if(!Number.isSafeInteger(ms)||ms<1||ms>86400000)bad();
 return ms;
}
