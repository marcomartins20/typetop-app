using System;
using System.IO;
using System.Security.AccessControl;
using System.IO.Compression;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Security.Principal;
using System.Threading.Tasks;
using System.Reflection;
using Microsoft.Win32;
using System.Linq;
[assembly: AssemblyTitle("typetop \u2014 Font Manager")]
[assembly: AssemblyProduct("typetop \u2014 Font Manager")]
[assembly: AssemblyFileVersion("0.6.0.0")]
class Setup:Form{
 [System.Runtime.InteropServices.DllImport("kernel32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
 static extern bool MoveFileEx(string from,string to,int flags);
 static void EmptyDirs(string dir){
 foreach(var d in Directory.GetDirectories(dir)){if(dir==root&&Path.GetFileName(d)=="data")continue;Check(d);EmptyDirs(d);}
 if(!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);
 }
 const string Key=@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\tiptop";
 const string FolderName="typetop - Font Manager";
 static readonly string standard=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
 static readonly string installed=InstalledPath();
 static string root=installed??Path.Combine(standard,FolderName);
 static string InstalledPath(){
  using(var key=Registry.LocalMachine.OpenSubKey(Key)){
   if(key==null)return null;
   string path=key.GetValue("InstallLocation") as string;
   if(String.IsNullOrEmpty(path)){
    var icon=key.GetValue("DisplayIcon") as string;
    if(!String.IsNullOrEmpty(icon))path=Path.GetDirectoryName(icon.Trim('"'));
   }
   return String.IsNullOrEmpty(path)?null:Path.GetFullPath(path);
  }
 }
 static bool Same(string a,string b){return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
 static string Destination(string path){
  path=path.Trim().Trim('"').Replace('/','\\');
  if(path.Length<3||path[1]!=':'||path[2]!='\\'||path.IndexOf(':',2)>=0)
   throw new IOException("Choose a local folder using a full drive path.");
  var parent=new DirectoryInfo(path);
  var dest=Same(parent.Name,FolderName)?parent.FullName:Path.Combine(parent.FullName,FolderName);
  return dest.TrimEnd('\\');
 }
 static void Validate(string path,string existing){
  if(path.Length>116)throw new IOException("Choose a shorter path for the application.");
  if(existing!=null&&!Same(path,existing))throw new IOException("The installation folder has changed. Restart setup.");
  if(existing==null&&!Same(Path.GetFileName(path),FolderName))throw new IOException("Invalid application folder.");
  var drive=new DriveInfo(Path.GetPathRoot(path));
  if(drive.DriveType!=DriveType.Fixed||!Same(drive.DriveFormat,"NTFS"))throw new IOException("Choose a local NTFS drive.");
  if(drive.AvailableFreeSpace<700L*1024*1024)throw new IOException("Setup needs at least 700 MB of free space.");
  var dir=new DirectoryInfo(path);
  if(dir.Parent==null||!dir.Parent.Exists||File.Exists(path))throw new IOException("Choose an existing parent folder.");
  for(var d=dir;d!=null;d=d.Parent){
   if(d.Name.EndsWith(".")||d.Name.EndsWith(" "))throw new IOException("Choose a valid Windows folder.");
   Check(d.FullName);
  }
  var windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);
  if(path.StartsWith(windows+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("Choose a location outside the Windows folder.");
  if(existing==null && dir.Exists){
   var owner=(SecurityIdentifier)dir.GetAccessControl().GetOwner(typeof(SecurityIdentifier));
   var trusted=owner.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid)||owner.IsWellKnown(WellKnownSidType.LocalSystemSid);
   if(!trusted||!dir.GetAccessControl().AreAccessRulesProtected||dir.GetFileSystemInfos().Any(f=>f.Name!="data"&&f.Name!="remove.exe"))
    throw new IOException("That destination already exists. Choose a different parent folder.");
  }
 }
 static void CreateRoot(){
  if(Directory.Exists(root))return;
  var acl=new DirectorySecurity();
  acl.SetAccessRuleProtection(true,false);
  var admin=new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null);
  acl.SetOwner(admin);
  foreach(var id in new[]{admin,new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null),new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid,null)})
   acl.AddAccessRule(new FileSystemAccessRule(id,id.IsWellKnown(WellKnownSidType.BuiltinUsersSid)?FileSystemRights.ReadAndExecute:FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
  Directory.CreateDirectory(root,acl);
 }
 static string EncodedPath(){return Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(root));}
 const string DisplayName="typetop \u2014 Font Manager";
 static readonly string programs=Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms);
 static readonly string link=Path.Combine(programs,DisplayName+".lnk");
 static readonly string oldLink=Path.Combine(programs,"tiptop.lnk");
 Button next=new Button(),cancel=new Button();
 Label title=new Label(),body=new Label();ProgressBar progress=new ProgressBar();
 int step=0;
 bool remove;
 CheckBox erase=new CheckBox();
 [STAThread] static void Main(string[] args){
 Application.EnableVisualStyles();
 if(args.Length==2&&args[0]=="/update"){
 try{
 if(installed==null)throw new IOException("Install typetop before applying updates.");
 int id=int.Parse(args[1]);
 try{using(var proc=Process.GetProcessById(id)){if(proc.ProcessName=="tiptop"&&!proc.WaitForExit(45000))throw new IOException("typetop is still running.");}}catch(ArgumentException){}
 var psi=new ProcessStartInfo(Application.ExecutablePath,"/apply"){WorkingDirectory=root,UseShellExecute=true,Verb="runas"};
 using(var proc=Process.Start(psi)){proc.WaitForExit();Environment.ExitCode=proc.ExitCode;}
 }catch(Exception e){MessageBox.Show(e.Message,"Update cancelled");}
 var exe=Path.Combine(root,"tiptop.exe");
 if(File.Exists(exe))Process.Start(new ProcessStartInfo(exe){WorkingDirectory=root,UseShellExecute=false});
 return;
 }
 bool uninstall=args.Contains("/remove");
 if(args.Length==3&&args[0]=="/apply"&&args[1]=="/dest"){
 try{root=Path.GetFullPath(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(args[2])));}
 catch{Environment.ExitCode=1;return;}
 }else if(installed==null&&(args.Contains("/apply")||uninstall)){Environment.ExitCode=1;return;}
 var wizard=new Setup(uninstall);
 if(args.Contains("/apply")){try{wizard.Apply();Environment.ExitCode=0;}catch(Exception ex){MessageBox.Show(ex.Message,"typetop");Environment.ExitCode=1;}return;}
 Application.Run(wizard);
 }
 void DocumentLink(string resource,string caption,int x){
 var button=new LinkLabel(){Text=caption,AutoSize=true,Location=new Point(x,207),LinkColor=Color.FromArgb(89,64,200)};
 button.LinkClicked+=(s,e)=>{
 using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
 using(var reader=new StreamReader(stream))
 using(var window=new Form(){Text=caption,StartPosition=FormStartPosition.CenterParent,ClientSize=new Size(600,485),MinimizeBox=false,ShowInTaskbar=false,Icon=Icon}){
 var doc=new RichTextBox(){Dock=DockStyle.Fill,ReadOnly=true,DetectUrls=false,BackColor=Color.White,BorderStyle=BorderStyle.None,Font=Font};
 window.Padding=new Padding(20);window.BackColor=Color.White;
 using(var bold=new Font(Font,FontStyle.Bold)){
 string line;
 while((line=reader.ReadLine())!=null){
 doc.SelectionFont=line.StartsWith("#")?bold:Font;
 doc.AppendText(line.TrimStart('#',' ')+"\n");
 }
 doc.Select(0,0);doc.ScrollToCaret();window.Controls.Add(doc);window.ShowDialog(this);
 }
 }
 };
 docs.Controls.Add(button);
 }
 Button back=new Button(),browse=new Button();
 TextBox location=new TextBox();
 Label hint=new Label(),stage=new Label(),warning=new Label();
 FlowLayoutPanel docs=new FlowLayoutPanel();
 Setup(bool uninstall){
  remove=uninstall;
  Text=DisplayName+"   \u2022   0.6.0";
  Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  Font=new Font("Segoe UI",10);
  AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96,96);
  ClientSize=new Size(604,404);StartPosition=FormStartPosition.CenterScreen;
  FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;BackColor=Color.White;
  ForeColor=Color.FromArgb(32,32,36);
  var logo=new PictureBox{Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom};
  logo.SetBounds(30,31,54,54);
  stage.SetBounds(100,24,462,22);stage.Font=new Font(Font,FontStyle.Bold);stage.ForeColor=Color.FromArgb(89,64,200);
  title.SetBounds(98,46,484,42);title.Font=new Font("Segoe UI",17,FontStyle.Bold);
  body.SetBounds(32,112,544,130);
  location.SetBounds(32,171,420,30);location.Text=installed??standard;
  location.AccessibleName="Parent folder";
  location.TextChanged+=(s,e)=>Preview();
  browse.SetBounds(462,166,108,36);browse.Text="Browse…";
  browse.Click+=(s,e)=>{
   using(var picker=new FolderBrowserDialog{Description="Choose a parent folder for typetop",SelectedPath=location.Text,ShowNewFolderButton=true}){
    if(picker.ShowDialog(this)==DialogResult.OK)location.Text=picker.SelectedPath;
   }
  };
  hint.SetBounds(32,215,540,60);hint.ForeColor=Color.FromArgb(80,80,87);hint.AutoEllipsis=true;
  warning.SetBounds(32,276,544,43);warning.ForeColor=Color.FromArgb(166,33,40);
  progress.SetBounds(32,248,536,7);progress.Style=ProgressBarStyle.Marquee;
  docs.SetBounds(30,247,530,28);
  erase.SetBounds(32,200,540,60);
  erase.Text="Delete my local database, font copies, settings, sign-in and logs. Remove this installation's font registrations for my Windows account.";
  erase.CheckedChanged+=(s,e)=>{warning.Text=erase.Checked?"Local-only fonts will be lost. Other Windows profiles, external folders and cloud data are preserved.":"";};
  Controls.Add(erase);
  back.Text="Back";back.SetBounds(30,343,100,36);back.Click+=(s,e)=>Page(remove?0:step-1);
  cancel.Text="Cancel";cancel.SetBounds(342,343,106,36);cancel.Click+=(s,e)=>Close();
  next.SetBounds(458,343,112,36);next.BackColor=stage.ForeColor;next.ForeColor=Color.White;next.FlatStyle=FlatStyle.Flat;next.Click+=Go;
  var footer=new Panel{BackColor=Color.FromArgb(245,245,249)};
  footer.SetBounds(0,320,604,84);
  Controls.AddRange(new Control[]{logo,title,stage,location,browse,hint,warning,docs,progress,cancel,next,back,body,footer});
  AcceptButton=next;CancelButton=cancel;
  if(!remove){DocumentLink("terms","Terms of Use",32);DocumentLink("privacy","Privacy Policy",160);}
  FormClosing+=(s,e)=>{if(!next.Enabled)e.Cancel=true;};
  Page(0);
 }
 void Preview(){
  warning.Text="";
  try{hint.Text="Install to\n"+Destination(location.Text);}
  catch{hint.Text="Choose an existing folder on this PC.";}
 }
 void Page(int page){
  step=page;
  warning.Text="";progress.Visible=false;
  stage.Text=step==3?"FINISHED":remove?(step==0?"STEP 1 OF 2":"STEP 2 OF 2"):"STEP "+(step+1)+" OF 3";
  back.Visible=step>0&&step<3;cancel.Visible=step<3;
  docs.Visible=!remove&&(step==0||step==2);
  location.Visible=browse.Visible=step==1;
  location.ReadOnly=installed!=null;browse.Enabled=installed==null;
  hint.Visible=step==1;
  body.AutoEllipsis=true;
  body.Height=step==1?location.Top-body.Top-4:docs.Top-body.Top-6;
  erase.Visible=remove&&step==2;
  if(erase.Visible){
    body.Height=86;
    if(erase.Checked)warning.Text="Local-only fonts will be lost. Other profiles and cloud data are preserved.";
  }
  if(step==0){
   title.Text=remove?"Uninstall typetop":"Welcome to typetop";
   body.Text=remove?"Remove the app for everyone on this computer. The next step lets you delete local data for your Windows account. Other users keep their libraries.":"Just your type.\nOrganize, preview and activate your fonts.\n\nInstall for everyone on this PC. Each Windows user gets a separate library.";
   next.Text="Next";
  }else if(step==1){
   title.Text=installed==null?"Choose where to install":"Your installation folder";
   body.Text=installed==null?"Select a parent folder. Setup will create the app folder inside it.":"Setup keeps this location to preserve registered fonts and user data.";
   if(installed==null)Preview();else hint.Text="To change folders, uninstall first. Your data stays in the original location.";
   next.Text="Next";
  }else if(step==2){
   title.Text=remove?"Confirm uninstall":"Ready to install";
   body.Text=root+"\n\nQuit typetop from the system tray before continuing.\n"+(remove?"Setup will remove the app and its shortcut.":"By selecting Install, you agree to the Terms of Use.");
   next.Text=remove?"Remove":"Install";
  }else{
   title.Text=remove?"Uninstall complete":"Installation complete";
   body.Text=remove?(erase.Checked?"Your local typetop data has been removed. Cloud files and other users are unchanged.":"Your library and registered fonts have been preserved."):"Open typetop from the Start menu to get started.\n\n"+root;
   next.Text="Finish";CancelButton=null;
  }
 }
 async void Go(object s,EventArgs e){
  if(step==3){Close();return;}
  if(step==0){Page(remove?2:1);return;}
  if(step==1){
   try{root=installed??Destination(location.Text);Validate(root,installed);Page(2);}
   catch(Exception ex){warning.Text=ex.Message;}
   return;
  }
  bool purge=remove&&erase.Checked;
  if(purge && MessageBox.Show(this,"Delete all local typetop data for this Windows account? This cannot be undone. Close design apps before continuing.","Delete local data",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
  erase.Visible=false;
  next.Enabled=cancel.Enabled=back.Enabled=false;docs.Visible=false;progress.Visible=true;
  warning.Text="";title.Text=remove?"Removing typetop…":"Installing typetop…";
  try{
   await Task.Run((Action)delegate(){
    if(remove)LocalCleanup.Run(root,purge,true);
    if(new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator)){Apply();return;}
    var psi=new ProcessStartInfo(Application.ExecutablePath,remove?"/remove /apply":"/apply /dest "+EncodedPath()){UseShellExecute=true,Verb="runas"};
    using(var proc=Process.Start(psi)){proc.WaitForExit();if(proc.ExitCode!=0)throw new IOException("Setup could not finish. Check your permissions and try again.");}
   });
   if(remove){
    try{LocalCleanup.Run(root,purge,false);}
    catch(Exception ex){Page(3);title.Text="Cleanup incomplete";body.Text="The app was removed. Local cleanup could not finish.\n"+ex.Message;return;}
   }
   Page(3);
  }catch(Exception ex){Page(2);warning.Text=ex.Message;}
  finally{next.Enabled=cancel.Enabled=back.Enabled=true;}
 }
 static void Check(string dir){
 if(Directory.Exists(dir)&&(File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException("Setup cannot install to a redirected folder.");
 }
 static void MoveEntry(string file,string target){
 string dest=Path.Combine(target,Path.GetFileName(file));
 if(Directory.Exists(file)){Check(file);Directory.Move(file,dest);}else File.Move(file,dest);
 }
 static void InstallFiles(string root,Stream input,bool setPermissions){
 string temp=Path.Combine(root,".setup-"+Guid.NewGuid().ToString("N").Substring(0,20));Directory.CreateDirectory(temp);
 string old=temp+".previous";
 try{
 using(var zip=new ZipArchive(input,ZipArchiveMode.Read)){
 foreach(var entry in zip.Entries){
 string dest=Path.GetFullPath(Path.Combine(temp,entry.FullName));
 if(!dest.StartsWith(temp+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException();
 if(entry.Name.Length==0){Directory.CreateDirectory(dest);continue;}
 Directory.CreateDirectory(Path.GetDirectoryName(dest));entry.ExtractToFile(dest);
 }
 }
 File.WriteAllLines(Path.Combine(temp,"files.txt"),Directory.GetFiles(temp,"*",SearchOption.AllDirectories).Select(x=>x.Substring(temp.Length+1)));

 Directory.CreateDirectory(root);
 string data=Path.Combine(root,"data");
 Check(data);Directory.CreateDirectory(data);
 if(setPermissions){
 var acl=Directory.GetAccessControl(data);
 acl.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinUsersSid,null),FileSystemRights.CreateDirectories,AccessControlType.Allow));
 Directory.SetAccessControl(data,acl);
 }
 Directory.CreateDirectory(old);
 var installed=new System.Collections.Generic.List<string>();
 try{
 var files=Directory.GetFileSystemEntries(temp);
 foreach(var src in files){
 var name=Path.GetFileName(src);
 if(name.Equals("data",StringComparison.OrdinalIgnoreCase))throw new IOException();
 var dest=Path.Combine(root,name);
 if(File.Exists(dest)||Directory.Exists(dest))MoveEntry(dest,old);
 MoveEntry(src,root);installed.Add(dest);
 }
 Directory.Delete(temp);
 }catch{
 Directory.CreateDirectory(temp);
 foreach(var f in installed)MoveEntry(f,temp);
 foreach(var f in Directory.GetFileSystemEntries(old))MoveEntry(f,root);
 Directory.Delete(old);
 throw;
 }
 if(!Directory.EnumerateFileSystemEntries(old).Any())Directory.Delete(old);
 if(Directory.Exists(old)&&File.Exists(Path.Combine(old,"files.txt"))){
 foreach(var path in File.ReadAllLines(Path.Combine(old,"files.txt"))){
 string f=Path.GetFullPath(Path.Combine(old,path));if(!f.StartsWith(old+"\\",StringComparison.OrdinalIgnoreCase))continue;
 for(string d=Path.GetDirectoryName(f);d!=old;d=Path.GetDirectoryName(d))Check(d);
 if(File.Exists(f))File.Delete(f);}
 File.Delete(Path.Combine(old,"files.txt"));EmptyDirs(old);
 }
 }finally{
  if(Directory.Exists(temp) && !Directory.Exists(old)){
   Check(temp);
   Directory.Delete(temp,true);
  }
 }
 }
 void Apply(){
 if(Process.GetProcessesByName("tiptop").Length!=0||Process.GetProcessesByName("tiptop-tray").Length!=0)throw new IOException("Quit typetop from the system tray and try again.");
 Check(root);
 if(remove){
 if(!Same(root,InstalledPath()))throw new IOException("Installation changed. Restart setup.");
 if(!File.Exists(Path.Combine(root,"tiptop.exe")))throw new IOException("Installation not found.");
 File.Delete(link);
 foreach(string line in File.ReadAllLines(Path.Combine(root,"files.txt"))){
 string file=Path.GetFullPath(Path.Combine(root,line));
 if(!file.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException();
 for(string d=Path.GetDirectoryName(file);d!=root;d=Path.GetDirectoryName(d))Check(d);
 if(file.Equals(Application.ExecutablePath,StringComparison.OrdinalIgnoreCase)){MoveFileEx(file,null,4);continue;}
 File.Delete(file);
 }
 File.Delete(Path.Combine(root,"files.txt"));
 EmptyDirs(root);if(Directory.Exists(root)&&Directory.GetFileSystemEntries(root).Length==1)MoveFileEx(root,null,4);
 Registry.LocalMachine.DeleteSubKeyTree(Key,false);
 return;
 }
 if(Directory.Exists(root)&&!File.Exists(Path.Combine(root,"files.txt"))&&Directory.EnumerateFileSystemEntries(root).Any(x=>Path.GetFileName(x)!="remove.exe"&&Path.GetFileName(x)!="data"))throw new IOException("The destination folder is already in use.");
 Validate(root,InstalledPath());
 CreateRoot();
 using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
  InstallFiles(root,input,true);
 var binary=Path.Combine(root,"tiptop.exe");
 dynamic ws=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
 dynamic shortcut=ws.CreateShortcut(link);shortcut.TargetPath=binary;shortcut.WorkingDirectory=root;shortcut.Description=DisplayName;shortcut.Save();
 var previousLink=Path.Combine(programs,"tiptop \u2014 Font Manager.lnk");
 if(File.Exists(previousLink)&&String.Equals((string)ws.CreateShortcut(previousLink).TargetPath,binary,StringComparison.OrdinalIgnoreCase))File.Delete(previousLink);
 if(File.Exists(oldLink)&&String.Equals((string)ws.CreateShortcut(oldLink).TargetPath,binary,StringComparison.OrdinalIgnoreCase))File.Delete(oldLink);
 using(var key=Registry.LocalMachine.CreateSubKey(Key)){
 key.SetValue("InstallLocation",root);key.SetValue("DisplayName",DisplayName);key.SetValue("DisplayVersion","0.6.0");key.SetValue("DisplayIcon",binary);key.SetValue("UninstallString","\""+Path.Combine(root,"remove.exe")+"\" /remove");}
 }
}
