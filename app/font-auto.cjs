const updates = require("./font-updates.cjs");
const versions = require("./versions.cjs");
const day = 86400000;
const key = name => name.trim().normalize("NFC").toLowerCase();
module.exports = function ({state, items, google, read, save, now = Date.now}) {
  let running = false, retry = 0, index, expires = 0, idle = 0, previous;
  const enabled = () => state.preferences?.fontUpdates !== false;
  function remember(results, started) {
    const cache = state.fontChecks ??= {};
    let changed = false;
    for (const r of results) {
      if (!Object.hasOwn(items(),r.id) || cache[r.id]?.at > started) continue;
      const old = cache[r.id]?.newer;
      const failed = /unavailable|could not verify/i.test(r.status);
      const newer = failed ? old : r.target ? undefined : r.newer;
      changed ||= newer !== old;
      cache[r.id] = {at:started, next:started+(failed ? 3600000 : day), newer};
    }
    save();
    return changed;
  }
  async function manual(fonts, ids) {
    const started = now();
    const results = await updates.check(fonts,ids,google,read);
    remember(results,started);
    return results;
  }
  function annotate(fonts) {
    for (const f of fonts) {
      const v = state.fontChecks?.[f.id]?.newer;
      if (v && versions.compare(v,f.latestRevision || f.revision)>0) f.fontUpgrade = v;
    }
  }
  async function tick() {
    const started = now(), library = items();
    if (running || !enabled() || retry>started || (library===previous && idle>started)) return;
    previous=library;
    idle=0;
    running=true;
    try {
      const pending=Object.values(library).filter(f => f.postscript && versions.revision(f) &&
        !(state.fontChecks?.[f.id]?.next>started));
      if (!pending.length) { idle=started+60000;return; }
      if (!index || expires<=started) {
        index = new Map((await google()).map(x=>[key(x.name),x]));
        expires=started+day;
      }
      const batch = new Map();
      for (const f of pending) {
        const name=key(f.name);
        if (!index.has(name)) continue;
        if(!batch.has(name)) batch.set(name,[]);
        batch.get(name).push(f);
        if (batch.size>=3 || batch.get(name).length>=3) break;
      }
      if (!batch.size) { idle=Math.min(expires,started+60000);return; }
      const results=[];
      for (const [name,rows] of batch) {
        if (!enabled() || items()!==library) return;
        results.push(...await updates.check(rows,rows.map(f=>f.id),async()=>[index.get(name)],
          (...args)=>{if(!enabled()) throw Error();return read(...args);}));
      }
      if (enabled() && items()===library) return remember(results,started);
    } catch { retry=started+900000; }
    finally { running=false; }
  }
  return {tick,manual,annotate};
};
