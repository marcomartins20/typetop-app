const versions = require("./versions.cjs");
const clean = value => String(value||"").trim().normalize("NFC").toLowerCase();
function matches(a,b) {
  return clean(a.name)===clean(b.name) && clean(a.style)===clean(b.style) &&
    clean(a.postscript) && clean(a.postscript)===clean(b.postscript) &&
    (a.weight||400)===(b.weight||400) && (a.width||5)===(b.width||5) &&
    JSON.stringify(a.range||null)===JSON.stringify(b.range||null) &&
    clean(a.edition)===clean(b.edition);
}
function face(bytes) {
  const f=require("fontkit").create(bytes), axis=f.variationAxes?.wght;
  return {name:f.getName("preferredFamily")||f.familyName,
    style:f.getName("preferredSubfamily")||f.subfamilyName,
    postscript:f.postscriptName,version:f.getName("version"),
    weight:f["OS/2"]?.usWeightClass||400,width:f["OS/2"]?.usWidthClass||5,
    variable:Object.keys(f.variationAxes||{}).length>0,
    edition:require("./fontmeta.cjs").edition(f),range:axis?[axis.min,axis.max]:null};
}
function variant(f) {
  return String(f.weight||400)+(/italic|oblique/i.test(f.style)?"i":"");
}
async function check(fonts,ids,google,read) {
  if (!Array.isArray(ids)||!ids.length||ids.length>fonts.length) throw Error("Select a family first.");
  const byId=new Map(fonts.map(f=>[f.id,f]));
  const rows=[...new Set(ids)].map(id=>byId.get(id));
  if(rows.some(f=>!f || clean(f.name)!==clean(rows[0].name))) throw Error("Refresh the family first.");
  let service, failed=false;
  try { service=(await google()).find(x=>clean(x.name)===clean(rows[0].name)); }
  catch { failed=true; }
  const cache=new Map(), reports=[];
  for(const f of rows) {
    const current=versions.revision(f);
    const result={id:f.id,current,style:f.style,active:f.active,status:"No matching Google Fonts release"};
    reports.push(result);
    if(!current){result.status="Unknown file version";continue;}
    const offer=(candidate,source,id)=>{
      if(!matches(f,candidate)) return false;
      const v=versions.revision(candidate);
      if(!v) return false;
      if(versions.compare(v,result.newer||current)>0) Object.assign(result,{newer:v,source,target:id});
      return true;
    };
    for(const other of fonts) if(other.id!==f.id)
      offer(other,"Your library",other.id);
    const code=variant(f);
    if(failed) result.status="Google Fonts unavailable";
    if(!service?.variants?.includes(code)) continue;
    if(!cache.has(code)) {
      try { cache.set(code,face(await read(service.name,code))); }
      catch { cache.set(code,null); }
    }
    const candidate=cache.get(code);
    if(!candidate) result.status="Could not verify Google Fonts";
    else if(offer(candidate,"Google Fonts",null))
      result.status="No newer version on Google Fonts";
  }
  return reports;
}
async function getUpdate(f,wanted,google,read) {
  const current=versions.revision(f);
  if(!current || typeof wanted!=="string") throw Error("Check the version first.");
  const service=(await google()).find(x=>clean(x.name)===clean(f.name));
  const code=variant(f);
  if(!service?.variants?.includes(code)) throw Error("Release unavailable.");
  const bytes=await read(service.name,code),candidate=face(bytes);
  if(!matches(f,candidate)||versions.revision(candidate)!==wanted||versions.compare(wanted,current)<=0)
    throw Error("Release changed. Check for updates again.");
  return bytes;
}
module.exports={check,getUpdate,matches,face};
function classify(library, candidate) {
  const prior=library.filter(f=>matches(f,candidate) && f.ext===candidate.ext && !!f.variable===!!candidate.variable);
  if(library.some(f=>f.id===candidate.id && !f.cloud && !f.activationOnly)) return {kind:"same"};
  const rev=versions.revision(candidate);
  if(!rev) return {kind:"unknown"};
  const here=prior.filter(f=>!f.cloud && !f.activationOnly);
  if(here.some(f=>versions.revision(f)&&versions.compare(versions.revision(f),rev)===0)) return {kind:"same"};
  const best=here.map(versions.revision).filter(Boolean).sort((a,b)=>versions.compare(b,a))[0];
  if(!best) return {kind:here.length?"unknown":"missing"};
  return versions.compare(rev,best)>0 ? {kind:"newer",change:"v"+best+" → v"+rev} : {kind:"older"};
}
// Hold a bounded, short-lived review in the main process. Never trust a renderer file path.
function review(getFonts,put) {
  let pending,timer;
  function clear(){clearTimeout(timer);pending=undefined;}
  function check(entries) {
    clear();
    const library=getFonts(), counts={same:0,older:0,missing:0,newer:0,unknown:0}, seen=new Set();
    const changes=new Set(), files=new Map();
    let size=0;
    for(const entry of entries) {
      const [bytes,ext]=entry;
      size+=bytes.length;
      if(size>96000000) throw Error("Choose fewer styles to check.");
      const id=createId(bytes);
      if(seen.has(id)) continue;
      seen.add(id);
      const f={...face(bytes),id,ext};
      const {kind,change}=classify(library,f);
      counts[kind]++;
      if(change) changes.add(change);
      if(kind!=="same" && kind!=="older") files.set(id,{entry,f});
    }
    const token=require("node:crypto").randomUUID();
    if(files.size) {
      pending={files,token};
      timer=setTimeout(clear,90000);
      timer.unref();
    }
    return {token:files.size?token:null,counts,changes:[...changes]};
  }
  function apply(token) {
    if(!pending || pending.token!==token) throw Error("Check the version again before adding.");
    const {files}=pending;
    clear();
    const library=getFonts();
    let added=0;
    for(const {entry,f} of files.values()) {
      if(["same","older"].includes(classify(library,f).kind)) continue;
      put(...entry);
      added++;
    }
    return added;
  }
  return {check,apply,clear};
}
function createId(bytes){return require("node:crypto").createHash("sha256").update(bytes).digest("hex");}
module.exports.review=review;
module.exports.classify=classify;
