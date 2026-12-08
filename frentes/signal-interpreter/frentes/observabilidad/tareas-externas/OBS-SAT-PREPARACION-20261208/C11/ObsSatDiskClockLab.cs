// OBS-SAT C11. Native timestamp anchor helper, disposable Windows only.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
namespace ObsSat.Preparation {
  internal static class FactorLab {
    const string Scope="OBS-SAT-C11-PDH-CLOCK-ISOLATED";
    [DllImport("kernel32.dll",ExactSpelling=true)] static extern ulong GetTickCount64();
    static string E(string k){return Environment.GetEnvironmentVariable(k)??"";}
    static bool Guard(Func<string,string> get,bool win,bool x64){
      string sha=get("GITHUB_SHA")??"";
      return win&&x64&&get("GITHUB_ACTIONS")=="true"&&get("RUNNER_ENVIRONMENT")=="github-hosted"&&get("RUNNER_OS")=="Windows"&&get("OBS_SAT_LAB_SCOPE")==Scope&&Regex.IsMatch(sha,"^[0-9a-f]{40}$")&&sha==get("OBS_SAT_EXPECTED_SHA")&&String.IsNullOrEmpty(get("GH_TOKEN"))&&Regex.IsMatch(get("GITHUB_RUN_ID")??"","^[0-9]+$");
    }
    static string D(long n){return n.ToString(CultureInfo.InvariantCulture);}

    [DllImport("kernel32.dll",ExactSpelling=true)]
    [return:MarshalAs(UnmanagedType.Bool)]
    static extern bool GetSystemTimes(out ulong idle,out ulong kernel,out ulong user);
    static string U(ulong n){return n.ToString(CultureInfo.InvariantCulture);}
    static object A(Anchor a){return a==null?null:new {before=D(a.Before),after=D(a.After),frequency=D(a.Frequency),fileTime=D(a.FileTime),widthMs=a.WidthMs};}
    static readonly JavaScriptSerializer Serializer=new JavaScriptSerializer();
    static void Emit(object obj){Console.WriteLine(Serializer.Serialize(obj));Console.Out.Flush();}
    static void WaitNext(Anchor prior){
      if(prior==null)return;
      double elapsed;
      while((elapsed=(Stopwatch.GetTimestamp()-prior.After)*1000.0/Stopwatch.Frequency)<1050){
        Thread.Sleep(Math.Max(1,Math.Min(50,(int)Math.Ceiling(1050-elapsed))));
      }
    }

    const int WorkerMs=6000, MemoryMiB=512, DiskChunk=262144, DiskMax=64*1024*1024, DiskSlots=64;
    static bool FactorOk(string f){return f=="disk";}
    [StructLayout(LayoutKind.Sequential)]
    struct MemStatus {
      internal uint Length,Load;
      internal ulong TotalPhys,AvailPhys,TotalPage,AvailPage,TotalVirtual,AvailVirtual,AvailExtendedVirtual;
    }
    [DllImport("kernel32.dll",SetLastError=true)]
    [return:MarshalAs(UnmanagedType.Bool)]
    static extern bool GlobalMemoryStatusEx(ref MemStatus m);
    static double AvailableMB(){
      var m=new MemStatus{Length=(uint)Marshal.SizeOf(typeof(MemStatus))};
      if(!GlobalMemoryStatusEx(ref m))throw new InvalidOperationException("memory reference");
      return m.AvailPhys/1048576.0;
    }
    static string SafeLab(){
      string dir=Path.GetFullPath(E("OBS_SAT_LAB_DIR")),root=Path.GetFullPath(E("RUNNER_TEMP")).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
      if(!dir.StartsWith(root,StringComparison.OrdinalIgnoreCase)||!Directory.Exists(dir))throw new InvalidOperationException("lab path");
      if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException("lab reparse point");
      return dir;
    }
    sealed class Work {
      internal int Index;internal Thread Thread;internal Anchor Start,End;
      internal long Iterations,Bytes,Ops,AllocatedBytes;
      internal bool Cleanup=true;internal Exception Error;
    }
    static void Load(Work w,string factor,string lab,string block,ManualResetEvent stop,CountdownEvent ready){
      bool signaled=false;byte[] held=null;FileStream file=null;string ownedPath=null;bool created=false;
      var deadline=Stopwatch.StartNew();
      try{
        if(factor=="memory"){
          if(AvailableMB()<3072)throw new InvalidOperationException("memory reserve");
          held=new byte[MemoryMiB*1024*1024];
          for(int x=0;x<held.Length;x+=4096)held[x]=(byte)(1+(x/4096)%251);
          w.AllocatedBytes=held.LongLength;
        }
        if(factor=="disk"){
          string candidate=Path.Combine(lab,"disk-"+block+".bin");
          var drive=new DriveInfo(Path.GetPathRoot(lab));
          if(drive.DriveType!=DriveType.Fixed||drive.AvailableFreeSpace<2L*1024*1024*1024)throw new InvalidOperationException("disk reserve");
          file=new FileStream(candidate,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,DiskChunk,FileOptions.WriteThrough);
          ownedPath=candidate;created=true;
          held=new byte[DiskChunk];new Random(71208).NextBytes(held);
        }
        w.Start=Anchor.Read();ready.Signal();signaled=true;
        while(!stop.WaitOne(0)&&deadline.ElapsedMilliseconds<WorkerMs){
          if(factor=="cpu-high"){
            long until=Math.Min(WorkerMs,deadline.ElapsedMilliseconds+92);
            while(deadline.ElapsedMilliseconds<until&&!stop.WaitOne(0)){Thread.SpinWait(1024);w.Iterations++;}
            stop.WaitOne((int)Math.Min(8,Math.Max(0,WorkerMs-deadline.ElapsedMilliseconds)));
          }else if(factor=="memory"){
            // Keep the committed, touched allocation alive; do not continually allocate.
            stop.WaitOne((int)Math.Min(50,Math.Max(0,WorkerMs-deadline.ElapsedMilliseconds)));
          }else{
            if(Interlocked.Read(ref w.Bytes)+DiskChunk<=DiskMax){
              file.Position=(Interlocked.Read(ref w.Ops)%DiskSlots)*DiskChunk;
              file.Write(held,0,held.Length);file.Flush(true);
              Interlocked.Add(ref w.Bytes,DiskChunk);Interlocked.Increment(ref w.Ops);
            }
            stop.WaitOne((int)Math.Min(30,Math.Max(0,WorkerMs-deadline.ElapsedMilliseconds)));
          }
        }
        w.End=Anchor.Read();GC.KeepAlive(held);
      }catch(Exception e){w.Error=e;}
      finally{
        if(!signaled)ready.Signal();
        if(file!=null)try{file.Dispose();}catch(Exception e){w.Cleanup=false;if(w.Error==null)w.Error=e;}
        if(created)try{File.Delete(ownedPath);w.Cleanup=!File.Exists(ownedPath)&&w.Cleanup;}catch(Exception e){w.Cleanup=false;if(w.Error==null)w.Error=e;}
      }
    }

    static object Diagnostic(Snapshot s){
      return new {raw=s.RawProviderFileTime.HasValue?D(s.RawProviderFileTime.Value):null,inBracket=s.ProviderInBracket,wallContinuous=s.LocalWallContinuous,nativeBracket=s.NativeBracket,collectWidthMs=s.CollectWidthMs,coarseBefore=D(s.CoarseBefore),coarseAfter=D(s.CoarseAfter),mode=s.ProviderMode,rawStamps=s.RawStamps.ToDictionary(k=>k.Key,k=>(object)new {code=k.Value.Code,status=k.Value.Status,time=k.Value.Time.HasValue?D(k.Value.Time.Value):null,mode=k.Value.Mode})};
    }
    static int Calibrate(){
      string lab=SafeLab();string volume=Path.GetPathRoot(lab).Substring(0,2).ToUpperInvariant();
      for(int q=1;q<=2;q++)using(var adapter=new PdhAdapter(volume)){
        Anchor prior=null;
        for(int i=0;i<24;i++){
          // Fixed phase sweep. No clock changes, no tuning to observed failures.
          if(prior!=null){
            int goal=1050+(i%7)*7;
            while((Stopwatch.GetTimestamp()-prior.After)*1000.0/Stopwatch.Frequency<goal)Thread.Sleep(5);
          }
          Snapshot s=adapter.Collect();prior=s.CurrentAfter;
          Emit(new {schema="obs-sat-c11-calibration/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),factor="disk",query=q,seq=s.Sequence,session=s.Session,volume=volume,segment=s.Interval.Segment,state=s.Interval.State,durationMs=s.Interval.DurationMs,collectStatus=s.CollectStatus,currentBefore=A(s.CurrentBefore),currentAfter=A(s.CurrentAfter),provider=s.ProviderFileTime.HasValue?D(s.ProviderFileTime.Value):null,providerDiagnostic=Diagnostic(s)});
        }
      }
      return 0;
    }
    static int Block(string block,string condition){
      int cores=(int)Native.GetActiveProcessorCount(0);
      if(Native.GetActiveProcessorGroupCount()!=1||cores<2||cores>4)throw new InvalidOperationException("lab topology must be 2-4 logical processors in one group");
      string factor=E("OBS_SAT_FACTOR");if(!FactorOk(factor))throw new InvalidOperationException("factor");
      string lab=SafeLab();string volume=Path.GetPathRoot(lab).Substring(0,2).ToUpperInvariant();
      bool pressure=condition=="pressure";int count=pressure?(factor=="cpu-high"?cores:1):0;
      var workers=new List<Work>();
      using(var stop=new ManualResetEvent(false))using(var ready=new CountdownEvent(count)){
        try{

          Thread.Sleep(250);
          using(var adapter=new PdhAdapter(volume)){
            Anchor prior=null;
            // Three fixed preflight captures, one boundary, three measured intervals.
            // Start load only after preflight #3; no measured interval may be dropped.
            for(int i=0;i<7;i++){
              if(i==3&&pressure){
                for(int k=0;k<count;k++){
                  var w=new Work{Index=k};workers.Add(w);
                  w.Thread=new Thread(()=>Load(w,factor,lab,block,stop,ready));
                  w.Thread.IsBackground=true;if(factor=="cpu-high")w.Thread.Priority=ThreadPriority.BelowNormal;
                  w.Thread.Start();
                }
                if(!ready.Wait(1500)||workers.Any(w=>w.Error!=null||w.Start==null))throw new InvalidOperationException("load readiness");
              }
              WaitNext(prior);
              Anchor lb=Anchor.Read();
              long bytes=workers.Sum(w=>Interlocked.Read(ref w.Bytes)),ops=workers.Sum(w=>Interlocked.Read(ref w.Ops)),allocated=workers.Sum(w=>Interlocked.Read(ref w.AllocatedBytes));
              Anchor la=Anchor.Read();
              Anchor mb=Anchor.Read();double availableRefMB=AvailableMB();Anchor ma=Anchor.Read();
              Anchor rb=Anchor.Read();ulong idle,kernel,user;
              if(!GetSystemTimes(out idle,out kernel,out user))throw new InvalidOperationException("reference read");
              Anchor ra=Anchor.Read();Snapshot s=adapter.Collect();prior=s.CurrentAfter;
              var metrics=new Dictionary<string,object>();
              foreach(var kv in s.Metrics)metrics.Add(kv.Key,new {quality=kv.Value.Quality,value=kv.Value.Value,code=kv.Value.NativeCode});
              Emit(new {schema="obs-sat-c11-sample/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),block=block,condition=condition,factor=factor,volume=volume,availableRefMB=availableRefMB,memoryReference=new {before=A(mb),after=A(ma)},loadReference=new {before=A(lb),after=A(la)},loadBytes=D(bytes),loadOps=D(ops),allocatedBytes=D(allocated),phase=i<3?"PREFLIGHT":i==3?"MEASUREMENT_BOUNDARY":"MEASURED_END",cores=cores,seq=s.Sequence,session=s.Session,segment=s.Interval.Segment,state=s.Interval.State,durationMs=s.Interval.DurationMs,collectStatus=s.CollectStatus,provider=s.ProviderFileTime.HasValue?D(s.ProviderFileTime.Value):null,providerDiagnostic=Diagnostic(s),prevBefore=A(s.PreviousBefore),prevAfter=A(s.PreviousAfter),currentBefore=A(s.CurrentBefore),currentAfter=A(s.CurrentAfter),reference=new {before=A(rb),after=A(ra),idle=U(idle),kernel=U(kernel),user=U(user)},metrics=metrics});
            }
          }
        }finally{
          stop.Set();
          foreach(var w in workers)if(!w.Thread.Join(1500))throw new InvalidOperationException("load stop timeout");
        }
        if(workers.Any(w=>w.Error!=null||!w.Cleanup))throw new InvalidOperationException("load failure or cleanup");
        Emit(new {schema="obs-sat-c11-block-done/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),block=block,condition=condition,factor=factor,cores=cores,volume=volume,workers=workers.Select(w=>new {index=w.Index,start=A(w.Start),end=A(w.End),iterations=D(w.Iterations),bytes=D(w.Bytes),ops=D(w.Ops),allocatedBytes=D(w.AllocatedBytes),cleanup=w.Cleanup,stopped=!w.Thread.IsAlive}).ToArray(),workerStopped=workers.All(w=>!w.Thread.IsAlive&&w.Cleanup)});

      }
      return 0;
    }

    static int Main(string[] args){
      if(args.Length==1&&args[0]=="--self-test"){
        int p=0;if(D(133000000000000001L)=="133000000000000001")p++;
        if(!Guard(k=>null,true,true))p++;if(!Guard(k=>"x",true,true))p++;if(!Guard(k=>null,false,true))p++;
        if(!FactorOk("cpu-high")&&!FactorOk("memory")&&FactorOk("disk")&&!FactorOk("unknown"))p++;if(MemoryMiB==512&&DiskMax==64*1024*1024&&DiskSlots*DiskChunk==16*1024*1024&&WorkerMs==6000)p++;
        if(Marshal.SizeOf(typeof(Native.RawValue))==40&&Marshal.OffsetOf(typeof(Native.RawValue),"TimeLow").ToInt32()==4&&Marshal.OffsetOf(typeof(Native.RawValue),"First").ToInt32()==16)p++;
        var ca=new Anchor(100,100,133000000000200000L,1000);var cb=new Anchor(101,101,133000000000210000L,1000);
        if(ProviderClock.Mode(ca.FileTime-150000,ca,cb,ca.FileTime-150000,ca.FileTime-150000,true)=="EXACT_COARSE_WITNESS")p++;
        if(ProviderClock.Mode(ca.FileTime-150000,ca,cb,ca.FileTime-149999,ca.FileTime-149999,true)=="REJECTED")p++;
        if(ProviderClock.Mode(ca.FileTime-210000,ca,cb,ca.FileTime-210000,ca.FileTime-210000,true)=="REJECTED")p++;
        Console.WriteLine("RESULT "+p+"/10 FAIL="+(10-p)+" NATIVE_CALLS=0");return p==10?0:1;
      }
      if(!Guard(Environment.GetEnvironmentVariable,Environment.OSVersion.Platform==PlatformID.Win32NT,Environment.Is64BitProcess)){Console.Error.WriteLine("BLOCKED_UNADMITTED_LAB");return 64;}
      if(!FactorOk(E("OBS_SAT_FACTOR"))){Console.Error.WriteLine("INVALID_FACTOR");return 64;}
      if(args.Length==1&&args[0]=="--calibrate"){try{return Calibrate();}catch(Exception e){Console.Error.WriteLine("CALIBRATION_FAIL "+e.GetType().Name+" "+e.Message);return 2;}}
      if(args.Length==3&&args[0]=="--sample-block"&&Regex.IsMatch(args[1],"^C11-[1-8]$")&&(args[2]=="idle"||args[2]=="pressure")){try{return Block(args[1],args[2]);}catch(Exception e){Console.Error.WriteLine("BLOCK_FAIL "+e.GetType().Name+" "+e.Message);return 2;}}
      if(args.Length!=1||args[0]!="--anchor"){Console.Error.WriteLine("INVALID_MODE");return 64;}
      try{
        ulong bootBefore=GetTickCount64();Anchor a=Anchor.Read();ulong bootAfter=GetTickCount64();
        if(!a.Valid||a.WidthMs>10||bootAfter<bootBefore)throw new InvalidOperationException("invalid native anchor");
        var result=new {schema="obs-sat-c11-native-anchor/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),factor=E("OBS_SAT_FACTOR"),qpcBefore=D(a.Before),qpcAfter=D(a.After),frequency=D(a.Frequency),fileTime100ns=D(a.FileTime),uptimeBeforeMs=bootBefore.ToString(CultureInfo.InvariantCulture),uptimeAfterMs=bootAfter.ToString(CultureInfo.InvariantCulture),widthMs=a.WidthMs};
        Console.WriteLine(new JavaScriptSerializer().Serialize(result));return 0;
      }catch(Exception e){Console.Error.WriteLine("ANCHOR_FAIL "+e.GetType().Name);return 1;}
    }
  }
}