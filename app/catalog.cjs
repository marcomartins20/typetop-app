const fs = require("node:fs"),
  path = require("node:path"),
  https = require("node:https"),
  dns = require("node:dns"),
  net = require("node:net");
const { promisify } = require("node:util");
const resolve = promisify(dns.lookup);
const source = "https://api.fontsource.org/v1/fonts";
function safe(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hostname.endsWith(".local") ||
    net.isIP(url.hostname) ||
    url.hostname.startsWith("[")
  )
    throw Error("Use a public HTTPS address without credentials.");
  return url;
}
async function read(
  url,
  limit,
  redirects = 3,
  signal = AbortSignal.timeout(45000),
) {
  url = safe(url);
  const { address } = await resolve(url.hostname, { family: 4 });
  if (
    /^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7])|19[89]\.1[89]|22[4-9]|2[3-5]\d)\./.test(
      address,
    )
  )
    throw Error("Private network addresses are not supported.");
  return new Promise((ok, fail) => {
    const req = https.get(
      url,
      {
        agent: false,
        family: 4,
        lookup: (_h, _o, cb) => cb(null, address, 4),
        signal,
        headers: { "User-Agent": "tiptop" },
      },
      (res) => {
        if (
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location &&
          redirects > 0
        ) {
          res.resume();
          try {
            ok(
              read(
                new URL(res.headers.location, url),
                limit,
                redirects - 1,
                signal,
              ),
            );
          } catch (e) {
            fail(e);
          }
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          return fail(Error("Catalog server returned HTTP " + res.statusCode));
        }
        let n = 0,
          chunks = [];
        res.on("data", (b) => {
          n += b.length;
          if (n > limit) res.destroy(Error("File exceeds the download limit."));
          else chunks.push(b);
        });
        res.on("end", () => ok(Buffer.concat(chunks)));
        res.on("error", fail);
      },
    );
    req.on("error", fail);
  });
}
function parse(data) {
  const rows = Array.isArray(data) ? data : data?.fonts || data?.items;
  if (!Array.isArray(rows) || rows.length > 30000)
    throw Error("Expected a JSON array with up to 30,000 families.");
  const result = [];
  for (const f of rows) {
    if (!f || typeof f !== "object") continue;
    const name = String(f.family || f.name || "")
      .trim()
      .slice(0, 160);
    if (!name) continue;
    const files = f.url ? { [String(f.style || "Regular")]: f.url } : f.files;
    if (!files || typeof files !== "object") continue;
    for (const [style, url] of Object.entries(files).slice(0, 80)) {
      if (typeof url !== "string") continue;
      try {
        const u = safe(url);
        const ext = path.extname(u.pathname).toLowerCase();
        if (!/^\.(ttf|otf|woff2?)$/.test(ext)) continue;
        result.push({
          name,
          style: style.slice(0, 80),
          license: String(f.license || "Unknown").slice(0, 150),
          host: u.hostname,
          url: u.href,
          ext,
        });
      } catch {}
      if (result.length >= 30000) return result;
    }
  }
  if (!result.length)
    throw Error(
      "No supported HTTPS font URLs found. Use direct TTF, OTF, WOFF or WOFF2 links.",
    );
  return result;
}
function family(f) {
  return {
    name: f.family,
    id: f.id,
    style: f.category,
    license: f.license || "Unknown",
    subset: f.defSubset,
    variants: f.weights.flatMap((w) =>
      f.styles.map((s) => w + (s === "normal" ? "" : "i")),
    ),
  };
}
module.exports = function (dir, put, readDialog) {
  const key = path.join(dir, "catalog.json"),
    cache = path.join(dir, "fontsource.json");
  const saved = () =>
    fs.existsSync(key) ? JSON.parse(fs.readFileSync(key)) : [];
  let lastDetail,
    sourceList = [],
    external = [];
  const list = () => external.map(({ url, ...f }, idx) => ({ ...f, idx }));
  return async (op, arg, v, receive=put) => {
    if (op === "sourceList") return sourceList;
    if (op === "fontsource") {
      try {
        const fresh = JSON.parse(await read(source, 12000000))
          .filter((f) => /^[a-z0-9-]+$/.test(f.id))
          .map(family);
        if (!fresh.length) throw Error("Empty catalog");
        sourceList = fresh;
        fs.writeFileSync(cache, JSON.stringify(fresh));
      } catch (err) {
        if (!fs.existsSync(cache)) throw err;
        sourceList = JSON.parse(fs.readFileSync(cache));
      }
      return sourceList;
    }
    if (op === "catalog") {
      if (arg === "remove") {
        external = [];
        fs.rmSync(key, { force: true });
        return [];
      }
      if (!arg) {
        external = saved();
        return list();
      }
      let raw;
      if (arg === "file") {
        const file = await readDialog();
        if (!file) return null;
        if (fs.statSync(file).size > 12000000)
          throw Error("Catalog exceeds 12 MB.");
        raw = fs.readFileSync(file, "utf8");
      } else raw = (await read(arg, 12000000)).toString();
      let rows;
      try {
        rows = JSON.parse(raw.replace(/^\uFEFF/, ""));
      } catch {
        throw Error("Choose a valid JSON catalog.");
      }
      const next = parse(rows);
      const merged = Array.from(
        new Map([...saved(), ...next].map((f) => [f.url, f])).values(),
      );
      if (merged.length > 30000) {
        throw Error("The combined catalog exceeds 30,000 entries.");
      }
      fs.writeFileSync(key + ".tmp", JSON.stringify(merged));
      fs.renameSync(key + ".tmp", key);
      external = merged;
      return list();
    }
    if (op === "sourceFile") {
      const entry = sourceList.find((f) => f.id === arg);
      if (!entry || !entry.variants.includes(v))
        throw Error("Select a valid variant.");
      if (lastDetail?.id !== arg)
        lastDetail = {
          id: arg,
          data: read(source + "/" + arg, 6000000).then((b) => JSON.parse(b)),
        };
      let data;
      try {
        data = await lastDetail.data;
      } catch (e) {
        lastDetail = null;
        throw e;
      }
      const variant =
        data.variants[parseInt(v)]?.[v.endsWith("i") ? "italic" : "normal"];
      const files = variant?.[entry.subset]?.url;
      const url = files?.ttf || files?.woff2;
      if (!url) throw Error("This subset is unavailable.");
      const bytes = await read(url, 30000000);
      const ext = files.ttf ? ".ttf" : ".woff2";
      if (!/\.(woff2|ttf)$/.test(safe(url).pathname))
        throw Error("Invalid font file.");
      return receive(bytes, ext, entry.license, "Fontsource");
    }
    const f = external[arg];
    if (!f || !Number.isInteger(arg) || f.host !== v)
      throw Error("Refresh the catalog and try again.");
    return receive(await read(f.url, 30000000), f.ext, f.license, f.host);
  };
};
module.exports.parse = parse;
module.exports.read = read;

module.exports.safe = safe;
