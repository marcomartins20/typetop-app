using System;
using System.IO;
using System.Linq;
using System.Drawing.Text;
using Microsoft.Win32;
using System.Runtime.InteropServices;
using System.Text;
class FontCheck{
 [STAThread] static void Main(string[] args){
 Console.OutputEncoding=new UTF8Encoding(false);
 if(args.Length==1 && args[0].StartsWith("/missing")){
 string product=args[0]=="/missing-ai"?"Illustrator":args[0]=="/missing-id"?"InDesign":"Photoshop";
 if(System.Diagnostics.Process.GetProcessesByName(product).Length==0){Console.WriteLine("NO_APP");return;}
 if(product=="InDesign"){
 try {
 dynamic app=Marshal.GetActiveObject("InDesign.Application");
 if(app.Documents.Count==0){Console.WriteLine("NO_DOCUMENT");return;}
 var names=new System.Collections.Generic.List<string>();
 foreach(dynamic font in app.ActiveDocument.Fonts){
 if(Convert.ToInt32(font.Status)==1718832705){
 string ps=font.PostscriptName;
 if(String.IsNullOrEmpty(ps))throw new Exception();
 names.Add(ps);
 }
 }
 Console.WriteLine("OK:"+string.Join("|",names));
 }catch{Console.WriteLine("UNAVAILABLE");}
 return;
 }
 if(product=="Illustrator"){
 try {
 dynamic app=Marshal.GetActiveObject("Illustrator.Application");
 string script=@"(function(){
 if(!app.documents.length)return 'NO_DOCUMENT';
 var frames=app.activeDocument.textFrames, known={}, missing=[],start=new Date().getTime(),partial=false;
 for(var i=0;i<frames.length;i++){
 var chars=frames[i].characters;
 for(var j=0;j<chars.length;){
 if(new Date().getTime()-start>1200)return 'PARTIAL:'+missing.join('|');
 var range=chars[j],step=1;
 try{
 var name=range.characterAttributes.textFont.name;
 if(!name)partial=true;
 else if(!known['#'+name]){
 known['#'+name]=true;
 try{var found=app.textFonts.getByName(name);if(!found||found.name!==name)missing.push(name);}
 catch(e){missing.push(name);}
 }
 if(range.getTextRunLength)step=Math.max(1,range.getTextRunLength());
 }catch(e){partial=true;}
 j+=step;
 }
 }
 return (partial?'PARTIAL:':'OK:')+missing.join('|');
 })()";
 Console.WriteLine((string)app.DoJavaScript(script));
 }catch{Console.WriteLine("UNAVAILABLE");}
 return;
 }
 try {
 dynamic app=Marshal.GetActiveObject("Photoshop.Application");
 string script=@"(function(){
 if(!app.documents.length)return 'NO_DOCUMENT';
 var id=stringIDToTypeID,doc=app.activeDocument,miss=[],known={},checked=0;
 function walk(group){
 for(var i=0;i<group.layers.length;i++){
 var layer=group.layers[i];
 if(layer.typename==='LayerSet'){walk(layer);continue;}
 if(layer.kind!==LayerKind.TEXT)continue;
 var ref=new ActionReference();
 ref.putProperty(id('property'),id('textKey'));
 ref.putIdentifier(id('layer'),layer.id);
 var text=executeActionGet(ref).getObjectValue(id('textKey'));
 var spans=text.getList(id('textStyleRange'));
 for(var j=0;j<spans.count;j++){
 var item=spans.getObjectValue(j).getObjectValue(id('textStyle'));
 if(!item.hasKey(id('fontPostScriptName')))continue;
 var ps=item.getString(id('fontPostScriptName'));
 var absent=item.hasKey(id('fontAvailable'))&&!item.getBoolean(id('fontAvailable'));
 if(!item.hasKey(id('fontAvailable'))){try{app.fonts.getByName(ps);}catch(ex){absent=true;}}
 if(absent&&!known[ps]){known[ps]=true;miss.push(ps);}
 checked++;
 }
 }
 }
 walk(doc);
 return 'OK:'+miss.join('|');
 })()";
 Console.WriteLine((string)app.DoJavaScript(script));
 }catch(COMException ex){Console.WriteLine(ex.ErrorCode==unchecked((int)0x800401E3)?"NO_APP":"UNAVAILABLE");}
 catch{Console.WriteLine("UNAVAILABLE");}
 return;
 }
 bool seen=false;
 using(var catalog=new InstalledFontCollection()){
 foreach(var f in catalog.Families){if(f.Name.Equals(args[1],StringComparison.OrdinalIgnoreCase))seen=true;f.Dispose();}
 }
 Console.WriteLine("Windows family · "+args[1]+(seen?" is available":" was not found"));
 var apps=new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
 foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32})
 using(var machine=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,view))
 using(var keys=machine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall")){
 if(keys!=null)foreach(var k in keys.GetSubKeyNames())try{using(var key=keys.OpenSubKey(k)){
 var name=key.GetValue("DisplayName","").ToString();
 if(name.StartsWith("Adobe ")&&!name.Contains("Update")&&!name.Contains("Service"))apps.Add(name);
 }}catch{}
 }
 var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Adobe");
 if(Directory.Exists(dir))foreach(var path in Directory.GetDirectories(dir,"Adobe *"))
 if(Directory.GetFiles(path,"*.exe").Length>0)apps.Add(Path.GetFileName(path));
 foreach(var product in new[]{"Illustrator","Photoshop"}){
 if(!apps.Any(x=>x.Contains(product))&&Type.GetTypeFromProgID(product+".Application")==null)continue;
 Console.Write(product+": ");
 try{
 dynamic app=Marshal.GetActiveObject(product+".Application");
 dynamic fonts=product=="Illustrator"?app.TextFonts:app.Fonts;
 bool found=false;
 try{
 dynamic selected=fonts[args[0]];
 string name=product=="Illustrator"?selected.Name:selected.PostScriptName;
 found=String.Equals(name,args[0],StringComparison.OrdinalIgnoreCase);
 }catch(Exception){}
 if(!found){
 if(!System.Text.RegularExpressions.Regex.IsMatch(args[0],@"\A[A-Za-z0-9._+\-]{1,128}\z")){Console.WriteLine("unsupported PostScript name");continue;}
 string script="(function(){var list=app.textFonts, name='"+args[0]+"';try{var f=list.getByName(name);if(f)return 'yes';}catch(e){}for(var i=0;i<list.length;i++){if(list[i].name===name||list[i].postScriptName===name)return 'yes';}return 'no';})()";
 if(product=="Photoshop")script=script.Replace("app.textFonts","app.fonts");
 string answer=app.DoJavaScript(script);
 found=answer=="yes";
 }
 Console.WriteLine(found?"available":"not found. Restart the application and try again.");
 }catch(COMException){Console.WriteLine("open the app to check its catalog.");}
 catch(Exception){Console.WriteLine("font catalog unavailable.");}
 }
 if(apps.Any(x=>x.Contains("InDesign"))){
 try{
 dynamic design=Marshal.GetActiveObject("InDesign.Application");
 bool found=false;foreach(dynamic font in design.Fonts)if(String.Equals((string)font.PostscriptName,args[0],StringComparison.OrdinalIgnoreCase)){found=true;break;}
 Console.WriteLine(found?"InDesign: available":"InDesign: not found in catalog.");
 }catch{Console.WriteLine("InDesign: direct catalog unavailable.");}
 }
 var others=apps.Where(x=>!x.Contains("Illustrator")&&!x.Contains("Photoshop")&&!x.Contains("InDesign")).OrderBy(x=>x).ToArray();
 if(others.Length>0)Console.WriteLine("Also detected · "+string.Join(", ",others));
 Console.WriteLine("Apps using Windows fonts may need a restart. Only catalogs checked directly are confirmed.");
 }
}
