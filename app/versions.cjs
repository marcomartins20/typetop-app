const fs = require("fs"),
  p = require("path"),
  crypto = require("crypto");
const key = (f) => String(f.postscript || f.name + "-" + f.style).toLowerCase();
// Font revision fields are decimals (1.100 = 1.1). Ignore toolchain suffixes.
function revision(f) {
  const text = String(f.version || "")
    .split(";")[0]
    .trim();
  const m = text.match(
    /^(?:version\s*|ver\.?\s*|v\s*)?(\d{1,6}(?:\.\d{1,8}){0,3})(?=$|[\s,])/i,
  );
  return m?.[1] || "";
}
function compare(a, b) {
  if (!a || !b) return 0;
  const parts = (v) => {
    const [w, d = "0", ...extra] = v.split(".");
    return [+w, +d.padEnd(8, "0"), ...extra.map(Number)];
  };
  const x = parts(a),
    y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const delta = (x[i] || 0) - (y[i] || 0);
    if (delta) return Math.sign(delta);
  }
  return 0;
}
function annotate(fonts) {
  const groups = new Map();
  for (const f of fonts) {
    const id = JSON.stringify([key(f), f.name, f.style])
      .normalize("NFC")
      .toLowerCase();
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(f);
    f.revision = revision(f);
    f.releaseState = "";
    f.updateAvailable = false;
  }
  for (const rows of groups.values()) {
    const sorted = rows
      .filter((f) => f.revision)
      .sort((a, b) => compare(b.revision, a.revision));
    if (!sorted.length) continue;
    const latest = sorted[0].revision;
    const multiple = compare(latest, sorted.at(-1).revision) > 0;
    for (const f of sorted) {
      const older = compare(latest, f.revision) > 0;
      f.latestRevision = latest;
      if (multiple) f.releaseState = older ? "older" : "latest";
      f.updateAvailable = !!(
        (f.active && older) ||
        (!older && f.conflict?.newer)
      );
    }
  }
  return fonts;
}
function windows(dir, cache, items) {
  const system = {},
    index = {},
    wanted = new Set(
      Object.values(items)
        .filter((x) => /^\.(ttf|otf)$/.test(x.ext))
        .map(key),
    );
  if (!wanted.size) return { system, index: cache, managed: null };
  const lines = require("child_process")
    .execFileSync(p.join(__dirname, "profile.exe"), ["/fonts"], {
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 8000000,
    })
    .split(/\r?\n/);
  const managed = lines
    .filter((file) => file.toLowerCase().startsWith(dir.toLowerCase() + p.sep))
    .map((file) => p.basename(file).slice(7, 71));
  const kit = require("fontkit");
  for (const file of new Set(lines)) {
    if (
      !/\.(ttf|otf|ttc)$/i.test(file) ||
      file.toLowerCase().startsWith(dir.toLowerCase() + p.sep)
    )
      continue;
    try {
      const stat = fs.statSync(file);
      let r = cache[file];
      if (!r || r.size !== stat.size || r.time !== stat.mtimeMs) {
        const font = kit.create(fs.readFileSync(file));
        r = {
          size: stat.size,
          time: stat.mtimeMs,
          faces: (font.fonts || [font]).map((f) => ({
            postscript:
              f.postscriptName || f.familyName + "-" + f.subfamilyName,
            version: f.getName("version") || "",
          })),
        };
      }
      index[file] = r;
      for (const face of r.faces) {
        const k = key(face);
        if (!wanted.has(k)) continue;
        r.id ??= crypto
          .createHash("sha256")
          .update(fs.readFileSync(file))
          .digest("hex");
        (system[k] ??= []).push({ ...face, id: r.id, external: true });
      }
    } catch {}
  }
  return { system, index, managed };
}
function check(f, system, items, installed) {
  if (!f || ![".ttf", ".otf"].includes(f.ext)) return null;
  const k = key(f);
  const outside = system[k] || [];
  const prior =
    outside.find((x) => x.id === f.id) ||
    (installed instanceof Map
      ? installed.get(k)
      : Object.keys(installed)
          .map((id) => items[id])
          .find((x) => x && x.id !== f.id && key(x) === k)) ||
    outside[0];
  if (prior?.id === f.id && !prior.external) return null;
  if (!prior) return null;

  return {
    exact: prior.id === f.id,
    external: !!prior.external,
    id: prior.id,
    version: prior.version || "Unknown",
    newer: compare(revision(f), revision(prior)) > 0,
  };
}
module.exports = { windows, check, key, revision, compare, annotate };
