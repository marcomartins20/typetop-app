import {setTimeout as delay} from "node:timers/promises";
for(let i=0;i<45;i++){
  await delay(1000);
  const pages=await fetch("http://127.0.0.1:9222/json/list").then(r=>r.json()).catch(()=>[]);
  const page=pages.find(x=>x.url.endsWith("/index.html"));
  if(!page) continue;
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  const result=await new Promise((resolve,reject)=>{
    ws.onerror=reject;
    ws.onopen=()=>ws.send(JSON.stringify({id:1,method:"Runtime.evaluate",params:{
      expression:'(async()=>({ready:document.readyState,search:!!document.querySelector("#q"),version:(await tip.call("prefs")).version}))()',
      awaitPromise:true,returnByValue:true}}));
    ws.onmessage=e=>resolve(JSON.parse(e.data).result);
  });
  ws.close();
  console.log(result);
  const v=result?.result?.value;
  if(v?.ready==="complete" && v.search && v.version==="0.6.1") process.exit(0);
}
throw Error("Mac launch check failed");

