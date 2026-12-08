// OBS-SAT C09. Native timestamp anchor helper, disposable Windows only.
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
  internal static class ContemporaneousLab {
    const string Scope="OBS-SAT-C09-CONTEMPORANEOUS-ISOLATED";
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
    static int Block(string block,string condition){
      int cores=(int)Native.GetActiveProcessorCount(0);
      if(Native.GetActiveProcessorGroupCount()!=1||cores<2||cores>4)throw new InvalidOperationException("lab topology must be 2-4 logical processors in one group");
      bool pressure=condition=="pressure";Anchor workerStart=null,workerEnd=null;long iterations=0;
      Thread worker=null;Exception workerError=null;
      using(var stop=new ManualResetEvent(false))using(var ready=new ManualResetEvent(false)){
        try{

          Thread.Sleep(250);
          string volume=Path.GetPathRoot(Environment.SystemDirectory).Substring(0,2).ToUpperInvariant();
          using(var adapter=new PdhAdapter(volume)){
            Anchor prior=null;
            // Three fixed preflight captures, one boundary, three measured intervals.
            // Start load only after preflight #3; no measured interval may be dropped.
            for(int i=0;i<7;i++){
              if(i==3&&pressure){
            worker=new Thread(()=>{
              try{
                workerStart=Anchor.Read();var sw=Stopwatch.StartNew();ready.Set();
                while(!stop.WaitOne(0)&&sw.ElapsedMilliseconds<6000){
                  long until=Math.Min(6000,sw.ElapsedMilliseconds+80);
                  while(sw.ElapsedMilliseconds<until&&!stop.WaitOne(0)){Thread.SpinWait(128);iterations++;}
                  stop.WaitOne((int)Math.Min(20,Math.Max(0,6000-sw.ElapsedMilliseconds)));
                }
                workerEnd=Anchor.Read();
              }catch(Exception e){workerError=e;ready.Set();}
            });worker.IsBackground=true;worker.Start();
            if(!ready.WaitOne(1000)||workerError!=null||workerStart==null)throw new InvalidOperationException("load readiness");
          }
              WaitNext(prior);
              Anchor rb=Anchor.Read();ulong idle,kernel,user;
              if(!GetSystemTimes(out idle,out kernel,out user))throw new InvalidOperationException("reference read");
              Anchor ra=Anchor.Read();Snapshot s=adapter.Collect();prior=s.CurrentAfter;
              var metrics=new Dictionary<string,object>();
              foreach(var kv in s.Metrics)metrics.Add(kv.Key,new {quality=kv.Value.Quality,value=kv.Value.Value,code=kv.Value.NativeCode});
              Emit(new {schema="obs-sat-c09-sample/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),block=block,condition=condition,phase=i<3?"PREFLIGHT":i==3?"MEASUREMENT_BOUNDARY":"MEASURED_END",cores=cores,seq=s.Sequence,session=s.Session,segment=s.Interval.Segment,state=s.Interval.State,durationMs=s.Interval.DurationMs,collectStatus=s.CollectStatus,provider=s.ProviderFileTime.HasValue?D(s.ProviderFileTime.Value):null,prevBefore=A(s.PreviousBefore),prevAfter=A(s.PreviousAfter),currentBefore=A(s.CurrentBefore),currentAfter=A(s.CurrentAfter),reference=new {before=A(rb),after=A(ra),idle=U(idle),kernel=U(kernel),user=U(user)},metrics=metrics});
            }
          }
        }finally{
          stop.Set();if(worker!=null&&!worker.Join(1000))throw new InvalidOperationException("load stop timeout");
        }
        if(workerError!=null)throw new InvalidOperationException("load failed");
        Emit(new {schema="obs-sat-c09-block-done/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),block=block,condition=condition,cores=cores,workerStart=A(workerStart),workerEnd=A(workerEnd),iterations=iterations,workerStopped=worker==null||!worker.IsAlive});
      }
      return 0;
    }

    static int Main(string[] args){
      if(args.Length==1&&args[0]=="--self-test"){
        int p=0;if(D(133000000000000001L)=="133000000000000001")p++;
        if(!Guard(k=>null,true,true))p++;if(!Guard(k=>"x",true,true))p++;if(!Guard(k=>null,false,true))p++;
        Console.WriteLine("RESULT "+p+"/4 FAIL="+(4-p)+" NATIVE_CALLS=0");return p==4?0:1;
      }
      if(!Guard(Environment.GetEnvironmentVariable,Environment.OSVersion.Platform==PlatformID.Win32NT,Environment.Is64BitProcess)){Console.Error.WriteLine("BLOCKED_UNADMITTED_LAB");return 64;}
      if(args.Length==3&&args[0]=="--sample-block"&&Regex.IsMatch(args[1],"^C09-[1-8]$")&&(args[2]=="idle"||args[2]=="pressure")){try{return Block(args[1],args[2]);}catch(Exception e){Console.Error.WriteLine("BLOCK_FAIL "+e.GetType().Name+" "+e.Message);return 2;}}
      if(args.Length!=1||args[0]!="--anchor"){Console.Error.WriteLine("INVALID_MODE");return 64;}
      try{
        ulong bootBefore=GetTickCount64();Anchor a=Anchor.Read();ulong bootAfter=GetTickCount64();
        if(!a.Valid||a.WidthMs>10||bootAfter<bootBefore)throw new InvalidOperationException("invalid native anchor");
        var result=new {schema="obs-sat-c09-native-anchor/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),qpcBefore=D(a.Before),qpcAfter=D(a.After),frequency=D(a.Frequency),fileTime100ns=D(a.FileTime),uptimeBeforeMs=bootBefore.ToString(CultureInfo.InvariantCulture),uptimeAfterMs=bootAfter.ToString(CultureInfo.InvariantCulture),widthMs=a.WidthMs};
        Console.WriteLine(new JavaScriptSerializer().Serialize(result));return 0;
      }catch(Exception e){Console.Error.WriteLine("ANCHOR_FAIL "+e.GetType().Name);return 1;}
    }
  }
}