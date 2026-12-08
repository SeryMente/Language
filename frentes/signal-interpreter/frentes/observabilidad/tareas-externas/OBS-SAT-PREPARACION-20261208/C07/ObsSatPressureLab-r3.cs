// OBS-SAT C07: bounded CPU pressure and observer-cost pilot on disposable Windows.
// No product/browser/network/audio, no privileged operations. All worker processes
// are children of this executable and bounded by the lab deadline.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace ObsSat.Preparation {
  internal static class PressureLab {
    const string Scope="OBS-SAT-C07-PRESSURE-ISOLATED";
    const int Pairs=4,WindowMs=5750,SampleCount=6,WaitMs=1050,Seed=71208;
    static int passed,failed;
    static readonly CultureInfo Inv=CultureInfo.InvariantCulture;
    [DllImport("kernel32.dll",ExactSpelling=true)]
    [return:MarshalAs(UnmanagedType.Bool)]
    static extern bool GetSystemTimes(out ulong idle,out ulong kernel,out ulong user);
    sealed class Times {
      internal ulong Idle,Kernel,User;
      internal static Times Read(){ulong i,k,u;if(!GetSystemTimes(out i,out k,out u))throw new InvalidOperationException("GetSystemTimes");return new Times{Idle=i,Kernel=k,User=u};}
    }
    static double Cpu(Times a,Times b){
      if(a==null||b==null||b.Idle<a.Idle||b.Kernel<a.Kernel||b.User<a.User)return Double.NaN;
      double total=(double)(b.Kernel-a.Kernel)+(double)(b.User-a.User),idle=b.Idle-a.Idle;
      return total>0&&idle<=total?100*(total-idle)/total:Double.NaN;
    }
    static string E(string k){return Environment.GetEnvironmentVariable(k)??"";}
    static bool Guard(Func<string,string> get,bool win,bool x64){
      string sha=get("GITHUB_SHA")??"";
      return win&&x64&&get("GITHUB_ACTIONS")=="true"&&get("RUNNER_ENVIRONMENT")=="github-hosted"&&get("RUNNER_OS")=="Windows"&&
        get("OBS_SAT_LAB_SCOPE")==Scope&&Regex.IsMatch(sha,"^[0-9a-f]{40}$")&&sha==get("OBS_SAT_EXPECTED_SHA")&&String.IsNullOrEmpty(get("GH_TOKEN"));
    }
    static bool Finite(double n){return !Double.IsInfinity(n)&&!Double.IsNaN(n);}
    static string F(double n){return Finite(n)?n.ToString("R",Inv):"NA";}
    static double D(string n){double x;if(!Double.TryParse(n,NumberStyles.Float,Inv,out x)||!Finite(x))return Double.NaN;return x;}
    static int Cores(){
      ushort groups=Native.GetActiveProcessorGroupCount();if(groups!=1)throw new InvalidOperationException("reference single group only");
      uint c=Native.GetActiveProcessorCount(0);if(c<2||c>64)throw new InvalidOperationException("lab topology not admitted");
      return (int)c;
    }
    static Metric M(Snapshot s,string k){Metric m;return s.Metrics.TryGetValue(k,out m)?m:null;}
    static bool V(Metric m,double lo,double hi){return m!=null&&m.Quality=="VALID"&&m.Value.HasValue&&Finite(m.Value.Value)&&m.Value.Value>=lo&&m.Value.Value<=hi;}
    static bool Disk(Metric rate,Metric lat){return V(rate,0,1e9)&&(rate.Value.Value==0?lat!=null&&lat.Quality=="NO_IO"&&!lat.Value.HasValue:V(lat,0,1e9));}
    static string Q(Snapshot s,int cores){
      if(s==null||s.CollectStatus!=0||s.Interval==null)return "INVALID";
      if(s.Interval.State=="WARMUP")return "WARMUP";
      if(s.Interval.State!="VALID_INTERVAL"||!s.Interval.DurationMs.HasValue||!Finite(s.Interval.DurationMs.Value)||s.Interval.DurationMs<1000||s.Interval.DurationMs>1500)return "INVALID_INTERVAL";
      var logical=s.Metrics.Where(x=>x.Key.StartsWith("cpu.logical.",StringComparison.Ordinal)).ToArray();
      if(logical.Length!=cores||logical.Any(x=>!V(x.Value,0,100)))return "INVALID_CORES";
      if(!V(M(s,"cpu.totalPct"),0,100)||!V(M(s,"mem.availableMB"),0,1e9)||!V(M(s,"mem.commitPct"),0,100)||!V(M(s,"mem.pagesInputPerSec"),0,1e9))return "INVALID_MEMORY_CPU";
      if(!Disk(M(s,"disk.readOpsPerSec"),M(s,"disk.readMs"))||!Disk(M(s,"disk.writeOpsPerSec"),M(s,"disk.writeMs")))return "INVALID_DISK";
      return "VALID";
    }
    static string MV(Snapshot s,string key){Metric m=M(s,key);return m!=null&&m.Value.HasValue?F(m.Value.Value):"NA";}
    static string MaxCore(Snapshot s){var a=s.Metrics.Where(x=>x.Key.StartsWith("cpu.logical.")&&x.Value.Value.HasValue).Select(x=>x.Value.Value.Value).ToArray();return a.Length>0?F(a.Max()):"NA";}
    static string SignalName(string nonce){Guid id;if(nonce==null||!Guid.TryParseExact(nonce,"N",out id)||id==Guid.Empty)throw new ArgumentException("lab signal identity");return @"Local\OBS-SAT-C07-"+id.ToString("N");} static void Ready(string nonce){using(var signal=EventWaitHandle.OpenExisting(SignalName(nonce))){Console.WriteLine("READY");Console.Out.Flush();if(!signal.WaitOne(10000))throw new InvalidOperationException("lab signal timeout");}}
    static int Observe(string nonce){
      int cores=Cores();string volume=Path.GetPathRoot(Environment.SystemDirectory).Substring(0,2).ToUpperInvariant();
      var rows=new List<string>();long peak=0;double maxCall=0;int valid=0,warm=0;bool continuous=true;string session=null;int segment=-1;
      using(var process=Process.GetCurrentProcess())using(var adapter=new PdhAdapter(volume)){
        process.Refresh();peak=process.PrivateMemorySize64;Ready(nonce);var run=Stopwatch.StartNew();TimeSpan initial=process.TotalProcessorTime;
        Times prior=null;
        for(int n=0;n<SampleCount;n++){
          if(n>0)Thread.Sleep(WaitMs);
          Times now=Times.Read();var call=Stopwatch.StartNew();Snapshot s=adapter.Collect();call.Stop();
          double reference=prior==null?Double.NaN:Cpu(prior,now);prior=now;
          process.Refresh();peak=Math.Max(peak,process.PrivateMemorySize64);maxCall=Math.Max(maxCall,call.Elapsed.TotalMilliseconds);
          string q=Q(s,cores);if(q=="VALID")valid++;if(q=="WARMUP")warm++;
          if(n==0){session=s.Session;segment=s.Interval.Segment;}
          if(s.Sequence!=n+1||s.Session!=session||s.Interval.Segment!=segment||(n==0?q!="WARMUP":q!="VALID"))continuous=false;
          rows.Add(String.Join("|",new[]{ "SAMPLE",s.Sequence.ToString(Inv),q,s.Interval.State,s.Interval.DurationMs.HasValue?F(s.Interval.DurationMs.Value):"NA",MV(s,"cpu.totalPct"),F(reference),MaxCore(s),MV(s,"mem.availableMB"),MV(s,"mem.commitPct"),MV(s,"mem.pagesInputPerSec"),MV(s,"disk.readOpsPerSec"),MV(s,"disk.writeOpsPerSec"),MV(s,"disk.readMs"),MV(s,"disk.writeMs"),F(call.Elapsed.TotalMilliseconds),s.ProviderFileTime.HasValue?s.ProviderFileTime.Value.ToString(Inv):"NA",s.Session,s.Interval.Segment.ToString(Inv)}));
        }
        process.Refresh();double cpuMs=(process.TotalProcessorTime-initial).TotalMilliseconds;double elapsed=run.Elapsed.TotalMilliseconds;
        // No JSON serializer in the observer; raw bounded text, emitted after sampling.
        foreach(string row in rows)Console.WriteLine(row);
        Console.WriteLine(String.Join("|",new[]{"OBS_DONE",warm.ToString(Inv),valid.ToString(Inv),continuous?"1":"0",peak.ToString(Inv),F(cpuMs),F(elapsed),F(maxCall)}));
        return continuous&&warm==1&&valid==SampleCount-1?0:2;
      }
    }
    static int Load(string nonce){
      Ready(nonce);using(var p=Process.GetCurrentProcess()){
        var watch=Stopwatch.StartNew();TimeSpan t=p.TotalProcessorTime;
        long iterations=0;
        // One thread, at most 80% wall-duty per 100 ms, 5.75 s total.
        while(watch.ElapsedMilliseconds<WindowMs){
          long next=Math.Min(WindowMs,watch.ElapsedMilliseconds+80);
          while(watch.ElapsedMilliseconds<next){Thread.SpinWait(64);iterations++;}
          int sleep=(int)Math.Min(20,Math.Max(0,WindowMs-watch.ElapsedMilliseconds));if(sleep>0)Thread.Sleep(sleep);
        }
        p.Refresh();Console.WriteLine("LOAD_DONE|"+F((p.TotalProcessorTime-t).TotalMilliseconds)+"|"+F(watch.Elapsed.TotalMilliseconds)+"|"+iterations.ToString(Inv));return 0;
      }
    }
    sealed class Child : IDisposable {
      internal Process P;internal Task<string> Output,Error;private EventWaitHandle signal;
      internal Child(string arg){
        string nonce=Guid.NewGuid().ToString("N");bool created;signal=new EventWaitHandle(false,EventResetMode.ManualReset,SignalName(nonce),out created);if(!created){signal.Dispose();signal=null;throw new IOException("signal collision");} var start=new ProcessStartInfo(Assembly.GetExecutingAssembly().Location,arg+" "+nonce){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
        try{P=Process.Start(start);if(P==null)throw new IOException("child");}catch{Dispose();throw;}
        try{Error=P.StandardError.ReadToEndAsync();var ready=P.StandardOutput.ReadLineAsync();if(!ready.Wait(5000)||ready.Result!="READY")throw new IOException("child readiness "+arg);Output=P.StandardOutput.ReadToEndAsync();}
        catch{Dispose();throw;}
      }
      internal void Go(){if(signal==null||!signal.Set())throw new IOException("lab signal");}
      internal string Finish(out int exit){if(!P.WaitForExit(4000))throw new IOException("child deadline");exit=P.ExitCode;if(!Output.Wait(1000)||!Error.Wait(1000))throw new IOException("child stream timeout");return Output.Result;} internal string Diagnostics(string stdout,int exit){string x="exit="+exit.ToString(Inv)+" stdout="+(stdout??"")+" stderr="+(Error!=null&&Error.IsCompleted?Error.Result:"UNAVAILABLE");return x.Substring(0,Math.Min(x.Length,600));}
      public void Dispose(){try{if(P!=null){try{if(!P.HasExited){P.Kill();P.WaitForExit(1000);}}finally{P.Dispose();P=null;}}}finally{if(signal!=null){signal.Dispose();signal=null;}}}
    }
    public sealed class SampleRow {
      public int seq{get;set;} public string quality{get;set;} public string interval{get;set;} public double? durationMs{get;set;}
      public double? pdhCpuPct{get;set;}public double? referenceCpuPct{get;set;}public double? maxCorePct{get;set;}public double? availableMB{get;set;}public double? committedPct{get;set;}public double? pagesInPerSec{get;set;}
      public double? readOpsPerSec{get;set;}public double? writeOpsPerSec{get;set;}public double? readMs{get;set;}public double? writeMs{get;set;}public double? callMs{get;set;}
      public string providerFileTime100ns{get;set;}public string session{get;set;}public int segment{get;set;}
    }
    public sealed class Block {
      public int pair{get;set;}public int position{get;set;}public bool pressure{get;set;}public bool observer{get;set;}
      public double elapsedMs{get;set;}public double? systemCpuPct{get;set;}public double tickP95Ms{get;set;}public double tickMaxMs{get;set;}public int ticks{get;set;}public int skippedTicks{get;set;}
      public int? observerExit{get;set;}public int? warmup{get;set;}public int? valid{get;set;}public bool? continuity{get;set;}public long? observerPeakPrivateBytes{get;set;}public double? observerCpuMs{get;set;}public double? observerElapsedMs{get;set;}public double? observerMaxCallMs{get;set;}
      public double? loadCpuMs{get;set;}public double? loadElapsedMs{get;set;}public SampleRow[] samples{get;set;}
    }
    static double? Nullable(double x){return Finite(x)?(double?)x:null;}
    static double Pct(double[] values,double p){
      if(values==null||values.Length==0||values.Any(x=>!Finite(x)))throw new InvalidDataException("percentile");
      var s=values.OrderBy(x=>x).ToArray();return s[Math.Max(0,(int)Math.Ceiling(p*s.Length)-1)];
    }
    static double Median(IEnumerable<double> values){
      var v=values.OrderBy(x=>x).ToArray();if(v.Length==0||v.Any(x=>!Finite(x)))throw new InvalidDataException("median");
      return v.Length%2==1?v[v.Length/2]:(v[v.Length/2-1]+v[v.Length/2])/2;
    }
    static string[][] Lines(string s){return s.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries).Select(x=>x.Split('|')).ToArray();}
    static void ParseObserver(Block b,string text,int exit){
      var lines=Lines(text);if(lines.Length!=SampleCount+1||lines.Take(SampleCount).Any(x=>x.Length!=19||x[0]!="SAMPLE")||lines.Last().Length!=8||lines.Last()[0]!="OBS_DONE")throw new InvalidDataException("observer output");
      var done=lines.Last();b.observerExit=exit;b.warmup=Int32.Parse(done[1],Inv);b.valid=Int32.Parse(done[2],Inv);b.continuity=done[3]=="1";b.observerPeakPrivateBytes=Int64.Parse(done[4],Inv);
      b.observerCpuMs=Nullable(D(done[5]));b.observerElapsedMs=Nullable(D(done[6]));b.observerMaxCallMs=Nullable(D(done[7]));
      b.samples=lines.Take(SampleCount).Select(x=>new SampleRow{seq=Int32.Parse(x[1],Inv),quality=x[2],interval=x[3],durationMs=Nullable(D(x[4])),pdhCpuPct=Nullable(D(x[5])),referenceCpuPct=Nullable(D(x[6])),maxCorePct=Nullable(D(x[7])),availableMB=Nullable(D(x[8])),committedPct=Nullable(D(x[9])),pagesInPerSec=Nullable(D(x[10])),readOpsPerSec=Nullable(D(x[11])),writeOpsPerSec=Nullable(D(x[12])),readMs=Nullable(D(x[13])),writeMs=Nullable(D(x[14])),callMs=Nullable(D(x[15])),providerFileTime100ns=x[16]=="NA"?null:x[16],session=x[17],segment=Int32.Parse(x[18],Inv)}).ToArray();
    }
    static Block RunBlock(int pair,int position,bool pressure,bool observer){
      var b=new Block{pair=pair,position=position,pressure=pressure,observer=observer,samples=new SampleRow[0]};
      Child load=null,obs=null;
      try{
        if(pressure)load=new Child("--cpu-worker");if(observer)obs=new Child("--observer");
        // The same settling period, same parent tick and reference acquisition in every block.
        Thread.Sleep(250);var before=Times.Read();var w=Stopwatch.StartNew();
        if(load!=null)load.Go();if(obs!=null)obs.Go();
        var jitter=new List<double>();int skipped=0;
        for(int target=50;target<=WindowMs;target+=50){
          double remaining=target-w.Elapsed.TotalMilliseconds;
          if(remaining>0)Thread.Sleep((int)Math.Ceiling(remaining));
          double late=Math.Max(0,w.Elapsed.TotalMilliseconds-target);jitter.Add(late);
          int missed=(int)Math.Floor(late/50);if(missed>0){skipped+=Math.Min(missed,(WindowMs-target)/50);target+=missed*50;}
        }
        var after=Times.Read();b.elapsedMs=w.Elapsed.TotalMilliseconds;b.systemCpuPct=Nullable(Cpu(before,after));b.tickP95Ms=Pct(jitter.ToArray(),.95);b.tickMaxMs=jitter.Max();b.ticks=jitter.Count;b.skippedTicks=skipped;
        if(obs!=null){int exit;string evidence=obs.Finish(out exit);try{ParseObserver(b,evidence,exit);}catch(InvalidDataException){throw new InvalidDataException("observer evidence "+obs.Diagnostics(evidence,exit));}}
        if(load!=null){int exit;string evidence=load.Finish(out exit);var lines=Lines(evidence);if(exit!=0||lines.Length!=1||lines[0].Length!=4||lines[0][0]!="LOAD_DONE")throw new InvalidDataException("worker evidence "+load.Diagnostics(evidence,exit));b.loadCpuMs=Nullable(D(lines[0][1]));b.loadElapsedMs=Nullable(D(lines[0][2]));}
        return b;
      }finally{if(obs!=null)obs.Dispose();if(load!=null)load.Dispose();}
    }
    public sealed class PairDelta {public bool pressure{get;set;}public int pair{get;set;}public double cpuDeltaPp{get;set;}public double tickP95DeltaMs{get;set;}}
    static bool GoodBlock(Block b){
      if(!b.systemCpuPct.HasValue||b.systemCpuPct<0||b.systemCpuPct>100||b.elapsedMs<WindowMs||b.elapsedMs>WindowMs+500||b.ticks+b.skippedTicks!=WindowMs/50)return false;
      if(b.pressure&&(!b.loadCpuMs.HasValue||!b.loadElapsedMs.HasValue||b.loadElapsedMs<WindowMs||b.loadCpuMs/b.loadElapsedMs<.40||b.loadCpuMs/b.loadElapsedMs>1.05))return false;
      if(!b.observer)return true;
      if(b.observerExit!=0||b.warmup!=1||b.valid!=5||b.continuity!=true||!b.observerPeakPrivateBytes.HasValue||!b.observerCpuMs.HasValue||!b.observerElapsedMs.HasValue||
         !b.observerMaxCallMs.HasValue||b.samples.Length!=6||b.samples[0].quality!="WARMUP")return false;
      return b.samples.Select((s,i)=>s.seq==i+1&&s.session==b.samples[0].session&&s.segment==b.samples[0].segment&&
        (i==0||(s.quality=="VALID"&&s.durationMs>=1000&&s.durationMs<=1500&&s.pdhCpuPct.HasValue&&s.referenceCpuPct.HasValue))).All(x=>x);
    }
    static int Experiment(){
      int cores=Cores();using(var handshake=new Child("--handshake")){handshake.Go();int exit;string evidence=handshake.Finish(out exit);if(exit!=0||evidence.Trim()!="HANDSHAKE_DONE")throw new InvalidDataException("signal preflight "+handshake.Diagnostics(evidence,exit));}var random=new Random(Seed);var blocks=new List<Block>();var deltas=new List<PairDelta>();var design=new List<Tuple<bool,int>>();
      for(int j=0;j<Pairs;j++){design.Add(Tuple.Create(false,j+1));design.Add(Tuple.Create(true,j+1));}
      for(int i=design.Count-1;i>0;i--){int k=random.Next(i+1);var x=design[i];design[i]=design[k];design[k]=x;}
      // Fixed four pairs per condition, two AB and two BA, randomly assigned.
      var order=new Dictionary<bool,Queue<bool>>();
      foreach(bool pressure in new[]{false,true}){var list=new List<bool>{false,false,true,true};for(int i=3;i>0;i--){int k=random.Next(i+1);bool x=list[i];list[i]=list[k];list[k]=x;}order.Add(pressure,new Queue<bool>(list));}
      foreach(var d in design){
        bool first=order[d.Item1].Dequeue();
        try{blocks.Add(RunBlock(d.Item2,1,d.Item1,first));}catch(Exception e){Console.Error.WriteLine("BLOCK_FAILED pair="+d.Item2+" position=1 pressure="+d.Item1+" observer="+first+" "+e.Message);throw;}Thread.Sleep(150);
        try{blocks.Add(RunBlock(d.Item2,2,d.Item1,!first));}catch(Exception e){Console.Error.WriteLine("BLOCK_FAILED pair="+d.Item2+" position=2 pressure="+d.Item1+" observer="+(!first)+" "+e.Message);throw;}Thread.Sleep(150);
      }
      var good=blocks.All(GoodBlock);
      foreach(var p in blocks.GroupBy(x=>Tuple.Create(x.pressure,x.pair))){
        var on=p.Single(x=>x.observer);var off=p.Single(x=>!x.observer);
        if(on.systemCpuPct.HasValue&&off.systemCpuPct.HasValue)deltas.Add(new PairDelta{pressure=on.pressure,pair=on.pair,cpuDeltaPp=on.systemCpuPct.Value-off.systemCpuPct.Value,tickP95DeltaMs=on.tickP95Ms-off.tickP95Ms});
      }
      var valid=blocks.Where(x=>x.observer).SelectMany(x=>x.samples).Where(x=>x.quality=="VALID"&&x.pdhCpuPct.HasValue&&x.referenceCpuPct.HasValue).ToArray();
      double[] errs=valid.Select(x=>Math.Abs(x.pdhCpuPct.Value-x.referenceCpuPct.Value)).ToArray();
      var idle=blocks.Where(x=>!x.pressure&&!x.observer&&x.systemCpuPct.HasValue).Select(x=>x.systemCpuPct.Value).ToArray();
      var loaded=blocks.Where(x=>x.pressure&&!x.observer&&x.systemCpuPct.HasValue).Select(x=>x.systemCpuPct.Value).ToArray();
      double? manipulation=idle.Length==Pairs&&loaded.Length==Pairs?(double?)(Median(loaded)-Median(idle)):null;
      bool cpuManipulation=manipulation.HasValue&&manipulation.Value>=15;
      bool agreement=errs.Length==Pairs*2*(SampleCount-1)&&Median(errs)<=5&&errs.Max()<=15;
      var onBlocks=blocks.Where(x=>x.observer).ToArray();
      long peak=onBlocks.Where(x=>x.observerPeakPrivateBytes.HasValue).Select(x=>x.observerPeakPrivateBytes.Value).DefaultIfEmpty(0).Max();
      double? idleDelta=deltas.Count(x=>!x.pressure)==Pairs?(double?)Median(deltas.Where(x=>!x.pressure).Select(x=>x.cpuDeltaPp)):null;
      double? pressureDelta=deltas.Count(x=>x.pressure)==Pairs?(double?)Median(deltas.Where(x=>x.pressure).Select(x=>x.cpuDeltaPp)):null;
      bool complete=blocks.Count==16&&good&&deltas.Count==8;
      var result=new {schema="obs-sat-c07-pressure-pilot/v1",scope=Scope,commit=E("GITHUB_SHA"),seed=Seed,logicalCores=cores,plannedBlocks=16,blockCount=blocks.Count,plannedPairsPerCondition=Pairs,
        windowMs=WindowMs,workerDutyWallPct=80,validPdhSamples=valid.Length,allBlocksValid=complete,cpuManipulationPp=manipulation,cpuManipulationPass=cpuManipulation,
        referenceMedianAbsoluteErrorPp=errs.Length>0?(double?)Median(errs):null,referenceMaxAbsoluteErrorPp=errs.Length>0?(double?)errs.Max():null,referenceAgreementPass=agreement,
        observerPeakPrivateBytes=peak,privateMemoryBudgetBytes=25000000,privateMemoryBudgetPass=peak>0&&peak<=25000000,
        idleMedianSystemCpuDeltaPp=idleDelta,pressureMedianSystemCpuDeltaPp=pressureDelta,
        result=complete&&cpuManipulation&&agreement?"PILOT_MEASUREMENT_PASS":"PILOT_MEASUREMENT_INCOMPLETE",
        overheadAcceptance="EXPLORATORY_ONLY_NO_EQUIVALENCE_CLAIM",causality="NOT_ESTABLISHED",stageProxy="50ms scheduler wake lateness, not Signal Interpreter",
        blocks=blocks,pairDeltas=deltas};
      Console.WriteLine(new JavaScriptSerializer{MaxJsonLength=4000000,RecursionLimit=20}.Serialize(result));return complete&&cpuManipulation&&agreement?0:2;
    }
    static void Test(string name,Func<bool> f){try{if(!f())throw new Exception("assertion");passed++;Console.WriteLine("PASS "+name);}catch(Exception e){failed++;Console.WriteLine("FAIL "+name+" "+e.Message);}}
    static Dictionary<string,string> GoodEnv(){return new Dictionary<string,string>{{"GITHUB_ACTIONS","true"},{"RUNNER_ENVIRONMENT","github-hosted"},{"RUNNER_OS","Windows"},{"OBS_SAT_LAB_SCOPE",Scope},{"GITHUB_SHA",new string('a',40)},{"OBS_SAT_EXPECTED_SHA",new string('a',40)}};}
    static bool G(Dictionary<string,string> e,bool win=true,bool x64=true){return Guard(k=>e.ContainsKey(k)?e[k]:null,win,x64);}
    static int Self(){
      Test("guard exact scope",()=>G(GoodEnv()));Test("guard no local execution",()=>!G(new Dictionary<string,string>()));
      Test("guard self-hosted denied",()=>{var e=GoodEnv();e["RUNNER_ENVIRONMENT"]="self-hosted";return !G(e);});
      Test("guard token denied",()=>{var e=GoodEnv();e["GH_TOKEN"]="fixture";return !G(e);});
      Test("guard SHA mismatch denied",()=>{var e=GoodEnv();e["OBS_SAT_EXPECTED_SHA"]=new string('b',40);return !G(e);});
      Test("guard x86 Linux denied",()=>!G(GoodEnv(),false,true)&&!G(GoodEnv(),true,false));
      Test("system CPU independent formula",()=>Cpu(new Times{Idle=0,Kernel=0,User=0},new Times{Idle=80,Kernel=100,User=100})==60);
      Test("zero interval unknown",()=>Double.IsNaN(Cpu(new Times(),new Times())));
      Test("negative delta unknown",()=>Double.IsNaN(Cpu(new Times{Idle=10},new Times{Idle=9,Kernel=100})));
      Test("invalid idle larger than total unknown",()=>Double.IsNaN(Cpu(new Times(),new Times{Idle=10,Kernel=1})));
      Test("median even",()=>Median(new[]{4.0,2,1,3})==2.5);
      Test("p95 nearest rank",()=>Pct(Enumerable.Range(1,20).Select(x=>(double)x).ToArray(),.95)==19);
      Test("missing reference not zero",()=>!Nullable(D("NA")).HasValue);
      Test("fixed resource bound",()=>Pairs==4&&WindowMs==5750&&SampleCount==6&&WaitMs>=1000);
      Test("signal name is local and identity bound",()=>SignalName("12345678123412341234123456789012")==@"Local\OBS-SAT-C07-12345678123412341234123456789012");
      Test("invalid signal identities denied",()=>{try{SignalName("Global\arbitrary");return false;}catch(ArgumentException){return true;}});
      Console.WriteLine("RESULT "+passed+"/"+(passed+failed)+" FAIL="+failed+" NATIVE_CALLS=0");return failed==0?0:1;
    }
    static int Main(string[] args){
      if(args.Length==1&&args[0]=="--self-test")return Self();
      if((args.Length!=1&&args.Length!=2)||!Guard(Environment.GetEnvironmentVariable,Environment.OSVersion.Platform==PlatformID.Win32NT,Environment.Is64BitProcess)){Console.Error.WriteLine("BLOCKED_UNADMITTED_LAB");return 64;}
      try{if(args.Length==1&&args[0]=="--experiment")return Experiment();if(args.Length==2&&args[0]=="--observer")return Observe(args[1]);if(args.Length==2&&args[0]=="--cpu-worker")return Load(args[1]);if(args.Length==2&&args[0]=="--handshake"){Ready(args[1]);Console.WriteLine("HANDSHAKE_DONE");return 0;}return 64;}
      catch(Exception e){Console.Error.WriteLine("LAB_FAIL "+e.GetType().Name+" "+e.Message);return 1;}
    }
  }
}