const k = require("koffi"),
  fs = require("fs"),
  p = require("path"),
  crypto = require("crypto");
const adv = k.load("advapi32.dll"),
  gdi = k.load("gdi32.dll"),
  user = k.load("user32.dll");
const add = gdi.func("int AddFontResourceExW(str16,uint32,void*)");
const drop = gdi.func("int RemoveFontResourceExW(str16,uint32,void*)");
const post = user.func("int PostMessageW(uintptr_t,uint32,uintptr_t,intptr_t)");
const open = adv.func(
  "long RegOpenKeyExW(intptr_t,str16,uint32,uint32,_Out_ uintptr_t*)",
);
const write = adv.func(
  "long RegSetValueExW(uintptr_t,str16,uint32,uint32,void*,uint32)",
);
const del = adv.func("long RegDeleteValueW(uintptr_t,str16)");
const close = adv.func("long RegCloseKey(uintptr_t)");
const folder=p.join(require('electron').app.getPath('userData'),'activated')
const legacy = p.join(
  process.env.LOCALAPPDATA,
  "Microsoft",
  "Windows",
  "Fonts",
);
const key = "Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";
const notify = () => post(65535, 29, 0, 0);
function install(f, enabled) {
  if (!/^[a-f0-9]{64}$/.test(f.id) || ![".ttf", ".otf"].includes(f.ext))
    throw Error("Windows does not support this format.");
  const handle = [0],
    name = "tiptop-" + f.id,
    dest = p.join(folder, name + f.ext);
  const status = open(-2147483647, key, 0, 2, handle);
  if (status) throw Error("Windows registry unavailable (" + status + ")");
  try {
    if (enabled) {
      fs.mkdirSync(folder, { recursive: true });
      if (!fs.existsSync(dest))
        fs.copyFileSync(f.path, dest, fs.constants.COPYFILE_EXCL);
      if (
        crypto
          .createHash("sha256")
          .update(fs.readFileSync(dest))
          .digest("hex") !== f.id
      )
        throw Error("File integrity check failed");
      const buf = Buffer.from(dest + "\0", "utf16le");
      if (write(handle[0], name, 0, 1, buf, buf.length))
        throw Error("Could not register the font");
      const count = add(dest, 0, null);
      if(count){
 const previous=p.join(legacy,name+f.ext)
 if(fs.existsSync(previous)&&fs.lstatSync(previous).isFile()&&crypto.createHash('sha256').update(fs.readFileSync(previous)).digest('hex')===f.id){
 drop(previous,0,null)
 try{fs.unlinkSync(previous)}catch{}
 }}
 return count ? "active" : "reiniciar";
    }
    const code = del(handle[0], name);
    if (code !== 0 && code !== 2)
      throw Error("Could not remove the registry entry");
    drop(dest, 0, null);
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    return "";
  } finally {
    close(handle[0]);
  }
}
module.exports={install,notify};
