const assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { accounts, validConfig } = require("./accounts.cjs");
const config = {
  project: "a".repeat(20),
  key: "sb_publishable_" + "b".repeat(32),
};
const vault = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s, "utf8").reverse(),
  decryptString: (b) => Buffer.from(b).reverse().toString(),
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tiptop-test-"));
const email = "test@example.org";
let status = { email, plan: "free", role: "member", status: "active" },
  revoked = false;
const requests = [];
let googleEnabled = false,
  challenge,
  opened = 0,
  browserCheck;
const openBrowser = (target) => (browserCheck = checkBrowser(target));
async function checkBrowser(target) {
  const url = new URL(target);
  assert.equal(url.origin, "https://" + config.project + ".supabase.co");
  assert.equal(url.pathname, "/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "google");
  const back = url.searchParams.get("redirect_to");
  assert.equal(back, require("./google-login.cjs").redirectTo);
  challenge = url.searchParams.get("code_challenge");
  assert.equal((await fetch(back + "?code=bad")).status, 400);
  const result = await fetch(back + "?code=google-callback-code");
  assert.equal(result.status, 200);
  assert(!(await result.text()).includes("google-callback-code"));
  opened++;
}
const transport = async (url, opts) => {
  const u = new URL(url);
  assert.equal(u.origin, "https://" + config.project + ".supabase.co");
  assert.equal(opts.redirect, "error");
  const headers = new Headers(opts.headers);
  assert.equal(headers.get("apikey"), config.key);
  const body = JSON.parse(opts.body || "{}");
  requests.push([u.pathname, body]);
  const respond = (data, code = 200) => Response.json(data, { status: code });
  switch (u.pathname) {
    case "/auth/v1/user":
      assert.equal(opts.method,"PUT");
      assert.deepEqual(Object.keys(body.data),["tiptop_display_name"]);
      assert.equal(headers.get("authorization"),"Bearer access_token_fixture");
      return respond({id:"fake",email,user_metadata:{...body.data,role:"owner"}});
    case "/functions/v1/account-delete":
      assert.equal(headers.get("x-tiptop-confirm"),"DELETE MY ACCOUNT");
      assert.equal(headers.get("authorization"),"Bearer access_token_fixture");
      return respond({result:"deleted"});
    case "/auth/v1/settings":
      return respond({ external: { google: googleEnabled } });
    case "/auth/v1/token":
      assert.equal(u.searchParams.get("grant_type"), "pkce");
      assert.equal(body.auth_code, "google-callback-code");
      assert.equal(
        require("node:crypto")
          .createHash("sha256")
          .update(body.code_verifier)
          .digest("base64url"),
        challenge,
      );
      return respond({
        provider_token: "testgoogleaccess",
        provider_refresh_token: "testgooglerefresh",
        access_token: "access_token_fixture",
        refresh_token: "refresh_token_fixture",
        token_type: "bearer",
        expires_in: 3600,
        user: { id: "fake", email, user_metadata: { role: "owner" } },
      });
    case "/rest/v1/rpc/tiptop_my_account":
      assert.equal(headers.get("authorization"), "Bearer access_token_fixture");
      assert.deepEqual(body, {});
      return respond(status);
    case "/auth/v1/logout":
      assert.equal(u.searchParams.get("scope"), "local");
      revoked = true;
      return new Response(null, { status: 204 });
    default:
      throw Error(u.pathname);
  }
};
(async () => {
  assert(!validConfig({ ...config, key: "sb_secret_" + "a".repeat(30) }));
  assert(!validConfig({ ...config, extra: "private" }));
  assert(!validConfig({ ...config, project: "example.org" }));
  const disabled = accounts({}, dir, vault, transport);
  assert.equal((await disabled.action("register", email)).enabled, false);
  const a = accounts(config, dir, vault, transport, openBrowser);
  assert((await a.action("register", "bad")).error);
  assert.equal(requests.length, 0);
  assert.match((await a.action("google")).error, /not enabled/);
  googleEnabled = true;
  const cancel = accounts(config, dir, vault, transport, async () =>
    cancel.action("cancel"),
  );
  assert((await cancel.action("google")).cancelled);
  const result = await a.action("google");
  await browserCheck;
  assert.equal(opened, 1);
  assert.equal(result.role, "member", JSON.stringify(result));
  assert.equal(result.signedIn, true);
  assert((await a.action("name","<bad>")).error);
  assert.equal((await a.action("name","Ágata")).displayName,"Ágata");
  assert(!JSON.stringify(result).includes("token"));
  const file = path.join(dir, fs.readdirSync(dir)[0]);
  assert(!fs.readFileSync(file).includes("refresh_token_fixture"));
  assert(!vault.decryptString(fs.readFileSync(file)).includes("testgoogle"));
  const b = accounts(config, dir, vault, transport);
  assert(b.summary().saved);
  assert.equal((await b.action("check")).role, "member");
  assert.equal(b.summary().displayName,"Ágata");
  assert.equal((await b.action("name","")).displayName,"");
  for (const role of ["member","owner"]) { status.role=role; for(const plan of ["free","premium","lifetime"]) {status.plan=plan;const u=await b.action("check");assert.equal(u.role,role);assert.equal(u.plan,plan); assert.deepEqual(Object.keys(b).sort(),["action","summary"]);}}
  status.status="suspended"; assert.equal((await b.action("check")).status,"suspended"); status.status="active";
  assert(!(await b.action("logout")).signedIn);
  assert(revoked);
  assert(!fs.existsSync(file));
  await a.action("google");
  assert((await a.action("delete","no")).error);
  assert((await a.action("delete","DELETE MY ACCOUNT")).deleted);
  assert(!fs.existsSync(file));
  console.log(
    "Auth SDK OK: Google PKCE, disabled provider, cancellation, invalid callback, saved session, hidden tokens, role and plan separation, suspension and sign-out.",
  );
})()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
