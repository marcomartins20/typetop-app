using System;
using System.IO;
using System.Security.Principal;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using System.Collections.Generic;

internal static class LocalCleanup {
 [System.Runtime.InteropServices.DllImport("gdi32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
 static extern bool RemoveFontResourceEx(string path,uint flags,IntPtr reserved);
 [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
 static extern bool PostMessage(IntPtr handle,uint message,IntPtr w,IntPtr l);
 static readonly string[] Owned={"library","library.migrating","profile","browser","downloads","logs","temp","crashes",
  "private-library.json","private-library.json.tmp",".reset-pending"};
 static void Safe(string path){
  if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
   throw new IOException("Remove redirected links from tiptop data before deleting it.");
 }
 static void Walk(string path,bool erase){
  Safe(path);
  if(!Directory.Exists(path)){if(erase)File.Delete(path);return;}
  foreach(string entry in Directory.GetFileSystemEntries(path)) Walk(entry,erase);
  if(erase)Directory.Delete(path,false);
 }
 static bool Equal(string a,string b){return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
 internal static bool IsFont(string dir,string name,string path){
  if(!Regex.IsMatch(name,@"^tiptop-[0-9a-f]{64}\z"))return false;
  string file=Path.Combine(dir,"profile","activated",name);
  return Equal(path,file+".ttf")||Equal(path,file+".otf");
 }
 internal static bool IsStartup(string root,string command){
  string exe=Path.Combine(root,"tiptop.exe");
  foreach(string app in new[]{exe,"\""+exe+"\""})
   if(Equal(command,app)||Equal(command,app+" --tray")||Equal(command,app+" \"--tray\""))return true;
  return false;
 }
 internal static void RegistryCleanup(string root,string dir,bool fonts){
  using(var run=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run",true))
  using(var approved=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run",true)){
   if(run!=null)foreach(string name in run.GetValueNames()){
    if(!IsStartup(root,run.GetValue(name) as string))continue;
    run.DeleteValue(name,false);
    if(approved!=null)approved.DeleteValue(name,false);
   }
  }
  if(!fonts)return;
  using(var key=Registry.CurrentUser.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",true)){
   if(key==null)return;
   foreach(string name in key.GetValueNames()){
    var file=key.GetValue(name) as string;
    if(!IsFont(dir,name,file))continue;
    key.DeleteValue(name,false);
    RemoveFontResourceEx(file,0,IntPtr.Zero);
   }
  }
  PostMessage(new IntPtr(65535),29,IntPtr.Zero,IntPtr.Zero);
 }
 // Limit cleanup to this installation and the interactive Windows user.
 // Never take a profile path or SID from a command-line argument.
 internal static void Run(string root,bool erase,bool preflight){
  var sid=WindowsIdentity.GetCurrent().User;
  string data=Path.Combine(root,"data"), dir=Path.Combine(data,sid.Value);
  if(erase && Directory.Exists(dir)){
   Safe(root);Safe(data);Safe(dir);
   if(!Directory.GetAccessControl(dir).GetOwner(typeof(SecurityIdentifier)).Equals(sid))
    throw new IOException("This profile belongs to another Windows user.");
   Data(dir,false);
  }
  if(preflight)return;
  RegistryCleanup(root,dir,erase);
  if(erase && Directory.Exists(dir))Data(dir,true);
 }
 internal static void Data(string dir,bool erase){
  Safe(dir);
  if(Path.GetFileName(Path.GetDirectoryName(dir))!="data"||!Regex.IsMatch(Path.GetFileName(dir),@"^S-1-[0-9-]+\z"))
   throw new IOException("Unexpected profile path.");
  Safe(Path.GetDirectoryName(dir));
  foreach(var name in Owned){
   var p=Path.Combine(dir,name);
   if(Directory.Exists(p)||File.Exists(p))Walk(p,false);
  }
  var db=Path.Combine(dir,"library","local.json");
  if(File.Exists(db)){
   var json=new System.Web.Script.Serialization.JavaScriptSerializer{MaxJsonLength=Int32.MaxValue};
   var state=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(db));
   var locations=new List<string>();
   object value;
   if(state.TryGetValue("folders",out value)&&value is System.Collections.IEnumerable)
    foreach(var item in (System.Collections.IEnumerable)value)if(item is string)locations.Add((string)item);
   if(state.TryGetValue("preferences",out value)&&value is Dictionary<string,object>){
    var prefs=(Dictionary<string,object>)value;
    if(prefs.TryGetValue("backup",out value)&&value is string)locations.Add((string)value);
   }
   foreach(string location in locations){
    if(String.IsNullOrEmpty(location))continue;
    var path=Path.GetFullPath(location);
    if(Equal(path,dir)||path.StartsWith(dir+"\\",StringComparison.OrdinalIgnoreCase))
     throw new IOException("Move watched folders or backups outside the app data folder first.");
   }
  }
  if(!erase)return;
  foreach(var name in Owned){
   var p=Path.Combine(dir,name);
   if(Directory.Exists(p)||File.Exists(p))Walk(p,true);
  }
  if(Directory.GetFileSystemEntries(dir).Length==0)Directory.Delete(dir,false);
 }
}
