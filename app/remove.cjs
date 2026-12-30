const fs = require("node:fs"),
  p = require("node:path");
function under(dir, file) {
  const path = p.relative(fs.realpathSync(dir), fs.realpathSync(file));
  return !!path && !path.startsWith("..") && !p.isAbsolute(path);
}
module.exports = async ({
  id,
  state,
  root,
  hash,
  run,
  request,
  confirm,
  deactivate,
}) => {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid font ID.");
  const prefs = state.preferences || {},
    paths = new Set(),
    dirs = [root, ...state.folders];
  const backup = prefs.backup ? p.join(prefs.backup, "tiptop") : null;
  let info, meta;
  if (backup) {
    fs.accessSync(prefs.backup);
    const folder = p.join(backup, "fonts");
    dirs.push(folder);
    if (fs.existsSync(folder))
      for (const name of fs.readdirSync(folder)) {
        if (
          name.startsWith(id + ".") &&
          /^[a-f\d]{64}\.(ttf|otf|woff2?)$/.test(name)
        )
          paths.add(p.join(folder, name));
      }
    info = p.join(backup, "tiptop.json");
    if (fs.existsSync(info)) {
      if (!fs.lstatSync(info).isFile() || !under(backup, info))
        throw Error("Invalid backup metadata.");
      meta = JSON.parse(fs.readFileSync(info));
    }
  }
  for (const [path, f] of Object.entries(state.cache))
    if (f.id === id) paths.add(path);
  function verify(path) {
    if (
      !/\.(ttf|otf|woff2?)$/i.test(path) ||
      !fs.lstatSync(path).isFile() ||
      !dirs.some((d) => fs.existsSync(d) && under(d, path)) ||
      hash(fs.readFileSync(path)) !== id
    )
      throw Error("A file changed or moved. Rescan before deleting.");
  }
  for (const file of paths) verify(file);
  if (!(await confirm([...paths]))) return false;
  for (const file of paths) verify(file);
  if (state.installed[id]) deactivate();
  for (const [file, row] of Object.entries(state.activationCache || {}))
    if (row.id === id) delete state.activationCache[file];
  if (meta?.[id]) {
    delete meta[id];
    const tmp = info + "." + require("crypto").randomUUID() + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(meta), { flag: "wx" });
    fs.renameSync(tmp, info);
  }
  for (const file of paths) {
    verify(file);
    fs.unlinkSync(file);
    delete state.cache[file];
  }
  for (const map of [
    "meta",
    "installed",
    "excluded",
    "sources",
    "legacy",
  ])
    if (state[map]) delete state[map][id];
  return true;
};
