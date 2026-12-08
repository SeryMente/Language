// OBS-SAT C02: isolated Windows PDH adapter. No production entry point.
// Native acquisition is implemented but NOT executed by this executable.
// Build: .NET Framework csc.exe /target:exe /platform:x64 /optimize+ /warnaserror+
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;

namespace ObsSat.Preparation {
  internal static class Native {
    [StructLayout(LayoutKind.Explicit, Size=16)]
    internal struct FormatValue {
      [FieldOffset(0)] internal uint Status;
      [FieldOffset(8)] internal double Number;
    }
    [DllImport("pdh.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    internal static extern uint PdhOpenQueryW(string source, UIntPtr user, out IntPtr query);
    [DllImport("pdh.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    internal static extern uint PdhAddEnglishCounterW(IntPtr query, string path, UIntPtr user, out IntPtr counter);
    [DllImport("pdh.dll", ExactSpelling=true)]
    internal static extern uint PdhCollectQueryDataWithTime(IntPtr query, out long fileTime);
    [DllImport("pdh.dll", ExactSpelling=true)]
    internal static extern uint PdhGetFormattedCounterValue(IntPtr counter, uint format, IntPtr type, out FormatValue value);
    [StructLayout(LayoutKind.Explicit, Size=40)]
    internal struct RawValue {
      [FieldOffset(0)] internal uint Status;
      [FieldOffset(4)] internal uint TimeLow;
      [FieldOffset(8)] internal uint TimeHigh;
      [FieldOffset(16)] internal long First;
      [FieldOffset(24)] internal long Second;
      [FieldOffset(32)] internal uint MultiCount;
      internal long FileTime {get{return ((long)TimeHigh<<32)|TimeLow;}}
    }
    [DllImport("pdh.dll", ExactSpelling=true)]
    internal static extern uint PdhGetRawCounterValue(IntPtr counter, IntPtr type, out RawValue value);
    [DllImport("pdh.dll",ExactSpelling=true,EntryPoint="PdhGetRawCounterValue")]
    internal static extern uint PdhRawTyped(IntPtr counter,out uint type,out RawValue value);
    [DllImport("pdh.dll",ExactSpelling=true)]
    internal static extern uint PdhGetCounterTimeBase(IntPtr counter,out long timeBase);
    [DllImport("kernel32.dll", ExactSpelling=true)]
    internal static extern void GetSystemTimeAsFileTime(out long fileTime);
    [DllImport("pdh.dll", ExactSpelling=true)]
    internal static extern uint PdhCloseQuery(IntPtr query);
    [DllImport("kernel32.dll", ExactSpelling=true)]
    internal static extern void GetSystemTimePreciseAsFileTime(out long fileTime);
    [DllImport("kernel32.dll", ExactSpelling=true)]
    internal static extern ushort GetActiveProcessorGroupCount();
    [DllImport("kernel32.dll", ExactSpelling=true)]
    internal static extern uint GetActiveProcessorCount(ushort group);
  }
  internal sealed class Metric {
    internal readonly string Quality;
    internal readonly double? Value;
    internal readonly uint NativeCode;
    internal Metric(string quality,double? value,uint code) {Quality=quality;Value=value;NativeCode=code;}
    internal static Metric FromPdh(uint result,uint status,double value,double min,double max,double scale) {
      if(result!=0)return new Metric("READ_FAILED",null,result);
      if(status!=0&&status!=1)return new Metric("INVALID_COUNTER_STATUS",null,status);
      double scaled=value*scale;
      if(Double.IsNaN(scaled)||Double.IsInfinity(scaled)||scaled<min||scaled>max)return new Metric("OUT_OF_RANGE",null,status);
      return new Metric("VALID",scaled,status);
    }
  }
  internal sealed class Anchor {
    internal readonly long Before,After,FileTime,Frequency;
    internal Anchor(long before,long after,long fileTime,long frequency){Before=before;After=after;FileTime=fileTime;Frequency=frequency;}
    internal bool Valid {get{return Frequency>0&&Before>=0&&After>=Before&&FileTime>0;}}
    internal double WidthMs {get{return Valid?(After-Before)*1000.0/Frequency:Double.PositiveInfinity;}}
    internal static Anchor Read() {
      long a=Stopwatch.GetTimestamp(),ft,b;
      Native.GetSystemTimePreciseAsFileTime(out ft);
      b=Stopwatch.GetTimestamp();
      return new Anchor(a,b,ft,Stopwatch.Frequency);
    }
    internal static double ElapsedMs(Anchor a,Anchor b) {
      if(a==null||b==null||!a.Valid||!b.Valid||a.Frequency!=b.Frequency||b.Before<a.After)return Double.NaN;
      return ((b.Before-a.Before)+(b.After-b.Before)*0.5-(a.After-a.Before)*0.5)*1000.0/a.Frequency;
    }
    internal static double WallElapsedMs(Anchor a,Anchor b){return (b.FileTime-a.FileTime)/10000.0;}
    internal static bool Continuous(Anchor a,Anchor b,double allowanceMs) {
      if(a==null||b==null||Double.IsNaN(allowanceMs)||Double.IsInfinity(allowanceMs)||allowanceMs<0)return false;
      double dt=ElapsedMs(a,b);
      return !Double.IsNaN(dt)&&dt>0&&Math.Abs(WallElapsedMs(a,b)-dt)<=allowanceMs+(a.WidthMs+b.WidthMs)*0.5;
    }
  }
  internal sealed class Interval {
    internal readonly string State; internal readonly double? DurationMs;
    internal readonly int Segment; internal readonly double? UncertaintyMs;
    internal Interval(string s,double? d,int seg,double? u){State=s;DurationMs=d;Segment=seg;UncertaintyMs=u;}
  }
  internal sealed class IntervalTracker {
    // Engineering candidates, not a measured device budget or SLA.
    internal const double StepToleranceMs=10, MinMs=1000, MaxMs=1500, MaxAnchorWidthMs=10;
    private Anchor previous; private int segment;
    internal Interval Accept(Anchor current,bool acquired) {
      if(!acquired||current==null||!current.Valid||current.WidthMs>MaxAnchorWidthMs) {
        previous=null;segment++;return new Interval("INVALID_SOURCE",null,segment,null);
      }
      Anchor old=previous; previous=current;
      if(old==null)return new Interval("WARMUP",null,segment,null);
      double dt=Anchor.ElapsedMs(old,current);
      if(!Anchor.Continuous(old,current,StepToleranceMs)){
        segment++;return new Interval("CLOCK_DISCONTINUITY",null,segment,null);
      }
      // Do not interpolate a stall or claim a rate interval shorter than 1 s.
      if(dt<MinMs||dt>MaxMs) {
        segment++;return new Interval("CADENCE_GAP",dt,segment,null);
      }
      return new Interval("VALID_INTERVAL",dt,segment,(old.WidthMs+current.WidthMs)*0.5);
    }
  }
  internal sealed class CounterSpec {
    internal readonly string Key,Path; internal readonly double Min,Max,Scale;
    internal CounterSpec(string key,string path,double min,double max,double scale){Key=key;Path=path;Min=min;Max=max;Scale=scale;}
  }
  internal static class ProviderClock {
    // A separately witnessed coarse timestamp, NOT a general wider PDH tolerance.
    // 20 ms admission budget is restricted to same-call exact wall-clock witnesses.
    internal static string Mode(long raw,Anchor a,Anchor b,long coarseBefore,long coarseAfter,bool bracket){
      if(!bracket||raw<=0||a==null||b==null||!a.Valid||!b.Valid||b.FileTime<a.FileTime)return "REJECTED";
      if(raw>=a.FileTime-100000&&raw<=b.FileTime+100000)return "PREVIOUS_TOLERANCE";
      if(raw<a.FileTime-100000&&coarseBefore>0&&coarseAfter>=coarseBefore&&
         coarseBefore>=a.FileTime-200000&&coarseAfter<=b.FileTime+10000&&
         (raw==coarseBefore||raw==coarseAfter))return "EXACT_COARSE_WITNESS";
      return "REJECTED";
    }
  }
  internal sealed class RawStamp {
    internal readonly uint Code,Status,Type,TimeBaseCode;internal readonly long? Time,First,Second,TimeBase;internal readonly string Mode;
    internal RawStamp(uint code,uint status,long? time,string mode,uint type=0,uint timeBaseCode=0xffffffff,long? first=null,long? second=null,long? timeBase=null){Code=code;Status=status;Time=time;Mode=mode;Type=type;TimeBaseCode=timeBaseCode;First=first;Second=second;TimeBase=timeBase;}
  }
  internal static class RateClock {
    internal static bool RateType(uint type){return type==0x10410400u||type==0x10410500u;}
    internal static bool Exact(long tick,long frequency,Anchor a,Anchor b){
      return a.Valid&&b.Valid&&a.Frequency==b.Frequency&&frequency==a.Frequency&&b.Before>=a.After&&tick>=a.Before&&tick<=b.After;
    }
  }
  internal sealed class Snapshot {
    internal readonly string Session; internal readonly long Sequence; internal readonly Anchor PreviousBefore,PreviousAfter,CurrentBefore,CurrentAfter;
    internal readonly Interval Interval; internal readonly long? ProviderFileTime; internal readonly Dictionary<string,Metric> Metrics;
    internal readonly uint CollectStatus;
    // C10 R2 diagnostic only; preserve failed source timestamps and predicates without using them as valid observations.
    internal readonly long? RawProviderFileTime; internal readonly bool ProviderInBracket, LocalWallContinuous, NativeBracket; internal readonly double? CollectWidthMs;
    internal readonly long CoarseBefore,CoarseAfter;internal readonly string ProviderMode;internal readonly Dictionary<string,RawStamp> RawStamps;
    internal Snapshot(string session,long seq,Anchor previousBefore,Anchor previousAfter,Anchor currentBefore,Anchor currentAfter,Interval interval,long? provider,Dictionary<string,Metric> metrics,uint collectStatus,long? rawProvider,bool providerInBracket,bool localWallContinuous,bool nativeBracket,double? collectWidth,long coarseBefore,long coarseAfter,string providerMode,Dictionary<string,RawStamp> rawStamps){
      Session=session;Sequence=seq;PreviousBefore=previousBefore;PreviousAfter=previousAfter;CurrentBefore=currentBefore;CurrentAfter=currentAfter;Interval=interval;ProviderFileTime=provider;Metrics=metrics;CollectStatus=collectStatus;RawProviderFileTime=rawProvider;ProviderInBracket=providerInBracket;LocalWallContinuous=localWallContinuous;NativeBracket=nativeBracket;CollectWidthMs=collectWidth;CoarseBefore=coarseBefore;CoarseAfter=coarseAfter;ProviderMode=providerMode;RawStamps=rawStamps;
    }
  }
  internal sealed class PdhAdapter : IDisposable {
    private readonly IntPtr query;
    private readonly Dictionary<string,IntPtr> handles=new Dictionary<string,IntPtr>();
    private readonly Dictionary<string,uint> addFailures=new Dictionary<string,uint>();
    private readonly List<CounterSpec> specs;
    private readonly IntervalTracker tracker=new IntervalTracker();
    private readonly string session=Guid.NewGuid().ToString("N");
    private Anchor last,lastBefore;private long seq;private bool disposed;
    internal static List<CounterSpec> MakeSpecs(uint[] groups,string volume) {
      if(groups==null||groups.Length==0||groups.Length>64)throw new ArgumentException("group inventory");
      if(volume==null||volume.Length!=2||volume[0]<'A'||volume[0]>'Z'||volume[1]!=':')throw new ArgumentException("local volume");
      uint total=0;foreach(uint count in groups){checked{total+=count;}}if(total>256)throw new ArgumentException("processor inventory exceeds isolated adapter budget"); var s=new List<CounterSpec>();
      s.Add(new CounterSpec("cpu.totalPct",@"\Processor Information(_Total)\% Processor Time",0,100,1));
      for(int g=0;g<groups.Length;g++){
        if(groups[g]==0||groups[g]>64)throw new ArgumentException("logical processor inventory");
        for(uint c=0;c<groups[g];c++){
          string n=g.ToString(CultureInfo.InvariantCulture)+","+c.ToString(CultureInfo.InvariantCulture);
          s.Add(new CounterSpec("cpu.logical."+n,@"\Processor Information("+n+@")\% Processor Time",0,100,1));
        }
      }
      s.Add(new CounterSpec("mem.availableMB",@"\Memory\Available MBytes",0,1e9,1));
      s.Add(new CounterSpec("mem.commitPct",@"\Memory\% Committed Bytes In Use",0,100,1));
      s.Add(new CounterSpec("mem.pagesInputPerSec",@"\Memory\Pages Input/sec",0,1e9,1));
      string disk=@"\LogicalDisk("+volume+@")\";
      s.Add(new CounterSpec("disk.readOpsPerSec",disk+"Disk Reads/sec",0,1e9,1));
      s.Add(new CounterSpec("disk.writeOpsPerSec",disk+"Disk Writes/sec",0,1e9,1));
      s.Add(new CounterSpec("disk.readMs",disk+"Avg. Disk sec/Read",0,1e9,1000));
      s.Add(new CounterSpec("disk.writeMs",disk+"Avg. Disk sec/Write",0,1e9,1000));
      return s;
    }
    // Initialization is explicit; the C02 CLI does not call this method.
    internal PdhAdapter(string volume) {
      ushort n=Native.GetActiveProcessorGroupCount();
      if(n==0||n>64)throw new InvalidOperationException("processor groups unavailable");
      var groups=new uint[n];for(ushort g=0;g<n;g++)groups[g]=Native.GetActiveProcessorCount(g);
      specs=MakeSpecs(groups,volume);
      uint result=Native.PdhOpenQueryW(null,UIntPtr.Zero,out query);
      if(result!=0||query==IntPtr.Zero)throw new InvalidOperationException("PDH open: "+result.ToString("X8"));
      try {
        foreach(var s in specs){IntPtr counter;uint code=Native.PdhAddEnglishCounterW(query,s.Path,UIntPtr.Zero,out counter);
          if(code==0&&counter!=IntPtr.Zero)handles.Add(s.Key,counter);else addFailures.Add(s.Key,code==0?0xffffffff:code);}
        if(handles.Count==0)throw new InvalidOperationException("No usable counters");
      }catch{Native.PdhCloseQuery(query);throw;}
    }
    internal static Metric WithActivity(Metric rate,Metric latency) {
      if(rate==null||rate.Quality!="VALID"||!rate.Value.HasValue)return new Metric("ACTIVITY_UNKNOWN",null,rate==null?0:rate.NativeCode);
      if(rate.Value.Value==0)return new Metric("NO_IO",null,0);
      return latency??new Metric("LATENCY_UNKNOWN",null,0);
    }
    internal Snapshot Collect() {
      if(disposed)throw new ObjectDisposedException("PdhAdapter");
      Anchor a=Anchor.Read();
      if(last!=null&&Anchor.ElapsedMs(last,a)<1000)throw new InvalidOperationException("Sampling faster than one second");
      long ft,coarseBefore,coarseAfter;Native.GetSystemTimeAsFileTime(out coarseBefore);
      uint code=Native.PdhCollectQueryDataWithTime(query,out ft);
      Native.GetSystemTimeAsFileTime(out coarseAfter);Anchor b=Anchor.Read();
      // PDH timestamp refers to first counter, not every counter. Bracket full collection.
      Anchor previous=last,previousBefore=lastBefore;last=b;lastBefore=a;
      bool bracket=a.Valid&&b.Valid&&a.Frequency==b.Frequency&&b.Before>=a.After&&b.After>=a.Before;
      double collectWidth=bracket?(b.After-a.Before)*1000.0/a.Frequency:Double.PositiveInfinity;
      bool providerInBracket=bracket&&code==0&&ft>=Math.Min(a.FileTime,b.FileTime)-100000&&ft<=Math.Max(a.FileTime,b.FileTime)+100000;
      // Keep the native bracket and status; actual source/UTC calibration is a separate gate.
      bool localWallContinuous=bracket&&Anchor.Continuous(a,b,IntervalTracker.StepToleranceMs);
      string providerMode=ProviderClock.Mode(ft,a,b,coarseBefore,coarseAfter,bracket&&code==0);
      var rawStamps=new Dictionary<string,RawStamp>();
      bool requiredRawValid=true;
      foreach(string key in new[]{"cpu.totalPct","disk.readOpsPerSec","disk.writeOpsPerSec","mem.availableMB"}){
        IntPtr handle;
        if(!handles.TryGetValue(key,out handle)){requiredRawValid=false;rawStamps.Add(key,new RawStamp(0xffffffff,0,null,"REJECTED"));continue;}
        Native.RawValue value;uint type;uint rc=Native.PdhRawTyped(handle,out type,out value);
        long frequency;uint fc=Native.PdhGetCounterTimeBase(handle,out frequency);
        bool good=bracket&&rc==0&&(value.Status==0||value.Status==1)&&value.FileTime>0;
        string mode;
        if(key.StartsWith("disk."))mode=good&&fc==0&&RateClock.RateType(type)&&value.First>=0&&RateClock.Exact(value.Second,frequency,a,b)?"QPC_RATE_WITNESS":"REJECTED";
        else if(key=="mem.availableMB")mode=good?"CONTEXT_REFERENCE_ONLY":"REJECTED";
        else mode=ProviderClock.Mode(value.FileTime,a,b,coarseBefore,coarseAfter,good);
        rawStamps.Add(key,new RawStamp(rc,value.Status,rc==0?(long?)value.FileTime:null,mode,type,fc,rc==0?(long?)value.First:null,rc==0?(long?)value.Second:null,fc==0?(long?)frequency:null));
        if(mode=="REJECTED")requiredRawValid=false;
      }
      Interval interval=tracker.Accept(b,providerMode!="REJECTED"&&requiredRawValid&&localWallContinuous&&collectWidth<=IntervalTracker.MaxAnchorWidthMs);
      var metrics=new Dictionary<string,Metric>();
      foreach(var s in specs) {
        uint addCode;IntPtr handle;
        if(addFailures.TryGetValue(s.Key,out addCode)){metrics.Add(s.Key,new Metric("COUNTER_UNAVAILABLE",null,addCode));continue;}
        if(interval.State!="VALID_INTERVAL"){metrics.Add(s.Key,new Metric(interval.State,null,code));continue;}
        if(!handles.TryGetValue(s.Key,out handle)){metrics.Add(s.Key,new Metric("COUNTER_UNAVAILABLE",null,0));continue;}
        Native.FormatValue value;uint status=Native.PdhGetFormattedCounterValue(handle,0x00000200u|0x00008000u,IntPtr.Zero,out value);
        metrics.Add(s.Key,Metric.FromPdh(status,value.Status,value.Number,s.Min,s.Max,s.Scale));
      }
      if(interval.State=="VALID_INTERVAL"){
        metrics["disk.readMs"]=WithActivity(metrics["disk.readOpsPerSec"],metrics["disk.readMs"]);
        metrics["disk.writeMs"]=WithActivity(metrics["disk.writeOpsPerSec"],metrics["disk.writeMs"]);
      }
      return new Snapshot(session,checked(++seq),previousBefore,previous,a,b,interval,providerMode!="REJECTED"?(long?)ft:null,metrics,code,code==0?(long?)ft:null,providerInBracket,localWallContinuous,bracket,bracket?(double?)collectWidth:null,coarseBefore,coarseAfter,providerMode,rawStamps);
    }
    public void Dispose(){if(!disposed){disposed=true;Native.PdhCloseQuery(query);}}
  }
  internal static class NativeFixtureProgram {
    private static int passed,failed;
    private static void Check(string name,Func<bool> test){try{if(!test())throw new Exception("assertion");passed++;Console.WriteLine("PASS "+name);}catch(Exception e){failed++;Console.WriteLine("FAIL "+name+" "+e.GetType().Name);}}
    private static Anchor A(long t,long ftOffset=0,long width=0,long freq=1000){return new Anchor(t,t+width,133000000000000000L+t*10000+ftOffset,freq);}
    private static bool Throws(Action a){try{a();return false;}catch(ArgumentException){return true;}}
    internal static int Main(string[] args) {
      // Explicitly no native/live execution, even if invoked with arbitrary arguments.
      if(args.Length!=1||args[0]!="--self-test"){Console.Error.WriteLine("PREPARATION_ONLY: --self-test; live collection not admitted.");return 64;}
      Check("interop layout double offset",()=>Marshal.OffsetOf(typeof(Native.FormatValue),"Number").ToInt32()==8&&Marshal.SizeOf(typeof(Native.FormatValue))==16);
      Check("valid PDH status 0",()=>Metric.FromPdh(0,0,55,0,100,1).Value==55);
      Check("valid PDH status 1",()=>Metric.FromPdh(0,1,55,0,100,1).Quality=="VALID");
      Check("invalid CStatus not zero",()=>Metric.FromPdh(0,0xc0000bc6,0,0,100,1).Value==null);
      Check("failed API status not zero",()=>Metric.FromPdh(0xc0000bc6,0,0,0,100,1).Value==null);
      Check("NaN rejected",()=>Metric.FromPdh(0,0,Double.NaN,0,100,1).Value==null);
      Check("infinity rejected",()=>Metric.FromPdh(0,0,Double.PositiveInfinity,0,100,1).Value==null);
      Check("negative rejected",()=>Metric.FromPdh(0,0,-1,0,100,1).Value==null);
      Check("CPU outside range rejected",()=>Metric.FromPdh(0,0,101,0,100,1).Value==null);
      Check("disk seconds to ms",()=>Metric.FromPdh(0,0,.025,0,1e9,1000).Value==25);
      Check("zero CPU valid",()=>Metric.FromPdh(0,0,0,0,100,1).Value==0);
      Check("idle disk latency unknown",()=>PdhAdapter.WithActivity(new Metric("VALID",0,0),new Metric("VALID",15,0)).Quality=="NO_IO");
      Check("read rate unknown",()=>PdhAdapter.WithActivity(new Metric("READ_FAILED",null,8),new Metric("VALID",15,0)).Quality=="ACTIVITY_UNKNOWN");
      Check("read with positive activity",()=>PdhAdapter.WithActivity(new Metric("VALID",3,0),new Metric("VALID",15,0)).Value==15);
      Check("active read invalid latency",()=>PdhAdapter.WithActivity(new Metric("VALID",3,0),new Metric("READ_FAILED",null,8)).Value==null);
      Check("first sample warmup",()=>new IntervalTracker().Accept(A(100),true).State=="WARMUP");
      Check("interval 1 sec",()=>{var t=new IntervalTracker();t.Accept(A(100),true);return t.Accept(A(1100),true).State=="VALID_INTERVAL";});
      Check("no faster than one second",()=>{var t=new IntervalTracker();t.Accept(A(100),true);return t.Accept(A(1099),true).State=="CADENCE_GAP";});
      Check("stall not interpolated",()=>{var t=new IntervalTracker();t.Accept(A(100),true);return t.Accept(A(1700),true).State=="CADENCE_GAP";});
      Check("clock forward step",()=>{var t=new IntervalTracker();t.Accept(A(100),true);return t.Accept(A(1100,10000000),true).State=="CLOCK_DISCONTINUITY";});
      Check("clock backward step",()=>{var t=new IntervalTracker();t.Accept(A(100),true);return t.Accept(A(1100,-10000000),true).State=="CLOCK_DISCONTINUITY";});
      Check("failed collection resets baseline",()=>{var t=new IntervalTracker();t.Accept(A(100),true);t.Accept(A(1100),false);return t.Accept(A(2100),true).State=="WARMUP";});
      Check("failed collection no fake interval",()=>new IntervalTracker().Accept(A(100),false).DurationMs==null);
      Check("wide anchor invalid",()=>new IntervalTracker().Accept(A(100,0,20),true).State=="INVALID_SOURCE");
      Check("inverted bracket rejected",()=>new IntervalTracker().Accept(new Anchor(100,90,1,1000),true).State=="INVALID_SOURCE");
      Check("frequency mismatch",()=>{var t=new IntervalTracker();t.Accept(A(100),true);return t.Accept(A(1100,0,0,2000),true).State=="CLOCK_DISCONTINUITY";});
      Check("clock overlap rejected",()=>Double.IsNaN(Anchor.ElapsedMs(A(100,0,5),A(103))));
      Check("gap changes segment",()=>{var t=new IntervalTracker();var a=t.Accept(A(100),true);var b=t.Accept(A(2100),true);return b.Segment>a.Segment;});
      Check("counter inventory includes all logical cores",()=>PdhAdapter.MakeSpecs(new uint[]{6,4},"C:").FindAll(x=>x.Key.StartsWith("cpu.logical.")).Count==10);
      Check("volume scoped path",()=>PdhAdapter.MakeSpecs(new uint[]{1},"D:").Exists(x=>x.Path==@"\LogicalDisk(D:)\Avg. Disk sec/Write"));
      Check("reject nonlocal volume path",()=>Throws(()=>PdhAdapter.MakeSpecs(new uint[]{1},"\\\\server")));
      Check("invalid group count",()=>Throws(()=>PdhAdapter.MakeSpecs(new uint[]{0},"C:")));
      Check("reject excessive group size",()=>Throws(()=>PdhAdapter.MakeSpecs(new uint[]{65},"C:")));
      Check("missing group inventory",()=>Throws(()=>PdhAdapter.MakeSpecs(null,"C:")));
      Check("separate per direction I/O",()=>PdhAdapter.MakeSpecs(new uint[]{1},"C:").Exists(x=>x.Key=="disk.readOpsPerSec")&&PdhAdapter.MakeSpecs(new uint[]{1},"C:").Exists(x=>x.Key=="disk.writeOpsPerSec"));
      Check("oversized topology rejected",()=>Throws(()=>PdhAdapter.MakeSpecs(new uint[]{64,64,64,64,64},"C:"))); Console.WriteLine("RESULT "+passed+"/"+(passed+failed)+" FAIL="+failed+" NATIVE_CALLS=0");
      return failed==0?0:1;
    }
  }
}