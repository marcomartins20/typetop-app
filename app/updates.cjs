const crypto = require("crypto"),
  fs = require("fs"),
  p = require("path");
const url = "https://github.com/marcomartins20/typetop-app/releases";
const publicKey = crypto.createPublicKey({
  type: "spki",
  format: "der",
  key: Buffer.from(
    "MCowBQYDK2VwAyEAoR6ze/oEr9fAIwbp73J6hFWR2cTV2RI9wbkEJQzgx2E=",
    "base64",
  ),
});
function validate({ version, sha256, size, signature }, current) {
  if (
    !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version) ||
    typeof version !== "string" ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > 350000000 ||
    !crypto.verify(
      null,
      Buffer.from(JSON.stringify({ version, sha256, size })),
      publicKey,
      Buffer.from(signature, "base64"),
    )
  )
    throw Error("Release signature is invalid.");
  return version.localeCompare(current, "en", { numeric: true }) > 0;
}
// A manual install can retain yesterday's status without an updateAttempt.
// Invalidate it before the renderer asks for preferences, even when offline.
function restoreStatus(state, current, now = Date.now()) {
  const cached = typeof state.notice === "string" ? state.notice : "";
  const available = /^New version (\d+\.\d+\.\d+) available/.exec(cached);
  const stale =
    (state.updateCheckedVersion !== current && (state.updateCheckedVersion || cached)) ||
    (cached.startsWith("Up to date") && cached !== "Up to date · " + current) ||
    (cached.startsWith("New version") &&
      (!available || available[1].localeCompare(current, "en", { numeric: true }) <= 0));
  if (state.updateAttempt) {
    const target = state.updateAttempt;
    if (target === current) state.notice = "Up to date · " + current;
    else if (typeof target === "string" && /^\d+\.\d+\.\d+$/.test(target) &&
             target.localeCompare(current, "en", { numeric: true }) > 0)
      state.notice = "Update cancelled or incomplete. Check for updates to retry.";
    else state.notice = "Installed version · " + current;
    // Never immediately reopen an installer the user may have just declined.
    state.nextCheck = now + 86400000;
  } else if (stale) {
    state.notice = "Installed version · " + current;
    state.nextCheck = now;
  }
  state.updateCheckedVersion = current;
  return state.notice || "";
}
async function check(request, current) {
  const response = await request(url + "/latest/download/latest.json", {
    cache: "no-store",
    credentials: "omit",
  });
  const feed = await response.json();
  return validate(feed, current) ? feed : null;
}
async function download(request, feed, current, dir) {
  if (!validate(feed, current)) throw Error("No newer version available.");
  const { version, sha256, size } = feed;
  const name = "typetop-" + version + "-setup.exe";
  const res = await request(url + "/download/v" + version + "/" + name, {
    credentials: "omit",
    signal: AbortSignal.timeout(600000),
  });
  fs.mkdirSync(dir, { recursive: true });
  const dest = p.join(dir, name),
    tmp = dest + "." + crypto.randomUUID() + ".part";
  const digest = crypto.createHash("sha256");
  let total = 0;
  try {
    const out = fs.createWriteStream(tmp, { flags: "wx" });
    await require("stream/promises").pipeline(
      res.body,
      async function* (input) {
        for await (const buf of input) {
          total += buf.length;
          if (total > size) throw Error("Unexpected download size.");
          digest.update(buf);
          yield buf;
        }
      },
      out,
    );
    if (total !== size || digest.digest("hex") !== sha256)
      throw Error("Update verification failed.");
    fs.renameSync(tmp, dest);
    return dest;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
module.exports = { url, check, download, validate, restoreStatus };
