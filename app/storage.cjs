const p = require("path"),
  fs = require("fs");
module.exports = function (app) {
  const dir=p.join(app.getPath("appData"),"typetop","data","mac");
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
