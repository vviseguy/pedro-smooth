/**
 * Runs in the page before the site's own scripts. When the Flash emulator
 * asks for the game file, hand it the same file with our edits applied.
 *
 * Fail-open: if the file is not byte-for-byte the one we know, or anything
 * goes wrong, the page gets exactly what the server sent.
 */
(() => {
  const patch = globalThis.__pedroSmoothPatch;
  delete globalThis.__pedroSmoothPatch;
  const realFetch = globalThis.fetch;

  const sha256 = async (bytes) =>
    [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
      .map((b) => b.toString(16).padStart(2, "0")).join("");

  // "Too Much Pedro": Shift+T turns the joke version on or off, then reloads.
  const FLAG = "pedroSmoothTooMuch";
  const tooMuch = () => { try { return localStorage.getItem(FLAG) === "on"; } catch { return false; } };
  globalThis.addEventListener?.("keydown", (event) => {
    if (event.code !== "KeyT" || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    if (event.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    try { tooMuch() ? localStorage.removeItem(FLAG) : localStorage.setItem(FLAG, "on"); } catch { return; }
    location.reload();
  }, true);

  async function patched(file, version) {
    if ((await sha256(file)) !== patch.sha256) throw new Error("the game file has changed");
    const unzip = new Blob([file.subarray(8)]).stream().pipeThrough(new DecompressionStream("deflate"));
    const body = new Uint8Array(await new Response(unzip).arrayBuffer());

    const parts = [];
    let at = 0;
    for (const [offset, removed, hex] of version.edits) {
      parts.push(body.subarray(at, offset), Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)));
      at = offset + removed;
    }
    parts.push(body.subarray(at));
    const newBody = new Uint8Array(await new Blob(parts).arrayBuffer());
    if ((await sha256(newBody)) !== version.patchedSha256) throw new Error("the edited game did not check out");

    // Same header, marked uncompressed ("FWS"), with the new length.
    const out = new Uint8Array(8 + newBody.length);
    out.set(file.subarray(0, 8));
    out[0] = 0x46;
    new DataView(out.buffer).setUint32(4, out.length, true);
    out.set(newBody, 8);
    return out;
  }

  globalThis.fetch = async function (input, init) {
    const response = await realFetch.call(this, input, init);
    const url = String(input?.url ?? input);
    if (url.split("?")[0] !== patch.url || !response.ok) return response;
    const original = response.clone();
    try {
      const silly = Boolean(patch.tooMuch) && tooMuch();
      const file = await patched(new Uint8Array(await response.arrayBuffer()), silly ? patch.tooMuch : patch);
      const headers = new Headers(original.headers);
      headers.delete("content-encoding");
      headers.set("content-length", String(file.length));
      const result = new Response(file, { status: 200, headers });
      // The game checks where it was loaded from, and a built Response has no address.
      Object.defineProperty(result, "url", { value: response.url || url });
      console.info(`[Pedro Smooth] on${silly ? ", Too Much Pedro" : ""}`);
      return result;
    } catch (error) {
      console.warn("[Pedro Smooth] off, playing the original:", error.message);
      return original;
    }
  };
})();
