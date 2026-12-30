const assert = require("node:assert/strict");
const d = require("./directories.cjs");
const base = {
  name: "Studio",
  url: "https://studio.example.org/",
  search: "/search?q={query}",
  match: "links",
};
const parse = (...websites) =>
  d.parse(JSON.stringify({ format: "tiptop-websites-v1", websites }));
async function run() {
  const state = {
    preferences: { extraDirectories: true },
    websites: d.merge([], parse(base)),
  };
  let n = 0;
  const read = async (url, limit, redirects) => {
    n++;
    assert.equal(url, "https://studio.example.org/search?q=A%20%26%20B");
    assert.equal(redirects, 0);
    return Buffer.from('<a href="/abc" title="A &amp; B">A &amp; B</a>');
  };
  const query = () => d.lookup(state, base.url, "A & B", read);
  await assert.rejects(query());
  state.preferences.websiteSearch = true;
  state.websites[0].enabled = false;
  await assert.rejects(query());
  assert.equal(n, 0);
  state.websites[0].enabled = true;
  assert.equal((await query()).match, true);
  assert.equal(n, 1);
  assert.equal(
    (
      await d.lookup(state, base.url, "A", async () =>
        Buffer.from('<a title="A Pro">A Pro</a>'),
      )
    ).match,
    undefined,
  );
  assert.equal(
    (
      await d.lookup(state, base.url, "A", async () => {
        throw Error("HTTP 403");
      })
    ).status,
    "Unavailable · HTTP 403",
  );
  assert.deepEqual(d.parse(d.exportList(state.websites)), [base]);
  assert.equal(d.merge(state.websites, parse(base)).length, 1);
  assert.throws(() => parse(base, base));
  for (const change of [
    { script: "alert()" },
    { url: "https://127.0.0.1/" },
    { url: "http://example.org/" },
    { url: "https://foo.local/" },
    { url: "https://name:password@foo.org/" },
    { search: "//other.org/{slug}" },
    { search: "/../{slug}" },
    { search: "/javascript:{slug}" },
    { match: "javascript" },
  ])
    assert.throws(() => parse({ ...base, ...change }));
  for (const match of ["title", "reference", "heading", "links", "image"]) {
    state.websites = d.merge([], parse({ ...base, match }));
    const r = await d.lookup(state, base.url, "Studio", async () =>
      Buffer.from(
        '<title>Studio Font | Design</title><h1>Studio</h1><a href="/studio">Studio</a><img alt="Studio Font">',
      ),
    );
    assert.equal(r.match, true);
    assert.deepEqual(Object.keys(r).sort(), ["match", "status"]);
  }
  console.log("Website profiles, permissions, search and export passed");
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
