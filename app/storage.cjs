const p = require("path"),
  fs = require("fs");
module.exports = function (app) {
  const base = app.isPackaged ? p.dirname(process.execPath) : __dirname;
  const sid = require("child_process")
    .execFileSync(p.join(__dirname, "profile.exe"), [], {
      encoding: "utf8",
      windowsHide: true,
    })
    .trim();
  if (!/^S-1-[0-9-]+$/.test(sid)) throw Error("Profile lookup failed");
  const dir = p.join(base, "data", sid);
  for (const [key, name] of Object.entries({
    userData: "profile",
    sessionData: "browser",
    crashDumps: "crashes",
    logs: "logs",
    temp: "temp",
    downloads: "downloads",
  })) {
    const path = p.join(dir, name);
    fs.mkdirSync(path, { recursive: true });
    app.setPath(key, path);
  }
  app.commandLine.appendSwitch(
    "disk-cache-dir",
    p.join(dir, "browser", "Cache"),
  );
  app.commandLine.appendSwitch("disable-http-cache");
  return p.join(dir,"library");
};
