// Optional website profiles contain data only. No scripts, cookies, HTML rendering or redirect following.
const { read } = require("./catalog.cjs");
const { bookmark } = require("./providers.cjs");
const format = "typetop-websites-v1";
const modes = new Set(["title", "heading", "links", "image", "reference"]);
function validate(row) {
  const fail = () => {
    throw Error(
      "Invalid website profile. Use a public HTTPS homepage and a relative search template.",
    );
  };
  if (
    !row ||
    typeof row !== "object" ||
    Object.keys(row).some(
      (k) => !["name", "url", "match", "search", "aliases", "direct"].includes(k),
    )
  )
    fail();
  const { name, search, match, aliases = {} } = row;
  const url = bookmark(row.url);
  const u = new URL(url);
  if (
    (row.direct !== undefined && typeof row.direct !== "boolean") ||
    u.pathname !== "/" ||
    !/^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/.test(u.hostname) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 60 ||
    /[\p{C}<>]/u.test(name) ||
    !modes.has(match) ||
    typeof search !== "string" ||
    search.length > 180 ||
    !/^\/(?!\/)[a-z0-9_/.=-]*(?:\?[a-z0-9_]+=)?\{(?:query|slug)\}[a-z0-9_/.-]*$/i.test(
      search,
    ) ||
    search.includes("..") ||
    new URL(search, url).origin !== u.origin
  )
    fail();
  if (
    !aliases ||
    Array.isArray(aliases) ||
    typeof aliases !== "object" ||
    Object.keys(aliases).length > 20
  )
    fail();
  for (const [a, b] of Object.entries(aliases))
    if (
      typeof b !== "string" ||
      !a ||
      !b ||
      a.length > 100 ||
      b.length > 100 ||
      /[\p{C}<>]/u.test(a + b)
    )
      fail();
  return {
    name: name.trim(),
    url,
    search,
    match,
    ...(row.direct === true && match !== "reference" ? {direct:true} : {}),
    ...(Object.keys(aliases).length ? { aliases } : {}),
  };
}
function parse(raw) {
  let obj;
  try {
    obj = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    throw Error("Choose a valid JSON file.");
  }
  if (
    ![format, "tiptop-websites-v1"].includes(obj?.format) ||
    !Array.isArray(obj.websites) ||
    !obj.websites.length ||
    obj.websites.length > 40
  )
    throw Error(
      "Choose a typetop website list with 1–40 entries. For direct font files, use External catalogs.",
    );
  const rows = obj.websites.map(validate);
  if (new Set(rows.map((r) => r.url)).size !== rows.length)
    throw Error("Duplicate websites in this list.");
  return rows;
}
function merge(previous, rows) {
  const merged = new Map(previous.map((s) => [s.url, s]));
  for (const s of rows)
    merged.set(s.url, { ...s, enabled: merged.get(s.url)?.enabled !== false });
  if (merged.size > 40)
    throw Error(
      "You can keep up to 40 websites. Remove one before importing more.",
    );
  return [...merged.values()];
}
const norm = (s) =>
  s
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]/gu, "");
function matches(html, row, term) {
  const key = norm(term);
  const exact = (raw) => {
    const clean = raw
      .replace(/&amp;/gi, "&")
      .replace(/&#0?39;|&#8217;/g, "'")
      .trim();
    const text = Object.hasOwn(row.aliases || {}, clean)
      ? row.aliases[clean]
      : clean;
    return (
      norm(text) === key ||
      norm(
        text.replace(
          / font(?: family| download| generator)?(?: \(all fonts\))?$/i,
          "",
        ),
      ) === key
    );
  };
  if (row.match === "title" || row.match === "reference") {
    const t = html.match(/<title\b[^>]{0,250}>([^<]{1,512})/i)?.[1] || "";
    return exact(t.split(/\s+[|:–—-]\s+| font generator/i)[0]);
  }
  if (row.match === "heading")
    return exact(html.match(/<h1\b[^>]{0,500}>\s*([^<]{1,256})</i)?.[1] || "");
  const tags =
    row.match === "image"
      ? /<img\b([^>]{1,2048})>/gi
      : /<a\b([^>]{1,2048})>([^<]{0,256})/gi;
  for (const m of html.matchAll(tags)) {
    const value =
      row.match === "image"
        ? m[1].match(/\salt=["']([^"']{1,160})["']/i)?.[1]
        : m[1].match(/\stitle=["']([^"']{1,160})["']/i)?.[1] || m[2];
    if (value && exact(value)) return true;
  }
  return false;
}
function address(s, term) {
  const q = String(term).trim().slice(0, 100);
  if (!norm(q)) throw Error("Enter a family name.");
  const slug = q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  const path = s.search
    .replace("{slug}", encodeURIComponent(slug))
    .replace("{query}", encodeURIComponent(q));
  const result = new URL(path, s.url);
  if (result.origin !== new URL(s.url).origin)
    throw Error("Invalid website address.");
  return result.href;
}
async function lookup(state, url, term, reader = read) {
  const saved = state.websites?.find((r) => r.url === url);
  if (state.preferences?.websiteSearch !== true || saved?.enabled !== true)
    throw Error("Website search is off.");
  const { enabled, ...profile } = saved;
  const row = validate(profile);
  if (row.direct) {
    let suggestions = [];
    const hit = await require("./directory-download.cjs").resolve(row,term,reader,names => { suggestions = names; });
    const result = {match:!!hit.match, status:hit.status, suggestions};
    if (!hit.url) return result;
    const allowed = () => state.preferences?.websiteSearch === true && state.websites?.some(s => s.enabled && s.direct && s.url === url);
    return {...result, ...require("./search.cjs").imported(hit,term,allowed)};
  }
  const link = address(row, term);
  try {
    const html = (
      await reader(link, 3500000, 0, AbortSignal.timeout(8500))
    ).toString();
    if (
      /<title[^>]*>\s*(Just a moment|Access denied|Attention Required|Checking your browser|Security verification)/i.test(
        html,
      )
    )
      return { status: "Verification required" };
    const names=require("./directory-download.cjs").suggestions(html,term,link);
    const extra=names.length?{suggestions:names}:{};
    if (!matches(html, row, term)) return { ...extra,status: "No exact match found" };
    return {
      ...extra,
      match: true,
      status:
        row.match === "reference"
          ? "Design reference only"
          : "Name match · License unverified",
    };
  } catch (e) {
    const code = e.message.match(/HTTP (\d+)/)?.[1];
    return {
      status:
        code === "404"
          ? "Page not found"
          : code
            ? "Unavailable · HTTP " + code
            : "Could not verify",
    };
  }
}
function exportList(rows) {
  return (
    JSON.stringify(
      { format, websites: rows.map(({ enabled, ...s }) => validate(s)) },
      null,
      2,
    ) + "\n"
  );
}
module.exports = { parse, merge, lookup, exportList, address };
