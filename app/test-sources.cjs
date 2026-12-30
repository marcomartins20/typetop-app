const assert = require("node:assert/strict"),
  fs = require("fs"),
  p = require("path"),
  os = require("os");
const sites = require("./websites.js"),
  catalog = require("./catalog.cjs"),
  { locationFor, bookmark } = require("./providers.cjs"),
  search = require("./search.cjs");
(async () => {
  assert.equal(sites.searchIds.length, 9);
  assert.equal(Object.keys(sites).length, 9);
  for (const i of [6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19]) {
    await assert.rejects(search.lookup(i, "Test"), /Invalid provider/);
    assert.throws(() => locationFor(i));
  }
  for (const i of sites.searchIds) {
    assert.equal(locationFor(i), "https://" + sites[i][1] + "/");
    assert.throws(() => locationFor(i, "https://example.org/"));
  }
  for (const bad of [
    "file:///C:/test",
    "javascript:test",
    "http://example.org",
    "https://127.0.0.1/x",
    "https://localhost",
    "https://example.local",
    "https://a:b@example.org",
    "https://example.org/?token=test",
  ])
    assert.throws(() => bookmark(bad));
  assert.equal(
    bookmark("https://example.org/test"),
    "https://example.org/test",
  );
  const dir = fs.mkdtempSync(p.join(os.tmpdir(), "tiptop-check-")),
    file = p.join(dir, "fixture.json");
  const make = () =>
    catalog(
      dir,
      () => assert.fail("Unexpected download"),
      async () => file,
    );
  let run = make();
  const rows = [
    { name: "Sample", url: "https://example.org/font.ttf", license: "OFL-1.1" },
  ];
  const write = (obj) => fs.writeFileSync(file, JSON.stringify(obj));
  write(rows);
  const result = await run("catalog", "file");
  assert.equal(result.length, 1);
  assert(!result[0].url);
  assert.equal((await run("catalog", "file")).length, 1);
  run = make();
  write({
    items: [
      {
        family: "Other",
        files: {
          Regular: "https://example.org/font.woff2",
          Bold: "https://example.org/bold.otf",
        },
      },
    ],
  });
  assert.equal((await run("catalog", "file")).length, 3);
  for (const obj of [
    null,
    {},
    [],
    [{ name: "Bad", url: "file:///font.ttf" }],
    [{ name: "bad", url: "https://127.0.0.1/x.ttf" }],
  ]) {
    write(obj);
    await assert.rejects(run("catalog", "file"));
  }
  assert.equal((await make()("catalog")).length, 3);
  await assert.rejects(run("catalogFile", 0, "wrong.org"));
  assert.deepEqual(await run("catalog", "remove"), []);
  assert.deepEqual(await make()("catalog"), []);
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
  console.log(
    "9 providers, no bundled directory list, bookmark safety, JSON persistence, merge, duplicate and removal tests passed",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
