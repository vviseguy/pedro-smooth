/** Local test bench. Fetches the game into memory; never writes it to disk. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { readMethods } from "../abc.mjs";
import { GAME_URL, applyEdits, buildEdits } from "../make-patch.mjs";

const game = fetch(GAME_URL).then((r) => r.arrayBuffer()).then(Buffer.from);
/** Profiling aid: ?edits=1 applies the patch, ?stub=A.b,C.d empties methods,
 * ?lightning=1 makes the blimp throw Lightning, an attack the script never uses. */
async function variant(params) {
  const file = await game;
  if (!params.get("edits") && !params.get("stub") && !params.get("lightning")) return file;
  let body = inflateSync(file.subarray(8));
  if (params.get("edits")) body = applyEdits(body, buildEdits(body));
  const methods = readMethods(body);
  for (const name of (params.get("stub") ?? "").split(",").filter(Boolean)) body[methods.get(name).start + 2] = 0x47;
  if (params.get("lightning")) {
    const m = methods.get("Blimp.BasicUpdate"), code = body.subarray(m.start, m.start + m.length);
    const lex = (name) => { const n = m.names.indexOf(name); return Buffer.from([0x60, (n & 127) | 128, n >> 7]); };
    lex("Lightning").copy(code, code.indexOf(lex("FireBit")));
  }
  const head = Buffer.from([0x46, 0x57, 0x53, file[3], 0, 0, 0, 0]);
  head.writeUInt32LE(8 + body.length, 4);
  return Buffer.concat([head, body]);
}
const files = {
  "/": ["tools/bench/index.html", "text/html"],
  "/bench.js": ["tools/bench/bench.js", "text/javascript"],
  "/patch-data.js": ["src/patch-data.js", "text/javascript"],
  "/patch.js": ["src/patch.js", "text/javascript"],
  "/reuse.js": ["src/reuse.js", "text/javascript"],
};
createServer(async (req, res) => {
  const { pathname: path, searchParams } = new URL(req.url, "http://x");
  if (path === "/game.swf") return res.end(await variant(searchParams));
  if (!files[path]) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": files[path][1], "cache-control": "no-store" });
  res.end(await readFile(new URL(`../../${files[path][0]}`, import.meta.url)));
}).listen(4188, "127.0.0.1", () => console.log("bench on http://localhost:4188"));
