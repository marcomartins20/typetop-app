const compare = new Set(),
  $ = (s) => document.querySelector(s),
  call = tip.call;
let family = "",
  onlyActive = false,
  previousQuery = "",
  previousScroll = 0;
let data = { fonts: [], folders: [] },
  page = "Library",
  mode = "",
  limit = 30,
  google = [],
  source = [],
  external = [],
  personalSites = [],
  loaded = new Map(),
  prefs = {},
  loading = "",
  toastTimer;
function el(parent, tag, text = "", fn) {
  const x = document.createElement(tag);
  x.textContent = text;
  parent.append(x);
  if (fn) x.onclick = () => Promise.resolve().then(fn).catch(error);
  return x;
}
const btn = (a, t, f) => el(a, "button", t, f);
function providerMark(parent, name) {
  const img = document.createElement("img");
  img.className = name + "-mark";
  img.src = "brands/" + name + ".svg";
  img.alt = "";
  parent.prepend(img);
}
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
function enterPanel(panel) {
  if (!motion.matches || !panel.animate) return;
  panel.animate(
    [{ opacity: 0.4, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }],
    { duration: 190, easing: "cubic-bezier(0.1, 0.9, 0.2, 1)" },
  );
}
function ico(x, code) {
  const i = document.createElement("i");
  i.setAttribute("aria-hidden", "true");
  i.textContent = String.fromCodePoint(parseInt(code, 16));
  x.prepend(i);
  return i;
}
function iconButton(parent, title, code, fn) {
  const b = btn(parent, "", fn);
  ico(b, code);
  b.title = title;
  b.setAttribute("aria-label", title);
  return b;
}
function popup(title) {
  $("dialog").classList.toggle("preferences", title === "Settings");
  const c = $("#content");
  c.replaceChildren();
  $("#tabs").hidden = true;
  $("#heading").textContent = title;
  if (!$("dialog").open) $("dialog").showModal();
  c.scrollTop = 0;
  return c;
}
function error(e) {
  el(
    popup("Could not complete the operation"),
    "p",
    String(e.message || e).replace(
      /^Error invoking remote method.*?Error: /,
      "",
    ),
  );
}
function toast(s) {
  const t = $("#toast");
  clearTimeout(toastTimer);
  t.textContent = s;
  t.hidden = false;
  toastTimer = setTimeout(() => (t.hidden = true), 3400);
}
window.onunhandledrejection = (e) => error(e.reason);
$("#close").onclick = () => $("dialog").close();
function updateStatus(note) {
  const b = $("#available");
  const live = $("#updateResult");
  if (live && typeof note === "string") {
    live.textContent = note;
    live.className = note.startsWith("New version") ? "notice upgrade" :
      note.startsWith("Up to date") ? "notice latest" : "";
    $("#installUpdate").hidden = !note.startsWith("New version");
  }
  b.hidden = !note?.startsWith("New version ");
  b.title = note || "Check for updates";
}
$("#available").onclick = () => settings("Updates");
tip.updateStatus?.(updateStatus);
let prefsRequest = 0;
async function status() {
  const request = ++prefsRequest;
  const next = (await call("prefs")) || {};
  if (request !== prefsRequest) return;
  prefs = next;
  const user=next.account;
  const profile=$("#userProfile");
  profile.hidden=!user?.signedIn;
  profile.querySelector("span").textContent=user?.signedIn ? user.displayName || user.email?.split("@")[0] || "My account" : "";
  profile.querySelector("b").hidden=!isPro(user);
  profile.onclick=()=>accountPage("manage");
  $("#version").textContent = prefs.version ? "v" + prefs.version : "";
  updateStatus(prefs.notice);
  for (const key of ["websiteSearch", "catalogSearch"])
    if (!$("#" + key).disabled) $("#" + key).checked = !!prefs[key];
  const b = $("#syncstate"),
    connected = prefs.backup;
  b.classList.toggle("connected", !!connected);
  b.querySelector("span").textContent = !connected
    ? "Set up sync"
    : prefs.last?.startsWith("Last synced")
      ? "Synced"
      : prefs.last
        ? "Check sync"
        : "Cloud connected";
  b.title = prefs.last || "Cloud settings";
  const syncNote = $("#syncResult");
  if (syncNote && prefs.last) syncNote.textContent = prefs.last;
}
async function update(op = "list", ...args) {
  const result = await call(op, ...args);
  if (result) data = result;
  render();
  status().catch(() => {});
}
async function go(name, type = "") {
  const changed = page !== name || mode !== type;
  family = "";
  onlyActive = false;
  page = name;
  mode = type;
  limit = 30;
  $("#q").value = "";
  $("#license").value = "";
  $("main").scrollTop = 0;
  if (!type && ["Catalogs", "Font websites"].includes(name)) {
    await status();
    personalSites = await call("siteList");
    if (page !== name || mode !== type) return;
  }
  const fetchCatalog =
    !type &&
    ((name === "Google Fonts" && !google.length) ||
      (name === "Fontsource" && !source.length) ||
      name === "Catalogs");
  loading = fetchCatalog ? name : "";
  render();
  if (changed) enterPanel($("main > header"));
  if (fetchCatalog) {
    try {
      if (name === "Google Fonts") google = await call("google");
      else if (name === "Fontsource") source = await call("fontsource");
      else external = await call("catalog");
    } finally {
      if (loading === name) loading = "";
      render();
    }
  }
}
document
  .querySelectorAll("[data-page]")
  .forEach((x) => (x.onclick = () => go(x.dataset.page)));
for (const op of ["watch", "files", "import"])
  $("#" + op).onclick = async () => {
    const b = $("#" + op);
    b.disabled = true;
    try {
      await update(op);
      const watched = data.watched;
      if (watched?.length) {
        await go(watched[0], "folder");
        await folderReport(watched);
      } else if (op !== "watch") await go("Library");
    } finally {
      b.disabled = false;
    }
  };
["Google Fonts", "Font Squirrel", "Fontshare", "The League", "DaFont"].forEach(
  (name, i) => {
    const b = btn($("#links"), "", () => call("browse", i));
    brand(b, i);
    b.append(name);
    el(b, "i", "\uE8A7");
    b.title = "Browse " + name;
  },
);
$("#panel").setAttribute("aria-expanded","true");
$("#panel").onclick = () => {
  const closed=document.body.classList.toggle("collapsed");
  $("aside").inert=closed;
  $("#panel").setAttribute("aria-expanded",String(!closed));
};
document.addEventListener("keydown", (e) => {
  if ($("dialog").open) return;
  if (e.ctrlKey && e.key.toLowerCase() === "f") {
    e.preventDefault();
    $("#q").select();
  }
  if (e.ctrlKey && e.key === ",") {
    e.preventDefault();
    settings();
  }
  if (e.key === "F5") {
    e.preventDefault();
    update("rescan").then(() => toast("Font list updated"));
  }
});
$("#googleWebsite").onclick = () => call("browse", 0);
$("#googleLicense").onclick = () => call("browse", "google-license");
$("#googleTerms").onclick = () => call("browse", "google-terms");
$("#cloud").onclick = () => settings();
$("#syncstate").onclick = () => settings("Cloud sync");
async function showLegal(key) {
  const [title, ...sections] = (await call("legal", key)).trim().split(/\r?\n\r?\n/);
  $("#legalTitle").textContent = title.replace(/^# /, "");
  const content = $("#legalText");
  content.replaceChildren();
  for (const section of sections)
    el(content, section.startsWith("## ") ? "h3" : "p", section.replace(/^## /, ""));
  $("#legal").showModal();
  content.scrollTop = 0;
  content.focus({ preventScroll: true });
}
$("#closeLegal").onclick = () => $("#legal").close();
function legalLinks(parent) {
  const row = el(parent, "div");
  row.className = "legal-links";
  btn(row, "Terms of Use", () => showLegal("terms"));
  btn(row, "Privacy Policy", () => showLegal("privacy"));
}
function isPro(a) {
  return a?.signedIn && a.status==="active" && (a.plan==="lifetime" ||
    (a.plan==="premium" && Date.parse(a.expires)>Date.now()));
}
function accountPrivacy(account) {
  const box=popup("Personal data");
  el(box,"h3","Profile");
  el(box,"p","typetop stores your email, Google identity, optional display name and account status. Clear the name without deleting the account.");
  const clear=btn(box,"Clear display name",async()=>{
    clear.disabled=true;
    const r=await call("account","name","");
    if(r.error) throw Error(r.error);
    await status();
    accountPage("manage");
    toast("Display name removed");
  });
  clear.disabled=!account.displayName;
  el(box,"h3","Google connection");
  el(box,"p","Google is the only sign-in method in typetop. Sign out and open Google Connections to revoke access. This keeps your typetop account. Signing in again may reconnect Google.");
  btn(box,"Unlink Google…",async()=>{
    const c=popup("Unlink Google");
    el(c,"p","Sign out of typetop on this PC, then choose the typetop connection and remove access in Google. This does not delete your Google account.");
    btn(c,"Cancel",()=>accountPrivacy(account));
    btn(c,"Sign out and open Google",async()=>{
      const r=await call("account","logout");
      if(r.error) throw Error(r.error);
      $("dialog").close();
      await status(); await update();
      await call("account","googleConnections");
    });
  });
  el(box,"h3","Local data");
  btn(box,"Review local reset…",()=>settings("Privacy & terms"));
  el(box,"h3","Delete account");
  el(box,"p","Permanently remove your typetop sign-in, profile, plan and membership. Local files, Google account, external backups stay intact.");
  btn(box,"Delete account…",()=>{
    const c=popup("Permanently delete your account?");
    el(c,"p","This permanently deletes "+account.email+" from typetop, including membership and plan. This cannot be undone. Your local library and separate backups remain.");
    el(c,"p","Sign in within the last 10 minutes and type DELETE MY ACCOUNT to confirm.");
    const input=el(c,"input");
    input.setAttribute("aria-label","Type DELETE MY ACCOUNT");
    const note=el(c,"p");note.setAttribute("role","status");
    const cancel=btn(c,"Cancel",()=>accountPrivacy(account));
    const del=btn(c,"Delete account permanently",async()=>{
      if(input.value!=="DELETE MY ACCOUNT")return;
      del.disabled=input.disabled=cancel.disabled=true;
      note.textContent="Deleting account…";
      try {
        const r=await call("account","delete",input.value);
        if(!r.deleted){note.textContent=r.error||"Deletion could not be verified.";return;}
        $("dialog").close();
        await status();await update();toast("typetop account deleted");
      } finally {del.disabled=input.disabled=cancel.disabled=false;}
    });
    del.className="danger";del.disabled=true;
    input.oninput=()=>{del.disabled=input.value!=="DELETE MY ACCOUNT";};
    cancel.focus();
  }).className="danger";
  btn(box,"Back",()=>accountPage("manage"));
}
function accountPage(mode = "login") {
  const account = prefs.account || {};
  const c = popup(mode === "manage" ? "typetop account" : "Sign in to typetop");
  const logo=document.createElement("img");logo.src="tiptop.svg";logo.alt="";logo.className="accountMark";
  $("#heading").prepend(logo);
  const box = el(c, "div");
  box.className = "account-panel";
  const back = () => settings("General");
  const notice = el(box, "p");
  notice.setAttribute("role", "status");
  function info(text) {
    notice.textContent = text;
  }
  async function submit(action) {
    if (box.ariaBusy === "true") return;
    box.ariaBusy = "true";
    const controls = box.querySelectorAll("button");
    controls.forEach((x) => (x.disabled = true));
    let cancel;
    const stop = () => call("account", "cancel").catch(() => {});
    if (action === "google") {
      info(
        "Finish signing in with Google in your browser. This window will update automatically.",
      );
      cancel = btn(box, "Cancel", stop);
      $("dialog").addEventListener("close", stop, { once: true });
    } else info(action === "logout" ? "Signing out…" : "Checking account…");
    try {
      const result = await call("account", action);
      if (result.cancelled) {
        info("Sign-in cancelled.");
        return;
      }
      if (!box.isConnected || !$("dialog").open) return;
      if (result.error) {
        if (result.saved && mode !== "manage") {
          await status();
          accountPage("manage");
          toast(result.error);
        } else info(result.error);
        return;
      }
      await update();
      if (!box.isConnected || !$("dialog").open) return;
      await back();
      toast(
        action === "logout"
          ? result.offline
            ? "Signed out on this PC. Could not revoke the server session."
            : "Signed out on this PC."
          : result.signedIn
            ? result.status === "suspended"
              ? "Account suspended. Local features are still available."
              : "Account verified."
            : "Sign in again.",
      );
    } finally {
      cancel?.remove();
      $("dialog").removeEventListener("close", stop);
      controls.forEach((x) => (x.disabled = false));
      box.ariaBusy = "false";
    }
  }
  if (mode === "manage") {
    const identity=el(box,"div");identity.className="accountIdentity";
    const title=el(identity,"strong",account.displayName || account.email || "Saved session");
    if(isPro(account)) el(title,"b","PRO").className="accountPro";
    if(account.displayName) el(identity,"small",account.email);
    el(identity,"small",accountLabel(account));
    if(account.signedIn) {
      const label=el(box,"label","Display name");
      label.htmlFor="displayName";
      const row=el(box,"div");row.className="actions editLine";
      const input=el(row,"input");input.id="displayName";input.maxLength=48;input.value=account.displayName||"";
      input.placeholder="Your name";
      const save=btn(row,"Save",async()=>{
        save.disabled=true;
        try {
          const r=await call("account","name",input.value.trim());
          if(r.error){info(r.error);return;}
          await status(); accountPage("manage");toast("Display name saved");
        } finally {save.disabled=false;}
      });
      btn(box,"Personal data & account deletion",()=>accountPrivacy(account));
    }
    if (account.expires)
      el(
        box,
        "p",
        "Premium until " +
          new Date(account.expires).toLocaleDateString("en-US"),
      );
    el(
      box,
      "p",
      "Your local fonts stay on this Windows profile when you sign out.",
    );
    box.append(notice);
    btn(box, "Refresh account", () => submit("check")).className = "primary";
    btn(box, "Sign out", () => submit("logout"));
    btn(box, "Back", back);
    legalLinks(box);
    return;
  }
  el(
    box,
    "p",
    "Google shares your email and basic profile with Supabase to sign you in. Your fonts stay on this PC unless you enable a backup.",
  );
  legalLinks(box);
  const primary = btn(box, "Continue with Google", () => submit("google"));
  primary.className = "google-login";
  providerMark(primary, "google");
  btn(box, "Continue as guest", () => $("dialog").close()).className = "guest-login";
  box.append(notice);
  primary.focus();
}
function accountLabel(a) {
  if (!a?.enabled)
    return "Account services are not configured. Local features are available.";
  if (a.status === "suspended") return "Suspended · Local access only";
  if (a.signedIn)
    return a.role === "owner"
      ? "Owner"
      : { free: "Free", premium: "Premium", lifetime: "Lifetime" }[a.plan];
  return a.saved
    ? "Saved session · Verify your account"
    : "Optional · Your library stays on this PC.";
}
function resetPage() {
  const box = popup("Reset typetop on this PC");
  el(box, "h3", "Reset app preferences");
  el(box, "p", "Restore default settings and turn off Start with Windows. Keep your library, account and sync settings unless you choose to delete them below.");
  const option = el(box, "label");
  option.className = "switch";
  el(option, "span", "Delete the entire local database and sign out");
  const wipe = el(option, "input");
  wipe.type = "checkbox";
  wipe.id = "eraseDatabase";
  el(box, "p", "Deleting the database permanently removes local fonts, tags, favorites, watched folder settings, catalogs, credentials, logs and caches for this Windows user. It also removes font registrations for this installation.");
  el(box, "p", "External originals, backups and cloud data stay intact. Back up local-only files first.");
  const label = el(box, "label", "Type RESET to continue");
  label.htmlFor = "confirmReset";
  const input = el(box, "input");
  input.id = "confirmReset";
  input.autocomplete = "off";
  input.spellcheck = false;
  const row = el(box, "div");
  row.className = "reset-actions";
  const cancel = btn(row, "Cancel", () => settings("Privacy & terms"));
  const reset = btn(row, "Reset and restart", async () => {
    if (input.value !== "RESET") return;
    cancel.disabled = reset.disabled = input.disabled = true;
    if (!await call("resetLocal", input.value, wipe.checked)) await settings("Privacy & terms");
  });
  reset.className = "danger";
  reset.disabled = true;
  input.oninput = () => {reset.disabled = input.value !== "RESET";};
  input.focus();
}
async function settings(tab = "General") {
  await status();
  const previous = $("dialog").open && !$("#tabs").hidden && $("#tabs .on")?.textContent;
  const c = popup("Settings"),
    tabs = $("#tabs");
  tabs.hidden = false;
  if (previous && previous !== tab) enterPanel(c);
  tabs.replaceChildren();
  for (const [name,code] of Object.entries({"General":"E713","Cloud sync":"E753","Updates":"E895","Privacy & terms":"E72E"})) {
    const button=btn(tabs,name,()=>settings(name));
    button.dataset.icon=String.fromCodePoint(parseInt(code,16));
    button.classList.toggle("on",name===tab);
    button.setAttribute("aria-pressed",String(name===tab));
    button.setAttribute("aria-label",name);
  }
  function toggle(key, title, detail) {
    const label = el(c, "label");
    label.className = "switch";
    const cap = el(label, "span", title);
    if (key === "updates") providerMark(label, "github");
    if (detail) el(cap, "small", detail);
    const check = el(label, "input");
    check.type = "checkbox";
    check.checked = !!prefs[key];
    check.setAttribute("role", "switch");
    check.onchange = async () => {
      check.disabled = true;
      try {
        await call("setting", key, check.checked);
        prefs[key] = check.checked;
      } catch (e) {
        check.checked = !check.checked;
        error(e);
      } finally {
        check.disabled = false;
      }
    };
  }
  function setting(name, text, action, fn) {
    const box = el(c, "div");
    box.className = "setting";
    const label = el(box, "span", name);
    if (name === "GitHub") providerMark(box, "github");
    const sub = el(label, "small", text);
    btn(box, action, fn);
    return sub;
  }
  if (tab === "General") {
    const user = prefs.account;
    const manage = user?.signedIn || user?.saved;
    const account = setting(
      user?.displayName || user?.email || "typetop account",
      accountLabel(user),
      manage ? "Manage" : "Sign in",
      () => accountPage(manage ? "manage" : "login"),
    );
    account.closest(".setting").classList.add("account");
    const login = account.closest(".setting").querySelector("button");
    login.disabled = !user?.enabled;
    if (manage) ico(login, "E77B");
    else providerMark(login, "google");
    el(c, "h3", "Startup and background");
    toggle("login", "Start with Windows");
    toggle(
      "tray",
      "Keep typetop in the system tray",
      "Close the window to release memory and keep folders in sync.",
    );
    el(c, "h3", "Font activation");
    toggle(
      "install",
      "Automatically activate new fonts",
      "Applies to TTF and OTF files. Conflicting versions require approval.",
    );
    setting(
      "Windows font inventory",
      "Check for changes to installed fonts. You can also press F5.",
      "Rescan",
      async () => {
        await update("rescan");
        $("dialog").close();
        toast("Windows fonts checked");
      },
    );
    const adobe=el(c,"h3","Adobe apps");
    const logo=document.createElement("img");
    logo.src="brands/21.png";logo.alt="";logo.className="adobeMark";adobe.prepend(logo);
    const apps=el(c,"div");apps.className="adobeApps";
    for(const [code,title] of [["Ps","Photoshop"],["Ai","Illustrator"],["Id","InDesign"]]) {
      const item=el(apps,"span",title);
      const mark=document.createElement("b");mark.textContent=code;
      mark.dataset.app=code;mark.setAttribute("aria-hidden","true");item.prepend(mark);
    }
    toggle(
      "photoshop",
      "Restore missing fonts",
      "Check active documents for missing fonts and activate exact matches in Windows. Some apps may require reopening the document.",
    );
    toggle(
      "photoshopGoogle",
      "Allow Google Fonts fallback",
      "If an exact style is missing, download it from Google Fonts. No document text or file paths are sent.",
    );
    setting(
      "Active documents",
      "Check the apps above. Substituted or hidden fonts may not be reported.",
      "Check now",
      async () => {
        const result = await call("photoshop");
        el(popup("Adobe apps"), "p", result);
      },
    );
    setting("Premiere Pro and other apps","Restore fonts using the PostScript names shown by your app.","Enter names",()=>{
      const panel=popup("Restore missing fonts");
      el(panel,"p","Enter one PostScript name per line, up to 100. Only exact matches will be activated.");
      if(prefs.photoshopGoogle) el(panel,"p","Google Fonts fallback is on.");
      const names=el(panel,"textarea");
      names.className="missingNames";names.maxLength=13000;names.placeholder="Inter-Regular\nInter-Bold";
      names.setAttribute("aria-label","PostScript names");
      const note=el(panel,"p");note.setAttribute("role","status");
      const apply=btn(panel,"Restore fonts",async()=>{
        apply.disabled=true;
        try {note.textContent="Checking…";note.textContent=await call("photoshop",names.value);}
        finally {apply.disabled=false;}
      });
      apply.className="primary";
      btn(panel,"Back",()=>settings("General"));
      names.focus();
    });
    el(c, "h3", "About");
    setting(
      "typetop " + prefs.version,
      "Stable · Windows x64",
      "Quit typetop",
      () => call("quit"),
    );
  } else if (tab === "Cloud sync") {
    toggle(
      "syncWatched",
      "Sync fonts from watched folders",
      "Only the fonts are backed up. Folder names and paths stay on this PC.",
    );
    toggle(
      "automatic",
      "Sync automatically",
      "At startup and every five minutes, including in the tray.",
    );
    el(c, "h3", "Folder backup");
    setting(
      "Local or cloud folder",
      prefs.backup ||
        "Select a folder synced by OneDrive, Dropbox or Google Drive.",
      "Choose folder",
      async () => {
        await call("folder");
        settings(tab);
      },
    );
    if (prefs.backup)
      btn(c, "Disconnect folder", async () => {
        await call("folder", "remove");
        settings(tab);
      });
    el(
      c,
      "p",
      "Only back up fonts you have permission to store. Removing files outside typetop does not delete cloud copies.",
    );
    const note = setting(
      "Sync status",
      prefs.last || "No sync yet",
      prefs.backup ? "Sync now" : "Choose folder",
      async () => {
        if (!prefs.backup) { await call("folder"); return settings(tab); }
        note.textContent = "Syncing…";
        await update("sync");
        note.textContent = "Sync complete";
      },
    );
    note.id = "syncResult";
  } else if (tab === "Privacy & terms") {
    el(c, "h3", "Your library and account");
    el(c, "p", "You can use typetop without signing in. Both documents are available offline.");
    setting("Privacy Policy", "Local storage, online services and your choices.", "Read policy", () => showLegal("privacy"));
    setting("Terms of Use", "Using typetop, licensing fonts and managing backups.", "Read terms", () => showLegal("terms"));
    el(c, "h3", "Manage your data");
    el(c, "p", "Signing out removes the saved session from this PC. It does not erase your account or local fonts. You can choose to remove this user's local data when uninstalling.");
    setting("Cloud sync", "Review backups and watched folders.", "Review", () => settings("Cloud sync"));
    setting("Update checks", "Control automatic checks and installation.", "Review", () => settings("Updates"));
    const advanced = el(c, "details");
    advanced.className = "advanced-settings";
    el(advanced, "summary", "Advanced");
    const row = el(advanced, "div");
    row.className = "setting";
    const text = el(row, "span", "Reset typetop");
    el(text, "small", "Reset preferences or delete the entire local database.");
    btn(row, "Review reset", resetPage).className = "danger";
    advanced.ontoggle = () => { if (advanced.open) row.scrollIntoView?.({block:"nearest"}); };
  } else {
    el(c, "h3", "typetop " + prefs.version + " · Stable");
    el(c, "p", "Just your type.");
    toggle("fontUpdates","Check font versions automatically","Check matching styles on Google Fonts daily while typetop is open. Choose which updates to add to your library.");
    toggle("updates", "Check GitHub daily");
    toggle(
      "autoUpdate",
      "Install updates automatically and restart",
      "Windows may request administrator approval.",
    );
    el(
      c,
      "p",
      "Updates use the public release channel. No GitHub account is required.",
    );
    const note = el(c, "p", prefs.notice || "");
    note.id = "updateResult";
    note.setAttribute("role","status");
    const paint = () =>
      (note.className = note.textContent.startsWith("New version")
        ? "notice upgrade"
        : note.textContent.startsWith("Up to date")
          ? "notice latest"
          : "");
    paint();
    const run = async (apply) => {
      note.className = "";
      note.textContent = apply
        ? "Downloading and verifying…"
        : "Checking GitHub…";
      install.hidden = true;
      note.textContent = await call("updates", apply ? "apply" : "check");
      paint();
      install.hidden = !note.textContent.startsWith("New version");
    };
    btn(c, "Check for updates", () => run(false)).className = "primary";
    const install = btn(c, "Install and restart", () => run(true));
    install.id = "installUpdate";
    install.hidden = !note.textContent.startsWith("New version");
    btn(c, "View releases", () => call("release"));
  }
  const glyphs={"Startup and background":"E7E8","Font activation":"E8D2",
    "About":"E946","Folder backup":"E8B7",
    "Your library and account":"E77B","Manage your data":"E8F1"};
  for(const heading of c.querySelectorAll("h3")) {
    const code=glyphs[heading.textContent];
    if(code) ico(heading,code);
    else if(heading.textContent.startsWith("typetop ")) heading.classList.add("brandHeading");
  }
}
for (const key of ["websiteSearch", "catalogSearch"]) {
  const check = $("#" + key);
  check.onchange = async () => {
    const desired = check.checked;
    check.disabled = true;
    try {
      await call("setting", key, desired);
      prefs[key] = desired;
      render();
      toast(
        key === "websiteSearch"
          ? desired
            ? "Website search enabled"
            : "Website search paused"
          : desired
            ? "Imported catalogs included"
            : "Imported catalogs excluded",
      );
    } catch (e) {
      check.checked = !desired;
      error(e);
    } finally {
      check.disabled = false;
    }
  };
}

$("#importWebsites").onclick = async () => {
  if (!(await call("directoryImport"))) return;
  await status();
  $("#q").value = "";
  render();
  toast("Websites saved locally · Review them before turning search on");
};
function chosenSites() {
  return (prefs.importedWebsites || []).filter((s) => s.enabled);
}
$("#addWebsite").onclick = () => {
  const c = popup("Add a website");
  el(
    c,
    "p",
    "Save a personal shortcut on this PC. It opens in your browser and never receives searches from typetop.",
  );
  const input = el(c, "input");
  input.type = "url";
  input.placeholder = "https://example.org/fonts";
  input.setAttribute("aria-label", "Website address");
  const note = el(
    c,
    "p",
    "Use a public HTTPS address without credentials or query parameters.",
  );
  note.setAttribute("role", "status");
  const add = btn(c, "Add website", async () => {
    add.disabled = true;
    try {
      personalSites = await call("siteEdit", "add", input.value.trim());
      $("dialog").close();
      $("#q").value = "";
      render();
      toast("Website saved on this PC");
    } catch (e) {
      note.textContent = String(e.message).replace(
        /^Error invoking remote method.*?Error: /,
        "",
      );
    } finally {
      add.disabled = false;
    }
  });
  add.className = "primary";
  input.onkeydown = (e) => {
    if (e.key === "Enter") add.click();
  };
  input.focus();
};
$("#addCatalog").onclick = () => {
  const c = popup("Import a font catalog");
  el(
    c,
    "p",
    "Choose a JSON file or enter a public HTTPS catalog address. Each entry needs a name and a direct font URL. License information is optional.",
  );
  const code = el(
    c,
    "p",
    '[{"name":"Example","url":"https://example.org/font.ttf","license":"OFL-1.1"}]',
  );
  code.style.fontFamily = "Consolas, monospace";
  el(
    c,
    "p",
    "Only the index is saved on this PC. It is not synced. Review the source and license before downloading a font.",
  );
  const input = el(c, "input");
  input.placeholder = "https://example.org/fonts.json";
  const load = async (path) => {
    if (!path) return;
    const next = await call("catalog", path);
    if (!next) return;
    external = next;
    $("dialog").close();
    render();
    toast("Catalog imported");
  };
  btn(c, "Choose JSON file", () => load("file"));
  btn(c, "Import URL", () => load(input.value.trim())).className = "primary";
};
$("#clearCatalog").onclick = () => {
  const c = popup("Clear external catalogs?");
  el(
    c,
    "p",
    "This removes the imported indexes from this PC. Fonts already added to your library will stay.",
  );
  btn(c, "Cancel", () => $("dialog").close());
  btn(c, "Clear catalogs", async () => {
    external = await call("catalog", "remove");
    $("dialog").close();
    render();
  });
};
const collections = (f) =>
  (f.tags || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .flatMap((tag) =>
      tag.split("/").map((_, i, a) => a.slice(0, i + 1).join("/")),
    );
function upgradeButton(parent,faces) {
  const versions=new Map();
  for(const f of faces) if(f.fontUpgrade) versions.set([f.postscript,f.fontUpgrade].join("/"),f);
  if(!versions.size) return;
  const [first]=versions.values();
  const button=btn(parent,versions.size>1 ? versions.size+" updates" : "Download v"+first.fontUpgrade,async()=>{
    if(versions.size>1) return checkFontUpdates([...versions.values()]);
    button.disabled=true;
    try {
      await update("saveFontUpdate",first.id,first.fontUpgrade);
      if($("dialog").open && $("dialog").contains(button)) $("dialog").close();
      toast("New version added. Activate it when ready.");
    } finally {button.disabled=false;}
  });
  button.title="Update available · "+first.name+" "+first.style+" · Google Fonts";
  button.className="fontUpgrade";
}
async function checkFontUpdates(faces) {
  const box=popup("Font updates");
  const heading=el(box,"h3",faces[0].name);
  const note=el(box,"p","Comparing the library and Google Fonts. No fonts will be activated or replaced.");
  note.setAttribute("role","status");
  const results=await call("fontUpdates",faces.map(f=>f.id));
  await update();
  if(!heading.isConnected || !$("dialog").open) return;
  const count=results.filter(r=>r.newer).length;
  note.textContent=(count ? count+" newer "+(count===1?"version":"versions")+" found." : "No newer version confirmed.")+
    " Checked your library and Google Fonts. Other sources may have newer releases.";
  results.sort((a,b)=>Number(!!b.newer)-Number(!!a.newer));
  for (const r of results) {
    const row=el(box,"div");
    row.className="fontUpdateRow";
    const text=el(row,"span",r.style+(r.active?" · Active":""));
    el(text,"small",(r.current?"v"+r.current:"Unknown version")+(r.newer?" → v"+r.newer+" · "+r.source:" · "+r.status));
    if(!r.newer) continue;
    el(row,"span","Update available").className="badge upgrade";
    const b=btn(row,r.target?"Show version":"Download v"+r.newer,async()=>{
      b.disabled=true;
      try{
        if(!r.target) await update("saveFontUpdate",r.id,r.newer);
        $("dialog").close();
        await go("Library");
        family=faces[0].name.trim();
        render();
        if(!r.target) toast("New version added. Activate it when ready.");
      }finally{b.disabled=false;}
    });
    b.className="primary";
  }
  if(count) el(box,"p","Adding a version keeps your current files and activation. Your usual sync settings apply.").className="hint";
  btn(box,count?"Keep current versions":"Done",()=>$("dialog").close());
}
function releasePreview(id) {
  compare.delete(id);
  const face = loaded.get(id);
  loaded.delete(id);
  if (face)
    Promise.resolve(face)
      .then((x) => document.fonts.delete(x))
      .catch(() => {});
}
function familyActions(parent, name, individual) {
  const label = individual ? "Delete font" : "Delete family";
  function show(deletion) {
    const key = s => s.trim().normalize("NFC").toLowerCase();
    const faces = data.fonts.filter(f => individual ? f.id === individual.id : key(f.name) === key(name));
    if (!faces.length) return;
    const box = popup(deletion ? label + " · " + name : name);
    el(box, "p", (individual ? [individual.style,individual.version].filter(Boolean).join(" · ") : faces.length + " files across all styles and versions") + " · " +
      faces.length + " on this PC");
    const menu = el(box,"div");
    menu.className = "familyActions";
    function option(label,icon,enabled,action,description,danger=false) {
      const b = btn(menu,"",async () => {
        if (b.disabled) return;
        $("dialog").close();
        await action();
      });
      b.disabled = !enabled;
      ico(b,icon);
      const text = el(b,"span",label);
      if(description) el(text,"small",description);
      if(danger) b.classList.add("danger");
    }
    const supported = faces.filter(f=>/^[.](otf|ttf)$/.test(f.ext) && !f.conflict?.exact);
    const styleKey = f => key(f.postscript || f.name+"-"+f.style);
    const keys = new Map();
    for (const f of supported) keys.set(styleKey(f),(keys.get(styleKey(f))||0)+1);
    if (!deletion) option("Check for updates","E72C",true,()=>checkFontUpdates(faces),
      "Compare versions in your library and Google Fonts. No automatic changes.");
    if (!deletion) for (const on of [true,false]) {
      const rows = supported.filter(f => !!f.active!==on && (!on || keys.get(styleKey(f))===1));
      option(on?"Activate family":"Deactivate family",on?"E73E":"E711",rows.length,
        ()=>update("group",rows.map(f=>f.id),on),
        on ? "Choose conflicting versions individually." : "Only affects fonts managed by typetop.");
    }
    const remove = async scope => {
      const anchor = faces[0];
      let result;
      try { result=await call(individual?"removeSingle":"removeFamily",anchor.id,scope); }
      catch(e) { await update().catch(()=>{}); throw e; }
      if(!result?.removedIds?.length) return;
      data=result;
      for (const id of result.removedIds) releasePreview(id);
      if(family && !data.fonts.some(f=>key(f.name)===key(name))) await go("Library");
      else render();
      status().catch(()=>{});
      toast(name+" removed");
    };
    option("Delete everywhere…","E74D",true,()=>remove("everywhere"),
      individual ? "Only this style and version. Review all copies before deleting." : "Review all versions, watched originals and connected backups before deleting.",true);
  }
  if (!individual) {
    const more=iconButton(parent,"Family actions · "+name,"E712",()=>show(false));
    more.classList.add("familyMore");
    more.setAttribute("aria-haspopup","dialog");
  }
  const button=btn(parent,label,()=>show(true));
  ico(button,"E74D");
  button.title=label+" · "+name+(individual?" "+individual.style:"");
  button.classList.add("deleteVisible");
  button.setAttribute("aria-haspopup","dialog");
}
async function removeFont(f) {
  await update("removeFont", f.id);
  if (!data.removed) return;
  releasePreview(f.id);
  if ($("dialog").open) $("dialog").close();
  if (family && !data.fonts.some((x) => x.name === family)) await go("Library");
  toast("Removed from connected libraries");
}
function planFor(name) {
  return data.plans?.find((x) => x.name.toLowerCase() === name.toLowerCase());
}
function styleName(v) {
  const weight =
    [
      "",
      "Thin",
      "Extra Light",
      "Light",
      "Regular",
      "Medium",
      "Semi Bold",
      "Bold",
      "Extra Bold",
      "Black",
    ][parseInt(v) / 100] || String(parseInt(v));
  return v === "400i" ? "Italic" : weight + (v.endsWith("i") ? " Italic" : "");
}
function versionBadges(parent, f, summary = false) {
  const mark = (text, kind, tip) => {
    const x = el(parent, "span", text);
    x.className = "badge " + kind;
    x.title = tip || text;
  };
  const state = f.releaseState;
  const v = f.revision
    ? "v" + f.revision
    : (f.version || "").split(";")[0].slice(0, 40);
  if (v && (!summary || state)) {
    const text =
      state === "latest" ? "Latest" : state === "older" ? "Older" : "";
    mark(
      [text, v].filter(Boolean).join(" · "),
      state || "",
      f.style +
        " · " +
        f.version +
        (state ? " · Latest in your library: v" + f.latestRevision : ""),
    );
  }
  if (f.updateAvailable && !summary && (f.active || !state))
    mark("Update available", "upgrade", "Newer than the active version");
}
function completeFamily(name) {
  const c = popup(name),
    plan = planFor(name);
  const current = data.fonts.filter(
    (f) => f.name.toLowerCase() === name.toLowerCase(),
  );
  el(c, "h3", "In your library · " + current.length);
  const list = el(c, "div");
  for (const f of current.slice(0, 40)) {
    const row = el(list, "div");
    row.className = "setting";
    const section = el(row, "div", f.style);
    section.className = "fonttitle";
    versionBadges(section, f);
    el(
      row,
      "small",
      f.active ? "Active" : "Inactive",
    );
  }
  if (!plan) {
    el(c, "p", "All catalog styles are in your library.");
    return;
  }
  el(c, "h3", "Missing styles · " + plan.missing.length);
  el(
    c,
    "p",
    websites[plan.source][0] +
      " · Existing styles and active versions will be kept. Check the license before use.",
  );
  const actions = el(c, "div");
  actions.className = "actions";
  const label = el(c, "p");
  const add = async (only) => {
    const controls = [...c.querySelectorAll("button")];
    controls.forEach((b) => (b.disabled = true));
    label.textContent =
      "Downloading " +
      only.length +
      (only.length === 1 ? " style…" : " styles…");
    try {
      await update("family", { id: plan.id, provider: plan.source, only });
      const message = data.added + " of " + data.total + " styles added";
      if (label.isConnected && $("dialog").open) {
        completeFamily(name);
        el($("#content"), "p", message);
      } else toast(message);
    } finally {
      controls.forEach((b) => (b.disabled = false));
    }
  };
  btn(actions, "Complete family", () => add(plan.missing)).className =
    "primary";
  for (const v of plan.missing) {
    const row = el(c, "div");
    row.className = "setting";
    el(row, "span", styleName(v));
    btn(row, "Download", () => add([v]));
  }
}
function limited(c, f) {
  if (!f.edition) return;
  el(c, "h3", f.edition);
  el(
    c,
    "p",
    "This label comes from the font metadata. Check coverage and licensing with the publisher.",
  );
  btn(c, "Choose replacement…", async () => {
    await update("replacement", f.id);
    const id = data.replacement;
    if (!id) return;
    const newer = data.fonts.find((x) => x.id === id);
    const box = popup("Replacement imported");
    el(
      box,
      "p",
      newer.name +
        " · " +
        newer.style +
        " · " +
        (newer.version || "Unknown version"),
    );
    el(
      box,
      "p",
      "The previous edition is still in your library. Check your documents before removing it.",
    );
    btn(box, "Review replacement", () => details(newer)).className = "primary";
    btn(box, "Keep both", () => $("dialog").close());
    btn(box, "Delete previous edition…", async () => {
      await removeFont(f);
    });
  });
}

async function details(f) {
  const c = popup(f.name + " " + f.style);
  el(
    c,
    "p",
    f.activationOnly
      ? "Active Windows copy · " + f.ext.slice(1).toUpperCase()
      : f.folders.length
        ? f.path
        : "Local library · " + f.ext.slice(1).toUpperCase(),
  );
  limited(c, f);
  btn(c, "Delete everywhere…", () => removeFont(f)).className = "danger";
  el(c, "h3", "Version and availability");
  const card=el(c,"section");card.className="versionCard";
  const line=el(card,"div");line.className="versionLine";
  const marks=el(line,"div");marks.className="versionMarks";
  versionBadges(marks,f);
  if(f.fontUpgrade) el(marks,"span","Update available").className="badge upgrade";
  const controls=el(line,"div");controls.className="versionMarks";
  upgradeButton(controls,[f]);
  btn(controls,"Check for updates",()=>checkFontUpdates([f]));
  const previous=f.conflict;
  const short=v=>String(v||"Unknown version").split(";")[0];
  const infoRow=(label,value,full)=>{
    const row=el(card,"div");row.className="versionInfo";
    el(row,"small",label);
    el(row,"span",value).title=full||value;
  };
  infoRow("Library",(f.postscript||f.name)+(f.active?" · Active":""),f.version);
  infoRow(previous && !previous.external?"Active in typetop":"Windows",
    previous ? (previous.exact?"Identical file":short(previous.version)+(previous.newer?" · Newer in library":" · Different file"))
    : f.active?"Active":"No matching file installed",previous?.version);
  if (previous && !previous.external && !f.active)
    btn(c, previous.newer ? "Update font" : "Switch version", async () => {
      await update("activate", f.id);
      $("dialog").close();
    });
  if (f.origin) el(c, "p", f.origin + " · " + f.license);
  const actions=el(c,"div");actions.className="versionMarks";
  btn(actions, "Show in folder", () => call("show", f.id));
  const check = btn(actions, "Check Windows and Adobe apps", async () => {
    check.disabled = true;
    result.textContent = "Checking…";
    try {
      result.textContent = await call("adobe", f.id);
    } finally {
      check.disabled = false;
    }
  });
  const result = el(c, "p", "");
  result.style.whiteSpace = "pre-line";
  el(c, "h3", "Collections");
  const form=el(c,"div");form.className="editLine";
  const input = el(form, "input", "");
  input.placeholder = "Project/Subcollection, Another collection";
  input.value = f.tags || "";
  btn(form, "Save collections", async () => {
    await update("edit", f.id, { ...f, tags: input.value });
    $("dialog").close();
  }).className = "primary";
  el(
    c,
    "p",
    [f.designer, "Weight " + f.weight, "x-height " + f.xheight + "%", f.ext]
      .filter(Boolean)
      .join(" · "),
  );
  const info = await call("info", f.id);
  if (!check.isConnected) return;
  const proof = el(c, "section", "");
  proof.className = "proof";
  proof.style.fontFamily = "T" + f.id;
  for (const size of [48, 32, 24, 16, 12]) {
    const line = el(proof, "div", sample());
    line.style.fontSize = size + "px";
  }
  if (info.features.length) el(c, "h3", "OpenType features");
  const options = el(c, "div", "");
  const features = {};
  for (const feature of info.features) {
    const b = btn(options, feature, () => {
      features[feature] = features[feature] === 1 ? 0 : 1;
      b.textContent = feature + (features[feature] ? " ✓" : " ×");
      proof.style.fontFeatureSettings = Object.entries(features)
        .map(([k, v]) => '"' + k + '" ' + v)
        .join(",");
    });
  }
  const axes = {};
  for (const [k, a] of Object.entries(info.axes)) {
    el(c, "b", a.name || k);
    const slider = el(c, "input", "");
    Object.assign(slider, {
      type: "range",
      min: a.min,
      max: a.max,
      value: a.default,
      step: 0.1,
    });
    slider.oninput = () => {
      axes[k] = slider.value;
      proof.style.fontVariationSettings = Object.entries(axes)
        .map(([key, v]) => '"' + key + '" ' + v)
        .join(",");
    };
  }
  const note = el(c, "details", "");
  el(note, "summary", info.version || "License");
  el(note, "p", info.license || "No embedded license.");
  const codes = await call("glyphs", f.id);
  if (!check.isConnected) return;
  el(c, "h3", codes.length + " characters · click to copy");
  const glyph = el(c, "div", "");
  glyph.className = "glyphs";
  glyph.style.fontFamily = "T" + f.id;
  let i = 0;
  const more = btn(c, "More characters", () => {
    for (const n of codes.slice(i, i + 100))
      btn(glyph, String.fromCodePoint(n), () =>
        navigator.clipboard.writeText(String.fromCodePoint(n)),
      );
    i += 100;
    more.hidden = i >= codes.length;
  });
  more.click();
}
const observer = new IntersectionObserver((entries) =>
  entries.forEach(async ({ target: x, isIntersecting }) => {
    if (!isIntersecting) return;
    observer.unobserve(x);
    const f = x.font;
    if (f.variants) {
      x.style.fontFamily = JSON.stringify(f.name);
      if (!loaded.has(f.name)) {
        let l = el(document.head, "link", "");
        l.rel = "stylesheet";
        l.href =
          "https://fonts.googleapis.com/css2?family=" +
          encodeURIComponent(f.name) +
          "&display=swap";
        loaded.set(f.name, l);
      }
    } else {
      const family = "T" + f.id;
      if (!loaded.has(f.id))
        loaded.set(
          f.id,
          call("bytes", f.id)
            .then((b) => new FontFace(family, b).load())
            .then((face) => {
              document.fonts.add(face);
              return face;
            }),
        );
      try {
        await loaded.get(f.id);
        x.style.fontFamily = family;
      } catch {
        x.textContent = "Preview unavailable";
      }
    }
  }),
);
function brand(b, i) {
  if (i === 0) return providerMark(b, "google-fonts");
  const img = el(b, "img");
  img.src = "brands/" + i + ([1, 3].includes(i) ? ".ico" : ".png");
  img.alt = "";
}
const directories = [
  [
    "Featured catalogs",
    [0, 1, 2, 3, 4, 15, 5],
    "Check each font’s license, especially for commercial projects.",
  ],
  [
    "Stores & subscriptions",
    [21, 20],
    "A purchase or an active account may be required.",
  ],
];
function renderSites(filter) {
  const a = $("article");
  a.replaceChildren();
  a.classList.add("sites");
  $("#more").hidden = true;

  const imported = prefs.importedWebsites || [];
  const enabled = chosenSites().length;
  $("#websiteSearch").disabled = !imported.length;
  $("#websiteSearch").checked = !!prefs.websiteSearch;
  $("#websiteInfo").textContent = imported.length
    ? enabled +
      " of " +
      imported.length +
      " selected · When on, Find online sends submitted family names to the selected websites."
    : "Import a JSON website list to include more sources in Find online. Lists stay on this PC.";
  if (imported.length) {
    const heading = el(a, "div");
    heading.className = "siteGroup listHeading";
    el(heading, "h3", "Imported websites");
    const save = btn(heading, "Export JSON", async () => {
      if (await call("directoryExport")) toast("Website list exported");
    });
    ico(save, "E74E");
    for (const entry of imported) {
      const host = new URL(entry.url).hostname;
      if (!(entry.name + " " + host).toLowerCase().includes(filter)) continue;
      const row = el(a, "div");
      row.className = "personalSite importedSite";
      const open = btn(row, "", () => call("directoryOpen", entry.url));
      open.title = "Open " + host + " in your browser";
      ico(open, "E8A7");
      const cap = el(open, "span", entry.name);
      el(cap, "small", host);
      const change = async (value) => {
        await call("directoryEdit", entry.url, value);
        await status();
        render();
        if (value === "remove") toast("Website removed");
      };
      const checkbox = el(row, "input");
      checkbox.type = "checkbox";
      checkbox.setAttribute("role", "switch");
      checkbox.setAttribute(
        "aria-label",
        "Include " + host + " when searching imported websites",
      );
      checkbox.checked = entry.enabled;
      checkbox.onchange = async () => {
        checkbox.disabled = true;
        try {
          await change(checkbox.checked);
        } finally {
          checkbox.disabled = false;
        }
      };
      const remove = iconButton(row, "Remove " + host, "E74D", () =>
        change("remove"),
      );
      remove.className = "forgetSite";
    }
    if (!a.querySelector(".importedSite")) heading.remove();
  }
  const matched = personalSites.filter((url) =>
    url.toLowerCase().includes(filter),
  );
  if (matched.length) {
    const heading = el(a, "div");
    heading.className = "siteGroup";
    el(heading, "h3", "My websites");
    el(heading, "small", "Saved locally · Browser links only");
    for (const url of matched) {
      const row = el(a, "div");
      row.className = "personalSite";
      const open = btn(row, "", () => call("siteOpen", url));
      open.title = url;
      ico(open, "E774");
      const caption = el(open, "span", new URL(url).hostname);
      el(caption, "small", new URL(url).pathname);
      const del = iconButton(row, "Remove website", "E74D", async () => {
        personalSites = await call("siteEdit", "remove", url);
        render();
        toast("Website removed");
      });
      del.className = "forgetSite";
      del.setAttribute("aria-label", "Remove " + new URL(url).hostname);
    }
  }
  for (const [name, ids, note] of directories) {
    const rows = ids.filter((i) =>
      websites[i].join(" ").toLowerCase().includes(filter),
    );
    if (!rows.length) continue;
    const heading = el(a, "div");
    heading.className = "siteGroup";
    el(heading, "h3", name);
    el(heading, "small", note);
    for (const i of rows) {
      const [caption, host] = websites[i];
      const b = btn(a, "", () => call("browse", i, ""));
      brand(b, i);
      const cap = el(b, "span", caption);
      el(cap, "small", host.replace(/^www\./, ""));
      el(b, "i", "\uE8A7");
      b.title = "Open " + host;
    }
  }
  if (!a.children.length) el(a, "p", "No websites match this search.");
}
$("#q").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.value.trim()) {
    find(e.target.value.trim());
  }
});
$("#find").onclick = () => find($("#q").value.trim());
$("#moji").onclick = () => find($("#q").value.trim());
// Adapted from Microck/moji internal/rank/rank.go (MIT, see moji-LICENSE.txt).
function intent(term) {
  const weights = {
    thin: 100,
    hairline: 100,
    extralight: 200,
    ultralight: 200,
    light: 300,
    book: 400,
    regular: 400,
    normal: 400,
    roman: 400,
    reg: 400,
    medium: 500,
    med: 500,
    semibold: 600,
    demi: 600,
    demibold: 600,
    sb: 600,
    bold: 700,
    bd: 700,
    bld: 700,
    extrabold: 800,
    ultrabold: 800,
    black: 900,
    heavy: 900,
    blk: 900,
  };
  let name = term
    .trim()
    .replace(/\.(ttf|otf|woff2?)$/i, "")
    .replace(/([a-z])(Bold|Italic|Regular|Medium|Light|Black)$/, "$1 $2")
    .replace(/[-_]+/g, " ");
  const italic = /\s(italic|oblique|it)$/i.test(name);
  if (italic) name = name.replace(/\s(italic|oblique|it)$/i, "");
  const match = name.match(
    /\s((?:extra|ultra|semi|demi)\s*(?:bold|light)|[a-z]+|[1-9]00)$/i,
  );
  const key = match?.[1].toLowerCase().replace(/\s/g, "");
  const weight = weights[key] || Number(key);
  if (weight) name = name.slice(0, match.index);
  return {
    name: name.trim() || term,
    v: weight || italic ? String(weight || 400) + (italic ? "i" : "") : "",
  };
}
const normalized = (s) =>
  String(s || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
function variants(parent, f, preferred = "") {
  const sel = el(parent, "select");
  sel.setAttribute("aria-label", "Choose styles");
  if (f.variants.length > 1)
    sel.add(new Option("All styles (" + f.variants.length + ")", ""));
  for (const v of f.variants) sel.add(new Option(v.replace("i", " Italic"), v));
  if (f.variants.includes(preferred)) sel.value = preferred;
  return sel;
}
async function addStyles(i, f, v) {
  const id = i === 0 ? f.name : f.id;
  if (!v) await update("family", { provider: i, id });
  else await update(i === 0 ? "download" : "sourceFile", id, v);
  return data.total
    ? data.added + " of " + data.total + " styles added"
    : f.name + " added to your library";
}
function versionButton(button,container,check,apply,name,pick) {
  const info=el(container,"small");
  info.className="versionCheck";
  let token, generation=0;
  const reset=()=>{
    generation++;
    token=null;
    button.disabled=false;
    button.textContent="Check version";
    info.textContent="Read file versions before adding. Current fonts stay active.";
  };
  reset();
  pick?.addEventListener("change",reset);
  button.onclick=async()=>{
    const n=++generation;
    button.disabled=true;
    if(pick) pick.disabled=true;
    try {
      if(token) {
        button.textContent="Adding…";
        await apply(token);
        if(!button.isConnected||!$("dialog").open)return;
        $("dialog").close();
        await go("Library");
        $("#q").value=name;
        render();
        toast("Added to library. Previous versions kept.");
        return;
      }
      button.textContent="Checking…";
      const result=await check();
      if(!button.isConnected || n!==generation)return;
      const {same,newer,missing,older,unknown}=result.counts;
      token=result.token;
      button.textContent=newer?"Update":missing?"Download":unknown?"Add anyway":older?"Newer version in library":"Already added";
      button.disabled=!token;
      info.textContent=[...result.changes,same&&same+" already added",missing&&missing+" missing",
        older&&older+" older than your copy",unknown&&unknown+" unknown versions",token&&"Only new files will be added"].filter(Boolean).join(" · ");
    } catch(e) {
      reset();
      info.textContent="Could not confirm the version. Try again or choose a different style.";
    } finally {if(pick) pick.disabled=false;}
  };
}
function find(term) {
  const c = popup("Find online");
  const extra = prefs.websiteSearch ? chosenSites() : [];
  const form = el(c, "form");
  form.className = "actions";
  const input = el(form, "input");
  input.type = "search";
  input.placeholder = "Family or PostScript name";
  input.value = term;
  input.maxLength = 100;
  el(form, "button", "Search").className = "primary";
  const note = el(
    c,
    "p",
    "Your search goes to nine built-in providers" +
      (extra.length ? " and " + extra.length + " imported websites" : "") +
      ".",
  );
  note.className = "hint";
  if (extra.length) {
    const consent = el(c, "details");
    consent.className="searchPrivacy";
    el(consent, "summary", "Websites receiving this search");
    if (extra.length)
      el(consent, "p", extra.map((x) => new URL(x.url).hostname).join(" · "));
  }
  const group = el(c, "div");
  group.className="findResults";
  let seq = 0;
  const start = (literal=false) => {
    run(++seq,literal).catch(error);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    start();
  };
  input.oninput = () => {
    seq++;
    group.replaceChildren();
  };
  input.focus();
  if (!term) el(group, "p", "Try “Roboto”, “League Spartan” or “Inter Bold”.");
  async function run(n,literal) {
    const alive = () => group.isConnected && $("dialog").open && n === seq;
    if (!alive()) return;
    group.replaceChildren();
    const raw = input.value.trim();
    if (!normalized(raw)) {
      el(group, "p", "Try “Roboto”, “League Spartan” or “Inter Bold”.");
      return;
    }
    const { name, v } = literal?{name:raw,v:""}:intent(raw),
      q = normalized(name);
    const banner=el(group,"div");
    banner.className="searchOutcome";
    const count = el(banner, "strong");
    count.setAttribute("role", "status");
    const detail=el(banner,"span");
    const meter=el(group,"progress");
    meter.max=searchIds.length+extra.length;
    meter.setAttribute("aria-label","Websites checked");
    const direct=el(group,"section");
    direct.className="readyFiles";
    const local = data.fonts.filter(
      (f) =>
        normalized(f.name) === q ||
        normalized(f.postscript) === normalized(raw),
    );
    if (local.length) {
      const line = el(group, "div");
      line.className = "setting localResult";
      el(
        line,
        "span",
        local.length +
          " in your library · " +
          local.filter((f) => f.active).length +
          " active",
      );
      btn(line, "Show", async () => {
        $("dialog").close();
        await go("Library");
        $("#q").value = local[0].name;
        render();
      });
    }
    const related=el(group,"section");
    related.className="familyResults";
    related.hidden=true;
    const heading=el(related,"h3");
    const options=el(related,"div"), matches=new Map();
    const tokens=raw.split(/\s+/).map(normalized).filter(Boolean);
    function include(rows) {
      let changed=false;
      for(const row of rows||[]) {
        const label=typeof row==="string"?row:row.name;
        const id=normalized(label);
        if(!id || id===q || matches.has(id) || !tokens.every(t=>id.includes(t))) continue;
        matches.set(id,label);
        changed=true;
      }
      if(!changed) return;
      heading.textContent="Matching families ("+matches.size+")";
      related.hidden=false;
      const sorted=[...matches.values()].sort((a,b)=>a.localeCompare(b));
      const fragment=document.createDocumentFragment();
      for(const label of sorted) btn(fragment,label,()=>{
        input.value=label;
        start(true);
      }).title="Search for "+label;
      options.replaceChildren(fragment);
    }
    include(data.fonts);
    const more=el(group,"section"), references=el(group,"details"),
      failed=el(group,"details"), other=el(group,"details");
    more.className="sourceLinks";
    const refTitle=el(references,"summary"), failureTitle=el(failed,"summary"), summary=el(other,"summary");
    let done=0,hits=0,found=0,checkedAll=false;
    function progress() {
      const skipped=failed.children.length-1, names=references.children.length-1;
      meter.value=done;
      meter.hidden=checkedAll;
      banner.dataset.kind=hits?"ready":!checkedAll?"waiting":found?"source":skipped?"warning":"none";
      count.textContent=hits ? hits+(hits===1?" download option":" download options")+" for "+name :
        !checkedAll ? "Searching for "+name+"…" : found?"Source pages only · No direct download":
        skipped?"No download confirmed · Some checks failed":names?"Name matches only · No direct download":
        "No exact online match for "+name;
      detail.textContent=done+" of "+meter.max+" websites checked";
      summary.textContent="No match ("+(other.children.length-1)+")";
      refTitle.textContent="Name only · No file ("+names+")";
      failureTitle.textContent="Could not verify ("+skipped+")";
      other.hidden=other.children.length===1;
      references.hidden=!names;
      failed.hidden=!skipped;
    }
    function resultRow(section,title) {
      if(!section.children.length) el(section,"h3",title);
      const row=el(section,"div");
      row.className="setting download";
      return row;
    }
    progress();
    function unavailable(label,status) {
      const empty=/no (exact )?(match|result|font)|page not found|^not found/i.test(status);
      el(empty?other:failed,"p",label+" · "+(status||"Could not verify"));
    }
    function no(i,status){unavailable(websites[i][0],status);}
    const renderHit = (i, f) => {
      const manual = i !== -1 && i !== 0 && i !== 5 && !f.direct;
      const dest = manual ? more : direct;
      if (manual) found++;
      else hits++;
      const row=resultRow(dest,manual?"Open on website":"Download in typetop");
      if (i !== -1) brand(row, i);
      const label = el(row, "span", i === -1 ? f.host : websites[i][0]);
      el(
        label,
        "small",
        [
          f.name,
          i === -1
            ? "Imported · " + f.style + " · " + f.license
            : f.license || "Check license",
          f.subset,
        ]
          .filter(Boolean)
          .join(" · "),
      );
      if (i === -1) {
        btn(row, "Review", () => review(f));
        return;
      }
      if (manual) {
        btn(row, "View", () => call("sourcePage", f.ticket));
        return;
      }
      let pick;
      if (i === 0 || i === 5) pick = variants(row, f, v);
      else {
        pick = el(row, "select");
        pick.setAttribute("aria-label", "Select font styles");
        pick.add(new Option("All styles", ""));
        pick.add(new Option("Choose style…", "?"));
        pick.onchange = async () => {
          if (pick.value !== "?") return;
          pick.disabled = true;
          button.disabled = true;
          try {
            pick.options[1].text = "Reading styles…";
            const list = await call("styles", f.ticket);
            pick.remove(1);
            for (const x of list) pick.add(new Option(x.label, x.id));
            const best = list.find(
              (x) =>
                String(x.weight) +
                  (/italic|oblique/i.test(x.label) ? "i" : "") ===
                v,
            );
            pick.value = best?.id || list[0].id;
          } catch (e) {
            pick.value = "";
            pick.options[1].text = "Choose style…";
            el(label, "small", "Could not read the file. Try another source.");
          } finally {
            pick.disabled = false;
            button.disabled = false;
          }
        };
      }
      const button = btn(row, "Download", async () => {
        button.disabled = pick.disabled = true;
        button.textContent = "Adding…";
        try {
          let message;
          if (f.variants) message = await addStyles(i, f, pick.value);
          else {
            await update("getSource", f.ticket, pick.value);
            message = "Added " + f.name;
          }
          if (alive()) {
            $("dialog").close();
            await go("Library");
            $("#q").value = f.name;
            render();
            toast(message);
          }
        } catch (e) {
          const failure = label.querySelector(".problem") || el(label, "small");
          failure.className = "problem";
          failure.textContent = /aborted|timeout/i.test(e.message)
            ? "Timed out. Try another source."
            : "Download failed. Try another source.";
          if (f.ticket && !label.querySelector("button"))
            btn(label, "View source", () => call("sourcePage", f.ticket));
          button.title = e.message;
        } finally {
          button.disabled = pick.disabled = false;
          button.textContent = "Download";
        }
      });
      if(local.length) versionButton(button,label,
        ()=>call("reviewDownload",{provider:i===0||i===5?i:"ticket",id:i===0?f.name:i===5?f.id:f.ticket,style:pick.value}),
        token=>update("acceptDownload",token),f.name,pick);
    };
    const googleJob = google.length
      ? Promise.resolve(google)
      : call("google").then((rows) => (google = rows));
    const check = async (i) => {
      try {
        if (i === 0 || i === 5) {
          const rows =
            i === 0
              ? await googleJob
              : source.length
                ? source
                : (source = await call("fontsource"));
          if (!alive()) return;
          include(rows);
          const f = rows.find((f) => normalized(f.name) === q);
          if (f) renderHit(i, f);
          else no(i, "No exact match found");
        } else {
          const result = await call("lookup", i, name);
          if (!alive()) return;
          if (result.ticket) renderHit(i, result);
          else no(i, result.status);
        }
      } catch {
        if (alive()) no(i, "Could not verify");
      } finally {
        if (alive()) {
          done++;
          progress();
        }
      }
    };

    async function checkWebsite(site) {
      const host = new URL(site.url).hostname;
      let result;
      try {
        result = await call("directoryLookup", site.url, name);
      } catch {
        result = { status: "Could not verify" };
      }
      if (!alive()) return;
      include(result.suggestions);
      if (result.match) el(references,"p",site.name+" · "+host+" · No direct file available.");
      else unavailable(site.name,result.status);
      done++;
      progress();
    }
    const waiting = [...extra];
    const queue = [...searchIds];
    await Promise.all([
      ...Array.from({ length: Math.min(extra.length, 4) }, async () => {
        while (alive() && waiting.length) await checkWebsite(waiting.shift());
      }),
      call("catalogSearch")
        .then((rows) => {
          if (!alive()) return;
          include(rows);
          for (const f of rows.filter((f) => normalized(f.name) === q))
              renderHit(-1, f);
        })
        .catch(() => {}),
      ...Array.from({ length: 7 }, async () => {
        while (alive() && queue.length) await check(queue.shift());
      }),
    ]);
    if (!alive()) return;
    checkedAll=true;
    progress();
  }
}

async function folderReport(paths) {
  const c = popup("Watched folders");
  const local = data.fonts.filter((f) =>
    f.folders.some((x) => paths.includes(x)),
  );
  el(
    c,
    "p",
    paths.map((x) => x.split(/[\\/]/).pop()).join(", ") +
      " · " +
      local.length +
      " unique fonts",
  );
  const info = el(c, "div");
  el(info, "p", "Checking cloud copies…");
  const reports = await call("checkFolder", paths);
  if (!info.isConnected || !$("dialog").open) return;
  info.replaceChildren();
  if (!reports.length) {
    el(
      info,
      "p",
      "No cloud service connected. The fonts are available locally.",
    );
    btn(info, "Cloud settings", () => settings("Cloud sync"));
    return;
  }
  for (const r of reports) {
    el(info, "h3", r.name + (r.cached ? " · Last known status" : ""));
    if (r.unknown) {
      el(
        info,
        "p",
        "Could not check this destination. Try again when connected.",
      );
      continue;
    }
    const ids = new Set(r.ids),
      other = new Set(r.different);
    const sections = [
      ["Already backed up", []],
      ["Different file, same face", []],
      [r.cached ? "Not in last index" : "New to this destination", []],
    ];
    for (const f of local)
      sections[ids.has(f.id) ? 0 : other.has(f.id) ? 1 : 2][1].push(f);
    for (const [text, rows] of sections) {
      const d = el(info, "details");
      el(d, "summary", text + " · " + rows.length);
      const list = el(d, "div");
      let n = 0;
      const more = () => {
        list.querySelector("button")?.remove();
        for (const f of rows.slice(n, (n += 50)))
          el(
            list,
            "p",
            f.name + " · " + f.style + " · " + (f.version || "Unknown version"),
          );
        if (n < rows.length) btn(list, "Show more", more);
      };
      d.ontoggle = () => {
        if (d.open && !n) more();
      };
    }
  }
  if (!prefs.syncWatched)
    el(
      info,
      "p",
      "Watched folder sync is off. Enable it in Cloud sync to include these files.",
    );
  else
    el(
      info,
      "p",
      "Sync skips identical files. Different versions are kept separately.",
    );
  const missing = [...new Set(local.map((f) => f.name))].filter(planFor);
  if (missing.length) {
    const d = el(info, "details");
    el(d, "summary", "Incomplete families · " + missing.length);
    for (const n of missing)
      btn(d, n + " · " + planFor(n).missing.length + " missing", () =>
        completeFamily(n),
      );
  }
  const actions = el(info, "div");
  actions.className = "actions";
  btn(actions, "Done", () => $("dialog").close());
  if (prefs.syncWatched)
    btn(actions, "Sync now", async () => {
      info.textContent = "Syncing…";
      await update("sync");
      if (info.isConnected && $("dialog").open) await folderReport(paths);
    }).className = "primary";
  else btn(actions, "Cloud settings", () => settings("Cloud sync"));
}

function confirmUnwatch(name) {
  const c=popup("Remove watched folder?");
  el(c,"p",name).style.overflowWrap="anywhere";
  el(c,"p","typetop will stop watching this folder. Original files, local library copies and cloud backups will stay intact.");
  const actions=el(c,"div");
  actions.className="actions";
  const cancel=btn(actions,"Cancel",()=>$("dialog").close());
  btn(actions,"Remove watched folder",async()=>{
    $("dialog").close();
    await update("forget",name);
    if(mode==="folder" && page===name) await go("Library");
    toast("Folder removed from watched folders");
  }).className="danger";
  cancel.focus();
}
function folderMenu(button,name,event) {
  event.preventDefault();
  $("#folderContext")?.remove();
  const menu=el(document.body,"div");
  menu.id="folderContext";
  menu.setAttribute("popover","auto");
  const remove=btn(menu,"Remove watched folder…",()=>{
    menu.remove();
    confirmUnwatch(name);
  });
  ico(remove,"E74D");
  menu.addEventListener("toggle",e=>{if(e.newState==="closed") menu.remove();});
  menu.showPopover();
  const bounds=button.getBoundingClientRect();
  menu.style.left=Math.max(6,Math.min(event.clientX||bounds.left,innerWidth-menu.offsetWidth-8))+"px";
  menu.style.top=Math.max(6,Math.min(event.clientY||bounds.bottom,innerHeight-menu.offsetHeight-8))+"px";
  remove.focus();
}
function sideEntry(container, label, name, type, code) {
  const b = btn($(container), "", () => go(name, type));
  ico(b, code);
  el(b, "span", label);
  b.title = name;
  if(type==="folder"){
    b.oncontextmenu=e=>folderMenu(b,name,e);
    b.onkeydown=e=>{if(e.key==="ContextMenu"||(e.key==="F10"&&e.shiftKey))folderMenu(b,name,e);};
  }
  b.classList.toggle("on", mode === type && page === name);
}
function render() {
  observer.disconnect();
  if (loaded.size > 120) {
    for (const [id, value] of loaded) {
      if (loaded.size <= 80) break;
      if (value instanceof Promise)
        value.then((face) => document.fonts.delete(face)).catch(() => {});
      else value.remove();
      loaded.delete(id);
    }
  }
  const online = !mode && page === "Google Fonts",
    isSource = !mode && page === "Fontsource",
    catalog = !mode && page === "Catalogs",
    sites = !mode && page === "Font websites",
    a = $("article");
  const old = new Map([...a.children].map((x) => [x.dataset.id, x]));
  $("main > header").classList.toggle("google-header", online);
  $("#providerMark").hidden = $("#googleInfo").hidden = !online;
  $("main > header").classList.toggle("catalog-header",catalog);
  $("#catalogMark").hidden=$("#catalogIntro").hidden=!catalog;
  if(catalog) {
    const total=new Set(external.map(f=>normalized(f.name))).size;
    $("#catalogCount").textContent=total?total.toLocaleString("en-US")+(total===1?" family":" families"):"No catalogs yet";
  }
  let pos = 0;
  $("h1").textContent =
    mode === "folder"
      ? page.split(/[\\/]/).pop()
      : catalog
        ? "External catalogs"
        : page;
  document.querySelectorAll("[data-page]").forEach((x) => {
    x.classList.toggle("on", !mode && page === x.dataset.page);
    const n = {
      Library: data.fonts.length,
      Favorites: data.fonts.filter((f) => f.favorite).length,
      Active: data.fonts.filter((f) => f.active).length,
      Compare: compare.size,
    }[x.dataset.page];
    if (n != null) (x.querySelector("small") || el(x, "small")).textContent = n;
  });
  $("#tags").replaceChildren();
  $("#folders").replaceChildren();

  for (const tag of new Set(data.fonts.flatMap(collections)))
    sideEntry("#tags", tag, tag, "tag", "E8EC");
  if (!$("#tags").children.length)
    el($("#tags"), "p", "Add a collection in Details");
  for (const dir of data.folders)
    sideEntry("#folders", dir.split(/[\\/]/).pop(), dir, "folder", "E8B7");
  $("#discover").hidden = mode !== "" || page !== "Library";
  $("#files").hidden = $("#import").hidden =
    catalog || sites;
  $("#addWebsite").hidden = $("#importWebsites").hidden = !sites;
  $("#sourcePreferences").hidden = !sites && !catalog;
  $("#directorySwitch").hidden = !sites;
  $("#catalogSwitch").hidden = !catalog;
  $("#addCatalog").hidden = !catalog;
  $("#clearCatalog").hidden = !catalog || !external.length;
  $("#bar").hidden = $("#result").hidden = sites;
  $("#tools").hidden =
    sites || $("#filter").getAttribute("aria-expanded") !== "true";
  $("#q").placeholder = sites
    ? "Search websites"
    : online || catalog || isSource
      ? "Search fonts and licenses"
      : "Search fonts, styles and collections";
  const query = $("#q").value.trim().toLowerCase();
  if (sites) {
    renderSites(query);
    return;
  }
  a.classList.remove("sites");
  const remote = online || catalog || isSource;
  const knownFamilies=remote ? new Set(data.fonts.map(x=>normalized(x.name))) : null;
  for (const x of ["weight", "width", "xh"]) $("#" + x).hidden = remote;
  const inventory = online
    ? google
    : isSource
      ? source
      : catalog
        ? external
        : data.fonts;
  const license = $("#license");
  license.hidden = !catalog && !isSource;
  if (!license.hidden) {
    const val = license.value;
    license.replaceChildren(new Option("All licenses", ""));
    for (const item of [...new Set(inventory.map((x) => x.license))].sort())
      license.add(new Option(item, item));
    license.value = val;
    if (license.selectedIndex < 0) license.selectedIndex = 0;
  }
  const w = remote ? "" : $("#weight").value,
    d = remote ? "" : $("#width").value,
    h = remote ? "" : $("#xh").value,
    l = license.hidden ? "" : license.value,
    sort = $("#sort").selectedIndex;
  $("#filter").classList.toggle("applied", !!(w || d || h || l));
  const words=query.split(/\s+/).map(normalized).filter(Boolean);
  let list = inventory
    .filter(
      (f) =>
        (mode === "folder"
          ? f.folders.includes(page)
          : mode === "tag"
            ? collections(f).includes(page)
              : page === "Compare"
                ? compare.has(f.id)
                : page === "Favorites"
                  ? f.favorite
                  : page === "Active"
                    ? f.active
                    : true) &&
        (!query || (words.length && words.every(word=>normalized(f.name+" "+(f.style||"")).includes(word))) ||
          [
            f.name,
            f.style,
            f.tags,
            f.designer,
            f.ext,
            f.license,
            f.postscript,
            f.host,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query)) &&
        (!l || l === f.license) &&
        (!w ||
          (w === "light"
            ? f.weight < 400
            : w === "bold"
              ? f.weight >= 600
              : f.weight >= 400 && f.weight < 600)) &&
        (!d || (d === "small" ? f.width < 5 : f.width > 5)) &&
        (!h || (h === "low" ? f.xheight < 50 : f.xheight >= 50)),
    )
    .sort((a, b) =>
      sort === 1
        ? remote
          ? Date.parse(b.date) - Date.parse(a.date)
          : b.time - a.time
        : a.name.localeCompare(b.name) * (sort === 2 ? -1 : 1),
    );
  const grouped =
    !remote &&
    (mode ||
      ["Library", "Favorites", "Active"].includes(page));
  const families = new Map(),
    keyOf = (f) => f.name.trim().normalize("NFC").toLowerCase();
  const allCount = list.length;
  if (grouped) {
    for (const f of list) {
      const k = keyOf(f);
      if (!families.has(k)) families.set(k, []);
      families.get(k).push(f);
    }
    if (family) {
      $("h1").textContent = family;
      list = (families.get(family.toLowerCase().normalize("NFC")) || [])
        .filter((f) => !onlyActive || f.active)
        .sort(
          (a, b) =>
            a.weight - b.weight ||
            a.style.localeCompare(b.style) ||
            (a.releaseState === "latest" ? -1 : 0) -
              (b.releaseState === "latest" ? -1 : 0) ||
            String(b.version || "").localeCompare(
              String(a.version || ""),
              "en",
              { numeric: true },
            ),
        );
    } else
      list = Array.from(
        families.values(),
        (rows) =>
          rows.find(
            (f) => f.active && f.weight === 400 && !/italic/i.test(f.style),
          ) ||
          rows.find(
            (f) => f.weight === 400 && !/italic/i.test(f.style),
          ) ||
          rows[0],
      );
  }
  $("#status").textContent =
    loading === page
      ? "Loading catalog…"
      : list.length +
        (online || isSource || (grouped && !family)
          ? list.length === 1
            ? " family"
            : " families"
          : list.length === 1
            ? " font"
            : " fonts") +
        (!remote && data.errors
          ? " · " + data.errors + " unreadable entries"
          : "");
  if (grouped && !family)
    $("#status").append(
      " · " + allCount + (allCount === 1 ? " font" : " fonts"),
    );
  if(!remote && !family) {
    const offers=data.fonts.filter(f=>f.fontUpgrade);
    if(offers.length) btn($("#status"),"Font updates",()=>{
      const c=popup("Available font updates");
      el(c,"p","Google Fonts · Your active versions stay in use until you switch.");
      const seen=new Set();
      for(const f of offers) {
        const key=f.postscript+"/"+f.fontUpgrade;
        if(seen.has(key)) continue;
        seen.add(key);
        const row=el(c,"div");row.className="fontUpdateRow";
        el(row,"span",f.name+" "+f.style);
        upgradeButton(row,[f]);
      }
    }).className="fontUpgrade";
  }
  if (family) {
    const back = btn($("#status"), "All families", () => {
      family = "";
      onlyActive = false;
      $("#q").value = previousQuery;
      render();
      $("main").scrollTop = previousScroll;
    });
    ico(back, "E72B");
    const faces = families.get(family.toLowerCase().normalize("NFC")) || [];
    familyActions($("#status"),family);
    btn($("#status"),"Check for updates",()=>checkFontUpdates(data.fonts.filter(f=>keyOf(f)===family.normalize("NFC").toLowerCase())));
    const plan = planFor(family);
    if (plan)
      btn(
        $("#status"),
        "Complete family · " + plan.missing.length + " missing",
        () => completeFamily(family),
      );
    else btn($("#status"), "Find online", () => find(family));
    for (const [label, on] of [
      ["All styles", false],
      ["Active", true],
    ]) {
      const b = btn(
        $("#status"),
        label +
          " (" +
          (on
            ? faces.filter((f) => f.active).length
            : new Set(faces.map((f) => f.style.toLowerCase())).size) +
          ")",
        () => {
          onlyActive = on;
          render();
        },
      );
      if (on) ico(b, "E8B7");
      b.classList.toggle("primary", onlyActive === on);
    }
  }
  if ((mode || family) && list.length) {
    const eligible = (family ? list : [...families.values()].flat()).filter(
      (f) => /\.(ttf|otf)$/.test(f.ext) && !f.conflict?.exact,
    );
    for (const on of [true, false]) {
      const key = (f) => (f.postscript || f.name + "-" + f.style).toLowerCase();
      const counts = new Map();
      for (const f of eligible)
        counts.set(key(f), (counts.get(key(f)) || 0) + 1);
      const rows = eligible.filter(
        (f) => !!f.active !== on && (!on || counts.get(key(f)) === 1),
      );
      if (!rows.length) continue;
      const b = btn(
        $("#status"),
        (on ? "Activate " : "Deactivate ") +
          (family ? "styles" : "group"),
        async () => {
          b.disabled = true;
          try {
            await update(
              "group",
              rows.map((f) => f.id),
              on,
            );
          } finally {
            b.disabled = false;
          }
        },
      );
    }
  }
  if (mode === "folder" && !family)
    btn($("#status"), "Check cloud", () => folderReport([page]));
  if (mode === "folder" && !family)
    btn($("#status"), "Stop watching", () => confirmUnwatch(page));
  $("#more").hidden = list.length <= limit;
  if (!list.length) {
    a.replaceChildren();
    if (loading === page) return;
    const filtered = !!(w || d || h || l || query);
    const box = el(a, "div");
    box.className = "empty";
    ico(box, filtered ? "E721" : catalog ? "E8F1" : "E8D2");
    el(
      box,
      "h2",
      filtered
        ? "No matching fonts"
        : catalog
          ? "Bring your own catalog"
          : page === "Compare"
            ? "Compare your fonts"
            : page === "Favorites"
              ? "No favorites yet"
              : page === "Active"
                ? "No active fonts"
                  : "Your library is empty",
    );
    el(
      box,
      "p",
      filtered
        ? "Try another search or clear the current filters."
        : catalog
          ? "Import a JSON index to browse fonts without downloading the entire collection."
          : page === "Compare"
            ? "Select the comparison icon on two or more fonts to preview them together."
            : page === "Favorites"
              ? "Use the heart on a font to save it here."
              : page === "Active"
                ? "Turn on a font in your library to make it available in Windows."
                : "Add font files, choose a folder or browse the Google Fonts catalog.",
    );
    btn(
      box,
      filtered
        ? "Clear search and filters"
        : catalog
          ? "Import catalog"
          : page === "Library"
            ? "Explore Google Fonts"
            : "Open library",
      () => {
        if (filtered) {
          $("#q").value = "";
          $("#reset").click();
        } else if (catalog) $("#addCatalog").click();
        else go(page === "Library" ? "Google Fonts" : "Library");
      },
    ).className = "primary";
    return;
  }
  for (const f of list.slice(0, limit)) {
    const members = grouped && !family ? families.get(keyOf(f)) : null;
    const activeCount = members?.filter((f) => f.active).length;
    const plan = members && planFor(f.name);
    const available=remote?[]:(members||[f]).filter(x=>x.fontUpgrade);
    const upgrades = members?.some((x) => x.updateAvailable);
    const versionsPresent = members?.some((x) => x.releaseState);
    const styles =
      members && new Set(members.map((x) => x.style.toLowerCase())).size;
    const key = remote ? page + ":" + (f.idx ?? f.name) : f.id,
      stamp = [
        remote && knownFamilies.has(normalized(f.name)),
        f.active,
        f.pending,
        f.favorite,
        f.tags,
        f.activationOnly,
        members?.length,
        styles,
        upgrades,available.map(x=>x.id+x.fontUpgrade).join(","),
        versionsPresent,
        f.releaseState,
        f.latestRevision,
        f.updateAvailable,
        f.version,
        plan?.missing.length,
        f.edition,
        activeCount,
        mode,
        family,
        f.conflict?.id,
        compare.has(f.id),
        f.host,
        f.name,
      ].join("|");
    const existing = old.get(key);
    if (existing && existing.dataset.stamp === stamp) {
      if (existing !== a.children[pos])
        a.insertBefore(existing, a.children[pos]);
      pos++;
      const x = existing.querySelector(".specimen");
      if (x) observer.observe(x);
      continue;
    }
    const box = el(a, "figure");
    box.dataset.id = key;
    box.dataset.stamp = stamp;
    if (box !== a.children[pos]) a.insertBefore(box, a.children[pos]);
    pos++;
    const row = el(box, "div");
    row.className = "row";
    const title = el(row, "div");
    title.className = "fonttitle";
    el(title, "b", f.name);
    el(title, "small", f.style);
    function badge(text) {
      const mark = el(title, "span", text);
      mark.className = "badge";
      return mark;
    }
    if (members) {
      const open = () => {
        previousQuery = $("#q").value;
        previousScroll = $("main").scrollTop;
        family = f.name.trim();
        onlyActive = false;
        $("#q").value = "";
        $("main").scrollTop = 0;
        limit = Math.max(30, limit);
        render();
      };
      const b = btn(
        row,
        styles +
          (styles === 1 ? " style" : " styles") +
          " · " +
          activeCount +
          " active",
        open,
      );
      ico(b, "E8B7");
      b.title = "Open " + f.name;
      familyActions(row,f.name);
      title.classList.add("familyLink");
      title.onclick = open;
      if (plan) {
        const complete = btn(row, plan.missing.length + " missing", () =>
          completeFamily(f.name),
        );
        complete.title = "Complete family";
        complete.className = "complete";
      }
    }
    if (!remote) versionBadges(title, f, !!members);
    if(available.length) upgradeButton(row,available);
    if (upgrades || available.length && !(f.updateAvailable && !members && (f.active || !f.releaseState)))
      el(title, "span", "Update available").className = "badge upgrade";
    else if (versionsPresent && !f.releaseState) badge("Multiple versions");
    if (f.edition) badge(f.edition);
    if (f.license) badge(f.license);
    if ((!f.active && f.conflict?.external) || f.conflict?.exact)
      badge(
        f.conflict.exact ? "Installed in Windows" : "Windows version differs",
      );
    else if (!f.active && f.conflict && !f.updateAvailable)
      badge("Another version active");
    if (f.pending) badge("Sign out to apply");
    if (remote) {
      if (catalog) {
        el(title, "small", f.host);
        btn(row, "Review", () => review(f));
        continue;
      }
      const sel = variants(row, f);
      const b = btn(row, "Add", async () => {
        b.disabled = true;
        b.textContent = "Adding…";
        try {
          toast(await addStyles(isSource ? 5 : 0, f, sel.value));
        } finally {
          b.disabled = false;
          b.textContent = "Add";
          ico(b, "E710");
        }
      });
      ico(b, "E710");
      if(knownFamilies.has(normalized(f.name))) versionButton(b,title,
        ()=>call("reviewDownload",{provider:isSource?5:0,id:isSource?f.id:f.name,style:sel.value}),
        token=>update("acceptDownload",token),f.name,sel);
      if (isSource) {
        badge(f.subset);
        continue;
      }
    } else {
      const fav = iconButton(
        row,
        f.favorite ? "Remove favorite" : "Add favorite",
        f.favorite ? "EB52" : "EB51",
        () => update("edit", f.id, { ...f, favorite: !f.favorite }),
      );
      fav.classList.toggle("favorite", !!f.favorite);
      const cmp = iconButton(row, "Compare", "E8AB", () => {
        if (compare.has(f.id)) compare.delete(f.id);
        else compare.add(f.id);
        render();
      });
      cmp.setAttribute("aria-pressed", compare.has(f.id));
      btn(row, "Details", () => details(f));
      if (!members) familyActions(row,f.name,f);
      if ([".ttf", ".otf"].includes(f.ext)) {
        const label = el(
          row,
          "label",
          f.conflict?.exact
            ? "Installed"
            : f.active
              ? "Active"
              : f.conflict?.newer
                ? "Update"
                : "Activate",
        );
        label.className = "switch";
        const chk = el(label, "input");
        chk.type = "checkbox";
        chk.setAttribute("role", "switch");
        chk.checked = !!f.active;
        chk.disabled = !!f.conflict?.exact;
        chk.setAttribute(
          "aria-label",
          (f.active ? "Deactivate " : "Activate ") +
            [f.name, f.style, f.revision].filter(Boolean).join(" "),
        );
        chk.onchange = async () => {
          chk.disabled = true;
          try {
            await update("activate", f.id);
          } finally {
            chk.checked = !!f.active;
            chk.disabled = false;
          }
        };
      } else badge("Preview only");
    }
    const x = el(box, "div", sample());
    x.className = "specimen";
    x.font = f;
    observer.observe(x);
  }
  while (a.children.length > pos) a.lastElementChild.remove();
}
function review(f) {
  const c = popup(f.name);
  el(c, "p", f.style + " · " + f.ext.slice(1).toUpperCase() + " · " + f.host);
  el(c, "h3", "License · " + f.license);
  el(
    c,
    "p",
    "The catalog supplied this license label. Confirm permission with the publisher before downloading. Your activation and backup settings apply to the font file.",
  );
  const b = btn(c, "Download font", async () => {
    b.disabled = true;
    await update("catalogFile", f.idx, f.host);
    $("dialog").close();
    toast(f.name + " added to your library");
  });
  b.className = "primary";
  if(data.fonts.some(x=>normalized(x.name)===normalized(f.name))) versionButton(b,c,
    ()=>call("reviewDownload",{provider:-1,id:f.idx,host:f.host}),
    token=>update("acceptDownload",token),f.name);
}
function sample() {
  return $("#sample").value || "The quick brown fox jumps over the lazy dog.";
}
$("#more").onclick = () => {
  limit += 30;
  render();
};
$("#q").oninput = () => {
  limit = 30;
  $("main").scrollTop = 0;
  render();
};
$("#sample").oninput = () =>
  document
    .querySelectorAll(".specimen")
    .forEach((x) => (x.textContent = sample()));
function range(input) {
  input.style.setProperty(
    "--progress",
    ((input.value - input.min) / (input.max - input.min)) * 100 + "%",
  );
}
$("#size").oninput = (e) => {
  range(e.target);
  document.body.style.setProperty("--size", e.target.value + "px");
  $("output").value = e.target.value + " px";
};
function colors() {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  $("#bg").value = dark ? "#303034" : "#ffffff";
  $("#color").value = dark ? "#fafafa" : "#222222";
  for (const k of ["bg", "color"]) document.body.style.removeProperty("--" + k);
  document.body.classList.remove("custom");
}
colors();
matchMedia("(prefers-color-scheme: dark)").onchange = colors;
for (const id of ["layout", "list"])
  $("#" + id).onclick = () => {
    $("article").classList.toggle("grid", id === "layout");
    for (const b of document.querySelectorAll(".segments button"))
      b.setAttribute("aria-pressed", b.id === id);
  };
$("#filter").onclick = () => {
  $("#tools").hidden = !$("#tools").hidden;
  $("#filter").setAttribute("aria-expanded", !$("#tools").hidden);
};
for (const k of ["weight", "width", "xh", "sort", "license"])
  $("#" + k).onchange = render;
for (const k of ["bg", "color", "line", "align"])
  $("#" + k).oninput = () => {
    if (k === "bg") document.body.classList.add("custom");
    if (k === "line") range($("#line"));
    document.body.style.setProperty(
      "--" + (k === "line" ? "lineheight" : k),
      $("#" + k).value,
    );
  };
range($("#line"));
$("#reset").onclick = () => {
  for (const k of ["weight", "width", "xh", "sort", "align", "license"])
    $("#" + k).selectedIndex = 0;
  colors();
  $("#line").value = 1.4;
  $("#line").oninput();
  $("#align").oninput();
  render();
};
function transfer(info) {
  for (const el of document.querySelectorAll(".transfer")) {
    el.hidden = !info;
    if (!info) continue;
    el.querySelector("span").textContent = info.text;
    const bar = el.querySelector("progress");
    bar.setAttribute("aria-label", info.text);
    if (info.total) {
      bar.max = info.total;
      bar.value = info.done;
    } else bar.removeAttribute("value");
  }
}
tip.progress?.(transfer);
setTimeout(() => $("#intro")?.remove(), 700);
tip.listen(() => update());
update();
