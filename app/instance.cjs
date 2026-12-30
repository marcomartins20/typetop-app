// One foreground process across install folders. The names contain no paths,
// tokens or commands. Local\ also isolates interactive Windows sessions.
function acquire(sid, args, onOpen) {
  const kernel = require("koffi").load("kernel32.dll");
  const mutex = kernel.func("void* CreateMutexW(void*, int, str16)");
  const event = kernel.func("void* CreateEventW(void*, int, int, str16)");
  const open = kernel.func("void* OpenEventW(uint32, int, str16)");
  const wait = kernel.func("uint32 WaitForSingleObject(void*, uint32)");
  const set = kernel.func("int SetEvent(void*)");
  const close = kernel.func("int CloseHandle(void*)");
  const release = kernel.func("int ReleaseMutex(void*)");
  const name = "Local\\tiptop-desktop-" + sid;
  const foreground = !args.some((arg) => /^--tray(?:-|$)/.test(arg));
  // Let the resident tray reopen its own installation and its own library.
  if (!args.includes("--from-tray")) {
    const sleeping = open(2, 0, name + "-tray-open");
    if (sleeping) {
      if (foreground) set(sleeping);
      close(sleeping);
      return false;
    }
  }
  const show = event(null, 0, 0, name + "-open");
  const lock = mutex(null, 0, name);
  if (!lock || !show) throw Error("Cannot secure the tiptop session.");
  const result = wait(lock, args.includes("--from-tray") ? 2000 : 0);
  if (result === 258) {
    if (foreground) set(show);
    close(show);
    close(lock);
    return false;
  }
  if (result !== 0 && result !== 128) throw Error("Cannot check the tiptop session.");
  const timer = setInterval(() => {
    if (wait(show, 0) === 0) onOpen();
  }, 200);
  timer.unref();
  process.once("exit", () => {
    clearInterval(timer);
    release(lock);
    close(lock);
    close(show);
  });
  return true;
}

function primary(app, beforeProfileLock) {
  const path = require("node:path");
  const profile = app.getPath("userData");
  const sid = path.basename(path.dirname(profile));
  if (!/^S-1-[0-9-]+$/.test(sid)) throw Error("Invalid profile.");
  if (!acquire(sid, process.argv, () => app.emit("second-instance", {}, [])))
    return false;
  // The named mutex already excludes other launches. Electron holds the profile open after this point.
  beforeProfileLock?.();
  // The installed 0.4.7 only knows Electron's per-profile lock. Use its
  // lock path if present, restoring this copy's profile before app.ready.
  const old = path.join(process.env.ProgramW6432 || process.env.ProgramFiles,
    "tiptop", "data", sid, "profile");
  if (!require("node:fs").existsSync(old)) return app.requestSingleInstanceLock();
  try {
    app.setPath("userData", old);
    return app.requestSingleInstanceLock();
  } finally {
    app.setPath("userData", profile);
  }
}
module.exports = { acquire, primary };
