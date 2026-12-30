const auth = location.hash.slice(1) || sessionStorage.tipkey;
sessionStorage.tipkey = auth;
history.replaceState(null, "", "/");
window.tip = {
  async call(...args) {
    const response = await fetch("/api", {
      method: "POST",
      headers: { "X-Tiptop": auth },
      body: JSON.stringify(args),
    });
    if (!response.ok) throw Error("Session expired. Reopen tiptop.");
    if (response.headers.get("content-type") === "application/octet-stream")
      return response.arrayBuffer();
    const { value, error } = await response.json();
    if (error) throw Error(error);
    return value;
  },
  listen(fn) {
    let last;
    setInterval(async () => {
      try {
        const n = await tip.call("ping");
        if (last !== undefined && last !== n) fn();
        last = n;
      } catch {
        document.getElementById("status").textContent =
          "Connection lost. Reopen tiptop.";
      }
    }, 2000);
  },
};
