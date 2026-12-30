const sites = require("./websites.js"),
  { read } = require("./catalog.cjs"),
  { randomUUID } = require("node:crypto");
const norm = (s) =>
  String(s || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const clean = (s) =>
  String(s || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&#8217;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const title = (s) => clean(s.match(/<title[^>]*>([^<]+)/i)?.[1]);
const cache = new Map(),
  tickets = new Map();
function retain(map, k, v, n) {
  if (map.size >= n) map.delete(map.keys().next().value);
  map.set(k, v);
}
async function cached(key, load, ttl = 180000) {
  let hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.job;
  const job = Promise.resolve().then(load);
  retain(cache, key, { job, expires: Date.now() + ttl }, 240);
  try {
    return await job;
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}
async function resolve(i, term) {
  const host = sites[i][1],
    base = "https://" + host,
    q = encodeURIComponent(term),
    slug = term
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "");
  const key = norm(term),
    exact = (s) => norm(s) === key;
  const signal = AbortSignal.timeout(i === 1 ? 4500 : 9500);
  const get = async (url) => {
    const text = (await read(url, 12000000, 3, signal)).toString();
    if (
      /<title[^>]*>\s*(Just a moment|Access denied|Attention Required|Checking your browser|Security verification)/i.test(
        text,
      )
    )
      throw Error("challenge");
    return text;
  };
  const page = (name, url, license = "Review license") => {
    if (!exact(name) || new URL(url).origin !== base) return;
    return { name, page: url, license };
  };
  const zip = (f, url, allowed = host) => {
    if (!f || !url) return f;
    const u = new URL(clean(url), base);
    if (
      u.protocol === "https:" &&
      u.hostname === allowed &&
      !u.username &&
      !u.password &&
      !u.port
    )
      f.zip = u.href;
    return f;
  };
  if (i === 1) {
    const stored = require("./squirrel.json").find(([n]) => exact(n));
    if (stored)
      return page(
        stored[0],
        base + "/fonts/" + stored[1],
        "Review license on site",
      );
    const rows = await cached(
      "squirrel",
      async () =>
        JSON.parse(await get(base + "/api/fontlist/all")).map((x) => [
          x.family_name,
          x.family_urlname,
        ]),
      900000,
    );
    const f = rows.find(([n]) => exact(n));
    if (f && /^[\w.-]+$/.test(f[1]))
      return page(f[0], base + "/fonts/" + f[1], "Review license on site");
  } else if (i === 2) {
    const api = "https://api.fontshare.com/v2/fonts";
    const rows = await cached(
      "share",
      async () =>
        JSON.parse(await get(api + "?limit=100&offset=0")).fonts.map((x) => [
          x.name,
          x.slug,
          x.license_type,
        ]),
      900000,
    );
    const f = rows.find(([n]) => exact(n));
    if (f && /^[\w-]+$/.test(f[1]))
      return page(
        f[0],
        base + "/fonts/" + f[1],
        String(f[2] || "Review license on site").replaceAll("_", " "),
      );
  } else if (i === 3) {
    const rows = await cached(
      "league",
      async () =>
        Array.from(
          (await get(base + "/")).matchAll(
            /<a href="([a-z0-9-]+)"><img alt="([^"]+)"/g,
          ),
          (m) => [m[1], clean(m[2])],
        ),
      900000,
    );
    const f = rows.find(([, n]) => exact(n));
    if (f) {
      const url = base + "/" + f[0],
        detail = await get(url);
      return zip(
        page(f[1], url),
        detail.match(
          /href="(https:\/\/github\.com\/theleagueof\/[^"]+?\.zip)"/i,
        )?.[1],
        "github.com",
      );
    }
  } else if (i === 4) {
    const url = base + "/search.php?q=" + q;
    for (const block of (await get(url))
      .split('class="lv1left dfbg">')
      .slice(1)) {
      const name = clean(block.split(/&nbsp;| by <a|<\/div>/)[0]);
      if (!exact(name)) continue;
      const license = clean(block.match(/#copyright">([^<]+)</)?.[1]);
      return page(name, url, license || "Review license on site");
    }
  } else if (i === 20 || i === 21) {
    const foundry = {
      helvetica: "linotype",
      helveticaneue: "linotype",
      futura: "bauer-types",
      avenir: "linotype",
      avenirnext: "linotype",
      univers: "linotype",
      frutiger: "linotype",
      din: "paratype",
    }[key];
    if (i === 20 && !foundry) return { status: "Requires store search" };
    const route = {
      20: "/collections/" + slug + "-font-" + foundry,
      21: "/fonts/" + slug,
    }[i];
    const url = base + route,
      html = await get(url),
      t = title(html);
    const name = t
      .split(" : ")[0]
      .split(/\s+[|\-–]\s+/)[0]
      .replace(/ font( family| download)?$/i, "");
    return page(
      name,
      url,
      i === 21
        ? "Adobe account required"
        : i === 20
          ? "Commercial license"
          : undefined,
    );
  } else if (i === 15) {
    for (const block of (await get(base + "/search?q=" + q))
      .split('class="font-container"')
      .slice(1)) {
      const m = block.match(
        /href="(\/[\w-]+-f\d+)"[^>]*class="font-name">([^<]+)</,
      );
      if (!m || !exact(clean(m[2]))) continue;
      const f = page(clean(m[2]), base + m[1]);
      return f;
    }
  }
}
async function lookup(i, input) {
  if (!sites.searchIds.includes(i) || [0, 5].includes(i))
    throw Error("Invalid provider");
  const term = String(input).trim().slice(0, 100);
  if (!norm(term)) return { status: "Enter a family name" };
  try {
    const f = await cached(
      i + ":" + term.toLowerCase(),
      () => resolve(i, term),
      i === 13 ? 30000 : 180000,
    );
    if (!f) return { status: "No exact match found" };
    if (!f.page) return f;
    // Mixed licenses and commercial services require review on the publisher's page.
    if (i !== 3) delete f.zip;
    const ticket = randomUUID();
    retain(tickets, ticket, { ...f, i, time: Date.now() }, 350);
    return {
      ticket,
      name: f.name,
      license: f.license,
      direct: !!f.zip,
      google: !!f.google,
    };
  } catch (e) {
    const code = e.message.match(/HTTP (\d+)/)?.[1];
    return {
      status:
        code === "404"
          ? "Page not found"
          : code
            ? "Unavailable · HTTP " + code
            : e.message === "challenge"
              ? "Browser verification required"
              : "Could not verify",
    };
  }
}
function imported(hit, name, allowed) {
  const ticket = randomUUID(), host = new URL(hit.url).hostname;
  retain(tickets,ticket,{name,host,allowed,zip:hit.url,license:hit.license,time:Date.now()},350);
  return {ticket,host,name,license:hit.license,direct:true};
}
function ticket(key) {
  const f = tickets.get(key);
  if (!f || (f.allowed && !f.allowed()) || Date.now() - f.time > 600000)
    throw Error("Search again to refresh this link.");
  return f;
}
let preview;
async function inspect(key, dir) {
  const f = ticket(key);
  if (preview?.key === key) return preview.fonts;
  if (!f.zip) throw Error("No direct download.");
  const b = await read(
    f.zip,
    65000000,
    f.host ? 0 : 5,
    AbortSignal.timeout(f.i === 1 ? 12000 : 45000),
  );
  const raw = f.host && b.length >= 12 && [0x00010000,0x4f54544f].includes(b.readUInt32BE(0));
  if (!raw && (b.length < 4 || b.readUInt32LE(0) !== 0x04034b50))
    throw Error(
      "The website did not return a ZIP archive. Review the source page.",
    );
  const fs = require("node:fs/promises"),
    file = require("node:path").join(dir, randomUUID() + ".zip");
  const fonts = new Map();
  const accept = (bytes, ext) => {
      if (![".ttf", ".otf"].includes(ext)) return;
      const font = require("fontkit").create(bytes),
        family = norm(font.getName("preferredFamily") || font.familyName);
      if (
        !family ||
        ![family, norm(font.familyName)].some(
          (n) =>
            n === norm(f.name) ||
            (n.startsWith(norm(f.name)) &&
              /^(?:variable|vf|thin|black|bold|medium|regular|light|semibold|extralight|extrabold|heavy|italic)+$/.test(
                n.slice(norm(f.name).length),
              )),
        )
      )
        return;
      const id = font.postscriptName || font.fullName;
      if (!fonts.has(id)) fonts.set(id, [bytes, ext]);
  };
  if (raw) accept(b,b.readUInt32BE(0) === 0x4f54544f ? ".otf" : ".ttf");
  else {
    await fs.writeFile(file,b,{flag:"wx"});
    try { await require("./providers.cjs").unpack(file,accept); }
    finally { await fs.rm(file,{force:true}); }
  }
  if (!fonts.size) throw Error("No matching desktop fonts in this archive.");
  return fonts;
}
async function styles(key, dir) {
  const fonts = await inspect(key, dir);
  preview = { key, fonts };
  setTimeout(() => {
    if (preview?.key === key) preview = undefined;
  }, 45000).unref();
  return [...fonts]
    .map(([id, [bytes, ext]]) => {
      const f = require("fontkit").create(bytes);
      return {
        id,
        label:
          (f.getName("preferredSubfamily") || f.subfamilyName || id) +
          (Object.keys(f.variationAxes || {}).length ? " · Variable" : "") +
          " · " +
          ext.slice(1).toUpperCase(),
        weight: f["OS/2"]?.usWeightClass || 400,
      };
    })
    .sort((a, b) => a.weight - b.weight || a.label.localeCompare(b.label));
}
async function install(key, dir, put, choice = "") {
  const f = ticket(key),
    fonts = await inspect(key, dir);
  if (choice && !fonts.has(choice)) throw Error("Select an available style.");
  preview = undefined;
  for (const [id, [bytes, ext]] of fonts)
    if (!choice || choice === id) put(bytes, ext, f.license, f.host || sites[f.i][0]);
  return choice ? 1 : fonts.size;
}
module.exports = { imported, lookup, install, ticket, styles };
