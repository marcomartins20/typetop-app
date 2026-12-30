// Main process only. The renderer never receives a token or a Supabase client.
const fs = require("node:fs");
const path = require("node:path");

function validConfig(config) {
  return (
    !!config &&
    Object.keys(config).length === 2 &&
    typeof config.project === "string" &&
    /^[a-z0-9]{20}$/.test(config.project) &&
    typeof config.key === "string" &&
    /^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(config.key)
  );
}

function accounts(config, dir, vault, transport = fetch, openBrowser) {
  const enabled = validConfig(config);
  const base = enabled && "https://" + config.project + ".supabase.co";
  const file = path.join(
    dir,
    "account-" + (enabled ? config.project : "disabled") + ".bin",
  );
  let client,
    login,
    last,
    queue = Promise.resolve();
  const storageKey = "tiptop-" + config.project;
  const verifiers = new Map();
  const storage = {
    getItem(key) {
      if (key !== storageKey) return verifiers.get(key) ?? null;
      if (!fs.existsSync(file)) return null;
      if (!vault.isEncryptionAvailable())
        throw Error("Session storage is unavailable.");
      return vault.decryptString(fs.readFileSync(file));
    },
    setItem(key, value) {
      if (key !== storageKey) {
        if (
          !key.startsWith(storageKey + "-") ||
          !key.endsWith("-code-verifier")
        )
          throw Error("Unexpected session key.");
        verifiers.set(key, value);
        return;
      }
      const session = JSON.parse(value);
      delete session.provider_token;
      delete session.provider_refresh_token;
      value = JSON.stringify(session);
      if (!vault.isEncryptionAvailable())
        throw Error("Session storage is unavailable.");
      fs.writeFileSync(file + ".tmp", vault.encryptString(value), {
        mode: 0o600,
      });
      fs.renameSync(file + ".tmp", file);
    },
    removeItem(key = storageKey) {
      if (key !== storageKey) {
        verifiers.delete(key);
        return;
      }
      for (const name of [file, file + ".tmp"])
        fs.rmSync(name, { force: true });
    },
  };
  function request(url, options) {
    if (new URL(url).origin !== base) throw Error("Unexpected account server.");
    return transport(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  }
  function auth() {
    if (!client) {
      const { AuthClient } = require("@supabase/auth-js");
      client = new AuthClient({
        url: base + "/auth/v1",
        headers: { apikey: config.key },
        fetch: request,
        autoRefreshToken: false,
        flowType: "pkce",
        detectSessionInUrl: false,
        persistSession: true,
        storage,
        storageKey,
      });
    }
    return client;
  }
  const guest = () => ({ enabled, signedIn: false });
  const displayName = value => typeof value==="string" && !/[\p{C}<>]/u.test(value) && value.length<=48
    ? value.trim().normalize("NFC") : "";
  const summary = () =>
    last || { ...guest(), saved: enabled && fs.existsSync(file) };
  // Don't drop the role mid-request while parallel lookups share a check.
  // A missing session or failed verification still clears it immediately.
  async function check() {
    try {
      const row = await readAccount();
      last = row.signedIn ? row : undefined;
      return row;
    } catch (error) {
      last = undefined;
      throw error;
    }
  }
  async function readAccount() {
    if (!enabled || !fs.existsSync(file)) return guest();
    const { data, error } = await auth().getSession();
    if (error) throw Error();
    if (!data.session) return guest();
    const response = await request(base + "/rest/v1/rpc/tiptop_my_account", {
      method: "POST",
      headers: {
        apikey: config.key,
        Authorization: "Bearer " + data.session.access_token,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    if (!response.ok) throw Error();
    const row = await response.json();
    if (
      !row ||
      typeof row.email !== "string" ||
      !["member", "owner"].includes(row.role) ||
      !["free", "premium", "lifetime"].includes(row.plan) ||
      !["active", "suspended"].includes(row.status)
    )
      throw Error();
    return {
      enabled,
      signedIn: true,
      email: row.email,
      displayName: displayName(data.session.user?.user_metadata?.tiptop_display_name),
      role: row.role,
      plan: row.plan,
      status: row.status,
      expires: typeof row.expires === "string" ? row.expires : null,
    };
  }
  function serial(fn) {
    const run = queue.then(fn);
    queue = run.catch(() => {});
    return run;
  }
  function action(op,value) {
    if (op === "cancel") {
      login?.abort();
      return Promise.resolve({ cancelled: true });
    }
    return serial(async () => {
      if (!enabled) return guest();
      if(op==="name" || op==="delete") {
        if(!last?.signedIn || !fs.existsSync(file)) return {error:"Sign in again."};
        const prior=last.email;
        try {
          if((await check()).email!==prior) return {error:"Account changed. Try again."};
          if(op==="name") {
            const name=displayName(value);
            if(value!==""&&!name) return {error:"Enter a name of up to 48 characters."};
            const result=await auth().updateUser({data:{tiptop_display_name:name||null}});
            if(result.error||displayName(result.data.user?.user_metadata?.tiptop_display_name)!==name)
              throw Error();
            return await check();
          }
          if(value!=="DELETE MY ACCOUNT") return {error:"Type DELETE MY ACCOUNT to confirm."};
          const {data}=await auth().getSession();
          const response=await request(base+"/functions/v1/account-delete",{
            method:"POST",headers:{apikey:config.key,Authorization:"Bearer "+data.session.access_token,
              "x-tiptop-confirm":value},
          });
          const result=await response.json();
          if(result.result==="reauth") return {error:"Sign out and sign in with Google again. Confirm deletion within 10 minutes."};
          if(!response.ok||result.result!=="deleted") throw Error();
          last=client=undefined;
          storage.removeItem();
          return {...guest(),deleted:true};
        } catch {return {error:"Could not confirm the change. Check your account and connection."};}
      }
      try {
        if (op === "check") return await check();
        if (op === "logout") {
          last = undefined;
          let offline = false;
          try {
            if (fs.existsSync(file))
              offline = !!(await auth().signOut({ scope: "local" })).error;
          } catch {
            offline = true;
          }
          storage.removeItem();
          client = undefined;
          return { ...guest(), offline };
        }
        if (fs.existsSync(file))
          return { error: "Sign out before switching accounts." };
        if (!vault.isEncryptionAvailable())
          return { error: "Windows session protection is unavailable." };
        if (op !== "google")
          return { error: "Continue with Google to sign in." };
        const abort = (login = new AbortController());
        try {
          const resp = await request(base + "/auth/v1/settings", {
            headers: { apikey: config.key },
          });
          if (!resp.ok) throw Error();
          if ((await resp.json()).external?.google !== true)
            return {
              error:
                "Google sign-in is not enabled yet. You can continue as a guest.",
            };
          const result = await require("./google-login.cjs").googleLogin(
            auth(),
            base,
            openBrowser,
            abort.signal,
          );
          if (abort.signal.aborted) {
            if (result.ok) {
              await auth()
                .signOut({ scope: "local" })
                .catch(() => {});
              storage.removeItem();
              client = undefined;
            }
            return { cancelled: true };
          }
          if (!result.ok) return result;
          return await check();
        } finally {
          login = undefined;
          verifiers.clear();
        }
      } catch {
        last = undefined;
        return {
          ...summary(),
          error:
            "Could not verify your account. Check your connection and try again.",
        };
      }
    });
  }
  return { action, summary };
}
module.exports = { accounts, validConfig };
