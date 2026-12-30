const { app, BrowserWindow, dialog, ipcMain, shell } = process.versions.electron
    ? require("electron")
    : require("./local.cjs"),
  fs = require("fs"),
  p = require("path"),
  kit = require("fontkit"),
  watch = require("chokidar").watch;
const run = require("util").promisify(require("child_process").execFile);
if (process.versions.electron) app.disableHardwareAcceleration();
if (process.versions.electron) app.commandLine.appendSwitch("lang", "en-US");
const root = process.versions.electron
    ? require("./storage.cjs")(app)
    : p.join(app.getPath("userData"), "biblioteca"),
  db = p.join(root, "local.json");

const read = (file, d) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : d;
function finishPendingReset() {
  const dir = p.dirname(root);
  const reset = require("./reset.cjs");
  if (reset.finish(dir, () => {
    require("child_process").execFileSync(p.join(__dirname, "profile.exe"), ["/reset-fonts"], {windowsHide:true});
  })) {
    for (const name of ["profile","browser","downloads","logs","temp","crashes"])
      fs.mkdirSync(p.join(dir,name),{recursive:true});
  }
}
let primary;
try {
  primary = process.versions.electron && process.platform === "win32"
    ? require("./instance.cjs").primary(app, finishPendingReset)
    : app.requestSingleInstanceLock();
} catch (error) {
  const retry = require("./reset.cjs").pending(p.dirname(root));
  dialog.showErrorBox(retry ? "Reset incomplete" : "Could not start typetop",
    retry ? "Close apps using your fonts and restart typetop to retry. Check access to your local data folder." : error.message);
  app.quit();
  return;
}
if (!primary) {
  app.quit();
  return;
}
fs.mkdirSync(root, { recursive: true });
const state = read(db, { folders: [], meta: {}, cache: {} });
// Retire legacy connection preferences without deleting local files or font metadata.
for (const key of ["resumeOwnerSync","ownerDisconnected","privateSiteSelection","privateSiteConsent","remote","deviceOnlyCloud"]) delete state[key];
if(state.preferences){delete state.preferences.github;delete state.preferences.onlineOnly;}
state.installed ??= {};
state.excluded ??= {};
let desktop;
const save = () => {
  fs.writeFileSync(db + ".tmp", JSON.stringify(state));
  fs.renameSync(db + ".tmp", db);
};
const hash = (b) =>
  require("crypto").createHash("sha256").update(b).digest("hex");
const valid = /\.(ttf|otf|woff2?)$/i;
let win,
  items = {},
  active = new Set(),
  watcher,
  timer,
  busy = false,
  catalog = [];
const versions = require("./versions.cjs");
let installedSystem = {},
  byName = new Map();
const conflict = (f) => versions.check(f, installedSystem, items, byName);
let pending = Promise.resolve(),
  errorCount = 0;
function scan() {
  const job = pending.then(scanOnce, scanOnce);
  pending = job;
  return job;
}
async function scanOnce() {
  const { Worker } = require("node:worker_threads");
  const {
    next,
    cache,
    activated,
    errors: failures,
    system,
    index,
    managed,
  } = await new Promise((resolve, reject) => {
    const worker = new Worker(p.join(__dirname, "indexer.cjs"), {
      workerData: {
        root,
        state: {
          cache: state.cache,
          installed: state.installed,
          activationCache: state.activationCache,
          folders: state.folders,
          windowsCache: state.windowsCache,
        },
      },
    });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code) reject(Error("Indexer exited " + code));
    });
  });
  let errors = failures;
  for (const f of Object.values(next))
    Object.assign(f, cache[f.path] || activated[f.path]);
  state.activationCache = activated;
  items = next;
  for (const id of Object.keys(state.fontChecks || {}))
    if (!Object.hasOwn(items,id)) delete state.fontChecks[id];
  installedSystem = system;
  state.windowsCache = index;
  const registered = managed ? new Set(managed) : null;
  byName.clear();
  for (const id of Object.keys(state.installed)) {
    if (registered && !registered.has(id)) {
      delete state.installed[id];
      if (items[id]?.activationOnly) delete items[id];
      continue;
    }
    if (items[id]) byName.set(versions.key(items[id]), items[id]);
  }
  if (state.preferences?.install || state.legacy) {
    const count = new Map();
    for (const f of Object.values(items))
      if ([".ttf", ".otf"].includes(f.ext))
        count.set(versions.key(f), (count.get(versions.key(f)) || 0) + 1);
    let changed = false;
    for (const f of Object.values(items)) {
      if (
        (state.preferences?.install || state.legacy?.[f.id]) &&
        count.get(versions.key(f)) === 1 &&
        !f.activationOnly &&
        !state.installed[f.id] &&
        !state.excluded[f.id] &&
        !conflict(f) &&
        [".ttf", ".otf"].includes(f.ext)
      ) {
        try {
          state.installed[f.id] = require("./windows.cjs").install(f, true);
          byName.set(versions.key(f), f);
          if (state.legacy) delete state.legacy[f.id];
          changed = true;
        } catch {
          errors++;
        }
      }
    }
    if (changed) require("./windows.cjs").notify();
  }
  state.cache = cache;
  errorCount = errors;
  save();
  return snapshot();
}
const fontChecks = require("./font-auto.cjs")({
  state, items:()=>items, google:()=>google(true), read:googleBytes, save,
});
function snapshot() {
  const errors = errorCount;
  const view = {
    folders: state.folders,
    errors,
    fonts: [
      ...Object.values(items),
    ].map((f) => ({
      ...f,
      ...state.meta[f.id],
      ...state.sources?.[f.id],
      conflict: conflict(f),
      active: !!state.installed[f.id] || !!conflict(f)?.exact,
      pending: state.installed[f.id] === "reiniciar",
    })),
  };
  versions.annotate(view.fonts);
  fontChecks.annotate(view.fonts);
  view.plans = require("./fontmeta.cjs").plan(view.fonts);
  return view;
}
function monitor() {
  watcher?.close();
  const active = [];
  const change = () => {
    if (busy) return;
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        scan()
          .then(() => {
            if (win && !win.isDestroyed()) win.webContents.send("refresh");
          })
          .catch(console.warn),
      700,
    );
  };
  const fallback = (dir) =>
    active.push(
      watch(dir, {
        ignoreInitial: true,
        followSymlinks: false,
        awaitWriteFinish: { stabilityThreshold: 600 },
      })
        .on("all", change)
        .on("error", (e) => console.warn(e.message)),
    );
  for (const dir of state.folders)
    try {
      const w = fs.watch(dir, { recursive: true }, (kind, file) => {
        if (kind === "rename" || !file || valid.test(file)) change();
      });
      w.once("error", () => {
        w.close();
        fallback(dir);
      });
      active.push(w);
    } catch {
      fallback(dir);
    }
  watcher = { close: () => active.forEach((w) => w.close()) };
}
const catalogs = require("./catalog.cjs")(root, put, async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ["openFile"],
    filters: [{ name: "JSON catalog", extensions: ["json"] }],
  });
  return result.filePaths[0];
});
function put(b, ext, license, origin) {
  const font = kit.create(b);
  if (!font.familyName) throw Error("Invalid font");
  const id = hash(b);
  fs.writeFileSync(p.join(root, id + ext), b);
  if (origin && !(origin === "External download" && state.sources?.[id])) {
    state.sources ??= {};
    state.sources[id] = { license, origin };
  }
  return id;
}
async function request(url, options = {}) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(60000),
    ...options,
  });
  if (!r.ok) throw Error("HTTP " + r.status + " " + new URL(url).pathname);
  return r;
}
const versionReview = require("./font-updates.cjs").review(()=>Object.values(items),(...entry)=>{
  const id=put(...entry);
  if(!state.installed[id]) state.excluded[id]=true;
});
async function reviewDownload({provider,id,style,host}) {
  const entries=[];
  let total=0;
  const collect=(...entry)=>{
    total+=entry[0].length;
    if(total>96000000) throw Error("Select fewer styles.");
    entries.push(entry);
  };
  if(provider===-1) await catalogs("catalogFile",id,host,collect);
  else if(provider===0||provider===5) {
    const records=provider===0?catalog:await catalogs("sourceList");
    const row=records.find(f=>(provider===0?f.name:f.id)===id);
    if(!row || (style && !row.variants.includes(style))) throw Error("Search again.");
    const queue=style?[style]:[...new Set(row.variants)];
    let failure;
    await Promise.all(Array.from({length:3},async()=>{
      while(queue.length && !failure) {
        const code=queue.shift();
        try {
          if(provider===0) collect(await googleBytes(id,code),".ttf","Check license","Google Fonts");
          else await catalogs("sourceFile",id,code,collect);
        } catch(e) { failure=e; }
      }
    }));
    if(failure) throw failure;
  } else if(provider==="ticket") await require("./search.cjs").install(id,app.getPath("temp"),collect,style);
  else throw Error("Invalid source.");
  if(!entries.length) throw Error("No matching files.");
  return versionReview.check(entries);
}
async function google(strict=false) {
  const file = p.join(root, "google.json");
  try {
    catalog = (
      await (await request("https://fonts.google.com/metadata/fonts")).json()
    ).familyMetadataList.map((x) => ({
      name: x.family,
      style: x.category,
      date: x.dateAdded,
      variants: Object.keys(x.fonts),
    }));
    fs.writeFileSync(file, JSON.stringify(catalog));
  } catch (e) {
    if (strict) throw e;
    catalog = read(file, []);
    if (!catalog.length) throw e;
  }
  return catalog;
}
async function googleBytes(name, v) {
  if (
    !catalog.find((x) => x.name === name)?.variants.includes(v) ||
    !/^\d+i?$/.test(v)
  )
    throw Error("Invalid style");
  const css = await (
    await request(
      "https://fonts.googleapis.com/css2?family=" +
        encodeURIComponent(name).replaceAll("%20", "+") +
        ":ital,wght@" +
        Number(v.endsWith("i")) +
        "," +
        parseInt(v),
      { headers: { "User-Agent": "typetop" } },
    )
  ).text();
  const url = css.match(/https:\/\/fonts\.gstatic\.com\/[^)\s]+\.ttf/)?.[0];
  if (!url) throw Error("TTF unavailable");
  const b = Buffer.from(await (await request(url)).arrayBuffer());
  return b;
}
async function download(name, v, expected) {
  const b = await googleBytes(name,v);
  if (expected && kit.create(b).postscriptName !== expected)
    throw Error("Unexpected font identity");
  return put(b, ".ttf", "Check license", "Google Fonts");
}
async function finishDownload(id) {
  await scan();
  const item = items[id],
    other = conflict(item);
  if (other?.newer && !other.external && !state.installed[id])
    await toggle(item.path);
  return snapshot();
}
function preserveActivation(f) {
  if (!f.activationOnly) return;
  const b = fs.readFileSync(f.path);
  if (hash(b) !== f.id)
    throw Error("Activation file changed. Rescan your library.");
    put(b, f.ext);
    f.path = p.join(root, f.id + f.ext);
    f.activationOnly = false;
    f.inLibrary = true;
  return b;
}
function dropActivation(f) {
  if (!f.activationOnly) return;
  delete state.activationCache?.[f.path];
  delete items[f.id];
}
async function toggle(path, batch = false) {
  const f = Object.values(items).find((x) => x.path === path);
  const enable = !state.installed[f.id],
    api = require("./windows.cjs");
  let prior, rollback;
  if (enable) {
    const existing = conflict(f);
    if (existing?.exact) return;
    if (existing?.external) {
      if (!batch)
        await dialog.showMessageBox(win, {
          message: f.name + " is managed by Windows",
          detail:
            "Installed: " +
            existing.version +
            "\nLibrary: " +
            (f.version || "Unknown") +
            "\nRemove the other version in Windows Fonts settings first, then rescan your library.",
          buttons: ["OK"],
        });
      return;
    }
    if (existing) {
      if (batch) return;
      const confirm = await dialog.showMessageBox(win, {
        message:
          (existing.newer ? "Update " : "Switch version of ") + f.name + "?",
        detail:
          "Active: " +
          existing.version +
          "\nSelected: " +
          (f.version || "Unknown") +
          "\nBoth files will remain in the library.",
        buttons: [existing.newer ? "Update font" : "Switch version", "Cancel"],
        defaultId: 1,
        cancelId: 1,
      });
      if (confirm.response !== 0) return;
      prior = items[existing.id];
      if (!prior || !state.installed[existing.id]) return;
      rollback = preserveActivation(prior);
      api.install(prior, false);
    }
  }
  if (!enable) preserveActivation(f);
  let result;
  try {
    result = api.install(f, enable);
  } catch (e) {
    if (prior) {
      if (prior.activationOnly && !fs.existsSync(prior.path)) {
        fs.writeFileSync(prior.path, rollback, { flag: "wx" });
      }
      state.installed[prior.id] = api.install(prior, true);
    }
    throw e;
  }
  if (prior) {
    dropActivation(prior);
    delete state.installed[prior.id];
    state.excluded[prior.id] = true;
  }
  if (enable) {
    state.installed[f.id] = result;
    delete state.excluded[f.id];
  } else {
    dropActivation(f);
    delete state.installed[f.id];
    state.excluded[f.id] = true;
  }
  if (enable) byName.set(versions.key(f), f);
  else byName.delete(versions.key(f));
  if (!batch) {
    api.notify();
    save();
  }
}
let actions = 0, resetting = false;
ipcMain.handle("call", async (...args) => {
  if (resetting) throw Error("Reset in progress.");
  if (
    busy &&
    args[1] !== "list" &&
    args[1] !== "prefs" &&
    args[1] !== "legal" &&
    args[1] !== "account"
  )
    throw Error("A library operation is running.");
  actions++;
  try {
    return await handle(...args);
  } finally {
    actions--;
  }
});
async function handle(e, op, arg, v) {
  if (
    !win ||
    e.sender !== win.webContents ||
    (e.senderFrame && e.senderFrame !== win.webContents.mainFrame)
  )
    throw Error("Invalid window");
  if (desktop && op === "resetLocal") {
    const full = v === true;
    if (arg !== "RESET") throw Error("Type RESET to continue.");
    if (actions !== 1 || busy || await desktop("running"))
      throw Error("Wait for other tasks to finish before resetting.");
    resetting = busy = true;
    clearTimeout(timer);
    try {
      await pending;
      const result = await dialog.showMessageBox(win, {
        type: "warning", title: "Reset typetop", message: full ? "Delete the entire local database and reset typetop?" : "Reset app preferences?",
        detail: full ? "This deletes your local library, settings, saved sign-in. Fonts activated by this copy will be removed. External folders, backups and your online account stay intact." : "Keep the library, sign-in and sync settings. Start with Windows will be turned off.",
        buttons: ["Cancel", "Reset and restart"], defaultId: 0, cancelId: 0,
      });
      if (result.response !== 1) return false;
      const dir = p.dirname(root);
      const reset = require("./reset.cjs");
      reset.prepare(dir,state,full);
      try {
        if (!full) app.setLoginItemSettings({openAtLogin:false,args:["--tray"]});
        watcher?.close();
        app.relaunch({args:[]});
      } catch (e) {
        fs.unlinkSync(p.join(dir,".reset-pending"));
        monitor();
        throw e;
      }
      app.quit();
      return true;
    } finally {
      if (!require("./reset.cjs").pending(p.dirname(root))) resetting = busy = false;
    }
  }
  if (op === "list") {
    await pending;
    return snapshot();
  }
  if (op === "legal") {
    if (arg !== "terms" && arg !== "privacy") throw Error("Unknown document.");
    return fs.promises.readFile(p.join(__dirname, "legal", arg + ".md"), "utf8");
  }
  let f = items[arg];
  if (
    desktop &&
    [
      "quit",
      "prefs",
      "setting",
      "folder",
      "sync",
      "updates",
      "directoryImport",
      "directoryExport",
      "directoryEdit",
      "directoryLookup",
      "directoryOpen",
      "siteList",
      "siteEdit",
      "siteOpen",
      "browse",
      "sourcePage",
      "release",
      "adobe",
      "photoshop",
      "account",
    ].includes(op)
  ) {
    if (op === "adobe") {
      if (!f) throw Error();
      v = [f.postscript, f.name];
    }
    return desktop(op, arg, v);
  }
  switch (op) {
    case "reviewDownload":
    case "acceptDownload": {
      if (busy || await desktop("running")) throw Error("Wait for the current operation to finish.");
      busy=true;
      try {
        await pending;
        if(op==="reviewDownload") return await reviewDownload(arg);
        versionReview.apply(arg);
        save();
        return await scan();
      } finally {busy=false;}
    }
    case "fontUpdates":
      return fontChecks.manual(snapshot().fonts,arg);
    case "saveFontUpdate": {
      if (actions!==1 || busy || await desktop("running")) throw Error("Wait for the current operation to finish.");
      const current=snapshot().fonts.find(x=>x.id===arg);
      if(!current) throw Error("Font no longer available.");
      busy=true;
      try {
        await pending;
        const bytes=await require("./font-updates.cjs").getUpdate(current,v,()=>google(true),googleBytes);
        const id=hash(bytes);
        if(!items[id]) {
          put(bytes,".ttf","Check license","Google Fonts");
          state.excluded[id]=true;
          save();
        }
        return await scan();
      } finally {busy=false;}
    }
    case "removeSingle":
    case "removeFamily": {
      if (actions !== 1 || busy || await desktop("running"))
        throw Error("Wait for the current operation to finish.");
      busy = true;
      clearTimeout(timer);
      try {
        await pending;
        const api = require("./windows.cjs");
        const removedIds = await require("./family-remove.cjs").remove({
          state, items, root, hash, run, request, save, anchor:arg, mode:v, single:op==="removeSingle",
          registration:api.install, notify:api.notify,
          confirm:async options=>(await dialog.showMessageBox(win,options)).response===1,
        });
        return {...(removedIds.length ? await scan() : snapshot()),removedIds};
      } catch (e) {
        await scan();
        throw e;
      } finally { busy = false; }
    }
    case "removeFont": {
      if (actions !== 1 || (await desktop("running")))
        throw Error("Please wait for the current operation to finish.");
      busy = true;
      try {
        await pending;
        const row = items[arg];
        if (!row) throw Error("Font no longer available.");
        const removed = await require("./remove.cjs")({
          id: arg,
          state,
          root,
          hash,
          request,
          run,
          confirm: async (files) => {
            const text = [
              "Disconnected backups will remain unchanged.",
              ...files,
            ].join("\n");
            return (
              (
                await dialog.showMessageBox(win, {
                  type: "warning",
                  message:
                    "Permanently delete " + row.name + " " + row.style + "?",
                  detail:
                    "This removes the selected file from typetop, including matching originals in watched folders and connected backups. It cannot be undone. Other computers, system fonts and provider backups may retain copies.\n\n" +
                    text,
                  buttons: ["Cancel", "Delete everywhere"],
                  cancelId: 0,
                  defaultId: 0,
                  noLink: true,
                })
              ).response === 1
            );
          },
          deactivate: () => {
            const api = require("./windows.cjs");
            api.install({ ...row, id: arg }, false);
            api.notify();
          },
        });
        return { ...(removed ? await scan() : snapshot()), removed };
      } catch (e) {
        await scan();
        throw Error(
          "Deletion incomplete. Check your destinations before retrying. " +
            e.message,
        );
      } finally {
        busy = false;
      }
    }
    case "catalogSearch":
      return state.preferences?.catalogSearch === true
        ? catalogs("catalog")
        : [];
    case "lookup":
      return require("./search.cjs").lookup(arg, v);
    case "styles":
      return require("./search.cjs").styles(arg, app.getPath("temp"));
    case "getSource": {
      await require("./search.cjs").install(arg, app.getPath("temp"), put, v);
      return scan();
    }
    case "checkFolder": {
      if (
        !Array.isArray(arg) ||
        arg.some((dir) => !state.folders.includes(dir))
      )
        throw Error("Select a watched folder.");
      const prefs = state.preferences || {},
        reports = [];
      const local = Object.values(items).filter((f) =>
        f.folders.some((x) => arg.includes(x)),
      );
      if (prefs.backup) {
        const dir = p.join(prefs.backup, "tiptop", "fonts");
        try {
          await fs.promises.access(prefs.backup);
          let names = [];
          try {
            names = await fs.promises.readdir(dir);
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
          const keys = new Set(
            names
              .filter((n) => /^[a-f0-9]{64}\.(ttf|otf|woff2?)$/.test(n))
              .map((n) => n.slice(0, 64)),
          );
          reports.push({
            name: "Backup folder",
            ids: local.filter((f) => keys.has(f.id)).map((f) => f.id),
            different: [],
          });
        } catch {
          reports.push({ name: "Backup folder", unknown: true });
        }
      }
      return reports;
    }
    case "rescan":
      return scan();
    case "catalog":
    case "fontsource":
      return catalogs(op, arg, v);
    case "replacement": {
      const old = f;
      if (!old?.edition) throw Error("Select a labeled edition first.");
      const { filePaths } = await dialog.showOpenDialog(win, {
        title: "Choose a licensed replacement",
        properties: ["openFile"],
        filters: [{ name: "Desktop fonts", extensions: ["ttf", "otf"] }],
      });
      if (!filePaths.length) return snapshot();
      const path = filePaths[0],
        ext = p.extname(path).toLowerCase();
      if (
        ![".ttf", ".otf"].includes(ext) ||
        fs.statSync(path).size > 50000000 ||
        !fs.lstatSync(path).isFile()
      )
        throw Error("Choose a supported desktop font.");
      const bytes = await fs.promises.readFile(path),
        font = kit.create(bytes);
      if (
        hash(bytes) === arg ||
        !require("./fontmeta.cjs").validReplacement(old, font)
      )
        throw Error(
          "Choose a different file for the same family, style, width and weight without a limited edition label.",
        );
      const confirm = await dialog.showMessageBox(win, {
        message: "Import " + font.fullName + "?",
        detail:
          "The metadata matches the selected style. Verify your license and check the new version in your projects before removing the old one.",
        buttons: ["Import", "Cancel"],
        cancelId: 1,
      });
      if (confirm.response !== 0) return snapshot();
      const id = put(bytes, ext);
      if (!state.installed[id]) state.excluded[id] = true;
      await scan();
      if (!items[id])
        throw Error(
          "Could not verify the new file. Your existing font is unchanged.",
        );
      return { ...snapshot(), replacement: id };
    }
    case "family": {
      const { provider, id } = arg;
      if (![0, 5].includes(provider)) throw Error("Invalid source");
      if (arg.only) {
        if (provider === 0 && !catalog.length) await google();
        if (provider === 5 && !(await catalogs("sourceList")).length)
          await catalogs("fontsource");
      }
      const records = provider === 0 ? catalog : await catalogs("sourceList");
      const row = records.find((f) => (provider === 0 ? f.name : f.id) === id);
      if (!row) throw Error("Refresh the catalog and try again.");
      let queue = [...new Set(row.variants)];
      if (arg.only) {
        const match = snapshot().plans.find(
          (x) => x.source === provider && x.id === id,
        );
        queue = queue.filter(
          (v) => match?.missing.includes(v) && arg.only.includes(v),
        );
        if (!queue.length)
          throw Error("These styles are already present or unavailable.");
      }
      const total = queue.length;
      let done = 0;
      await Promise.all(
        Array.from({ length: 3 }, async () => {
          while (queue.length) {
            const style = queue.shift();
            try {
              if (provider === 0) await download(id, style);
              else await catalogs("sourceFile", id, style);
              done++;
            } catch {}
          }
        }),
      );
      if (!done) throw Error("No styles could be downloaded.");
      return { ...(await scan()), added: done, total };
    }
    case "sourceFile":
    case "catalogFile":
      return finishDownload(await catalogs(op, arg, v));
    case "google":
      return google();
    case "download":
      return finishDownload(await download(arg, v));
    case "bytes":
      return fs.readFileSync(f.path);
    case "info": {
      const font = kit.openSync(f.path);
      return {
        license: font.getName("license"),
        version: font.getName("version"),
        features: font.availableFeatures,
        axes: font.variationAxes,
      };
    }
    case "group": {
      try {
        for (const id of new Set(arg)) {
          const item = items[id];
          if (
            item &&
            [".ttf", ".otf"].includes(item.ext) &&
            !!state.installed[item.id] !== !!v
          )
            await toggle(item.path, true);
        }
      } finally {
        save();
        require("./windows.cjs").notify();
      }
      break;
    }
    case "glyphs":
      return kit.openSync(f.path).characterSet;
    case "show":
      shell.showItemInFolder(f.path);
      return;
    case "activate":
      await toggle(f.path);
      break;
    case "edit":
      state.meta[f.id] = {
        favorite: !!v.favorite,
        tags: String(v.tags || ""),
        updated: Date.now(),
      };
      break;
    case "forget":
      state.folders = state.folders.filter((x) => x !== arg);
      monitor();
      break;
    case "import":
    case "watch":
    case "files": {
      const { filePaths } = await dialog.showOpenDialog(win, {
        properties: [
          op === "files" ? "openFile" : "openDirectory",
          "multiSelections",
        ],
        filters: [
          { name: "Fonts", extensions: ["ttf", "otf", "woff", "woff2", "zip"] },
        ],
      });
      if (!filePaths.length) return snapshot();
      if (op === "watch") {
        for (const path of filePaths)
          if (!state.folders.includes(path)) state.folders.push(path);
        monitor();
        const result = await scan();
        result.watched = filePaths;
        return result;
      }
      for (const path of filePaths) {
        if (op === "files" && /\.zip$/i.test(path)) {
          await require("./providers.cjs").unpack(path, put);
          continue;
        }
        function copy(x) {
          if (fs.lstatSync(x).isSymbolicLink()) return;
          if (fs.statSync(x).isDirectory()) {
            for (const n of fs.readdirSync(x)) copy(p.join(x, n));
          } else if (valid.test(x))
            try {
              put(fs.readFileSync(x), p.extname(x).toLowerCase());
            } catch {
              throw Error("Unable to import " + x);
            }
        }
        copy(path);
      }
      break;
    }
  }
  if (["edit", "activate", "group"].includes(op)) {
    save();
    return snapshot();
  }
  return scan();
}
if (process.versions.electron)
  desktop = require("./desktop.cjs")({
    state,
    save,
    scan,
    monitor,
    snapshot,
    checkFonts: fontChecks.tick,
    busy: () => busy,
    run,
    restorePhotoshop: async (names) =>
      require("./photoshop.cjs").resolve(names, {
        state,
        items,
        google,
        download,
        activate: async (id, ps) => {
          if (!items[id]) await scan();
          const f = items[id];
          if (!f || f.postscript !== ps || state.excluded[id]) return false;
          if (state.installed[id]) return true;
          if (conflict(f)) return false;
          await toggle(f.path);
          return !!state.installed[id];
        },
      }),
    request,
    put,
    hash,
    getItems: () => items,
    idle: async () => {
      const job = pending;
      await job;
      return !actions && pending === job;
    },
    setWindow: (x) => (win = x),
  });
else
  app.whenReady().then(async () => {
    win = new BrowserWindow({
      width: 1320,
      height: 850,
      minWidth: 930,
      minHeight: 620,
      autoHideMenuBar: true,
      webPreferences: {
        preload: p.join(__dirname, "preload.cjs"),
        sandbox: true,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    monitor();
    await win.loadFile("index.html");
  });
if (!process.versions.electron) app.on("window-all-closed", () => app.quit());
