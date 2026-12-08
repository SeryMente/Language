// OBS-SAT C08. Native timestamp anchor helper, disposable Windows only.
using System;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
namespace ObsSat.Preparation {
  internal static class BrowserClockAnchorLab {
    const string Scope="OBS-SAT-C08-BROWSER-CLOCK-ISOLATED";
    [DllImport("kernel32.dll",ExactSpelling=true)] static extern ulong GetTickCount64();
    static string E(string k){return Environment.GetEnvironmentVariable(k)??"";}
    static bool Guard(Func<string,string> get,bool win,bool x64){
      string sha=get("GITHUB_SHA")??"";
      return win&&x64&&get("GITHUB_ACTIONS")=="true"&&get("RUNNER_ENVIRONMENT")=="github-hosted"&&get("RUNNER_OS")=="Windows"&&get("OBS_SAT_LAB_SCOPE")==Scope&&Regex.IsMatch(sha,"^[0-9a-f]{40}$")&&sha==get("OBS_SAT_EXPECTED_SHA")&&String.IsNullOrEmpty(get("GH_TOKEN"))&&Regex.IsMatch(get("GITHUB_RUN_ID")??"","^[0-9]+$");
    }
    static string D(long n){return n.ToString(CultureInfo.InvariantCulture);}
    static int Main(string[] args){
      if(args.Length==1&&args[0]=="--self-test"){
        int p=0;if(D(133000000000000001L)=="133000000000000001")p++;
        if(!Guard(k=>null,true,true))p++;if(!Guard(k=>"x",true,true))p++;if(!Guard(k=>null,false,true))p++;
        Console.WriteLine("RESULT "+p+"/4 FAIL="+(4-p)+" NATIVE_CALLS=0");return p==4?0:1;
      }
      if(args.Length!=1||args[0]!="--anchor"||!Guard(Environment.GetEnvironmentVariable,Environment.OSVersion.Platform==PlatformID.Win32NT,Environment.Is64BitProcess)){Console.Error.WriteLine("BLOCKED_UNADMITTED_LAB");return 64;}
      try{
        ulong bootBefore=GetTickCount64();Anchor a=Anchor.Read();ulong bootAfter=GetTickCount64();
        if(!a.Valid||a.WidthMs>10||bootAfter<bootBefore)throw new InvalidOperationException("invalid native anchor");
        var result=new {schema="obs-sat-c08-native-anchor/v1",scope=Scope,commit=E("GITHUB_SHA"),runId=E("GITHUB_RUN_ID"),runAttempt=E("GITHUB_RUN_ATTEMPT"),qpcBefore=D(a.Before),qpcAfter=D(a.After),frequency=D(a.Frequency),fileTime100ns=D(a.FileTime),uptimeBeforeMs=bootBefore.ToString(CultureInfo.InvariantCulture),uptimeAfterMs=bootAfter.ToString(CultureInfo.InvariantCulture),widthMs=a.WidthMs};
        Console.WriteLine(new JavaScriptSerializer().Serialize(result));return 0;
      }catch(Exception e){Console.Error.WriteLine("ANCHOR_FAIL "+e.GetType().Name);return 1;}
    }
  }
}