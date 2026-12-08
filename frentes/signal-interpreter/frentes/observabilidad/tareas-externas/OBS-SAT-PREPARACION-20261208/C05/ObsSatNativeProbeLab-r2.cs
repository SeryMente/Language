// OBS-SAT C05: bounded native smoke probe for an independently admitted Windows lab.
// The ordinary self-test never instantiates PdhAdapter. No production or load mode.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace ObsSat.Preparation {
  internal static class NativeProbeLab {
    private const string Scope="OBS-SAT-NATIVE-SMOKE-ISOLATED";
    private const int N=11, WaitMs=1050;
    private static int pass,fail;
    private static string Env(Func<string,string> get,string key){return get(key)??"";}
    private static bool LabGuard(Func<string,string> get,bool windows,bool x64){
      string sha=Env(get,"GITHUB_SHA");
      return windows&&x64&&Env(get,"GITHUB_ACTIONS")=="true"&&Env(get,"RUNNER_ENVIRONMENT")=="github-hosted"&&Env(get,"RUNNER_OS")=="Windows"&&
        Env(get,"OBS_SAT_LAB_SCOPE")==Scope&&Regex.IsMatch(sha,"^[0-9a-fA-F]{40}$")&&String.Equals(sha,Env(get,"OBS_SAT_EXPECTED_SHA"),StringComparison.OrdinalIgnoreCase);
    }
    private static bool Number(Metric m,double lo,double hi){return m!=null&&m.Quality=="VALID"&&m.Value.HasValue&&!Double.IsNaN(m.Value.Value)&&!Double.IsInfinity(m.Value.Value)&&m.Value.Value>=lo&&m.Value.Value<=hi;}
    private static Metric Get(Dictionary<string,Metric> m,string key){Metric x;return m!=null&&m.TryGetValue(key,out x)?x:null;}
    private static bool Disk(Metric rate,Metric latency){
      if(!Number(rate,0,1e9))return false;
      return rate.Value.Value==0?latency!=null&&latency.Quality=="NO_IO"&&!latency.Value.HasValue:Number(latency,0,1e9);
    }
    private static bool ValidAnchor(Anchor a){return a!=null&&a.Valid&&a.WidthMs<=IntervalTracker.MaxAnchorWidthMs;}
    private static string Assess(Snapshot s,int expectedCores){
      if(s==null||String.IsNullOrEmpty(s.Session)||s.Sequence<1||s.CollectStatus!=0||s.Interval==null||!ValidAnchor(s.CurrentBefore)||!ValidAnchor(s.CurrentAfter)||!s.ProviderFileTime.HasValue)return "INVALID_ACQUISITION";
      if(s.Interval.State=="WARMUP")return "WARMUP";
      if(s.Interval.State!="VALID_INTERVAL")return s.Interval.State;
      if(!s.Interval.DurationMs.HasValue||Double.IsNaN(s.Interval.DurationMs.Value)||Double.IsInfinity(s.Interval.DurationMs.Value)||s.Interval.DurationMs<1000||s.Interval.DurationMs>1500||
        !s.Interval.UncertaintyMs.HasValue||Double.IsNaN(s.Interval.UncertaintyMs.Value)||Double.IsInfinity(s.Interval.UncertaintyMs.Value)||s.Interval.UncertaintyMs<0||
        !ValidAnchor(s.PreviousBefore)||!ValidAnchor(s.PreviousAfter))return "INVALID_INTERVAL";
      var m=s.Metrics;if(m==null||expectedCores<1||expectedCores>256)return "INVALID_TOPOLOGY";
      var logical=m.Where(k=>k.Key.StartsWith("cpu.logical.",StringComparison.Ordinal)).ToArray();
      if(logical.Length!=expectedCores||logical.Any(x=>!Number(x.Value,0,100)))return "CORE_METRICS_UNAVAILABLE";
      if(!Number(Get(m,"cpu.totalPct"),0,100)||!Number(Get(m,"mem.availableMB"),0,1e9)||!Number(Get(m,"mem.commitPct"),0,100)||!Number(Get(m,"mem.pagesInputPerSec"),0,1e9))return "REQUIRED_METRIC_UNAVAILABLE";
      if(!Disk(Get(m,"disk.readOpsPerSec"),Get(m,"disk.readMs"))||!Disk(Get(m,"disk.writeOpsPerSec"),Get(m,"disk.writeMs")))return "DISK_METRIC_UNAVAILABLE";
      return "VALID";
    }
    private static string D(long n){return n.ToString(CultureInfo.InvariantCulture);} private static object A(Anchor a){return a==null?null:new {qpcBefore=D(a.Before),qpcAfter=D(a.After),fileTime100ns=D(a.FileTime),frequency=D(a.Frequency),widthMs=a.Valid?(double?)a.WidthMs:null};}
    private static object Record(Snapshot s,int cores,double callMs,long privateBytes){
      return new {sourceSession=s.Session,sequence=s.Sequence,quality=Assess(s,cores),state=s.Interval.State,segment=s.Interval.Segment,durationMs=s.Interval.DurationMs,uncertaintyMs=s.Interval.UncertaintyMs,
        providerFileTime100ns=s.ProviderFileTime.HasValue?D(s.ProviderFileTime.Value):null,collectStatus=s.CollectStatus,callMs=callMs,privateBytes=privateBytes,
        anchors=new {previousBefore=A(s.PreviousBefore),previousAfter=A(s.PreviousAfter),currentBefore=A(s.CurrentBefore),currentAfter=A(s.CurrentAfter)},
        metrics=s.Metrics.ToDictionary(x=>x.Key,x=>new {quality=x.Value.Quality,value=x.Value.Value,nativeCode=x.Value.NativeCode})};
    }
    private static int RunProbe(){
      // The workflow/commit and disposable runner still require external admission.
      // Environment flags are only a guard against accidental execution, not authorization.
      ushort groups=Native.GetActiveProcessorGroupCount();if(groups==0||groups>64)throw new InvalidOperationException("invalid topology");
      int cores=0;for(ushort g=0;g<groups;g++)cores=checked(cores+(int)Native.GetActiveProcessorCount(g));if(cores<1||cores>256)throw new InvalidOperationException("topology budget");
      string volume=Path.GetPathRoot(Environment.SystemDirectory).Substring(0,2).ToUpperInvariant();
      var rows=new List<object>();int valid=0,warm=0;long peakPrivate=0;double maxCollectMs=0;string session=null;int? segment=null;bool continuity=true;
      var sw=Stopwatch.StartNew();
      using(var proc=Process.GetCurrentProcess()){
        TimeSpan cpu0=proc.TotalProcessorTime;
        using(var adapter=new PdhAdapter(volume)){
          for(int i=0;i<N;i++){
            if(i>0)Thread.Sleep(WaitMs);
            var call=Stopwatch.StartNew();Snapshot s=adapter.Collect();call.Stop();proc.Refresh();
            long pb=proc.PrivateMemorySize64;peakPrivate=Math.Max(peakPrivate,pb);maxCollectMs=Math.Max(maxCollectMs,call.Elapsed.TotalMilliseconds);
            string q=Assess(s,cores);if(i==0){session=s.Session;segment=s.Interval.Segment;}if(s.Session!=session||s.Sequence!=i+1||s.Interval.Segment!=segment||(i==0?q!="WARMUP":q!="VALID"))continuity=false;if(q=="VALID")valid++;if(q=="WARMUP")warm++;
            rows.Add(Record(s,cores,call.Elapsed.TotalMilliseconds,pb));
          }
        }
        sw.Stop();proc.Refresh();
        double processCpuMs=(proc.TotalProcessorTime-cpu0).TotalMilliseconds;
        // This is the probe's own CPU fraction, not the incremental system impact.
        double cpuPctMachine=100*processCpuMs/(Math.Max(1,sw.Elapsed.TotalMilliseconds)*cores);
        bool ok=continuity&&warm==1&&valid==N-1&&rows.Count==N;
        var output=new {schema="obs-sat-native-smoke/v2",scope=Scope,commit=Environment.GetEnvironmentVariable("GITHUB_SHA"),nativeCalls=true,
          result=ok?"NATIVE_SMOKE_PASS":"NATIVE_SMOKE_FAIL",logicalCores=cores,expectedSamples=N,warmup=warm,valid=valid,continuity=continuity,sourceSession=session,
          elapsedMs=sw.Elapsed.TotalMilliseconds,processCpuMs=processCpuMs,processCpuPctMachine=cpuPctMachine,peakPrivateBytes=peakPrivate,maxCollectMs=maxCollectMs,
          overheadAcceptance="NOT_ESTABLISHED",clockCalibration="NOT_ESTABLISHED",causalAttribution="NOT_ESTABLISHED",samples=rows};
        Console.WriteLine(new JavaScriptSerializer{MaxJsonLength=4000000}.Serialize(output));return ok?0:1;
      }
    }
    private static Metric M(double v){return new Metric("VALID",v,0);}
    private static Snapshot Fixture(string interval="VALID_INTERVAL",uint status=0){
      var m=new Dictionary<string,Metric>{{"cpu.totalPct",M(30)},{"cpu.logical.0,0",M(70)},{"cpu.logical.0,1",M(20)},
        {"mem.availableMB",M(3000)},{"mem.commitPct",M(50)},{"mem.pagesInputPerSec",M(1)},{"disk.readOpsPerSec",M(0)},
        {"disk.readMs",new Metric("NO_IO",null,0)},{"disk.writeOpsPerSec",M(1)},{"disk.writeMs",M(2)}};
      var a=new Anchor(1000,1001,133000000000000000L,1000);var b=new Anchor(2000,2001,133000000010000000L,1000);
      return new Snapshot("fixture-only",1,a,a,b,b,new Interval(interval,1000,0,1),b.FileTime,m,status);
    }
    private static Dictionary<string,string> Good(){
      return new Dictionary<string,string>{{"GITHUB_ACTIONS","true"},{"RUNNER_ENVIRONMENT","github-hosted"},{"RUNNER_OS","Windows"},{"OBS_SAT_LAB_SCOPE",Scope},
        {"GITHUB_SHA",new string('a',40)},{"OBS_SAT_EXPECTED_SHA",new string('a',40)}};
    }
    private static bool Guard(Dictionary<string,string> d,bool windows=true,bool x64=true){return LabGuard(k=>d.ContainsKey(k)?d[k]:null,windows,x64);}
    private static void Check(string name,Func<bool> f){try{if(!f())throw new Exception("assertion");pass++;Console.WriteLine("PASS "+name);}catch(Exception e){fail++;Console.WriteLine("FAIL "+name+" "+e.Message);}}
    private static int SelfTest(){
      Check("guard requires all explicit fields",()=>Guard(Good()));
      Check("guard rejects ordinary Windows session",()=>!Guard(new Dictionary<string,string>()));
      Check("guard rejects self-hosted runner",()=>{var d=Good();d["RUNNER_ENVIRONMENT"]="self-hosted";return !Guard(d);});
      Check("guard rejects Linux and x86",()=>!Guard(Good(),false,true)&&!Guard(Good(),true,false));
      Check("guard rejects wrong scope",()=>{var d=Good();d["OBS_SAT_LAB_SCOPE"]="OBS-009";return !Guard(d);});
      Check("guard rejects expected SHA mismatch",()=>{var d=Good();d["OBS_SAT_EXPECTED_SHA"]=new string('b',40);return !Guard(d);});
      Check("guard rejects malformed SHA",()=>{var d=Good();d["GITHUB_SHA"]="main";d["OBS_SAT_EXPECTED_SHA"]="main";return !Guard(d);});
      Check("fixture valid with idle read and active write",()=>Assess(Fixture(),2)=="VALID");
      Check("warmup separate from valid",()=>Assess(Fixture("WARMUP"),2)=="WARMUP");
      Check("native failure never valid",()=>Assess(Fixture("VALID_INTERVAL",1),2)=="INVALID_ACQUISITION");
      Check("cadence gap not valid",()=>Assess(Fixture("CADENCE_GAP"),2)=="CADENCE_GAP");
      Check("topology mismatch explicit",()=>Assess(Fixture(),3)=="CORE_METRICS_UNAVAILABLE");
      Check("unavailable logical counter explicit",()=>{var s=Fixture();s.Metrics["cpu.logical.0,1"]=new Metric("READ_FAILED",null,1);return Assess(s,2)=="CORE_METRICS_UNAVAILABLE";});
      Check("unknown memory not zero",()=>{var s=Fixture();s.Metrics.Remove("mem.availableMB");return Assess(s,2)=="REQUIRED_METRIC_UNAVAILABLE";});
      Check("idle disk zero latency not fabricated",()=>{var s=Fixture();s.Metrics["disk.readMs"]=M(0);return Assess(s,2)=="DISK_METRIC_UNAVAILABLE";});
      Check("active disk missing latency not ignored",()=>{var s=Fixture();s.Metrics.Remove("disk.writeMs");return Assess(s,2)=="DISK_METRIC_UNAVAILABLE";});
      Check("nonfinite metric rejected",()=>{var s=Fixture();s.Metrics["cpu.totalPct"]=M(Double.NaN);return Assess(s,2)=="REQUIRED_METRIC_UNAVAILABLE";});
      Check("invalid anchor prevents valid interval",()=>{var s=Fixture();var n=new Snapshot(s.Session,s.Sequence,s.PreviousBefore,s.PreviousAfter,null,s.CurrentAfter,s.Interval,s.ProviderFileTime,s.Metrics,s.CollectStatus);return Assess(n,2)=="INVALID_ACQUISITION";});
      Check("large native times serialized as exact decimal strings",()=>{var s=Fixture();var json=new JavaScriptSerializer().Serialize(Record(s,2,1,10));return json.Contains("\"providerFileTime100ns\":\"133000000010000000\"")&&json.Contains("\"fileTime100ns\":\"133000000010000000\"")&&json.Contains("\"qpcBefore\":\"2000\"")&&json.Contains("\"sourceSession\":\"fixture-only\"");});
      Check("nonfinite duration rejected",()=>{var s=Fixture();var n=new Snapshot(s.Session,s.Sequence,s.PreviousBefore,s.PreviousAfter,s.CurrentBefore,s.CurrentAfter,new Interval("VALID_INTERVAL",Double.NaN,0,1),s.ProviderFileTime,s.Metrics,0);return Assess(n,2)=="INVALID_INTERVAL";});
      Check("infinite uncertainty rejected",()=>{var s=Fixture();var n=new Snapshot(s.Session,s.Sequence,s.PreviousBefore,s.PreviousAfter,s.CurrentBefore,s.CurrentAfter,new Interval("VALID_INTERVAL",1000,0,Double.PositiveInfinity),s.ProviderFileTime,s.Metrics,0);return Assess(n,2)=="INVALID_INTERVAL";});
      Check("missing native session rejected",()=>{var s=Fixture();var n=new Snapshot("",s.Sequence,s.PreviousBefore,s.PreviousAfter,s.CurrentBefore,s.CurrentAfter,s.Interval,s.ProviderFileTime,s.Metrics,0);return Assess(n,2)=="INVALID_ACQUISITION";});
      Console.WriteLine("RESULT "+pass+"/"+(pass+fail)+" FAIL="+fail+" NATIVE_CALLS=0");return fail==0?0:1;
    }
    internal static int Main(string[] args){
      if(args.Length==1&&args[0]=="--self-test")return SelfTest();
      if(args.Length!=1||args[0]!="--probe"||!LabGuard(Environment.GetEnvironmentVariable,Environment.OSVersion.Platform==PlatformID.Win32NT,Environment.Is64BitProcess)){
        Console.Error.WriteLine("BLOCKED_UNADMITTED_ISOLATED_RUNNER");return 64;
      }
      try{return RunProbe();}catch(Exception e){Console.Error.WriteLine("NATIVE_PROBE_FAILED "+e.GetType().Name);return 1;}
    }
  }
}