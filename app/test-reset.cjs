const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const reset = require(process.argv[2] ? path.resolve(process.argv[2], "reset.cjs") : "./reset.cjs");
const base = fs.mkdtempSync(path.join(require("os").tmpdir(),"tt-reset-"));
const dir = path.join(base,"data","S-1-5-21-555-555-555-1010");
function put(file) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,"test");
  return file;
}
try {
  const keep = ["backup/font.ttf","watched/font.otf","data/S-1-5-18/profile/session",
    "data/S-1-5-18/library/font.ttf","installer.exe"].map(name=>put(path.join(base,name)));
  const files = ["library/local.json","library/test.ttf","profile/activated/font.ttf",
    "profile/account-demo.bin","private-library.json","browser/cache","temp/demo",
    "crashes/demo","logs/demo","downloads/demo","library.migrating/local.json"]
    .map(name=>put(path.join(dir,name)));
  const state = {folders:[path.join(base,"watched")],preferences:{backup:path.join(base,"backup")}};
  assert.throws(()=>reset.prepare(base,state),/Unexpected/);
  assert.throws(()=>reset.prepare(dir,{folders:[path.join(dir,"library")]}),/Move/);
  assert.throws(()=>reset.prepare(dir,{preferences:{backup:path.join(dir,"profile")}}),/Move/);
  const junction = path.join(dir,'library','link-test');
  const db = path.join(dir,"library","local.json");
  fs.writeFileSync(db,JSON.stringify({preferences:{github:true,login:true},meta:{sample:true},privateSiteConsent:"fixture"}));
  reset.prepare(dir,state,false);
  assert(reset.finish(dir,()=>assert.fail("Settings reset cannot remove fonts")));
  const kept=JSON.parse(fs.readFileSync(db));
  assert(!("privateSiteConsent" in kept));
  assert(kept.meta.sample&&kept.preferences.github&&!kept.preferences.login);
  assert(files.every(file=>fs.existsSync(file)));
  let links=true;
  try { fs.symlinkSync(path.join(base,"watched"),junction,"junction"); }
  catch(e) { if(e.code!=="EPERM") throw e; links=false; }
  assert(!reset.finish(dir,()=>assert.fail()));
  reset.prepare(dir,state);
  assert.throws(()=>reset.prepare(dir,state),/EEXIST/);
  assert.throws(()=>reset.finish(dir,()=>{throw Error("locked")}),/locked/);
  assert(reset.pending(dir));
  assert(files.every(file=>fs.existsSync(file)));
  let deactivated=0;
  assert(reset.finish(dir,()=>deactivated++));
  assert.equal(deactivated,1);
  assert(!reset.pending(dir));
  assert(files.every(file=>!fs.existsSync(file)));
  assert.deepEqual(fs.readdirSync(path.join(dir,"library")),[]);
  assert(!reset.finish(dir,()=>assert.fail()));
  assert(keep.every(file=>fs.readFileSync(file,"utf8")==="test"));
  const original=fs.lstatSync, link=path.join(dir,"browser");
  if(links) fs.symlinkSync(path.join(base,"backup"),link,"junction");
  else fs.lstatSync=(f,...args)=>f===link?{isSymbolicLink:()=>true}:original(f,...args);
  try { assert.throws(()=>reset.prepare(dir,state),/links/); }
  finally { fs.lstatSync=original; }
  console.log("Junction check:",links?"native":"simulated");
  assert(keep.every(file=>fs.existsSync(file)));
  console.log("Reset OK: cancellation, isolation, external backups, junctions, session, activation files, safe retry.");
} finally {
  if(path.dirname(base)===path.resolve(require("os").tmpdir()) && path.basename(base).startsWith("tt-reset-"))
    fs.rmSync(base,{recursive:true,force:true});
}
