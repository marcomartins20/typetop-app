const p = require("node:path");
async function missing(run) {
  const sources=[["Photoshop","/missing"],["Illustrator","/missing-ai"],["InDesign","/missing-id"]];
  const results=await Promise.all(sources.map(async ([name,flag])=>{
    try {
      const {stdout}=await run(p.join(__dirname,"font-check.exe"),[flag],{windowsHide:true,timeout:14000});
      const result=stdout.trim();
      if(result==="NO_APP" || result==="NO_DOCUMENT") return null;
      if(/^(OK|PARTIAL):/.test(result)) {
        const ids=result.slice(result.indexOf(":")+1).split("|").filter(Boolean);
        const names=ids.filter(x=>/^[A-Za-z0-9._+-]{1,128}$/.test(x));
        return {name,names,partial:!result.startsWith("OK:") || names.length!==ids.length};
      }
    } catch { /* One busy host must not suppress the other reports. */ }
    return {name,names:[],partial:true};
  }));
  const docs=results.filter(Boolean);
  const names=[...new Set(docs.flatMap(x=>x.names))];
  return {names:names.slice(0,100), checked:docs.filter(x=>!x.partial).map(x=>x.name),
    partial:docs.filter(x=>x.partial).map(x=>x.name),limited:names.length>100};
}
function variant(rows, ps) {
  const letters = (s) => s.toLowerCase().replace(/[\s_-]/g, "");
  const weights = [
    "",
    "Thin",
    "ExtraLight",
    "Light",
    "Regular",
    "Medium",
    "SemiBold",
    "Bold",
    "ExtraBold",
    "Black",
  ];
  for (const f of rows) {
    if (!letters(ps).startsWith(letters(f.name))) continue;
    for (const v of f.variants) {
      const w = weights[parseInt(v) / 100];
      if (!w) continue;
      const style = v.endsWith("i") ? (w === "Regular" ? "" : w) + "Italic" : w;
      if (
        letters(ps) === letters(f.name + style) ||
        (v === "400" && letters(ps) === letters(f.name))
      )
        return [f.name, v];
    }
  }
}
async function resolve(
  names,
  { state, items, google, download, activate },
) {
  let catalog;
  const unresolved = [],
    restored = [];
  for (const ps of names)
    try {
      const eq = (f) => f.postscript === ps && [".ttf", ".otf"].includes(f.ext);
      const local = Object.values(items).filter(eq);
  const ids = [...new Set(local.map(f => f.id))];
      let id = ids[0];
      if (ids.length > 1 || state.excluded?.[id]) throw Error();
      if (!id && state.preferences.photoshopGoogle) {
        catalog ??= await google();
        const style = variant(catalog, ps);
        if (style) id = await download(...style, ps);
      }
      if (!id || !(await activate(id, ps))) throw Error();
      restored.push(ps);
    } catch {
      unresolved.push(ps);
    }
  return { restored, unresolved };
}
module.exports = { missing, variant, resolve };
