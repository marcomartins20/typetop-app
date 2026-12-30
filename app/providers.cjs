const fs = require("fs"),
  p = require("path"),
  zip = require("yauzl");
const websites = require("./websites.js");
function locationFor(i, page) {
  if (!Number.isInteger(i) || !websites[i]) throw Error("Unknown website");
  const home = "https://" + websites[i][1] + "/";
  if (!page) return home;
  const u = new URL(page);
  if (u.origin !== new URL(home).origin || u.username || u.password)
    throw Error("Invalid source page.");
  return u.href;
}
function bookmark(value) {
  if (typeof value !== "string" || value.length > 2048)
    throw Error("Enter a public HTTPS website.");
  const u = require("./catalog.cjs").safe(value);
  if (
    !u.hostname.includes(".") ||
    u.search ||
    u.hash ||
    u.hostname.endsWith(".localhost")
  )
    throw Error("Use a public HTTPS website without query parameters.");
  return u.href;
}
async function unpack(file, put) {
  let total = 0,
    n = 0;
  function take(b, name) {
    const ext = p.extname(name).toLowerCase();
    if (!/^\.(ttf|otf|woff2?)$/.test(ext)) return;
    put(b, ext);
    n++;
  }
  if (!/\.zip$/i.test(file)) {
    if (fs.statSync(file).size > 50000000) throw Error("File too large");
    take(fs.readFileSync(file), file);
    return n;
  }
  await new Promise((resolve, reject) =>
    zip.open(file, { lazyEntries: true }, (err, z) => {
      if (err) return reject(err);
      const fail = (e) => {
        z.close();
        reject(e);
      };
      z.on("error", fail);
      z.on("end", resolve);
      z.on("entry", (e) => {
        if (
          !/\.(ttf|otf|woff2?)$/i.test(e.fileName) ||
          e.fileName.includes("__MACOSX")
        )
          return z.readEntry();
        total += e.uncompressedSize;
        if (total > 250000000 || e.uncompressedSize > 50000000 || n >= 500)
          return fail(Error("Archive extraction limit reached"));
        z.openReadStream(e, (err, r) => {
          if (err) return fail(err);
          const chunks = [];
          r.on("error", fail);
          r.on("data", (x) => chunks.push(x));
          r.on("end", () => {
            try {
              take(Buffer.concat(chunks), e.fileName);
              z.readEntry();
            } catch (e) {
              fail(e);
            }
          });
        });
      });
      z.readEntry();
    }),
  );
  return n;
}
module.exports = { unpack, locationFor, bookmark };
