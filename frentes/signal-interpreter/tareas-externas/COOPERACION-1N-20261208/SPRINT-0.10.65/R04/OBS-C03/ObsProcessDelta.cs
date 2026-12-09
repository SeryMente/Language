// OBS .65 R04 C03: process-source supplement to the existing OBS-SAT PDH adapter.
// No installation, service, Chrome attach, profile, command line inspection, or external IO.
// The executable permits only pure tests and a bounded fixture of its own two processes.
// Production collection is not enabled. Direct process totals are not SI component CPU.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

namespace ObsSat.Preparation {
  internal sealed class ProcessPoint {
    internal int Pid,ParentPid;
    internal long Birth,ParentBirth,Cpu100ns,ReadBytes,WriteBytes,WorkingBytes,PrivateBytes;
    internal long BeginQpc,EndQpc,UtcFileTime;
    internal bool Valid,ParentVerified,IoValid,MemoryValid;
    internal string Id {get{return Pid.ToString(CultureInfo.InvariantCulture)+":"+Birth.ToString(CultureInfo.InvariantCulture);}}
  }
  internal sealed class ProcessCut {
    internal string Source,Root;
    internal long Sequence,Frequency,BeginQpc,EndQpc,UtcFileTime;
    internal int LogicalProcessors;
    internal bool InventoryComplete;
    internal List<ProcessPoint> Rows=new List<ProcessPoint>();
  }
  internal sealed class ProcessResult {
    internal string Status,Reason;
    internal int Matched,Missing,New,Reused,UnknownEdges;
    internal double? IntervalMs,CoreEquivalentPct,MachineCapacityPct,ReadBytesPerSec,WriteBytesPerSec;
    internal long? WorkingBytes,PrivateBytes;
  }
  internal static class ProcessDelta {
    static ProcessResult Fail(string why){return new ProcessResult{Status="UNKNOWN",Reason=why};}
    static bool ValidPoint(ProcessPoint r,ProcessCut c){
      return r!=null&&r.Valid&&r.Pid>0&&r.Birth>0&&r.Cpu100ns>=0&&r.BeginQpc>=c.BeginQpc&&r.EndQpc>=r.BeginQpc&&r.EndQpc<=c.EndQpc&&r.UtcFileTime>0&&r.UtcFileTime>=r.Birth;
    }
    static bool ValidCut(ProcessCut c){
      if(c==null||String.IsNullOrEmpty(c.Source)||String.IsNullOrEmpty(c.Root)||c.Sequence<1||c.Frequency<=0||c.BeginQpc<0||c.EndQpc<c.BeginQpc||c.UtcFileTime<=0||c.LogicalProcessors<1||c.LogicalProcessors>256||c.Rows==null||c.Rows.Count<1||c.Rows.Count>256)return false;
      if((c.EndQpc-c.BeginQpc)*1000.0/c.Frequency>25)return false;
      if(c.Rows.Any(r=>!ValidPoint(r,c))||c.Rows.Select(r=>r.Pid).Distinct().Count()!=c.Rows.Count)return false;
      return c.Rows.Count(r=>r.Id==c.Root)==1;
    }
    static bool ReachesRoot(ProcessPoint p,Dictionary<int,ProcessPoint> map,string root){
      var seen=new HashSet<int>();
      while(p!=null){
        if(p.Id==root)return true;
        if(!seen.Add(p.Pid)||!p.ParentVerified||p.ParentPid<=0||p.ParentBirth<=0)return false;
        ProcessPoint parent;
        if(!map.TryGetValue(p.ParentPid,out parent)||parent.Birth!=p.ParentBirth||parent.Birth>p.Birth)return false;
        p=parent;
      }return false;
    }
    internal static ProcessResult Compare(ProcessCut a,ProcessCut b){
      if(!ValidCut(a)||!ValidCut(b))return Fail("INVALID_OR_UNBOUNDED_SOURCE");
      if(a.Source!=b.Source||a.Root!=b.Root||a.Frequency!=b.Frequency||a.LogicalProcessors!=b.LogicalProcessors||b.Sequence!=a.Sequence+1||b.BeginQpc<=a.EndQpc)return Fail("SOURCE_ROOT_TOPOLOGY_OR_SEQUENCE_CHANGED");
      double ms=((b.BeginQpc-a.BeginQpc)+(b.EndQpc-b.BeginQpc)*0.5-(a.EndQpc-a.BeginQpc)*0.5)*1000.0/a.Frequency;
      double utc=(b.UtcFileTime-a.UtcFileTime)/10000.0;
      double uncertainty=((a.EndQpc-a.BeginQpc)+(b.EndQpc-b.BeginQpc))*500.0/a.Frequency;
      if(ms<1000||ms>1500||Math.Abs(utc-ms)>10+uncertainty)return Fail("CADENCE_OR_CLOCK_DISCONTINUITY");
      var old=a.Rows.ToDictionary(x=>x.Pid);var cur=b.Rows.ToDictionary(x=>x.Pid);
      var result=new ProcessResult{Status="PARTIAL",Reason="INVENTORY_OR_CONTINUITY_INCOMPLETE",IntervalMs=ms};
      var prevIds=new HashSet<string>(a.Rows.Select(x=>x.Id));
      var nextIds=new HashSet<string>(b.Rows.Select(x=>x.Id));
      result.Missing=prevIds.Except(nextIds).Count();result.New=nextIds.Except(prevIds).Count();
      result.Reused=b.Rows.Count(x=>old.ContainsKey(x.Pid)&&old[x.Pid].Birth!=x.Birth);
      double cpu=0,read=0,write=0;long working=0,priv=0;bool io=true,mem=true,badCounter=false;
      foreach(var x in a.Rows)if(!ReachesRoot(x,old,a.Root))result.UnknownEdges++;
      foreach(var y in b.Rows){
        if(!ReachesRoot(y,cur,b.Root)){result.UnknownEdges++;continue;}
        ProcessPoint x;
        if(!old.TryGetValue(y.Pid,out x)||x.Birth!=y.Birth||!ReachesRoot(x,old,a.Root))continue;
        if(y.Cpu100ns<x.Cpu100ns){badCounter=true;continue;}
        // Use per-process bracket midpoints, not browser or collector wall time.
        double elapsed=((y.BeginQpc-x.BeginQpc)+(y.EndQpc-y.BeginQpc)*0.5-(x.EndQpc-x.BeginQpc)*0.5)*1000.0/a.Frequency;
        if(elapsed<975||elapsed>1525){badCounter=true;continue;}
        double share=(y.Cpu100ns-x.Cpu100ns)/10000.0/elapsed*100.0;
        if(Double.IsNaN(share)||Double.IsInfinity(share)||share<0||share>a.LogicalProcessors*100.0+5){badCounter=true;continue;}
        result.Matched++;cpu+=share;
        if(!x.IoValid||!y.IoValid||x.ReadBytes<0||x.WriteBytes<0||y.ReadBytes<x.ReadBytes||y.WriteBytes<x.WriteBytes)io=false;
        else{read+=(y.ReadBytes-x.ReadBytes)*1000.0/elapsed;write+=(y.WriteBytes-x.WriteBytes)*1000.0/elapsed;}
        if(!y.MemoryValid||y.WorkingBytes<0||y.PrivateBytes<0)mem=false;
        else try{checked{working+=y.WorkingBytes;priv+=y.PrivateBytes;}}catch(OverflowException){mem=false;}
      }
      // Do not report a complete tree total from survivor-only samples. Short-lived
      // descendants between snapshots cannot be detected; explicit source coverage required.
      bool complete=a.InventoryComplete&&b.InventoryComplete&&result.Missing==0&&result.New==0&&result.Reused==0&&result.UnknownEdges==0&&!badCounter&&result.Matched==a.Rows.Count&&result.Matched==b.Rows.Count&&cpu<=a.LogicalProcessors*100.0+5;
      if(complete){
        result.Status="DIRECT_STABLE_SET";result.Reason="VERIFIED_MATCHED_PROCESS_SET_NOT_COMPONENT_ATTRIBUTION";
        result.CoreEquivalentPct=cpu;result.MachineCapacityPct=Math.Min(100,cpu/a.LogicalProcessors);
        if(io){result.ReadBytesPerSec=read;result.WriteBytesPerSec=write;}
        if(mem){result.WorkingBytes=working;result.PrivateBytes=priv;}
      }
      return result;
    }
  }
  internal static class ProcessFixtureReader {
    [StructLayout(LayoutKind.Sequential)] struct IoCounters {internal ulong ReadOps,WriteOps,OtherOps,ReadBytes,WriteBytes,OtherBytes;}
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct Entry {
      internal uint Size,Usage,Pid;internal UIntPtr Heap;internal uint Module,Threads,Parent;internal int Priority;internal uint Flags;
      [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] internal string Name;
    }
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool Process32FirstW(IntPtr h,ref Entry e);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool Process32NextW(IntPtr h,ref Entry e);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll",SetLastError=true)] [return:MarshalAs(UnmanagedType.Bool)] static extern bool GetProcessIoCounters(IntPtr h,out IoCounters c);
    static Dictionary<int,int> OwnParents(HashSet<int> ids){
      var map=new Dictionary<int,int>();IntPtr h=CreateToolhelp32Snapshot(2,0);
      if(h==new IntPtr(-1))return map;
      try{
        Entry e=new Entry();e.Size=(uint)Marshal.SizeOf(typeof(Entry));
        if(Process32FirstW(h,ref e))do{
          // Only retain relationship for the fixture's explicit owned PIDs.
          // No name, arguments, handles, unrelated PID, or other process metadata exported.
          if(e.Pid<=Int32.MaxValue&&ids.Contains((int)e.Pid)&&e.Parent<=Int32.MaxValue&&ids.Contains((int)e.Parent))map[(int)e.Pid]=(int)e.Parent;
          if(map.Count==ids.Count-1)break;
          e.Size=(uint)Marshal.SizeOf(typeof(Entry));
        }while(Process32NextW(h,ref e));
      }finally{CloseHandle(h);}return map;
    }
    internal static ProcessCut CaptureOwned(string source,Process root,Process child,long seq){
      if(root==null||child==null||root.Id!=Process.GetCurrentProcess().Id||root.Id==child.Id)throw new InvalidOperationException("fixture ownership invalid");
      var ids=new HashSet<int>{root.Id,child.Id};var parents=OwnParents(ids);
      var c=new ProcessCut{Source=source,Sequence=seq,Frequency=Stopwatch.Frequency,LogicalProcessors=Environment.ProcessorCount,InventoryComplete=false};
      var anchor=Anchor.Read();c.BeginQpc=anchor.Before;c.UtcFileTime=anchor.FileTime;
      foreach(Process p in new[]{root,child}){
        var a=Anchor.Read();var r=new ProcessPoint{Pid=p.Id,BeginQpc=a.Before,UtcFileTime=a.FileTime};
        try{
          p.Refresh();r.Birth=p.StartTime.ToUniversalTime().ToFileTimeUtc();r.Cpu100ns=p.TotalProcessorTime.Ticks;
          r.WorkingBytes=p.WorkingSet64;r.PrivateBytes=p.PrivateMemorySize64;r.MemoryValid=true;
          IoCounters io;if(GetProcessIoCounters(p.Handle,out io)&&io.ReadBytes<=Int64.MaxValue&&io.WriteBytes<=Int64.MaxValue){r.ReadBytes=(long)io.ReadBytes;r.WriteBytes=(long)io.WriteBytes;r.IoValid=true;}
          r.Valid=!p.HasExited&&p.StartTime.ToUniversalTime().ToFileTimeUtc()==r.Birth;
        }catch{r.Valid=false;}
        r.EndQpc=Anchor.Read().After;c.Rows.Add(r);
      }
      c.EndQpc=Anchor.Read().After;c.Root=c.Rows[0].Id;
      int parent;
      if(parents.TryGetValue(child.Id,out parent)&&parent==root.Id&&c.Rows[0].Birth<=c.Rows[1].Birth){
        c.Rows[1].ParentPid=parent;c.Rows[1].ParentBirth=c.Rows[0].Birth;c.Rows[1].ParentVerified=true;
      }
      // Explicit fixed two-process fixture, not a proof of complete Chrome tree coverage.
      c.InventoryComplete=c.Rows.All(x=>x.Valid)&&c.Rows[1].ParentVerified;
      return c;
    }
  }
  internal static class ProcessProgram {
    static int pass,fail;
    static void Check(string name,Func<bool> f){try{if(!f())throw new Exception("assertion");pass++;Console.WriteLine("PASS "+name);}catch(Exception e){fail++;Console.WriteLine("FAIL "+name+" "+e.GetType().Name);}}
    static ProcessCut C(long n){
      var c=new ProcessCut{Source="fixture",Root="10:100000",Sequence=n,Frequency=1000,LogicalProcessors=4,BeginQpc=n*1100,EndQpc=n*1100+10,UtcFileTime=133000000000000000L+n*11000000,InventoryComplete=true};
      c.Rows.Add(new ProcessPoint{Pid=10,Birth=100000,Cpu100ns=n*1100000,ReadBytes=n*100,WriteBytes=n*50,WorkingBytes=100,PrivateBytes=80,BeginQpc=c.BeginQpc+1,EndQpc=c.BeginQpc+2,UtcFileTime=c.UtcFileTime,Valid=true,IoValid=true,MemoryValid=true});
      c.Rows.Add(new ProcessPoint{Pid=11,ParentPid=10,ParentBirth=100000,Birth=200000,Cpu100ns=n*2200000,ReadBytes=n*200,WriteBytes=n*100,WorkingBytes=200,PrivateBytes=160,BeginQpc=c.BeginQpc+3,EndQpc=c.BeginQpc+4,UtcFileTime=c.UtcFileTime,Valid=true,IoValid=true,MemoryValid=true,ParentVerified=true});
      return c;
    }
    static int Tests(){
      Check("complete matched set 30% one core equivalent, 7.5% machine",()=>{var r=ProcessDelta.Compare(C(1),C(2));return r.Status=="DIRECT_STABLE_SET"&&Math.Abs(r.CoreEquivalentPct.Value-30)<.0001&&Math.Abs(r.MachineCapacityPct.Value-7.5)<.0001&&r.Matched==2;});
      Check("separate read/write transfer rates and memory",()=>{var r=ProcessDelta.Compare(C(1),C(2));return Math.Abs(r.ReadBytesPerSec.Value-300/1.1)<.0001&&Math.Abs(r.WriteBytesPerSec.Value-150/1.1)<.0001&&r.WorkingBytes==300&&r.PrivateBytes==240;});
      Check("PID reuse prevents attribution",()=>{var a=C(1);var b=C(2);b.Rows[1].Birth++;var r=ProcessDelta.Compare(a,b);return r.Status=="PARTIAL"&&r.Reused==1&&r.CoreEquivalentPct==null;});
      Check("parent birth mismatch",()=>{var b=C(2);b.Rows[1].ParentBirth++;return ProcessDelta.Compare(C(1),b).UnknownEdges==1&&ProcessDelta.Compare(C(1),b).CoreEquivalentPct==null;});
      Check("unverified relationship",()=>{var b=C(2);b.Rows[1].ParentVerified=false;return ProcessDelta.Compare(C(1),b).Status=="PARTIAL";});
      Check("parent born after child impossible",()=>{var b=C(2);b.Rows[1].Birth=99999;return ProcessDelta.Compare(C(1),b).UnknownEdges>0;});
      Check("cycle rejected",()=>{var b=C(2);b.Rows[1].ParentPid=11;b.Rows[1].ParentBirth=b.Rows[1].Birth;return ProcessDelta.Compare(C(1),b).UnknownEdges>0;});
      Check("new process invalidates stable total",()=>{var b=C(2);b.Rows.Add(new ProcessPoint{Pid=12,ParentPid=10,ParentBirth=100000,Birth=300000,Cpu100ns=0,BeginQpc=b.BeginQpc+5,EndQpc=b.BeginQpc+6,UtcFileTime=b.UtcFileTime,Valid=true,ParentVerified=true});return ProcessDelta.Compare(C(1),b).New==1&&ProcessDelta.Compare(C(1),b).CoreEquivalentPct==null;});
      Check("exited process not assumed zero",()=>{var b=C(2);b.Rows.RemoveAt(1);var r=ProcessDelta.Compare(C(1),b);return r.Missing==1&&r.CoreEquivalentPct==null;});
      Check("unproved inventory incomplete",()=>{var b=C(2);b.InventoryComplete=false;return ProcessDelta.Compare(C(1),b).Status=="PARTIAL";});
      Check("source identity changes",()=>{var b=C(2);b.Source="new";return ProcessDelta.Compare(C(1),b).Status=="UNKNOWN";});
      Check("sequence gap",()=>{var b=C(2);b.Sequence=3;return ProcessDelta.Compare(C(1),b).Status=="UNKNOWN";});
      Check("wall clock step",()=>{var b=C(2);b.UtcFileTime+=10000000;return ProcessDelta.Compare(C(1),b).Reason=="CADENCE_OR_CLOCK_DISCONTINUITY";});
      Check("capture span beyond budget",()=>{var b=C(2);b.EndQpc+=30;return ProcessDelta.Compare(C(1),b).Status=="UNKNOWN";});
      Check("counter rollback not negative CPU",()=>{var b=C(2);b.Rows[1].Cpu100ns=0;return ProcessDelta.Compare(C(1),b).CoreEquivalentPct==null;});
      Check("IO unavailable not zero",()=>{var b=C(2);b.Rows[1].IoValid=false;var r=ProcessDelta.Compare(C(1),b);return r.Status=="DIRECT_STABLE_SET"&&r.ReadBytesPerSec==null;});
      Check("memory unavailable not zero",()=>{var b=C(2);b.Rows[1].MemoryValid=false;return ProcessDelta.Compare(C(1),b).WorkingBytes==null;});
      Check("topology change rejected",()=>{var b=C(2);b.LogicalProcessors=8;return ProcessDelta.Compare(C(1),b).Status=="UNKNOWN";});
      Check("duplicate PID invalid",()=>{var b=C(2);b.Rows[1].Pid=10;return ProcessDelta.Compare(C(1),b).Status=="UNKNOWN";});
      Check("source timestamp before process birth invalid",()=>{var b=C(2);b.Rows[1].Birth=b.Rows[1].UtcFileTime+1;return ProcessDelta.Compare(C(1),b).Status=="UNKNOWN";});
      Console.WriteLine("RESULT "+pass+"/"+(pass+fail)+" FAIL="+fail+" NATIVE_CALLS=0");return fail==0?0:1;
    }
    internal static int Main(string[] args){
      if(args.Length==1&&args[0]=="--self-test")return Tests();
      // This binary is preparation-only. No live source entry point.
      Console.Error.WriteLine("PREPARATION_ONLY; --self-test; no live sampling admitted.");return 64;
    }
  }
}
