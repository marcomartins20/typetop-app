const fs = require("node:fs"), p = require("node:path"), crypto = require("node:crypto");
const folder = p.join(require("os").homedir(),"Library","Fonts","typetop");
const marker = ".typetop-managed-v1";
function owned(create) {
  if (!fs.existsSync(folder)) {
    if (!create) return false;
    fs.mkdirSync(p.dirname(folder),{recursive:true});
    fs.mkdirSync(folder,{mode:0o700});
    fs.writeFileSync(p.join(folder,marker),"typetop",{flag:"wx"});
  }
  if (!fs.lstatSync(folder).isDirectory() ||
      !fs.lstatSync(p.join(folder,marker),{throwIfNoEntry:false})?.isFile())
    throw Error("The typetop folder in Library/Fonts is not managed by this app.");
  return true;
}
function install(f,enabled) {
  if (!/^[a-f0-9]{64}$/.test(f.id) || ![".otf",".ttf"].includes(f.ext))
    throw Error("Invalid font");
  if (!owned(enabled)) return "";
  const dst=p.join(folder,"tiptop-"+f.id+f.ext);
  const stat=fs.lstatSync(dst,{throwIfNoEntry:false});
  if (stat && !stat.isFile()) throw Error("Unexpected font path");
  if (!enabled && !stat) return "";
  const bytes=fs.readFileSync(stat?dst:f.path);
  if (crypto.createHash("sha256").update(bytes).digest("hex")!==f.id)
    throw Error("Font contents have changed");
  if (!enabled) fs.unlinkSync(dst);
  else if (!stat) fs.writeFileSync(dst,bytes,{flag:"wx"});
  return enabled?"active":"";
}
function clear() {
  if (!owned(false)) return;
  for (const file of fs.readdirSync(folder)) {
    const m=/^tiptop-([a-f0-9]{64})(\.ttf|\.otf)$/.exec(file);
    if(m) install({id:m[1],ext:m[2]},false);
  }
}
function inventory() {
  const files=[];
  function walk(dir) {
    let entries;
    try { entries=fs.readdirSync(dir,{withFileTypes:true}); } catch {return;}
    for(const entry of entries) {
      const file=p.join(dir,entry.name);
      if(entry.isDirectory()) walk(file);
      else if(entry.isFile() && /\.(ttf|otf|ttc)$/i.test(file)) files.push(file);
    }
  }
  for(const dir of [p.dirname(folder),"/Library/Fonts","/System/Library/Fonts","/System/Library/AssetsV2/com_apple_MobileAsset_Font7"]) walk(dir);
  return files;
}
module.exports={install,folder,inventory,clear,notify(){}};
