const test = require("node:test");
const assert = require("node:assert/strict");
const { resolve } = require("./directory-download.cjs");
const base = {
  name: "Example",
  url: "https://example.org/",
  search: "/fonts/{slug}/",
  match: "title",
};
const title = "<title>Test Sans Font Family – Example</title>";
function query(html, input = base, detail, landing) {
  const calls = [];
  let timeout;
  const reader = async (url, max, redirects, signal) => {
    calls.push(url);
    assert.equal(new URL(url).origin, new URL(input.url).origin);
    assert.equal(max, 3500000);
    assert.equal(redirects, 0);
    assert(signal instanceof AbortSignal);
    timeout ??= signal;
    assert.equal(signal, timeout);
    const data = [html, detail, landing][calls.length-1];
    if (data instanceof Error) throw data;
    assert(data && calls.length <= 3);
    return Buffer.from(data);
  };
  return resolve(input, "Test Sans", reader).then(result => ({ calls, result }));
}
test("match an exact family, prefer its archive and never request files during search", async () => {
  const { calls, result } = await query(title +
    '<a href="/TestSans-Regular.ttf">Regular</a>' +
    '<a href="../Test_Sans.ZIP?x=3&amp;v=1">Download</a>');
  assert.deepEqual(calls, ["https://example.org/fonts/test-sans/"]);
  assert.equal(result.page, calls[0]);
  assert.equal(result.url, "https://example.org/fonts/Test_Sans.ZIP?x=3&v=1");
  assert(result.match && result.license);
  assert.match(result.status, /License unverified/);
  const otf = await query('<h1>Test <span>Sans</span> Font</h1><a href="/Test%20Sans.otf">Download</a>',
    { ...base, match: "heading" });
  assert.equal(otf.result.url,"https://example.org/Test%20Sans.otf");
});
test("lookup via links or images first confirms the exact family on the detail page", async () => {
  for (const match of ["links","image"]) {
    const row = { ...base, search:"/?s={query}", match, aliases:{"Test Local":"Test Sans"} };
    const { calls, result } = await query(
      '<a href="/other">Test Sans Pro</a><a href="//other.invalid/"><img alt="Test Sans"></a>' +
      '<a href="/post.html"><img alt="Test Local"/><span>Test Local</span></a>',row,
      '<h1>Test Local</h1><a href="/TestSans.ttf">Download</a>');
    assert.deepEqual(calls,["https://example.org/?s=Test%20Sans","https://example.org/post.html"]);
    assert.equal(result.page,calls[1]);
    assert.equal(result.url,"https://example.org/TestSans.ttf");
  }
  const bad = await query('<a href="/other">Test Sans</a>',{...base,match:"links"},
    '<h1>Test Sans Pro</h1><a href="/TestSans.zip">Download</a>');
  assert(!bad.result.match && !bad.result.url);
});
test("reject lookalikes, gate pages and sponsored links even with a matching title", async () => {
  for (const link of [
    '<a href="http://example.org/TestSans.otf">Download</a>',
    '<a href="//other.invalid/TestSans.otf">Download</a>',
    '<a href="https://username@example.org/TestSans.otf">Download</a>',
    '<a href="https://example.org:8443/TestSans.ttF">Download</a>',
    '<a href="/TestSans.zip?redirect=https%3A%2F%2Fother.invalid">Download</a>',
    '<a href="/TestSans.zip.exe" download="TestSans.ttf">Download</a>',
    '<a data-href="/TestSans.zip" href="/checkout/">Download</a>',
    '<a href="/TestSans-Pro.zip">Download</a>',
    '<a rel="sponsored" href="/TestSans.otf">Download</a>',
    '<a href="/ads/TestSans.otf">Download</a>',
    '<a href="/TestSans.otf" onclick="return false">Download</a>',
    '<a href="/TestSans.ttf" download="unsafe.html">Download</a>',
    '<a href="/download/other">Download</a>',
    '<a href="/download/TestSans">Buy now</a>',
    '<a href="/login">Download</a>',
    '<!-- <a href="/TestSans.otf">Download</a> -->',
    '<script>const text = \'<a href="/TestSans.otf">Download</a>\'</script>',
    '<h1>Test Sans Pro</h1><a href="/TestSans.otf">Download</a>',
  ]) {
    const {result,calls} = await query(title+link);
    assert.equal(result.match,true,link);
    assert.equal(result.url,undefined,link);
    assert.equal(calls.length,1,link);
  }
  const {result} = await query('<title>Test Sans Pro</title><a href="/TestSans.ttf">Download</a>');
  assert(!result.match && !result.url);
});
test("extensionless links require an explicit download and a matching target", async () => {
  for (const link of ['<a href="/download/test-sans">Free download</a>',
    '<a href="/files/123" download="TestSans.otf">OTF</a>']) {
    const {result} = await query(title+link);
    assert(result.url?.startsWith(base.url));
  }
  const {result} = await query(title+'<a href="/TestSans.otf">Download</a>',{...base,match:"reference"});
  assert.equal(result.status,"Design reference only");
  assert(!result.url);
  for (const link of [
    '<a href="/downfile/test-sans-pro-full/">Download</a>',
    '<a href="/font/download-full/b642b10" title="Download full family of Test Sans Pro font">Download Test Sans Pro</a>',
  ]) assert(!(await query(title+link)).result.url);
});
test("resolve one download page with the same identifier, origin and family", async () => {
  const start = title + '<a href="/font/download-full/b642b10" title="Download full family of Test Sans font">Download Test Sans</a>';
  const final = '<a href="/f-files/b642b10/font.zip" title="Download full family of Test Sans font">Download</a>';
  const {result,calls} = await query(start,base,final);
  assert.equal(result.url,"https://example.org/f-files/b642b10/font.zip");
  assert.equal(result.page,calls[0]);
  assert.equal(calls.length,2);
  for (const html of [final.replace("b642b10","b642b11"),final.replace("Test Sans","Test Sans Pro"),
    final.replace("/f-files","https://dl.example.org/f-files"),start,"<title>Just a moment</title>"]) {
    const bad=await query(start,base,html);
    assert.equal(bad.calls.length,2);
    assert(bad.result.match && !bad.result.url);
  }
});
test("check the named file on the download page after a result and a verified detail page", async () => {
  const input={...base,match:"links",url:"https://www.example.org/",search:"/?s={query}"};
  const start='<a href="/detail/">Test Sans Font Family</a>';
  const detail='<h1>Test Sans Font Family (All Fonts)</h1><a href="/downfile/test-sans-full/">Download</a>';
  const html='<a href="https://dl.example.org/download/Test-Sans-Full-Version.zip">Download</a>';
  const {result,calls}=await query(start,input,detail,html);
  assert.equal(result.url,"https://dl.example.org/download/Test-Sans-Full-Version.zip");
  assert.equal(result.page,calls[1]);
  assert.equal(calls.length,3);
  for(const bad of [html.replace("Test-Sans","Test-Sans-Pro"),detail,"<h1>Login</h1>"]) {
    const q=await query(start,input,detail,bad);
    assert.equal(q.calls.length,3);
    assert(q.result.match && !q.result.url);
  }
});
test("dedicated download hosts only allow named font files and never serve lookup pages", async () => {
  const www={...base,url:"https://www.example.org/"};
  for (const host of ["dl.example.org", "download.example.org"]) {
    const url="https://"+host+"/te/test-sans-family.zip?token=sample";
    const {result}=await query(title+'<a href="'+url+'">Click here</a>',www);
    assert.equal(result.url,url);
    const lookup=await query('<a href="https://'+host+'/article/">Test Sans</a>',{...www,match:"links"});
    assert.equal(lookup.calls.length,1);
    assert(!lookup.result.url);
  }
  for (const url of ["https://dl.example.org.invalid/TestSans.zip",
    "https://dl.example.org/download/test-sans",
    "https://dl.example.org/AnotherFamily.ttf",
    "https://cdn.example.org/TestSans.zip",
    "https://download.example.org:81/TestSans.ttf",
    "https://dl.example.org/TestSans.zip?redirect=https://other.invalid",
    "https://dl.example.org/test-sans.zip.exe"])
    assert(!(await query(title+'<a href="'+url+'">Download</a>',www)).result.url,url);
});
test("blocked and invalid profiles fail closed", async () => {
  const noRead = () => assert.fail();
  await assert.rejects(resolve({...base,enabled:false},"Test Sans",noRead),/off/);
  await assert.rejects(resolve({...base,url:"https://127.0.0.1/"},"Test Sans",noRead));
  await assert.rejects(resolve({...base,script:"alert()"},"Test Sans",noRead));
  await assert.rejects(resolve(base,"   ",noRead));
  const challenge = await query('<title>Just a moment</title><h1>Test Sans</h1>', {...base,match:"heading"});
  assert.equal(challenge.result.status,"Verification required");
  const unavailable = await query('<a href="/test-sans">Test Sans</a>',{...base,match:'links'},new Error("HTTP 403"));
  assert.equal(unavailable.calls.length,2);
  assert.match(unavailable.result.status,/HTTP 403/);
  assert(!unavailable.result.url);
});

test("imported website links require opt-in and stop working when disabled", async () => {
  const d = require("./directories.cjs"), search = require("./search.cjs");
  const read = async () => Buffer.from(title + '<a href="/TestSans.ttf">Download</a>');
  const state = { preferences: { websiteSearch:true }, websites:d.merge([], [base]) };
  assert.equal((await d.lookup(state,base.url,"Test Sans",read)).ticket,undefined);
  state.websites = d.merge([],d.parse(d.exportList([{ ...base, direct:true }])));
  const hit = await d.lookup(state,base.url,"Test Sans",read);
  assert.equal(hit.host,"example.org");
  assert.equal(search.ticket(hit.ticket).zip,"https://example.org/TestSans.ttf");
  assert.equal(hit.url,undefined);
  state.preferences.websiteSearch=false;
  assert.throws(()=>search.ticket(hit.ticket));
  await assert.rejects(d.lookup(state,base.url,"Test Sans",read));
});
