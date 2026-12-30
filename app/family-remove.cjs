const fs = require("node:fs"), p = require("node:path");
const {randomUUID} = require("node:crypto");
const key = s => String(s || "").trim().normalize("NFC").toLowerCase();
const valid = /^[a-f0-9]{64}$/;
function inside(root,file) {
  const relative=p.relative(fs.realpathSync(root),fs.realpathSync(file));
  return !!relative && !relative.startsWith("..") && !p.isAbsolute(relative);
}
function details(plan) {
  const {single,name,active,files,backup,watched,ids,styles}=plan;
  return {
    type:"warning", title:single?"Delete font":"Delete family",
    message:"Delete "+name+" everywhere?",
    detail:[
      styles+(styles===1?" style · ":" styles · ")+ids.length+(ids.length===1?" font file":" font files across all versions"),
      files.length+" local files (including "+watched.length+" watched originals) · "+active+" active copies managed by tiptop",
          " "+backup+" connected backup files will be removed.",
      (single?"Only this version will be removed.":"This affects the entire family, including hidden and filtered styles.")+" Local deletion cannot be undone. System fonts, other PCs and disconnected backups are unchanged.",
      watched.length ? "Original files in watched folders will also be deleted:\n"+watched.join("\n") : ""
    ].filter(Boolean).join("\n\n"),
    buttons:["Cancel","Delete everywhere"],cancelId:0,defaultId:0,noLink:true
  };
}
async function remove({state,items,root,hash,run,request,anchor,mode,single=false,confirm,registration,notify,save}) {
  if (!valid.test(anchor) || mode!=="everywhere") throw Error("Invalid family operation.");
  const prefs=state.preferences||{};
  const row=items[anchor];
  const family=key(row?.name);
  if (!family) throw Error("Family no longer available.");
  const chosen=new Map(), active=[];
  for (const [id,f] of Object.entries(items)) if ((!single||id===anchor) && key(f.name)===family) chosen.set(id,f);
  if (!chosen.size || !chosen.has(anchor)) throw Error("Sync your library and try again.");
  for(const [id,f] of chosen) {
    if(!valid.test(id)) throw Error("Invalid font identifier.");
    if (state.installed?.[id]) active.push({...f,id});
  }
  const watched=[], paths=new Map();
  const backupDir=prefs.backup ? p.join(prefs.backup,"tiptop") : null;
  let backup=0, metaFile, prior, next;
  for (const [file,f] of Object.entries(state.cache||{})) {
    if (!chosen.has(f.id)) continue;
    const external=!inside(root,file);
    if (external) watched.push(file);
    paths.set(file,{id:f.id,roots:external?state.folders:[root]});
  }
  if (backupDir) {
    fs.accessSync(prefs.backup);
    const dir=p.join(backupDir,"fonts");
    if (fs.existsSync(dir)) {
      if (!inside(prefs.backup,dir)) throw Error("Invalid backup folder.");
      for (const file of fs.readdirSync(dir)) {
        const id=file.slice(0,64);
        if (!chosen.has(id) || !/^[a-f0-9]{64}\.(ttf|otf|woff2?)$/.test(file)) continue;
        paths.set(p.join(dir,file),{id,roots:[dir]});
        backup++;
      }
    }
    metaFile=p.join(backupDir,"tiptop.json");
    if(fs.existsSync(metaFile)) {
      if (!fs.lstatSync(metaFile).isFile() || !inside(prefs.backup,metaFile)) throw Error("Invalid backup metadata.");
      prior=fs.readFileSync(metaFile,"utf8");
      next=JSON.parse(prior);
      for(const id of chosen.keys()) delete next[id];
    }
  }
  function check() {
    const checked=new Set();
    function verify(file,id) {
      const bytes=fs.readFileSync(file);
      if (hash(bytes)!==id) throw Error("A font changed. Rescan and retry.");
      checked.add(id);
    }
    for (const [file,{id,roots}] of paths) {
      if (!/\.(ttf|otf|woff2?)$/i.test(file) || !fs.lstatSync(file).isFile() ||
          !roots?.some(dir=>fs.existsSync(dir)&&inside(dir,file))) throw Error("Unexpected font location.");
      verify(file,id);
    }
    for (const f of active) if(f.activationOnly) verify(f.path,f.id);
    for(const id of chosen.keys()) if (items[id] && !checked.has(id)) throw Error("Rescan this family first.");
    if (prior!==undefined && fs.readFileSync(metaFile,"utf8")!==prior) throw Error("Backup changed. Retry.");
  }
  check();
  const ids=[...chosen.keys()];
  const plan={single,name:single?[row.name,row.style,row.version].filter(Boolean).join(' '):row.name,ids,styles:new Set([...chosen.values()].map(f=>key(f.style))).size,
    watched,files:[...paths.keys()],backup,active:active.length};
  if (!await confirm(details(plan))) return [];
  const staged=[], disabled=[];
  let started=false;
  function stage() {
    if (started) throw Error("Duplicate removal.");
    check();
    started=true;
    function move(file) {
      const tmp=file+"."+randomUUID()+".tt-pending";
      fs.renameSync(file,tmp);
      staged.push([file,tmp]);
    }
    for(const file of paths.keys()) move(file);
    if (prior!==undefined) {
      move(metaFile);
      fs.writeFileSync(metaFile,JSON.stringify(next),{flag:"wx"});
    }
    for(const f of active) {
      const original=f.activationOnly ? fs.readFileSync(f.path) : null;
      disabled.push([f,original]);
      registration(f,false);
    }
  }
  try {
    stage();
    if (!started) throw Error("Removal was interrupted.");
  } catch (error) {
    let failed=false;
    for(const [file,tmp] of staged.reverse()) try {
      if(file===metaFile && fs.existsSync(file) && fs.readFileSync(file,"utf8")===JSON.stringify(next)) fs.unlinkSync(file);
      if(fs.existsSync(file)) throw Error();
      fs.renameSync(tmp,file);
    } catch { failed=true; }
    for (const [f,b] of disabled) try {
      if(b && !fs.existsSync(f.path)) fs.writeFileSync(f.path,b,{flag:"wx"});
      registration(f,true);
    } catch { failed=true; }
    if (disabled.length) notify();
    if (failed) throw Error("Rollback incomplete. Check .tt-pending files and font registrations before syncing.");
    throw error;
  }
  for(const id of ids) {
    for(const field of ["meta","sources"]) if(state[field]) delete state[field][id];
    for(const field of ["installed","excluded","legacy","fontChecks"]) if(state[field]) delete state[field][id];
  }
  for(const map of [state.cache,state.activationCache]) for(const [file,f] of Object.entries(map||{}))
    if(chosen.has(f.id)) delete map[file];
  save();
  if (disabled.length) notify();
  let leftover=false;
  for(const [,tmp] of staged) try { fs.unlinkSync(tmp); } catch { leftover=true; }
  if(leftover) throw Error("Family removed. Some .tt-pending files could not be deleted.");
  return ids;
}
module.exports={remove,details};
