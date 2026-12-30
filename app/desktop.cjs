const {
    app,
    Tray,
    Menu,
    BrowserWindow,
    dialog,
    nativeImage,
    shell,
    Notification,
    nativeTheme,
  } = require("electron"),
  p = require("path"),
  fs = require("fs");
module.exports = function ({
  state,
  checkFonts,
  save,
  scan,
  monitor,
  run,
  request,
  put,
  hash,
  snapshot,
  busy,
  restorePhotoshop,
  getItems,
  setWindow,
  idle,
}) {
  const release = require("./updates.cjs");
  let downloads = 0;
  let win,
    tray,
    exiting = false,
    running = false,
    last = state.lastSync || "",
    notice = release.restoreStatus(state, app.getVersion()),
    timer;
  const prefs = (state.preferences ??= {
    tray: true,
    automatic: false,
    login: false,
    backup: "",
    updates: true,
  });
  prefs.fontUpdates ??= true;
  prefs.syncWatched ??= true;
  const icon = p.join(__dirname, "tiptop.ico");
  const account = require("./accounts.cjs").accounts(
    require("./accounts.json"),
    app.getPath("userData"),
    require("electron").safeStorage,
    fetch,
    (url) => shell.openExternal(url),
  );
  function refresh() {
    if (win && !win.isDestroyed()) win.webContents.send("refresh");
  }
  const task = process.argv.find((arg) =>
    [
      "--tray-check",
      "--tray-sync",
      "--tray-index",
      "--tray-photoshop",
    ].includes(arg),
  );
  let ready = false,
    menuOpen = false,
    sleeping = false,
    resume = false,
    nap,
    nextCheck = state.nextCheck || Date.now() + 30000,
    nextSync = state.nextSync || Date.now() + 300000;
  const helper = p.join(__dirname, "tiptop-tray.exe"),
    profile = app.getPath("userData");
  const resumeTray = () =>
    run(p.join(__dirname, "profile.exe"), ["/resume"], { windowsHide: true });
  const canSleep = () =>
    prefs.tray &&
    ready &&
    !exiting &&
    !menuOpen &&
    !win &&
    !running &&
    downloads === 0 &&
    !installing &&
    !BrowserWindow.getAllWindows().length;
  async function sleep() {
    if (!canSleep() || sleeping || !app.isPackaged || !fs.existsSync(helper))
      return;
    sleeping = true;
    resume = false;
    let child;
    try {
      if (!(await idle()) || !canSleep()) return;
      const flag = p.join(profile, "tray.ready");
      const connected = !!(prefs.backup);
      const config = [
        connected && prefs.automatic ? nextSync : 0,
        prefs.updates || prefs.autoUpdate ? nextCheck : 0,
        connected ? 1 : 0,
        ("typetop · " + (last || "Ready")).replace(/[\r\n]/g, " ").slice(0, 60),
        prefs.photoshop ? "photoshop" : "off",
        ...state.folders,
      ];
      fs.rmSync(flag, { force: true });
      fs.writeFileSync(p.join(profile, "tray.txt"), config.join("\n"));
      child = require("child_process").spawn(helper, [], {
        cwd: p.dirname(process.execPath),
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      await require("events").once(child, "spawn");
      child.unref();
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 60));
        if (resume || !canSleep()) {
          await resumeTray();
          return;
        }
        if (
          fs.existsSync(flag) &&
          fs.readFileSync(flag, "utf8") === String(child.pid)
        ) {
          if (!(await idle()) || !canSleep()) {
            await resumeTray();
            return;
          }
          exiting = true;
          tray.destroy();
          app.quit();
          return;
        }
        if (child.exitCode !== null) break;
      }
      await resumeTray();
    } catch (e) {
      if (child) await resumeTray().catch(() => {});
      console.warn(e.message);
    } finally {
      sleeping = false;
    }
  }
  function show() {
    resume = true;
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    const overlay = () => ({
      color: "#00000000",
      symbolColor: nativeTheme.shouldUseDarkColors ? "#ffffff" : "#242424",
      height: 48,
    });
    win = new BrowserWindow({
      title: "typetop",
      icon,
      width: 1320,
      height: 850,
      minWidth: 780,
      minHeight: 540,
      backgroundMaterial: "mica",
      titleBarStyle: "hidden",
      titleBarOverlay: overlay(),
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        preload: p.join(__dirname, "preload.cjs"),
      },
    });
    const themeChanged = () => win?.setTitleBarOverlay(overlay());
    nativeTheme.on("updated", themeChanged);
    win.once("closed", () => nativeTheme.off("updated", themeChanged));
    setWindow(win);
    win.webContents.once("did-finish-load", () =>
      win?.webContents.send("transfer", info),
    );
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.on("closed", () => {
      account.action("cancel");
      win = null;
      setWindow(null);
      if (!exiting && !prefs.tray) app.quit();
    });
    win
      .loadFile("index.html")
      .catch((e) => dialog.showErrorBox("typetop", e.message));
  }
  let info = null;
  function progress(label, done = 0, total = 0) {
    const text = label + (total ? " · " + done + " / " + total : "");
    info = label ? { text, done, total } : null;
    if (win && !win.isDestroyed()) {
      win.webContents.send("transfer", info);
      win.setProgressBar(!info ? -1 : total ? done / total : 2);
    }
    if (info) tray?.setToolTip("typetop · " + text);
  }
  async function syncFolder() {
    const dir = p.join(prefs.backup, "tiptop"),
      fonts = p.join(dir, "fonts");
    fs.mkdirSync(fonts, { recursive: true });
    let changed = false;
    const local = getItems();
    const names = await fs.promises.readdir(fonts);
    const rows = Object.values(local);
    let count = 0;
    const tick = () => {
      if (count++ % 20 === 0)
        progress("Backup folder", count, names.length + rows.length);
    };
    for (const name of names) {
      tick();
      const match = name.match(/^([a-f0-9]{64})(\.(ttf|otf|woff2?))$/);
      if (!match || local[match[1]] || state.deviceOnlyCloud?.[match[1]]) continue;
      const b = await fs.promises.readFile(p.join(fonts, name));
      if (hash(b) !== match[1]) throw Error("Incomplete backup in " + dir);
      put(b, match[2]);
      changed = true;
    }
    for (const f of rows) {
      tick();
      if (f.activationOnly) continue;
      if (!prefs.syncWatched && f.folders?.length && !f.inLibrary) continue;
      const file = p.join(fonts, f.id + f.ext);
      if (!fs.existsSync(file))
        await fs.promises.copyFile(f.path, file, fs.constants.COPYFILE_EXCL);
    }
    const file = p.join(dir, "tiptop.json");
    if (fs.existsSync(file))
      for (const [id, m] of Object.entries(JSON.parse(fs.readFileSync(file)))) {
        if (
          /^[a-f0-9]{64}$/.test(id) &&
          Number.isSafeInteger(m.updated) &&
          m.updated > (state.meta[id]?.updated || 0)
        )
          state.meta[id] = {
            updated: m.updated,
            tags: String(m.tags || ""),
            favorite: !!m.favorite,
          };
      }
    const body = JSON.stringify(state.meta);
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== body) {
      fs.writeFileSync(file + ".tmp", body);
      fs.renameSync(file + ".tmp", file);
    }
    save();
    return changed;
  }
  async function sync(indexed = false) {
    if (running || busy() || installing || downloads) throw Error("Wait for the current task to finish.");
    running = true;
    progress("Checking library");
    try {
      if (!indexed) await scan();
      if (prefs.backup) {
        if (await syncFolder()) await scan();
      }
      if (!prefs.backup)
        throw Error("Choose a backup folder first.");
      last = "Last synced · " + new Date().toLocaleString("en-US");
      save();
    } catch (e) {
      last = e.message;
      throw e;
    } finally {
      state.lastSync = last;
      state.nextSync = nextSync = Date.now() + 300000;
      save();
      running = false;
      progress(null);
      refresh();
      tray?.setToolTip(("typetop · " + last).slice(0, 120));
    }
  }
  function auto(indexed = false) {
    if (
      !installing &&
      !running &&
      (prefs.backup) &&
      prefs.automatic
    )
      sync(indexed).catch(() => {});
  }

  let installing = false;
  async function updates(apply = false) {
    if (busy()) return "Waiting for library task";
    if (installing) return "Downloading update…";
    installing = true;
    try {
      const current = app.getVersion();
      const feed = await release.check(request, current);
      if (!feed) return (notice = "Up to date · " + current);
      notice = "New version " + feed.version + " available";
      if (!apply) return notice;
      if (running || busy() || downloads) {
        if (apply === "auto")
          setTimeout(() => updates(prefs.autoUpdate ? "auto" : false), 60000);
        return (notice += " · waiting for sync to finish");
      }
      const dir = p.join(app.getPath("userData"), "updates");
      const exe = await release.download(request, feed, current, dir);
      if (
        running ||
        busy() ||
        downloads ||
        (apply === "auto" && !prefs.autoUpdate)
      )
        return (notice += " · try again later");
      state.updateAttempt = feed.version;
      save();
      const child = require("child_process").spawn(
        exe,
        ["/update", String(process.pid)],
        { cwd: dir, stdio: "ignore", detached: true },
      );
      await require("events").once(child, "spawn");
      child.unref();
      app.quit();
      return "Restarting typetop…";
    } catch (e) {
      notice = "Update check failed · " + e.message;
      return notice;
    } finally {
      state.notice = notice;
      state.nextCheck = nextCheck = Date.now() + 86400000;
      save();
      installing = false;
      if (win && !win.isDestroyed())
        win.webContents.send("updateStatus", notice);
    }
  }
  let photoBusy = false,
    lastReport = "";
  async function checkPhotoshop(manual = false, supplied) {
    if (photoBusy || running || busy() || installing || sleeping)
      return "Another task is running.";
    photoBusy = true;
    downloads++;
    try {
      const fromList=supplied!==undefined;
      if(fromList && (typeof supplied!=="string" || supplied.length>13000))
        throw Error("Enter up to 100 PostScript names.");
      const {names,checked,partial,limited}=fromList
        ? {names:[...new Set(supplied.split(/[,;\r\n]/).map(s=>s.trim()).filter(Boolean))],checked:[],partial:[]}
        : await require("./photoshop.cjs").missing(run);
      if(fromList && (!names.length || names.length>100 || names.some(n=>!/^[A-Za-z0-9._+-]{1,128}$/.test(n))))
        return "Enter up to 100 exact PostScript names, one per line.";
      const report=[
        checked.length?"Checked · "+checked.join(", "):"",
        partial.length?"Incomplete check · "+partial.join(", ")+". Try again or enter names manually.":"",
        limited?"Only the first 100 fonts were checked.":""
      ].filter(Boolean).join(" ");
      if (!names.length) {
        lastReport = "";
        return report ? report+(checked.length?" No missing fonts reported by completed checks.":"")
          : "Open a document in Photoshop, Illustrator or InDesign to check its fonts.";
      }
      if (!manual && names.join("|") === lastReport) return;
      if(!fromList) lastReport = names.join("|");
      const { restored, unresolved } = await restorePhotoshop(names);
      const body = [
        report,
        restored.length
          ? "Activated " +
            restored.length +
            " font(s). Reopen the document if needed."
          : "",
        unresolved.length ? "Still missing · " + unresolved.join(", ") : "",
      ]
        .filter(Boolean)
        .join(" ");
      refresh();
      if (!manual)
        new Notification({ title: "typetop · Adobe apps", body }).show();
      return body;
    } finally {
      photoBusy = false;
      downloads--;
    }
  }
  async function action(op, key, value) {
    switch (op) {
      case "account": {
        if(key==="googleConnections") return shell.openExternal("https://myaccount.google.com/connections");
        if(key==="name") return account.action(key,value);
        if(key==="delete") {
          if(running||busy()||downloads||installing) return {error:"Wait for the current operation to finish."};
          downloads++;
          try {
            const result=await account.action(key,value);
            if(result.deleted) {
              refresh();
            }
            return result;
          } finally { downloads--; }
        }
        if (key === "cancel") return account.action("cancel");
        if (key === "logout" && (running || busy() || downloads))
          return {
            error:
              "Wait for the current operation to finish before signing out.",
          };
        const result = await account.action(key, value);
        if (key === "google" && result.signedIn) win?.focus();
        refresh();
        return result;
      }
      case "photoshop":
        return checkPhotoshop(true,key);
      case "transfer":
        return progress(...key);
      case "running":
        return running || downloads > 0 || installing;
      case "quit":
        app.quit();
        return;
      case "prefs":
        return {
          ...prefs,
          importedWebsites: state.websites || [],
          account: account.summary(),
          last,
          notice,
          version: app.getVersion(),
          login: app.getLoginItemSettings({ args: ["--tray"] }).openAtLogin,
        };
      case "setting":
        if (
          ![
            "websiteSearch",
            "catalogSearch",
            "automatic",
            "tray",
            "login",
            "updates",
            "fontUpdates",
            "autoUpdate",
            "syncWatched",
            "install",
            "photoshop",
            "photoshopGoogle",
          ].includes(key)
        )
          throw Error();
        if (key === "login")
          app.setLoginItemSettings({ openAtLogin: !!value, args: ["--tray"] });
        prefs[key] = !!value;
        save();
        if (key === "install") {
          await scan();
          refresh();
        }
        if (["syncWatched"].includes(key)) refresh();
        if (["automatic", "syncWatched"].includes(key)) auto();
        return;
      case "folder":
        if (key === "off") prefs.channel = "";
        else if (key === "remove") prefs.backup = "";
        else {
          const r = await dialog.showOpenDialog(win, {
            properties: ["openDirectory", "createDirectory"],
          });
          if (!r.canceled)
            prefs[key === "channel" ? "channel" : "backup"] = r.filePaths[0];
        }
        save();
        return;
      case "sync":
        await sync();
        return snapshot();
      case "updates":
        return updates(key === "apply");

      case "directoryImport": {
        const dir = require("./directories.cjs");
        const pick = await dialog.showOpenDialog(win, {
          title: "Import websites",
          filters: [{ name: "Website list", extensions: ["json"] }],
          properties: ["openFile"],
        });
        if (pick.canceled || !pick.filePaths.length) return false;
        const path = pick.filePaths[0],
          stat = fs.statSync(path);
        if (!stat.isFile() || stat.size > 128000)
          throw Error("Choose a website list smaller than 128 KB.");
        const list = dir.parse(fs.readFileSync(path, "utf8"));
        state.websites = dir.merge(state.websites || [], list);
        prefs.websiteSearch = false;
        save();
        return true;
      }
      case "directoryExport": {
        const rows = state.websites || [];
        if (!rows.length) throw Error("Import websites first.");
        const pick = await dialog.showSaveDialog(win, {
          title: "Export websites",
          defaultPath: "typetop-websites.json",
          filters: [{ name: "Website list", extensions: ["json"] }],
        });
        if (pick.canceled || !pick.filePath) return false;
        if (!/\.json$/i.test(pick.filePath))
          throw Error("Use a .json filename.");
        fs.writeFileSync(
          pick.filePath,
          require("./directories.cjs").exportList(rows),
        );
        return true;
      }
      case "directoryEdit": {
        const rows = state.websites || [],
          entry = rows.find((x) => x.url === key);
        if (!entry) throw Error("Unknown website.");
        if (value === "remove")
          state.websites = rows.filter((x) => x !== entry);
        else if (typeof value === "boolean") entry.enabled = value;
        else throw Error("Invalid change.");
        if (!state.websites.length) prefs.websiteSearch = false;
        save();
        return;
      }
      case "directoryLookup":
        return require("./directories.cjs").lookup(state, key, value);
      case "directoryOpen": {
        if (!state.websites?.some((s) => s.url === key))
          throw Error("Unknown website.");
        return shell.openExternal(require("./providers.cjs").bookmark(key));
      }
      case "siteList":
        return state.localSites || [];
      case "siteEdit": {
        const providers = require("./providers.cjs");
        const rows = state.localSites || [];
        if (key === "add") {
          const url = providers.bookmark(value);
          if (rows.includes(url)) throw Error("Website already saved.");
          if (rows.length >= 100)
            throw Error("You can save up to 100 websites.");
          state.localSites = [...rows, url];
        } else if (key === "remove" && rows.includes(value)) {
          state.localSites = rows.filter((x) => x !== value);
        } else throw Error("Unknown website.");
        save();
        return state.localSites;
      }
      case "siteOpen": {
        if (!state.localSites?.includes(key)) throw Error("Unknown website.");
        return shell.openExternal(require("./providers.cjs").bookmark(key));
      }
      case "browse":
      case "sourcePage": {
        if (op === "browse" && key === "google-license")
          return shell.openExternal("https://developers.google.com/fonts/faq");
        if (op === "browse" && key === "google-terms")
          return shell.openExternal("https://policies.google.com/terms");
        const hit =
          op === "sourcePage" ? require("./search.cjs").ticket(key) : null;
        const url = require("./providers.cjs").locationFor(
          hit ? hit.i : key,
          hit?.page,
        );
        return shell.openExternal(url);
      }
      case "release":
        return shell.openExternal(release.url);
      case "adobe":
        return require("./adobe.cjs")(run, value);
    }
  }
  app.on("second-instance", (_, args) => {
    if (!args.some((a) => a.startsWith("--tray-")) && !exiting) {
      resume = true;
      app.whenReady().then(() => {
        if (!exiting) show();
      });
    }
  });
  app.on("before-quit", () => {
    exiting = true;
    clearInterval(timer);
    clearInterval(nap);
  });
  app
    .whenReady()
    .then(async () => {
      if (app.isPackaged && fs.existsSync(helper))
        await resumeTray().catch(() => {});
      app.setAppUserModelId("tiptop.desktop");
      tray = new Tray(nativeImage.createFromPath(icon));
      tray.setToolTip("typetop");
      tray.on("click", show);

      tray.on("right-click", async () => {
        if (menuOpen || exiting) return;
        menuOpen = true;
        const connected = !!(prefs.backup);
        try {
          const { stdout } = await run(
            helper,
            ["/menu", connected ? "1" : "0", prefs.photoshop ? "1" : "0"],
            { windowsHide: true, timeout: 35000 },
          );
          if (exiting) return;
          switch (stdout.trim()) {
            case "open":
              show();
              break;
            case "--tray-sync":
              if (connected)
                await sync().catch((e) =>
                  dialog.showErrorBox("typetop", e.message),
                );
              break;
            case "--tray-photoshop":
              if (prefs.photoshop)
                await checkPhotoshop(true).catch((e) =>
                  dialog.showErrorBox("typetop", e.message),
                );
              break;
            case "quit":
              app.quit();
              break;
          }
        } catch (e) {
          if (!exiting)
            Menu.buildFromTemplate([
              { label: "Open typetop", click: show },
              {
                label: "Sync now",
                enabled: connected,
                click: () =>
                  sync().catch((err) =>
                    dialog.showErrorBox("typetop", err.message),
                  ),
              },
              { type: "separator" },
              { label: "Quit typetop", click: () => app.quit() },
            ]).popup();
        } finally {
          menuOpen = false;
        }
      });
      monitor();
      const firstScan = scan();
      if (!task && (!process.argv.includes("--tray") || !prefs.tray)) show();
      await firstScan;
      refresh();
      if (prefs.photoshop && (!task || task === "--tray-photoshop"))
        await checkPhotoshop().catch(() => {});
      if (task === "--tray-sync") await sync(true).catch(() => {});
      else if (!task || nextSync <= Date.now()) auto(true);
      let tick = 0;
      timer = setInterval(() => {
        if (checkFonts && win && prefs.fontUpdates && !running && !installing && !downloads && !busy())
          checkFonts().then(changed=>{if(changed) refresh();}).catch(()=>{});
        if (win && prefs.photoshop && ++tick % 4 === 0)
          checkPhotoshop().catch(() => {});
        if (Date.now() >= nextSync) auto();
      }, 5000);
      const check = () => {
        if (!prefs.updates && !prefs.autoUpdate) return;
        if (!installing) updates(
            prefs.autoUpdate && !state.updateAttempt ? "auto" : false,
          ).catch(() => {});
      };
      if (state.updateAttempt) {
        if (state.updateAttempt === app.getVersion()) {
          setTimeout(
            () =>
              fs.promises
                .rm(
                  p.join(
                    app.getPath("userData"),
                    "updates",
                    "typetop-" + app.getVersion() + "-setup.exe",
                  ),
                  { force: true },
                )
                .catch(() => {}),
            5000,
          );
        }
        delete state.updateAttempt;
        save();
      } else if (task === "--tray-check" || nextCheck <= Date.now()) check();
      // Keep the persisted daily deadline across tray wakes and restarts.
      state.nextCheck = nextCheck;
      save();
      ready = true;
      nap = setInterval(() => {
        if (!sleeping && !installing && nextCheck <= Date.now()) check();
        sleep();
      }, 2000);
    })
    .catch((e) => {
      dialog.showErrorBox("typetop", e.message);
      app.exit(1);
    });
  app.on("window-all-closed", () => {
    if (!prefs.tray) app.quit();
  });
  return action;
};
