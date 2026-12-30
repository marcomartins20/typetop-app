// The system browser returns only a one-use code. The verifier stays in memory.
const http = require("node:http");
const host = "127.0.0.1";
const port = 53682;
const redirectTo = "http://" + host + ":" + port + "/auth/callback";

async function googleLogin(client, base, openBrowser, signal) {
  const { data, error } = await client.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data?.url) throw Error("Sign-in unavailable.");
  const url = new URL(data.url);
  const params = url.searchParams;
  if (
    url.origin !== base ||
    url.pathname !== "/auth/v1/authorize" ||
    url.username ||
    url.password ||
    params.get("provider") !== "google" ||
    params.get("redirect_to") !== redirectTo ||
    params.get("code_challenge_method")?.toLowerCase() !== "s256" ||
    !params.get("code_challenge")
  )
    throw Error("Invalid sign-in URL.");
  if (signal.aborted) return { cancelled: true };
  const result = await new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      server.close();
      server.closeIdleConnections();
      resolve(value);
    };
    const cancel = () => finish({ cancelled: true });
    const server = http.createServer(
      { maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 5000 },
      (req, res) => {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'none'; frame-ancestors 'none'",
        );
        res.setHeader("Connection", "close");
        if (
          done ||
          req.method !== "GET" ||
          req.headers.host !== host + ":" + port ||
          !req.url.startsWith("/auth/callback?")
        ) {
          res.writeHead(404).end("Not found");
          return;
        }
        const fields = new URLSearchParams(
          req.url.slice(req.url.indexOf("?") + 1),
        );
        if (fields.has("error")) {
          res.end("Sign-in was not completed. Return to tiptop.");
          return finish({ error: "Google sign-in was not completed." });
        }
        const code = fields.get("code");
        if (
          fields.getAll("code").length !== 1 ||
          !/^[A-Za-z0-9._~-]{12,512}$/.test(code || "")
        ) {
          res.writeHead(400).end("Invalid callback.");
          return;
        }
        res.end(
          "Return to tiptop to check your sign-in. You can close this tab.",
        );
        finish({ code });
      },
    );
    const timer = setTimeout(
      () => finish({ error: "Google sign-in timed out. Try again." }),
      180000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    server.on("error", () =>
      finish({
        error:
          "The local sign-in port is unavailable. Close other tiptop sign-in windows and try again.",
      }),
    );
    server.listen({ host, port, exclusive: true }, async () => {
      if (done) return server.close();
      try {
        await openBrowser(url.href);
      } catch {
        finish({ error: "Could not open your browser. Try again." });
      }
    });
  });
  if (!result.code) return result;
  if (signal.aborted) return { cancelled: true };
  const exchange = await client.exchangeCodeForSession(result.code);
  if (exchange.error || !exchange.data?.session)
    return { error: "Could not complete Google sign-in. Please try again." };
  return { ok: true };
}
module.exports = { googleLogin, redirectTo };
