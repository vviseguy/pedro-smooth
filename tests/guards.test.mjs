/**
 * The extension's promises, enforced: it runs on one page, asks for nothing,
 * carries none of the game, and steps aside if the game file ever changes.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { describe, it } from "node:test";
import vm from "node:vm";
import { deflateSync } from "node:zlib";
import { ICON_SIZES, makeManifest, makeUserscript, path } from "../scripts/build.mjs";
import { renderIconPng } from "../scripts/gen-icons.mjs";

const manifest = await makeManifest();
const hook = await readFile(path("src/patch.js"), "utf8");
const dataSource = await readFile(path("src/patch-data.js"), "utf8");
const data = vm.runInNewContext(`${dataSource};globalThis.__pedroSmoothPatch`);
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

describe("manifest", () => {
  it("asks for no permissions and has no other parts", () => {
    assert.deepEqual(Object.keys(manifest).sort(),
      ["content_scripts", "description", "icons", "manifest_version", "minimum_chrome_version", "name", "version"]);
  });
  it("runs only on the game's page, before the page's own scripts", () => {
    assert.equal(manifest.content_scripts.length, 1);
    const [entry] = manifest.content_scripts;
    assert.deepEqual(entry.matches, ["https://scoutlife.org/games/*/pedro-kicks-back/*"]);
    assert.equal(entry.run_at, "document_start");
    assert.equal(entry.world, "MAIN");
  });
  it("has a valid icon at each size", () => {
    for (const size of ICON_SIZES) {
      assert.ok(manifest.icons[size]);
      assert.equal(renderIconPng(size).readUInt32BE(16), size);
    }
  });
});

describe("userscript", () => {
  it("has the same reach as the extension and parses", async () => {
    const script = await makeUserscript();
    assert.deepEqual([...script.matchAll(/^\/\/ @match +(.+)$/gm)].map((m) => m[1]), [...manifest.content_scripts[0].matches]);
    assert.match(script, /^\/\/ @run-at +document-start$/m);
    assert.match(script, /^\/\/ @grant +none$/m);
    assert.ok(script.includes(hook) && script.includes(dataSource));
    new vm.Script(script);
  });
});

describe("no game content", () => {
  it("the edits stay small", () => {
    for (const { edits } of [data, data.tooMuch]) {
      const bytes = edits.reduce((n, [, , hex]) => n + hex.length / 2, 0);
      assert.ok(bytes < 6000, `${bytes} bytes`);
    }
  });
  it("no game files in the project", async () => {
    for (const name of await readdir(path("."), { recursive: true })) {
      if (/^(\.git|dist)([\\/]|$)/.test(name)) continue;
      assert.doesNotMatch(name, /\.(swf|mp3|wav)$/i);
      const info = await stat(path(name.replaceAll("\\", "/")));
      assert.ok(info.isDirectory() || info.size < 100_000, `${name} is too big`);
    }
  });
});

/** Run the hook in a fake page whose network returns `file`. */
function page(file, patch, stored = {}) {
  const said = [], page = { reloads: 0 }, keys = [];
  const context = vm.createContext({
    __pedroSmoothPatch: patch, crypto, Blob, Response, Headers, DecompressionStream, Uint8Array, DataView,
    console: { info: (...a) => said.push(a.join(" ")), warn: (...a) => said.push(a.join(" ")) },
    localStorage: { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; }, removeItem: (k) => { delete stored[k]; } },
    location: { reload: () => { page.reloads++; } },
    addEventListener: (type, run) => { if (type === "keydown") keys.push(run); },
    fetch: async () => new Response(file, { status: 200 }),
  });
  vm.runInContext(hook, context);
  const press = (event) => keys.forEach((run) => run({ code: "KeyT", shiftKey: true, ...event }));
  return { fetch: context.fetch, said, press, page, stored };
}
const bytesOf = async (r) => Buffer.from(await r.arrayBuffer());

describe("page hook", () => {
  const body = Buffer.from("a tiny stand-in for the game body");
  const head = Buffer.from([0x43, 0x57, 0x53, 10, 0, 0, 0, 0]);
  const file = Buffer.concat([head, deflateSync(body)]);
  const wanted = Buffer.from("a TINY stand-in for the game body");
  const patch = { url: data.url, sha256: sha256(file), patchedSha256: sha256(wanted), edits: [[2, 4, Buffer.from("TINY").toString("hex")]] };

  it("edits the known file and keeps its address", async () => {
    const { fetch } = page(file, { ...patch });
    const response = await fetch(data.url);
    const out = await bytesOf(response);
    assert.equal(response.url, data.url);
    assert.equal(out.subarray(0, 3).toString(), "FWS");
    assert.equal(out.readUInt32LE(4), out.length);
    assert.deepEqual(out.subarray(8), wanted);
  });
  it("returns a changed game file untouched", async () => {
    const other = Buffer.concat([file, Buffer.from([0])]);
    const { fetch, said } = page(other, { ...patch });
    assert.deepEqual(await bytesOf(await fetch(data.url)), other);
    assert.match(said.join(), /playing the original/);
  });
  it("returns the original when the result does not check out", async () => {
    const { fetch } = page(file, { ...patch, patchedSha256: "0" });
    assert.deepEqual(await bytesOf(await fetch(data.url)), file);
  });
  it("plays Too Much Pedro only when it was switched on", async () => {
    const joke = Buffer.from("a HUGE stand-in for the game body");
    const both = { ...patch, tooMuch: { patchedSha256: sha256(joke), edits: [[2, 4, Buffer.from("HUGE").toString("hex")]] } };
    const { fetch, press, page: state, stored } = page(file, both);
    assert.deepEqual((await bytesOf(await fetch(data.url))).subarray(8), wanted);
    press({ shiftKey: false });
    press({ target: { closest: () => ({}) } }); // typing in the site's search box
    assert.equal(state.reloads, 0);
    press({});
    assert.equal(state.reloads, 1);
    const next = page(file, both, stored);
    assert.deepEqual((await bytesOf(await next.fetch(data.url))).subarray(8), joke);
    next.press({});
    assert.deepEqual(stored, {});
  });
  it("leaves every other request alone", async () => {
    const { fetch, said } = page(file, { ...patch });
    assert.deepEqual(await bytesOf(await fetch("https://scoutlife.org/x")), file);
    assert.deepEqual(said, []);
  });
});

describe("scratch image recycler", () => {
  /** A fake graphics context that records what the browser was asked to do. */
  async function context() {
    const calls = [];
    class WebGL2RenderingContext {}
    const log = (name) => function (...args) { calls.push([name, ...args]); };
    for (const name of ["texStorage2D", "bindTexture", "framebufferTexture2D", "deleteTexture", "renderbufferStorageMultisample",
      "bindRenderbuffer", "framebufferRenderbuffer", "deleteRenderbuffer"]) WebGL2RenderingContext.prototype[name] = log(name);
    WebGL2RenderingContext.prototype.TEXTURE_2D = 1;
    vm.runInNewContext(await readFile(path("src/reuse.js"), "utf8"), { WebGL2RenderingContext });
    return { gl: new WebGL2RenderingContext(), calls };
  }
  const make = (gl, handle, size = 320) => { gl.bindTexture(1, handle); gl.texStorage2D(1, 1, 5, size, 240); };

  it("hands a discarded image back for the same shape only", async () => {
    const { gl, calls } = await context();
    const [a, b, c] = [{ n: "a" }, { n: "b" }, { n: "c" }];
    make(gl, a); gl.deleteTexture(a); make(gl, b, 64); make(gl, c);
    assert.equal(calls.filter(([n]) => n === "texStorage2D").length, 2);
    gl.framebufferTexture2D(0, 0, 1, c, 0);
    assert.equal(calls.at(-1)[4], a);
    gl.framebufferTexture2D(0, 0, 1, b, 0);
    assert.equal(calls.at(-1)[4], b);
  });
  it("never shares an image between two live handles", async () => {
    const { gl, calls } = await context();
    const all = [];
    const used = (h) => { gl.framebufferTexture2D(0, 0, 1, h, 0); return calls.at(-1)[4]; };
    for (let i = 0; i < 500; i++) {
      const h = { i }; make(gl, h); all.push(h);
      if (i % 3) gl.deleteTexture(all.splice((i * 7) % all.length, 1)[0]);
      assert.equal(new Set(all.map(used)).size, all.length);
    }
  });
});
