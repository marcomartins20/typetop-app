const test=require("node:test"),assert=require("node:assert/strict"),ps=require("./photoshop.cjs");
test("Adobe host detection handles busy apps, missing names and duplicate reports",async()=>{
 const actual=await ps.missing(async(_, [,script])=>{
   if(script.includes("com.adobe.InDesign"))throw Error("busy");
   return {stdout:script.includes("com.adobe.illustrator")?"PARTIAL:Inter-Regular|Other-Bold|bad id":"OK:Inter-Regular"};
 });
 assert.deepEqual(actual,{names:["Inter-Regular","Other-Bold"],checked:["Photoshop"],partial:["Illustrator","InDesign"],limited:false});
 const empty=await ps.missing(async()=>({stdout:"NO_APP"}));
 assert.equal(empty.names.length+empty.checked.length+empty.partial.length,0);
});
test("manual and Adobe recovery only use exact unambiguous fonts",async()=>{
 const items={};for(const [id,postscript] of [["a","Test-Bold"],["b","Test-Bold"],["c","Test-Regular"],["d","Test-Light"]])
 items[id]={id,postscript,ext:".ttf"};
 const state={preferences:{},excluded:{d:true}};
 const saved=[];
 const actual=await ps.resolve(["Test-Bold","Test-Regular","Test-Light"],{items,state,activate:async id=>saved.push(id)});
 assert.deepEqual(saved,["c"]);assert.deepEqual(actual.unresolved,["Test-Bold","Test-Light"]);
});
