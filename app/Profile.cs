using System;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;
class Profile{
 static void ClearFonts(string dir){
  if(File.ReadAllText(Path.Combine(dir,".reset-pending"))!="tiptop-local-reset-v1")
   throw new IOException("Reset was not requested.");
  LocalCleanup.RegistryCleanup(Directory.GetParent(dir).Parent.FullName,dir,true);
 }
 public static string Signal(){
 // Keep the installed version's wake signal so a running 0.4.7 tray can
 // hand off to a portable 0.5.0, and vice versa.
 var path=(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"tiptop","resources","app")+"\\").ToUpperInvariant();
 var hash=System.Security.Cryptography.SHA256.Create().ComputeHash(System.Text.Encoding.UTF8.GetBytes(path));
 return @"Local\tiptop-"+WindowsIdentity.GetCurrent().User.Value+"-"+BitConverter.ToString(hash,0,12);
 }
 static void Main(string[] args){
 if(args.Length>0&&args[0]=="/fonts"){
 Console.OutputEncoding=new System.Text.UTF8Encoding(false);
 foreach(var hive in new[]{Microsoft.Win32.Registry.LocalMachine,Microsoft.Win32.Registry.CurrentUser}){
 using(var key=hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts")){
 if(key==null)continue;
 foreach(var name in key.GetValueNames())try{
 var f=key.GetValue(name) as string;
 if(String.IsNullOrEmpty(f)||f.StartsWith(@"\\")||f.Contains("\n"))continue;
 if(!Path.IsPathRooted(f))f=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Fonts),f);
 if(File.Exists(f))Console.WriteLine(f);
 }catch{}
 }}
 return;
 }
 if(args.Length>0&&args[0]=="/resume"){
 try{using(var ev=System.Threading.EventWaitHandle.OpenExisting(Signal())){ev.Set();}}catch(System.Threading.WaitHandleCannotBeOpenedException){}
 return;
 }
 var sid=WindowsIdentity.GetCurrent().User;
 var dirInfo=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);var parent=Path.Combine(dirInfo.Parent.Name=="resources"?dirInfo.Parent.Parent.FullName:dirInfo.FullName,"data");
 var dir=Path.Combine(parent,sid.Value);
 if(!Directory.Exists(parent))Directory.CreateDirectory(parent);
 if((File.GetAttributes(parent)&FileAttributes.ReparsePoint)!=0)throw new IOException();
 if(!Directory.Exists(dir)){
 var acl=new DirectorySecurity();
 acl.SetAccessRuleProtection(true,false);
 acl.SetOwner(sid);
 foreach(var id in new[]{sid,new SecurityIdentifier("S-1-5-18"),new SecurityIdentifier("S-1-5-32-544")})
 acl.AddAccessRule(new FileSystemAccessRule(id,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
 Directory.CreateDirectory(dir,acl);}
 if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0||!Directory.GetAccessControl(dir).GetOwner(typeof(SecurityIdentifier)).Equals(sid))throw new IOException("Profile ownership mismatch");
 if(args.Length==1&&args[0]=="/reset-fonts"){
 try{ClearFonts(dir);}catch{Environment.ExitCode=1;}
 return;
 }
 Console.Write(sid.Value);
 }
}
