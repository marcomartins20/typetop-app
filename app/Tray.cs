using System;
using System.IO;
using System.Threading;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Security.Principal;
using System.Text;
using System.Runtime.InteropServices;
using System.Drawing.Drawing2D;
using Microsoft.Win32;

sealed class Flyout : ContextMenuStrip {
 [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd,int attr,ref int value,int size);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
 readonly float scale;
 int Px(int n){return (int)Math.Round(n*scale);}
 readonly Font glyphs;
 Color surface,ink,muted,hover,line;
 public Flyout(bool connected,bool photoshop,Action<string> invoke){
 using(var g=Graphics.FromHwnd(IntPtr.Zero))scale=g.DpiX/96f;
 ShowImageMargin=false;ShowCheckMargin=false;AutoSize=true;
 MinimumSize=new Size(Px(218),0);Padding=new Padding(Px(5));DropShadowEnabled=true;
 Font=new Font("Segoe UI",10.5f);
 glyphs=new Font("Segoe Fluent Icons",12f);
 Renderer=new PaintMenu(this);
 AccessibleName="typetop";
 Add("Open typetop","\uE8A7","",true,invoke);
 Add("Sync now","\uE895","--tray-sync",connected,invoke);
 if(photoshop)Add("Check Adobe apps","\uE721","--tray-photoshop",true,invoke);
 Items.Add(new ToolStripSeparator(){AutoSize=false,Size=new Size(Px(216),Px(9))});
 Add("Quit typetop","\uE7E8","quit",true,invoke);
 Opening+=(s,e)=>Theme();
 Opened+=(s,e)=>{SetForegroundWindow(Handle);};
 }
 void Add(string label,string symbol,string action,bool enabled,Action<string> invoke){
 var item=new ToolStripMenuItem(label){AutoSize=false,Size=new Size(Px(216),Px(34)),Tag=symbol,Enabled=enabled,AccessibleName=label};
 item.Click+=(s,e)=>invoke(action);Items.Add(item);
 }
 protected override void Dispose(bool disposing){if(disposing&&glyphs!=null)glyphs.Dispose();base.Dispose(disposing);}
 void Theme(){
 bool dark=false,hc=SystemInformation.HighContrast;
 try{dark=(int)Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","AppsUseLightTheme",1)==0;}catch{}
 surface=hc?SystemColors.Menu:dark?Color.FromArgb(43,43,46):Color.FromArgb(250,250,252);
 ink=hc?SystemColors.MenuText:dark?Color.White:Color.FromArgb(32,32,32);
 muted=hc?SystemColors.GrayText:dark?Color.FromArgb(161,161,165):Color.FromArgb(116,116,122);
 hover=hc?SystemColors.Highlight:dark?Color.FromArgb(62,62,66):Color.FromArgb(235,235,239);
 line=hc?SystemColors.WindowFrame:dark?Color.FromArgb(76,76,80):Color.FromArgb(219,219,223);
 BackColor=surface;ForeColor=ink;
 try{int corners=2,mode=dark?1:0;DwmSetWindowAttribute(Handle,33,ref corners,4);DwmSetWindowAttribute(Handle,20,ref mode,4);}catch{}
 }
 sealed class PaintMenu:ToolStripProfessionalRenderer{
 readonly Flyout m;
 public PaintMenu(Flyout owner){m=owner;RoundedEdges=false;}
 protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e){e.Graphics.Clear(m.surface);}
 protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e){
 using(var p=new Pen(m.line))e.Graphics.DrawRectangle(p,0,0,e.ToolStrip.Width-1,e.ToolStrip.Height-1);
 }
 protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e){
 using(var p=new Pen(m.line))e.Graphics.DrawLine(p,m.Px(5),e.Item.Height/2,e.Item.Width-m.Px(5),e.Item.Height/2);
 }
 protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e){
 if(!e.Item.Selected||!e.Item.Enabled)return;
 int d=m.Px(8),w=e.Item.Width,h=e.Item.Height;
 using(var path=new GraphicsPath())using(var b=new SolidBrush(m.hover)){
 path.AddArc(0,1,d,d,180,90);path.AddArc(w-d-1,1,d,d,270,90);
 path.AddArc(w-d-1,h-d-1,d,d,0,90);path.AddArc(0,h-d-1,d,d,90,90);path.CloseFigure();
 e.Graphics.SmoothingMode=SmoothingMode.AntiAlias;e.Graphics.FillPath(b,path);
 }
 }
 protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e){
 var color=!e.Item.Enabled?m.muted:e.Item.Selected&&SystemInformation.HighContrast?SystemColors.HighlightText:m.ink;
 var flags=TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.NoPadding;
 TextRenderer.DrawText(e.Graphics,(string)e.Item.Tag,m.glyphs,new Rectangle(m.Px(8),0,m.Px(24),e.Item.Height),color,flags|TextFormatFlags.HorizontalCenter);
 TextRenderer.DrawText(e.Graphics,e.Text,m.Font,new Rectangle(m.Px(41),0,e.Item.Width-m.Px(46),e.Item.Height),color,flags);
 }
 }
}
class TrayHost {
 [DllImport("user32.dll")]static extern bool SetProcessDpiAwarenessContext(IntPtr context);
 static void Command(string action){if(action=="quit")Application.Exit();else Wake(action);}
 static void Popup(string[] args){
 string action=null;
 using(var menu=new Flyout(args[1]=="1",args[2]=="1",s=>action=s))
 using(var timer=new System.Windows.Forms.Timer()){
 menu.Closed+=(s,e)=>Application.ExitThread();
 timer.Interval=30000;timer.Tick+=(s,e)=>menu.Close();timer.Start();
 menu.Show(Cursor.Position);
 if(menu.Visible)Application.Run();
 if(action!=null)Console.WriteLine(action==""?"open":action);
 }
 }
 static readonly string appDir=AppDomain.CurrentDomain.BaseDirectory;
 static readonly string root=Path.GetFullPath(Path.Combine(appDir,@"..\.."));
 static readonly string profile=Path.Combine(root,"data",WindowsIdentity.GetCurrent().User.Value,"profile");
 static readonly string signal=Profile.Signal();
 static readonly List<FileSystemWatcher> watchers=new List<FileSystemWatcher>();
 static readonly object gate=new object();
 static DateTime dirty=DateTime.MaxValue, nextSync, nextCheck, retry;
 static bool waking;
 static NotifyIcon icon;
 static DateTime Due(string value){
 long ms;if(!long.TryParse(value,out ms)||ms<=0)return DateTime.MaxValue;
 return DateTimeOffset.FromUnixTimeMilliseconds(ms).UtcDateTime;
 }
 static void Wake(string task){
 if(waking)return;
 try{
 var start=new ProcessStartInfo(Path.Combine(root,"tiptop.exe"),"--from-tray "+task){WorkingDirectory=root,UseShellExecute=false};
 using(var p=Process.Start(start)){}
 waking=true;retry=DateTime.UtcNow.AddSeconds(25);
 icon.Text=task==""?"Opening typetop…":"typetop · Working…";
 }catch(Exception e){icon.ShowBalloonTip(5000,"typetop",e.Message,ToolTipIcon.Warning);retry=DateTime.UtcNow.AddMinutes(2);}
 }
 static int PhotoshopStamp(){
 int stamp=0;
 try{foreach(var product in new[]{"Photoshop","Illustrator","InDesign"})foreach(var proc in Process.GetProcessesByName(product))using(proc){
 var title=proc.MainWindowTitle;
 if(!String.IsNullOrEmpty(title))stamp^=proc.Id^title.GetHashCode();
 }}catch{}
 return stamp;
 }
 static void Change(){lock(gate)dirty=DateTime.UtcNow.AddMilliseconds(1200);}
 static void Changed(object sender, FileSystemEventArgs e){
 if(e.ChangeType!=WatcherChangeTypes.Changed||System.Text.RegularExpressions.Regex.IsMatch(e.Name,@"\.(ttf|otf|woff2?)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase))Change();
 }
 static void Watch(string path){
 if(!Directory.Exists(path))return;
 try{
 var w=new FileSystemWatcher(path){IncludeSubdirectories=true,NotifyFilter=NotifyFilters.FileName|NotifyFilters.DirectoryName|NotifyFilters.LastWrite|NotifyFilters.Size};
 w.Created+=Changed;w.Deleted+=Changed;w.Changed+=Changed;w.Renamed+=Changed;w.Error+=(s,e)=>Change();
 w.EnableRaisingEvents=true;watchers.Add(w);
 }catch{}
 }
 [STAThread] static void Main(string[] args){
 try{SetProcessDpiAwarenessContext(new IntPtr(-4));}catch{}
 if(args.Length==3&&args[0]=="/menu"){Application.EnableVisualStyles();Popup(args);return;}
 bool created;
 using(var open=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\tiptop-desktop-"+WindowsIdentity.GetCurrent().User.Value+"-tray-open",out created)){
 if(!created)return;
 using(var stop=new EventWaitHandle(false,EventResetMode.ManualReset,signal,out created)){
 if(!created)return;
 Application.EnableVisualStyles();
 string file=Path.Combine(profile,"tray.txt");
 string[] options=File.ReadAllLines(file);
 nextSync=Due(options[0]);nextCheck=Due(options[1]);
 bool photoshop=options.Length>4 && options[4]=="photoshop";
 int stamp=photoshop?PhotoshopStamp():0;
 var poll=DateTime.UtcNow.AddSeconds(6);
 for(int i=5;i<options.Length;i++)Watch(options[i]);
 using(icon=new NotifyIcon())
 using(var menu=new Flyout(options[2]=="1",photoshop,Command))
 using(var timer=new System.Windows.Forms.Timer()){
 icon.Icon=new Icon(Path.Combine(appDir,"tiptop.ico"),SystemInformation.SmallIconSize);
 icon.Text=options[3].Length>0?options[3]:"typetop";
 icon.ContextMenuStrip=menu;
 icon.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)Wake("");};
 icon.Visible=true;
 timer.Interval=500;timer.Tick+=(s,e)=>{
 if(stop.WaitOne(0)){Application.Exit();return;}
 if(open.WaitOne(0)){Wake("");return;}
 var now=DateTime.UtcNow;
 if(waking&&now>=retry){waking=false;icon.Text="typetop";}
 if(waking||now<retry)return;
 if(photoshop&&now>=poll){
 poll=now.AddSeconds(6);
 var current=PhotoshopStamp();
 if(current!=stamp){stamp=current;if(current!=0){Wake("--tray-photoshop");return;}}
 }
 if(now>=nextSync){nextSync=now.AddMinutes(5);Wake("--tray-sync");return;}
 if(now>=nextCheck){nextCheck=now.AddDays(1);Wake("--tray-check");return;}
 lock(gate){if(now>=dirty){dirty=DateTime.MaxValue;Wake("--tray-index");}}
 };
 timer.Start();
 File.WriteAllText(Path.Combine(profile,"tray.ready"),Process.GetCurrentProcess().Id.ToString());
 Application.Run();
 icon.Visible=false;
 foreach(var w in watchers)w.Dispose();
 try{File.Delete(Path.Combine(profile,"tray.ready"));}catch{}
 }
 }
 }
 }
}
