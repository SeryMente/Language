// OBS-SAT C11B: bounded native-only diagnostic, never product acquisition.
using System;
using System.Diagnostics;
using System.IO;
using System.Globalization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
namespace ObsSat.Preparation {
 internal static class RawTimebaseLab {
  const string Scope="OBS-SAT-C11B-RAW-TIMEBASE-ISOLATED";
  const int Queries=2, Samples=20;
  [DllImport("pdh.dll",ExactSpelling=true,EntryPoint="PdhGetRawCounterValue")]
  static extern uint Raw(IntPtr counter,out uint type,out Native.RawValue value);
  [DllImport("pdh.dll",ExactSpelling=true)]
  static extern uint PdhGetCounterTimeBase(IntPtr counter,out long timeBase);
  static string E(string k){return Environment.GetEnvironmentVariable(k)??"";}
  static string D(long n){return n.ToString(CultureInfo.InvariantCulture);}
  static bool Guard(Func<string,string> get,bool win,bool x64){
   string sha=get("GITHUB_SHA")??"";
   return win&&x64&&get("GITHUB_ACTIONS")=="true"&&get("RUNNER_ENVIRONMENT")=="github-hosted"&&get("RUNNER_OS")=="Windows"&&get("OBS_SAT_LAB_SCOPE")==Scope&&Regex.IsMatch(sha,"^[0-9a-f]{40}$")&&sha==get("OBS_SAT_EXPECTED_SHA")&&String.IsNullOrEmpty(get("GH_TOKEN"))&&Regex.IsMatch(get("GITHUB_RUN_ID")??"","^[0-9]+$");
  }
  static object A(Anchor a){return new {before=D(a.Before),after=D(a.After),frequency=D(a.Frequency),fileTime=D(a.FileTime),widthMs=a.WidthMs};}
  static readonly JavaScriptSerializer Serializer=new JavaScriptSerializer();
  static void Emit(object obj){Console.WriteLine(Serializer.Serialize(obj));Console.Out.Flush();}
  static bool RateType(uint t){return t==0x10410400u||t==0x10410500u;}
  static bool ExactQpc(long tick,long freq,Anchor a,Anchor b){
   return a.Valid&&b.Valid&&a.Frequency==b.Frequency&&freq==a.Frequency&&b.Before>=a.After&&tick>=a.Before&&tick<=b.After;
  }
  static string Lab(){
   string root=Path.GetFullPath(E("RUNNER_TEMP")).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
   string p=Path.GetFullPath(E("OBS_SAT_LAB_DIR"));
   if(!p.StartsWith(root,StringComparison.OrdinalIgnoreCase)||!Directory.Exists(p)||(File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException("lab path");
   return p;
  }
  static int Probe(){
   string volume=Path.GetPathRoot(Lab()).Substring(0,2).ToUpperInvariant();
   string disk=@"\LogicalDisk("+volume+@")\";
   string cpu=@"\Processor Information(_Total)\% Processor Time";
   string[] keys={"disk.writeOpsPerSec","disk.readOpsPerSec","mem.availableMB","cpu.totalPct"};
   string[] paths={disk+"Disk Writes/sec",disk+"Disk Reads/sec",@"\Memory\Available MBytes",cpu};
   for(int q=1;q<=Queries;q++){
    string mode=q==1?"mixed-cpu-first":"disk-only";
    int[] order=q==1?new[]{3,2,0,1}:new[]{0,1};
    IntPtr query;uint open=Native.PdhOpenQueryW(null,UIntPtr.Zero,out query);
    if(open!=0||query==IntPtr.Zero)throw new InvalidOperationException("PDH open");
    string session=Guid.NewGuid().ToString("N");var hs=new Dictionary<int,IntPtr>();
    try{
     foreach(int k in order){IntPtr h;uint rc=Native.PdhAddEnglishCounterW(query,paths[k],UIntPtr.Zero,out h);if(rc!=0||h==IntPtr.Zero)throw new InvalidOperationException("add "+keys[k]);hs.Add(k,h);}
     Anchor previous=null;
     for(int i=0;i<Samples;i++){
      if(previous!=null){
       int target=1050+(i%9)*7;
       while((Stopwatch.GetTimestamp()-previous.After)*1000.0/Stopwatch.Frequency<target)Thread.Sleep(5);
      }
      // Fixed bounded phase observation only. Never alter timer resolution or system clock.
      Anchor phaseStart=Anchor.Read();int polls=0;
      if(i%2==0){
       while(polls<24){
        Anchor a0=Anchor.Read();long wall;Native.GetSystemTimeAsFileTime(out wall);polls++;
        if(a0.FileTime-wall>=120000||Anchor.ElapsedMs(phaseStart,a0)>=24)break;
        Thread.Sleep(1);
       }
      }
      Anchor a=Anchor.Read();long coarseBefore,coarseAfter,provider;
      Native.GetSystemTimeAsFileTime(out coarseBefore);
      uint collect=Native.PdhCollectQueryDataWithTime(query,out provider);
      Native.GetSystemTimeAsFileTime(out coarseAfter);Anchor b=Anchor.Read();
      var counter=new Dictionary<string,object>();
      foreach(int k in order){
       Native.RawValue raw;uint typ;uint rc=Raw(hs[k],out typ,out raw);long frequency;uint fc=PdhGetCounterTimeBase(hs[k],out frequency);
       Native.FormatValue fmt;uint fr=Native.PdhGetFormattedCounterValue(hs[k],0x00000200u|0x00008000u,IntPtr.Zero,out fmt);
       bool fmtValid=fr==0&&(fmt.Status==0||fmt.Status==1)&&!Double.IsNaN(fmt.Number)&&!Double.IsInfinity(fmt.Number);
       counter.Add(keys[k],new {rawCode=rc,rawStatus=raw.Status,type=typ,rawTime=rc==0?D(raw.FileTime):null,first=rc==0?D(raw.First):null,second=rc==0?D(raw.Second):null,timeBaseCode=fc,timeBase=fc==0?D(frequency):null,formatCode=fr,formatStatus=fmt.Status,formatted=fmtValid?(double?)fmt.Number:null,rateType=RateType(typ),exactQpc=rc==0&&fc==0&&RateType(typ)&&ExactQpc(raw.Second,frequency,a,b)});
      }
      Emit(new {schema="obs-sat-c11b-raw-timebase/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),query=q,mode=mode,session=session,sequence=i+1,volume=volume,phasePolls=polls,before=A(a),after=A(b),previousAfter=previous==null?null:A(previous),coarseBefore=D(coarseBefore),coarseAfter=D(coarseAfter),collectCode=collect,provider=collect==0?D(provider):null,counters=counter});
      previous=b;
     }
    }finally{Native.PdhCloseQuery(query);}
   }
   return 0;
  }
  static int Main(string[] args){
   if(args.Length==1&&args[0]=="--self-test"){
    int p=0;var a=new Anchor(100,101,133000000000000000L,1000);var b=new Anchor(102,103,133000000000020000L,1000);
    if(!Guard(k=>null,true,true))p++;
    if(!Guard(k=>"x",false,true))p++;
    if(RateType(0x10410400u)&&RateType(0x10410500u)&&!RateType(0x00010000u))p++;
    if(ExactQpc(102,1000,a,b)&&!ExactQpc(99,1000,a,b)&&!ExactQpc(104,1000,a,b)&&!ExactQpc(102,1001,a,b))p++;
    if(Marshal.SizeOf(typeof(Native.RawValue))==40&&Marshal.OffsetOf(typeof(Native.RawValue),"Second").ToInt32()==24)p++;
    if(Queries==2&&Samples==20)p++;
    Console.WriteLine("RESULT "+p+"/6 FAIL="+(6-p)+" NATIVE_CALLS=0");return p==6?0:1;
   }
   if(args.Length!=1||args[0]!="--probe"||!Guard(Environment.GetEnvironmentVariable,Environment.OSVersion.Platform==PlatformID.Win32NT,Environment.Is64BitProcess)){Console.Error.WriteLine("BLOCKED_UNADMITTED_LAB");return 64;}
   try{return Probe();}catch(Exception e){Console.Error.WriteLine("PROBE_FAIL "+e.GetType().Name+" "+e.Message);return 2;}
  }
 }
}