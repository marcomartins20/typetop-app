const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs");
const u=require("./font-updates.cjs"),v=require("./versions.cjs"),create=require("./font-auto.cjs");
const bytes=fs.readFileSync(process.env.WINDIR+"/Fonts/arial.ttf");
const f={...u.face(bytes),id:"a",active:true,version:"0.001"};
test("daily check, local match only, verified download, active version retained",async()=>{
 const state={preferences:{fontUpdates:false}};
 const items={a:f,b:{...f,id:"b",name:"Unknown"},c:{...f,id:"c",postscript:"Other"}};
 let time=1,requests=0,files=0;
 const google=async()=>{requests++;return [{name:f.name,variants:["400"]}]};
 const read=async()=>{files++;return bytes};
 const auto=create({state,items:()=>items,google,read,save(){},now:()=>time});
 await auto.tick();assert.equal(requests,0);
 state.preferences.fontUpdates=true;
 assert(await auto.tick());assert.equal(files,1);
 const rows=v.annotate(Object.values(items).map(x=>({...x})));auto.annotate(rows);
 const latest=rows[0].fontUpgrade;
 assert(latest);assert(!rows[1].fontUpgrade && !rows[2].fontUpgrade);
 await auto.tick();assert.equal(files,1);
 const next=await u.getUpdate(f,latest,google,read);assert.equal(next,bytes);
 const both=v.annotate([{...f},{...u.face(next),id:"added"}]);auto.annotate(both);
 assert(!both[0].fontUpgrade && both[0].active);
 time+=86400001;await auto.tick();assert.equal(files,3);
});
test("no stale result after library removal",async()=>{
 let library={a:f};const state={};
 const auto=create({state,items:()=>library,google:async()=>[{name:f.name,variants:["400"]}],
 read:async()=>{library={};return bytes},save(){throw Error()}});
 await auto.tick();assert(!state.fontChecks);
});
test("multi-word search without exact name, deduplicated and restricted to same site",()=>{
 const suggestions=require("./directory-download.cjs").suggestions;
 const html='<a href="/a">Neue Helvetica LT Font</a><a href="/b">Helvetica Now</a><a href="/c">Neue Helvetica LT</a><a href="https://other.example.org">Helvetica Neue Pro</a>';
 assert.deepEqual(suggestions(html,"helv neue","https://www.example.org"),["Neue Helvetica LT"]);
});
