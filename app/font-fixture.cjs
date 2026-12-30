const os=require("node:os"),path=require("node:path"),fs=require("node:fs");
const file={
  darwin:"/System/Library/Fonts/Supplemental/Arial.ttf",
  linux:"/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  win32:path.join(process.env.WINDIR||"","Fonts","arial.ttf")
}[os.platform()];
module.exports=fs.readFileSync(file);
