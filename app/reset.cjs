// Reset only the current Windows user's app-owned data, after the old
// Electron process has released its session files. Never follow watched paths.
const fs = require("node:fs");
const path = require("node:path");
const marker = ".reset-pending";
const owned = ["library", "library.migrating", "profile", "browser", "downloads",
  "logs", "temp", "crashes", "private-library.json", "private-library.json.tmp"];
function validate(dir) {
  if ((path.basename(dir)!=="mac" && !/^S-1-[0-9-]+$/.test(path.basename(dir))) ||
      path.basename(path.dirname(dir)) !== "data")
    throw Error("Unexpected profile path.");
  for (const folder of [path.dirname(dir),dir]) {
    const stat = fs.lstatSync(folder);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw Error("Cannot reset a redirected profile.");
  }
  for(const name of [...owned, marker,"profile/activated"]) {
    if(fs.lstatSync(path.join(dir,name),{throwIfNoEntry:false})?.isSymbolicLink())
      throw Error("Remove links from the app data folder before resetting.");
  }
}
function prepare(dir, state, full = true) {
  validate(dir);
  const external = [...(state.folders || []), state.preferences?.backup].filter(Boolean);
  for(const location of external) {
    const real = fs.existsSync(location) ? fs.realpathSync.native(location) : location;
    const relative = path.relative(dir,real);
    if (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".."+path.sep))
      throw Error("Move your watched folder or backup outside app data before resetting.");
  }
  fs.writeFileSync(path.join(dir,marker),full ? "tiptop-local-reset-v1" : "tiptop-settings-v1",{flag:"wx"});
}
function pending(dir) {
  return fs.existsSync(path.join(dir,marker));
}
function finish(dir, deactivate) {
  if (!pending(dir)) return false;
  validate(dir);
  const flag=path.join(dir,marker);
  if (!fs.lstatSync(flag).isFile()) throw Error("Invalid reset request.");
  const mode = fs.readFileSync(flag,"utf8");
  if (mode === "tiptop-settings-v1") {
    const db = path.join(dir,"library","local.json");
    if (fs.existsSync(db)) {
      if (!fs.lstatSync(db).isFile()) throw Error("Invalid library.");
      const state = JSON.parse(fs.readFileSync(db,"utf8"));
      delete state.privateSiteConsent;
      delete state.privateSiteSelection;
      // Preserve library, watched paths, active fonts and preferences.
      for (const key of ["tray","login","updates","fontUpdates","autoUpdate","photoshop","photoshopGoogle",
                         "websiteSearch","catalogSearch","install"]) delete state.preferences?.[key];
      Object.assign(state.preferences ??= {}, {tray:true,login:false,updates:true});
      const tmp = db+"."+require("node:crypto").randomUUID()+".tmp";
      fs.writeFileSync(tmp,JSON.stringify(state),{flag:"wx"});
      fs.renameSync(tmp, db);
    }
    fs.unlinkSync(flag);
    return true;
  }
  if (mode!=="tiptop-local-reset-v1")
    throw Error("Invalid reset request.");
  deactivate();
  for(const name of owned) {
    fs.rmSync(path.join(dir,name),{force:true,recursive:true,maxRetries:5,retryDelay:150});
  }
  // An empty library also prevents legacy AppData imports after reset.
  fs.mkdirSync(path.join(dir,"library"),{recursive:true});
  fs.unlinkSync(flag);
  return true;
}
module.exports={prepare,pending,finish};
