const { parentPort, workerData } = require("node:worker_threads");
const { root, state } = workerData,
  fs = require("fs"),
  p = require("path"),
  valid = /\.(ttf|otf|woff2?)$/i;
const hash = (b) =>
  require("crypto").createHash("sha256").update(b).digest("hex");

function metadata(path, s, b, id) {
  const font = require("fontkit").create(b);
  if (!font.familyName) throw Error();
  return {
    id,
    name: font.getName("preferredFamily") || font.familyName,
    schema: 3,
    edition: require("./fontmeta.cjs").edition(font),
    range: font.variationAxes?.wght
      ? [font.variationAxes.wght.min, font.variationAxes.wght.max]
      : null,
    bothSlopes: !!font.variationAxes?.ital,
    metrics: true,
    version: font.getName("version") || "",
    postscript: font.postscriptName || font.familyName,
    weight: font["OS/2"]?.usWeightClass || 400,
    width: font["OS/2"]?.usWidthClass || 5,
    xheight: Math.round(
      ((font.xHeight || font.glyphForCodePoint(120).bbox.maxY || 0) /
        font.unitsPerEm) *
        100,
    ),
    designer: font.getName("designer") || "",
    variable: Object.keys(font.variationAxes || {}).length > 0,
    style: font.getName("preferredSubfamily") || font.subfamilyName || "",
    path,
    time: s.mtimeMs,
    size: s.size,
    ext: p.extname(path).toLowerCase(),
  };
}
function processFiles(files, known = new Map()) {
  const result = [];
  for (const [path, size, mtimeMs] of files)
    try {
      const b = fs.readFileSync(path),
        id = hash(b);
      let f = known.get(id);
      if (!f) {
        f = metadata(path, { mtimeMs, size }, b, id);
        known.set(id, f);
      }
      result.push({
        ...f,
        path,
        time: mtimeMs,
        size,
        ext: p.extname(path).toLowerCase(),
      });
    } catch {}
  return result;
}
function run(files) {
  return new Promise((ok, fail) => {
    const w = new (require("node:worker_threads").Worker)(__filename, {
      workerData: { files },
    });
    w.once("message", ok);
    w.once("error", fail);
    w.once("exit", (code) => {
      if (code) fail(Error("Font worker failed"));
    });
  });
}
if (workerData.files) parentPort.postMessage(processFiles(workerData.files));
else
  (async () => {
    state.cache = { ...state.cache, ...state.activationCache };
    const next = {},
      cache = {},
      todo = [],
      refs = new Map(),
      known = new Map();
    let errors = 0;
    for (const f of Object.values(state.cache))
      if (f.schema === 3) known.set(f.id, f);
    function visit(path, folder, entry) {
      try {
        if (entry?.isSymbolicLink()) return;
        if (!entry || entry.isDirectory()) {
          if (!entry) {
            const s = fs.statSync(path);
            if (!s.isDirectory()) return;
          }
          for (const child of fs.readdirSync(path, { withFileTypes: true }))
            if (child.isDirectory() || valid.test(child.name))
              visit(p.join(path, child.name), folder, child);
          return;
        }
        if (!entry.isFile() || !valid.test(path)) return;
        if (refs.has(path)) {
          refs.get(path).push(folder);
          return;
        }
        refs.set(path, [folder]);
        const s = fs.statSync(path),
          f = state.cache[path];
        if (f?.schema === 3 && f.time === s.mtimeMs && f.size === s.size)
          cache[path] = f;
        else todo.push([path, s.size, s.mtimeMs]);
      } catch {
        errors++;
      }
    }
    visit(root);
    for (const dir of state.folders) visit(dir, dir);
    const activationDir = p.join(p.dirname(root), "profile", "activated");
    const activePaths = new Map();
    if (state.installed && fs.existsSync(activationDir))
      for (const entry of fs.readdirSync(activationDir, {
        withFileTypes: true,
      })) {
        const m = entry.name.match(/^tiptop-([a-f0-9]{64})\.(ttf|otf)$/i);
        if (
          !m ||
          !state.installed[m[1]] ||
          !entry.isFile() ||
          entry.isSymbolicLink()
        )
          continue;
        const file = p.join(activationDir, entry.name);
        activePaths.set(file, m[1]);
        visit(file, null, entry);
      }
    const count = Math.min(
      5,
      Math.ceil(todo.length / 450),
      Math.max(1, require("os").availableParallelism() - 1),
    );
    const batch = Math.ceil(todo.length / (count || 1)),
      jobs = [];
    for (let n = 1; n < count; n++)
      jobs.push(run(todo.slice(n * batch, (n + 1) * batch)));
    const all = [
      processFiles(todo.slice(0, batch), known),
      ...(await Promise.all(jobs)),
    ];
    for (const result of all) for (const f of result) cache[f.path] = f;
    for (const [path, dirs] of refs) {
      const f = cache[path];
      if (!f) {
        errors++;
        continue;
      }
      if (activePaths.has(path)) {
        if (f.id !== activePaths.get(path)) {
          delete cache[path];
          errors++;
          continue;
        }
        if (!next[f.id])
          next[f.id] = { path, folders: [], activationOnly: true };
        delete cache[path].activationOnly;
        continue;
      }
      const row = (next[f.id] ??= { path, folders: [] });
      for (const folder of dirs)
        if (!folder) row.inLibrary = true;
        else if (!row.folders.includes(folder)) row.folders.push(folder);
    }
    if (workerData.once) {
      parentPort.postMessage({ next, cache, errors });
      return;
    }
    const seen = {};
    for (const [id, f] of Object.entries(next)) seen[id] = cache[f.path];
    const { system, index, managed } = require("./versions.cjs").windows(
      p.join(p.dirname(root), "profile", "activated"),
      state.windowsCache || {},
      seen,
    );
    const activated = {};
    for (const file of activePaths.keys())
      if (cache[file]) {
        activated[file] = cache[file];
        delete cache[file];
      }
    parentPort.postMessage({
      next,
      cache,
      activated,
      errors,
      system,
      index,
      managed,
    });
  })().catch((err) => {
    throw err;
  });
