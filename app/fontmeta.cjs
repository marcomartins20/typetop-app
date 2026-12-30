const key = (name) =>
  String(name || "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const index = new Map(
  require("./styles.json").map(([name, [source, id, variants]]) => [
    key(name),
    { name, source, id, variants },
  ]),
);
const markers =
  /\b(free[ -]+edition|free[ -]+version|demo(?:[ -]+version)?|trial(?:[ -]+version)?|evaluation[ -]+version)\b/i;
function edition(font) {
  const fields = [
    font.familyName,
    font.fullName,
    font.getName("preferredFamily"),
    font.getName("version"),
    font.subfamilyName,
  ];
  const m = markers.exec(fields.join(" "));
  if (m)
    return /demo/i.test(m[1])
      ? "Demo"
      : /trial|evaluation/i.test(m[1])
        ? "Trial"
        : "Free Edition";
  if (
    /\b(?:for personal use only|personal use only)\b/i.test(
      font.getName("license") || "",
    )
  )
    return "Personal use only";
  return "";
}
const base = (s) =>
  key(
    s
      .replace(markers, "")
      .replace(/\(\s*\)/g, " ")
      .replace(/[-_ ]+$/g, ""),
  );
const italic = (f) =>
  /italic|oblique/i.test(f.style || "") ||
  /(italic|oblique|It)$/.test(f.postscript || "");
function validReplacement(old, font) {
  const name = font.getName("preferredFamily") || font.familyName;
  const style = font.getName("preferredSubfamily") || font.subfamilyName;
  const candidate = { style, postscript: font.postscriptName };
  return (
    !!old.edition &&
    !!name &&
    !edition(font) &&
    base(old.name) === key(name) &&
    (old.weight || 400) === (font["OS/2"]?.usWeightClass || 400) &&
    (old.width || 5) === (font["OS/2"]?.usWidthClass || 5) &&
    italic(old) === italic(candidate) &&
    base(old.style || "Regular") === base(style || "Regular")
  );
}
function catalogWeight(f) {
  const weight = f.weight || 400;
  if (weight % 100 === 0) return weight;
  const label = String(f.style || "")
    .replace(/italic|oblique|[^a-z]/gi, "")
    .toLowerCase();
  return (
    {
      thin: 100,
      hairline: 100,
      extralight: 200,
      ultralight: 200,
      light: 300,
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      extrabold: 800,
      black: 900,
    }[label] || weight
  );
}
function plan(rows) {
  const groups = new Map();
  for (const f of rows) {
    const k = key(f.name);
    if (!index.has(k)) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  const plans = [];
  for (const [k, faces] of groups) {
    const row = index.get(k);
    const missing = row.variants.filter(
      (v) =>
        !faces.some((f) => {
          const slope = italic(f) === v.endsWith("i") || f.bothSlopes;
          const w = parseInt(v);
          return (
            slope &&
            (catalogWeight(f) === w ||
              (f.range && f.range[0] <= w && w <= f.range[1]))
          );
        }),
    );
    if (missing.length) plans.push({ ...row, missing });
  }
  return plans;
}
module.exports = { edition, validReplacement, plan, key };
