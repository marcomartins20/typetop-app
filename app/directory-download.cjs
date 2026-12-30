// Static same-origin page discovery. No script evaluation, authentication or redirects.
const { read, safe } = require("./catalog.cjs");
const directories = require("./directories.cjs");
const fontFile = /\.(zip|ttf|otf)$/i;
const blocked = /(?:^|[\s_/-])(?:ad|ads|advert|banner|sponsor(?:ed)?|affiliate|redirect|login|sign[-_]?in|premium)(?:$|[\s_/?-])/i;
const norm = value => value.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
function decode(value) {
  return value.replace(/&(amp|quot|apos|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi, (_, entity) => {
    const key = entity.toLowerCase();
    if (key[0] !== "#") return { amp: "&", quot: '"', apos: "'", nbsp: " " }[key];
    const code = key[1] === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}
function attributes(raw) {
  const values = Object.create(null);
  for (const m of raw.matchAll(/\s([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g))
    values[m[1].toLowerCase()] ??= decode(m[2] ?? m[3] ?? m[4] ?? "");
  return values;
}
// Collect plain text and anchors, skipping non-content containers. Bound both
// the number of records and label length even on pathological search pages.
function extract(html) {
  const doc = { title: "", h1: "", links: [], images: [] };
  const tags = /<!--|<(\/?)([a-z][\w:-]{0,24})(?=[\s/>])([^<>]*)>/gi;
  let m, field, link, end = 0;
  while ((m = tags.exec(html)) && doc.links.length < 1500) {
    if (field || link) {
      const text = decode(html.slice(end, Math.min(end + 512, m.index)));
      if (field) doc[field] = (doc[field] + text).slice(0, 512);
      if (link) link.text = (link.text + text).slice(0, 512);
    }
    end = tags.lastIndex;
    const tag = m[2]?.toLowerCase();
    if (m[0] === "<!--" || (!m[1] && /^(script|style|template|noscript|iframe|textarea|svg|code|pre)$/.test(tag))) {
      const close = tag ? new RegExp("</" + tag + "\\s*>", "ig") : /-->/g;
      close.lastIndex = end;
      if (!close.exec(html)) break;
      end = tags.lastIndex = close.lastIndex;
    } else if (tag === "title" || tag === "h1") {
      field = m[1] || doc[tag] ? undefined : tag;
    } else if (tag === "a") {
      if (m[1] && link) doc.links.push(link);
      link = undefined;
      if (m[1] || m[3].length > 4096) continue;
      const a = attributes(m[3]);
      if ("hidden" in a || "onclick" in a || a["aria-hidden"] === "true" ||
          [a.class, a.rel, a.id].some(value => blocked.test(value))) continue;
      link = { href: a.href, text: "", title: a.title || a["aria-label"] || "", alt: "", download: a.download };
    } else if (tag === "img" && !m[1] && m[3].length <= 4096 && doc.images.length < 1500) {
      const alt = attributes(m[3]).alt?.slice(0, 256);
      if (!alt) continue;
      doc.images.push(alt);
      if (link) link.alt = alt;
    }
  }
  return doc;
}

function local(raw, page, download = false) {
  if (!raw || raw.length > 2048 || raw.startsWith("#") || /[\p{C}\\]/u.test(raw)) return;
  try {
    const source = new URL(page);
    const url = safe(new URL(raw, source).href);
    if (url.origin !== source.origin) {
      // Only a named font file can use the site's dedicated download host.
      const domain = source.hostname.replace(/^www\./, "");
      if (!download || !fontFile.test(url.pathname) ||
          !["dl." + domain, "download." + domain].includes(url.hostname)) return;
    }
    const path = decodeURIComponent(url.pathname);
    if (blocked.test(path) || /[\\\p{C}]/u.test(path)) return;
    if (/[\\\p{C}]|\/\/|[?&](?:ref|url|next|target|redirect|return|redirect_uri)=/iu.test(decodeURIComponent(url.search))) return;
    url.hash = "";
    return url;
  } catch { /* Ignore malformed links. */ }
}
function failure(e) {
  const code = e.message?.match(/HTTP (\d+)/)?.[1];
  if (code === "404") return "Page not found";
  if (code) return "Unavailable · HTTP " + code;
  return e.message === "challenge" ? "Verification required" : "Could not verify";
}
function related(doc,term,page) {
  const tokens=term.split(/\s+/).map(norm).filter(Boolean);
  const names=new Map();
  for(const link of doc.links) {
    const name=(link.text.trim()||link.title||link.alt).replace(/\s+/g," ").trim()
      .replace(/^(?:download |free )/i,"").replace(/(?: font(?: family)?(?: free download)?| free download)$/i,"");
    if(!name || name.length>100 || /[<>\p{C}]/u.test(name)) continue;
    const k=norm(name);
    if(k!==norm(term) && tokens.every(t=>k.includes(t)) && local(link.href,page)) names.set(k,name);
  }
  return [...names.values()];
}
async function resolve(input, term, reader = read, report) {
  if (input?.enabled === false) throw Error("Website search is off.");
  const [row] = directories.parse(directories.exportList([input]));
  const query = String(term || "").trim().slice(0, 100);
  const target = norm(query);
  let page = directories.address(row, query);
  const exact = value => {
    const clean = value.replace(/\s+/g, " ").trim();
    const text = Object.hasOwn(row.aliases || {}, clean) ? row.aliases[clean] : clean;
    return norm(text) === target ||
      norm(text.replace(/(?: font(?: family| download| generator)?(?: \(all fonts\))?|(?: font)? free download)$/i, "")) === target;
  };
  const signal = AbortSignal.timeout(8500);
  const load = async (target = page) => {
    const doc = extract((await reader(target, 3500000, 0, signal)).toString());
    if (/^\s*(Just a moment|Access denied|Attention Required|Checking your browser|Security verification)/i.test(doc.title))
      throw Error("challenge");
    return doc;
  };
  const named = status => ({ match: true, page, status: status || "Name match · License unverified" });
  try {
    let doc = await load();
    report?.(related(doc,query,page));
    const list = row.match === "links" || row.match === "image";
    if (list) {
      let detail, matched = false;
      for (const link of doc.links) {
        const label = row.match === "image" ? link.alt : link.text.trim() || link.title || link.alt;
        if (!exact(label)) continue;
        matched = true;
        const url = local(link.href, page);
        if (!url || url.href === page) continue;
        if (/\.[^/]+$/.test(url.pathname) && !/\.(?:html?|php)$/i.test(url.pathname)) continue;
        detail = url.href;
        break;
      }
      if (!detail) return matched || (row.match === "image" && doc.images.some(exact))
        ? named() : { status: "No exact match found" };
      page = detail;
      try { doc = await load(); }
      catch (error) { return named("Name match · " + failure(error)); }
    }
    const heading = exact(doc.h1);
    const title = exact(doc.title.split(/\s+[|:–—-]\s+| font generator/i)[0]);
    if (list ? !heading && !title : row.match === "heading" ? !heading : !title)
      return { status: "No exact match found" };
    if (row.match === "reference") return named("Design reference only");
    if (doc.h1.trim() && !heading) return named();
    const sameFile = file => exact(file) ||
      exact(file.replace(/[-_ ]?(regular|roman|variable|vf|family|font|full[-_ ]version)$/i, ""));
    const familyLabel = text => /^download /i.test(text) &&
      exact(text.replace(/^download (?:full family of )?/i, ""));
    let candidate, landing;
    for (const link of doc.links) {
      const url = local(link.href, page, true);
      if (!url || url.href === page) continue;
      if (blocked.test(link.text) || blocked.test(link.title)) continue;
      const path = decodeURIComponent(url.pathname).replace(/\/$/, "");
      const file = path.split("/").pop();
      const download = link.download || "";
      if (download && (!fontFile.test(download) || !sameFile(download.replace(fontFile, "")))) continue;
      const label = link.text.trim() || link.title || link.alt;
      // These routes lead to HTML. Only fetch one such page, and never
      // expose its URL as a file or recurse into another download page.
      if (/^\/font\/download-full\/[a-z0-9]{6,80}$/i.test(path)) {
        if ([label, link.title].some(familyLabel)) landing ??= { url, id: file };
        continue;
      }
      if (/^\/downfile\/[^/.]+$/i.test(path)) {
        if (/\bdownload\b/i.test(label) && sameFile(file.replace(/-full$/i, ""))) landing ??= { url };
        continue;
      }
      let score = 0;
      if (fontFile.test(file)) {
        const family = file.replace(fontFile, "");
        if (!sameFile(family)) continue;
        score = /\.zip$/i.test(file) ? 3 : exact(family) ? 2 : 1;
      } else {
        // Never follow a generic landing page. An extensionless endpoint
        // must name the file via download= or be an explicit download route.
        if (file.includes(".")) continue;
        if (!download) {
          if (!/\bdownload\b/i.test(label)) continue;
          if (!/\/downloads?\/[^/]+$/i.test(path) || !(sameFile(file) || /^\d+$/.test(file))) continue;
        }
      }
      if (!candidate || score > candidate.score) candidate = { score, url: url.href };
    }
    if (!candidate && landing) {
      try { doc = await load(landing.url.href); }
      catch (error) { return named("Name match · " + failure(error)); }
      for (const link of doc.links) {
        const url = local(link.href, landing.url.href, true);
        if (!url || !fontFile.test(url.pathname) || blocked.test(link.title) || blocked.test(link.text)) continue;
        if (landing.id) {
          if (url.origin !== landing.url.origin ||
              url.pathname !== "/f-files/" + landing.id + "/font.zip" ||
              !familyLabel(link.title)) continue;
        } else {
          const file = decodeURIComponent(url.pathname.split("/").pop());
          if (!sameFile(file.replace(fontFile, ""))) continue;
        }
        candidate = { url: url.href };
        break;
      }
    }
    return candidate
      ? { ...named("Direct file · License unverified"), url: candidate.url, license: "Review license on site" }
      : named();
  } catch (e) {
    return { status: failure(e) };
  }
}
module.exports = { resolve, suggestions:(html,term,page)=>related(extract(html),term,page) };
