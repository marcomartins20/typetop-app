const scripts = require("./mac-scripts.json");
const hosts={Photoshop:"com.adobe.Photoshop",Illustrator:"com.adobe.illustrator",InDesign:"com.adobe.InDesign"};
async function query(run,host,script) {
  const id=hosts[host];
  const command=host==="InDesign"?"do script (item 1 of argv) language javascript":"do javascript (item 1 of argv)";
  const source=['on run argv','if application id "'+id+'" is not running then return "NO_APP"',
    'tell application id "'+id+'"','return '+command,'end tell','end run'].join("\n");
  try {
    const {stdout}=await run("/usr/bin/osascript",["-e",source,script],{timeout:14000});
    return stdout.trim();
  } catch(e) {return /-10814|can't find application/i.test(e.stderr||"")?"NO_APP":"UNAVAILABLE";}
}
module.exports=async(run,[ps,family])=>{
  if(!/^[A-Za-z0-9._+-]{1,128}$/.test(ps)) throw Error("Unsupported PostScript name");
  const rows=await Promise.all(Object.keys(hosts).map(async host=>{
    const list=host==="Illustrator"?"textFonts":"fonts";
    const result=await query(run,host,"(function(){var a=app."+list+";for(var i=0;i<a.length;i++){if(a[i]."+(host==="Illustrator"?"name":"postscriptName")+"==='"+ps+"')return 'available'}return 'not found'})()");
    return host+" · "+({NO_APP:"not running",UNAVAILABLE:"check Automation permissions"}[result]||result);
  }));
  const {stdout}=await run("/usr/bin/osascript",["-l","JavaScript","-e","ObjC.import('AppKit');function run(a){return !ObjC.unwrap($.NSFont.fontWithNameSize(a[0],12))?'not found':'available'}",ps],{timeout:5000});
  return ["macOS · "+family+" · "+stdout.trim(),...rows].join("\n");
};
module.exports.missing=(run,name)=>query(run,name,scripts[name]);
