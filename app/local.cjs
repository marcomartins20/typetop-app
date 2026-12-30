const http = require("node:http"),
  fs = require("fs"),
  p = require("path"),
  cp = require("child_process"),
  run = require("util").promisify(cp.execFile);
const key = require("crypto").randomBytes(32).toString("hex");
const events = new (require("events").EventEmitter)();
let call,
  rev = 0,
  last = Date.now(),
  working = 0;
const dir =
  process.env.TIPTOP_TEST_DIR || p.join(process.env.APPDATA, "tiptop");
const app = {
  getPath: () => dir,
  on: (...args) => events.on(...args),
  requestSingleInstanceLock: () => true,
  whenReady: () => Promise.resolve(),
  quit: () => process.exit(),
};
function quit() {
  let stop = false;
  events.emit("before-quit", {
    preventDefault() {
      stop = true;
    },
  });
  if (!stop) app.quit();
}
function launch(file, args) {
  const child = cp.spawn(file, args, {
    windowsHide: true,
    stdio: "ignore",
    detached: true,
  });
  child.on("error", console.error);
  child.unref();
}
const shell = {
  openExternal: (url) => launch("explorer.exe", [url]),
  showItemInFolder: (file) => launch("explorer.exe", ["/select,", file]),
};
const dialog = {
  async showOpenDialog(_, o) {
    const folder = o.properties.includes("openDirectory");
    const script =
      "Add-Type -AssemblyName System.Windows.Forms; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $d=New-Object System.Windows.Forms." +
      (folder
        ? "FolderBrowserDialog; $d.ShowNewFolderButton=$false"
        : 'OpenFileDialog; $d.Multiselect=$true; $d.Filter="Fonts|*.ttf;*.woff;*.woff2;*.otf"') +
      '; if ($d.ShowDialog() -eq "OK") { $d.' +
      (folder ? "SelectedPath" : "FileNames") +
      " }";
    const { stdout } = await run(
      "powershell.exe",
      ["-NoProfile", "-STA", "-Command", script],
      { windowsHide: true },
    );
    return { filePaths: stdout.trim().split(/\r?\n/).filter(Boolean) };
  },
};
class BrowserWindow {
  webContents = {
    send() {
      rev++;
    },
    on() {},
    setWindowOpenHandler() {},
  };
  loadFile() {
    const server = http.createServer(async (req, res) => {
      const host = "127.0.0.1:" + server.address().port;
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Referrer-Policy", "no-referrer");
      if (req.headers.host !== host) {
        res.writeHead(403);
        return res.end();
      }
      const assets = {
        "/": "index.html",
        "/ui.js": "ui.js",
        "/style.css": "style.css",
        "/bridge.js": "bridge.js",
      };
      if (Object.hasOwn(assets, req.url) && req.method === "GET") {
        res.setHeader(
          "Content-Type",
          (req.url === "/"
            ? "text/html"
            : req.url.endsWith(".css")
              ? "text/css"
              : "text/javascript") + "; charset=utf-8",
        );
        return res.end(
          fs
            .readFileSync(p.join(__dirname, assets[req.url]), "utf8")
            .replace(
              '<script src="ui.js"',
              '<script src="bridge.js"></script><script src="ui.js"',
            ),
        );
      }
      if (
        req.method !== "POST" ||
        req.url !== "/api" ||
        req.headers.origin !== "http://" + host ||
        req.headers["x-tiptop"] !== key
      ) {
        res.writeHead(403);
        return res.end();
      }
      working++;
      try {
        let body = "";
        req.setEncoding("utf8");
        for await (const s of req) {
          body += s;
          if (body.length > 100000) throw Error("Request too large");
        }
        const [op, ...args] = JSON.parse(body);
        if (op === "endTest" && process.env.TIPTOP_TEST_DIR)
          setTimeout(quit, 200);
        const value =
          op === "ping"
            ? rev
            : await call({ sender: this.webContents }, op, ...args);
        if (Buffer.isBuffer(value)) {
          res.setHeader("Content-Type", "application/octet-stream");
          res.end(value);
        } else res.end(JSON.stringify({ value }));
      } catch (e) {
        res.end(JSON.stringify({ error: e.message }));
      } finally {
        last = Date.now();
        working--;
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const url = "http://127.0.0.1:" + server.address().port + "/#" + key;
      if (process.env.TIPTOP_TEST_DIR) {
        fs.writeFileSync(p.join(dir, "endpoint"), url);
        console.log(url);
      } else {
        const edge = p.join(
          process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
          "Microsoft/Edge/Application/msedge.exe",
        );
        if (fs.existsSync(edge)) launch(edge, ["--app=" + url]);
        else shell.openExternal(url);
      }
      setInterval(() => {
        if (!working && Date.now() - last > 150000) quit();
      }, 10000);
    });
  }
}
module.exports = {
  app,
  dialog,
  shell,
  BrowserWindow,
  ipcMain: { handle: (_, fn) => (call = fn) },
};
