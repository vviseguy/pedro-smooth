/**
 * Regenerates src/patch-data.js from the game file, fetched into memory.
 * The game is never written to disk; the output is only our own edits.
 *
 * Edit 1, collisions: Flixel builds a search tree for every collision check. Adding the
 * level map first makes it carve out hundreds of boxes that hold nothing to
 * test. We add the other side first, and then do not create a box for the map
 * when it would hold nothing from the other side. A new box inherits what its
 * parent holds (an object that covers the whole parent), so a missing box may
 * be skipped only when the parent's own list is empty too. Empty boxes produce
 * no checks, so every check still happens, in the same order.
 *
 * Edit 2, text: fading a text marks it "dirty", and Flixel redraws dirty
 * sprites before drawing them. Sprites clear the mark once redrawn; texts
 * forget to, so a text that ever faded is redrawn, unchanged, every frame.
 * We clear the mark.
 *
 * Edit 3, sparks: each glowing ("add") sprite drew itself onto the screen
 * buffer in its own slow pass. We collect neighbours in one container and draw
 * them together. The batch is flushed before anything else touches the buffer,
 * so the order on screen is kept. FlxG.log hosts the flush: adding a new method
 * would be a far bigger edit, and its own job (the debugger) still works.
 */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { decode, encode, link, readMethods, u30 } from "./abc.mjs";

export const GAME_URL = "https://media.boyslife.org/flashgames/pedrokick/pedrofu.swf";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const GETLEX = 0x60, FINDPROP = 0x5e, SETPROP = 0x61, GETPROP = 0x66, CALLVOID = 0x4f, INITPROP = 0x68, RETURNVOID = 0x47;
const THIS = 0xd0, NULL = 0x20, IFEQ = 0x13, IFNE = 0x14, IFFALSE = 0x12, JUMP = 0x10;
const TREES = ["_northWestTree", "_southWestTree", "_northEastTree", "_southEastTree"];

const raw = (...bytes) => ({ bytes });
const op = (code, ...args) => raw(code, ...args.flatMap(u30));
const branch = (code, goto) => ({ op: code, goto, bytes: [] });

/** Look up the multiname index a method already uses for `name` with `code`. */
function nameIn(list, names, code, name) {
  const hit = list.find((i) => i.op === code && names[i.args[0]] === name);
  if (!hit) throw new Error(`no ${name}`);
  return hit.args[0];
}

/**
 * "Too Much Pedro": an optional joke mode, off by default. The blimp crash gets
 * giant sparks, huge booms, a shaking screen, and slow motion as Pedro jumps.
 * Looks only: damage, health and hit areas are untouched.
 * Returns the changed methods.
 */
function tooMuch(get, addName) {
  const shoot = get("FireBit.shoot"), burn = get("FireBit.update"), blimp = get("Blimp.BasicUpdate");
  const byte = (m, at, from, to) => {
    const i = m.list.find((x) => x.at === at);
    if (i?.op !== 0x24 || i.bytes[1] !== from) throw new Error(`unexpected number at ${at}`);
    i.bytes = [0x24, to];
  };
  // Sparks three times the size that shrink three times as fast, so no more of
  // them are alive at once than before (more would bring the lag back).
  byte(shoot, 145, 1, 3); byte(shoot, 147, 3, 9); byte(burn, 70, 4, 12);
  byte(shoot, 190, 80, 120); byte(shoot, 204, 80, 120);

  const speedName = nameIn(get("PlayState.create").list, blimp.names, SETPROP, "timeScale"), L = blimp.list, at = (n) => L.find((i) => i.at === n);
  const lex = (name) => op(GETLEX, nameIn(L, blimp.names, GETLEX, name));
  const FlxG = () => lex("FlxG"), num = (n) => raw(0x24, n), over = raw(0xa3);
  const speed = (...value) => [FlxG(), ...value, op(SETPROP, speedName)];
  const slow = () => [FlxG(), op(GETPROP, speedName), num(1)];
  const before = (n, ...items) => L.splice(L.indexOf(at(n)), 0, ...items);
  const IFGE = 0x18, IFLE = 0x16;

  byte(blimp, 189, 0, 1); // every boom is the big kind
  // After each boom: shake(1/60, 1/4).
  before(195, FlxG(), num(1), num(60), over, num(1), num(4), over, op(CALLVOID, addName(blimp, "shake"), 2));
  // Slow motion ends once the blimp has drifted on a little. No new sparks
  // while it lasts: one per step would pile up.
  const spark = at(63), boom = at(120);
  const x = () => lex("x");
  before(63, ...slow(), branch(IFGE, spark), x(), raw(0x25, ...u30(242)), branch(IFLE, boom), ...speed(num(1)));
  // Pedro jumps: slow to a fifth, with a white flash.
  before(222, ...speed(num(1), num(5), over), FlxG(), raw(0x24, 0xff), op(CALLVOID, addName(blimp, "flash"), 1));
  // Starting a level sets normal speed (PlayState.create), so leaving mid-joke is safe.
  return [shoot, burn, blimp];
}

export function buildEdits(body, { silly = false } = {}) {
  const methods = readMethods(body);
  const get = (name) => {
    const m = methods.get(name);
    if (!m) throw new Error(`no method ${name}`);
    return { ...m, list: link(decode(body.subarray(m.start, m.start + m.length))) };
  };
  const load = get("FlxQuadTree.load"), add = get("FlxQuadTree.addObject"), toList = get("FlxQuadTree.addToList"), execute = get("FlxQuadTree.execute");
  const names = load.names;

  // load(A, B, ...): B first; the "both lists" flag is set before A is added.
  const at = (list, code, name, nth = 0) => list.filter((i) => i.op === code && names[i.args[0]] === name)[nth];
  const A = nameIn(load.list, names, GETLEX, "A_LIST"), Bl = nameIn(load.list, names, GETLEX, "B_LIST");
  const both = nameIn(load.list, names, SETPROP, "_useBothLists"), addM = nameIn(load.list, names, CALLVOID, "add");
  const rest = at(load.list, FINDPROP, "_notifyCallback");
  const setBoth = (v) => [op(FINDPROP, both), raw(v ? 0x26 : 0x27), op(SETPROP, both)];
  const addList = (local, which) => [raw(THIS), raw(local), op(GETLEX, which), op(CALLVOID, addM, 2)];
  const single = setBoth(false);
  load.list = [
    raw(THIS), raw(0x30), raw(0xd2), raw(NULL), branch(IFEQ, single[0]),
    ...setBoth(true), ...addList(0xd2, Bl), ...addList(0xd1, A), branch(JUMP, rest),
    ...single, ...addList(0xd1, A),
    ...load.list.slice(load.list.indexOf(rest)),
  ];

  // addObject(): when filing A against B, skip a quarter that would hold no B.
  const headB = nameIn(execute.list, names, GETPROP, "_headB"), object = nameIn(execute.list, names, GETPROP, "object");
  const listName = nameIn(toList.list, names, GETLEX, "_list"), aList = nameIn(toList.list, names, GETLEX, "A_LIST");
  let sites = 0;
  const out = [];
  add.list.forEach((ins, i) => {
    out.push(ins);
    const tree = add.list[i - 2];
    if (ins.op !== IFNE || add.list[i - 1]?.op !== NULL || tree?.op !== GETPROP || !TREES.includes(names[tree.args[0]])) return;
    const create = add.list[i + 1];
    const call = add.list.indexOf(ins.goto) + 2; // this . tree . addObject()
    if (add.list[call].op !== CALLVOID || names[add.list[call].args[0]] !== "addObject") throw new Error("unexpected shape");
    out.push(op(GETLEX, listName), op(GETLEX, aList), branch(IFNE, create),
      op(GETLEX, both), branch(IFFALSE, create),
      raw(THIS), op(GETPROP, headB), op(GETPROP, object), raw(NULL), branch(IFNE, create), branch(JUMP, add.list[call + 1]));
    sites++;
  });
  if (sites !== 8) throw new Error(`expected 8 sites, found ${sites}`);
  add.list = out;

  // FlxText.calcFrame(): end with `dirty = false`, as FlxSprite.calcFrame does.
  // It lives in another code block, with its own name table.
  const text = get("FlxText.calcFrame"), dirty = text.names.indexOf("dirty");
  if (dirty < 0 || text.names.lastIndexOf("dirty") !== dirty) throw new Error("no single name \"dirty\"");
  const last = text.list.at(-1);
  if (last.op !== RETURNVOID || text.list.filter((i) => i.op === RETURNVOID).length !== 1) throw new Error("unexpected text shape");
  const clear = [raw(THIS), raw(0x27), op(INITPROP, dirty)];
  for (const i of text.list) if (i.goto === last) i.goto = clear[0];
  text.list.splice(-1, 0, ...clear);

  // Names the game never used, added to the end of a block's tables.
  const added = new Map(); // names array -> { pools, tagLengthAt, strings, names }
  const extra = (m) => { if (!added.has(m.names)) added.set(m.names, { ...m, strings: [], multi: [] }); return added.get(m.names); };
  const addString = (m, text) => m.pools.strings.length + extra(m).strings.push(text) - 1;
  const publicNs = (m) => {
    const i = m.pools.spaces.findIndex((s) => s?.kind === 0x16 && s.name === "");
    if (i < 1) throw new Error("no public namespace");
    return i;
  };
  const addName = (m, text) => {
    const s = addString(m, text);
    return m.names.length + extra(m).multi.push([7, ...u30(publicNs(m)), ...u30(s)]) - 1;
  };

  const spriteDraw = get("FlxSprite.draw"), line = get("FlxSprite.drawLine"), log = get("FlxG.log");
  const fill = get("FlxCamera.fill"), unlock = get("FlxG.unlockCameras"), tiles = get("FlxTilemapBuffer.draw"), bolt = get("Lightning.draw");
  const byName = (m, name) => {
    const all = m.names.flatMap((n, i) => (n === name && m.pools.namespaces[i] === publicNs(m) ? [i] : []));
    if (all.length !== 1) throw new Error(`${all.length} names "${name}"`);
    return all[0];
  };
  const N = (name) => byName(spriteDraw, name);
  const flushName = new Map([[names, addName(spriteDraw, "log")], [bolt.names, addName(bolt, "log")]]);
  const FlxG = nameIn(line.list, names, GETLEX, "FlxG"), flxGBolt = nameIn(bolt.list, bolt.names, GETLEX, "FlxG");
  const flush = (m) => [op(GETLEX, m === bolt ? flxGBolt : FlxG), raw(NULL), op(CALLVOID, flushName.get(m.names), 1)];
  const holder = [op(GETLEX, FlxG), op(GETPROP, nameIn(line.list, names, GETPROP, "flashGfxSprite"))];
  const count = addName(spriteDraw, "numChildren"), removeAt = addName(spriteDraw, "removeChildAt");
  const drawName = nameIn(spriteDraw.list, names, CALLVOID, "draw"), buffer = nameIn(spriteDraw.list, names, GETPROP, "buffer");
  const camera = N("camera");
  const copy = (list) => list.map((i) => ({ ...i }));

  // The flush, at the top of FlxG.log().
  const body0 = log.list[2], again = raw(0x09);
  log.list.splice(2, 0,
    ...copy(holder), op(GETPROP, count), branch(IFFALSE, body0),
    op(GETLEX, FlxG), op(GETPROP, nameIn(line.list, names, GETPROP, "flashGfx")), op(CALLVOID, nameIn(line.list, names, CALLVOID, "clear"), 0),
    op(GETLEX, FlxG), op(GETPROP, camera), op(GETPROP, buffer), ...copy(holder), op(CALLVOID, drawName, 1),
    again, ...copy(holder), raw(0x24, 0), op(CALLVOID, removeAt, 1),
    ...copy(holder), op(GETPROP, count), branch(0x11, again), branch(JUMP, body0));

  // Everything else that touches the buffer flushes first.
  for (const m of [fill, unlock, tiles, bolt]) m.list.splice(2, 0, ...flush(m));

  // FlxSprite.draw(): collect "add" sprites, flush before any other drawing.
  const L = spriteDraw.list, get1 = (name) => op(GETPROP, nameIn(L, names, GETPROP, name));
  const slow = L.findIndex((i, k) => i.op === 0xd1 && L[k + 1].op === GETPROP && names[L[k + 1].args[0]] === "buffer"
    && names[L[k + 5]?.args[0]] === "_matrix");
  const drawAt = L.findIndex((i) => i.op === CALLVOID && names[i.args[0]] === "draw");
  const fast = L.findIndex((i, k) => i.op === THIS && names[L[k + 1].args[0]] === "_flashPoint");
  if (slow < 0 || drawAt < slow || fast < 0 || fast > slow || L[fast - 1].op !== IFFALSE) throw new Error("unexpected draw shape");
  const own = flush(spriteDraw);
  const addText = spriteDraw.pools.strings.indexOf("add"), transform = 425, never = addString(spriteDraw, "never");
  const bitmap = names.indexOf("Bitmap"), noTint = op(CALLVOID, N("addChild"), 1);
  if (names[transform] !== "transform") throw new Error("transform moved");
  const collect = [
    raw(THIS), get1("blend"), op(0x2c, addText), branch(IFNE, own[0]),
    raw(THIS), get1("clip"), raw(NULL), branch(IFNE, own[0]),
    raw(0xd1), op(GETLEX, FlxG), op(GETPROP, camera), branch(IFNE, own[0]),
    ...copy(holder),
    op(FINDPROP - 1, bitmap), raw(THIS), get1("framePixels"), op(0x2c, never), raw(THIS), get1("antialiasing"), op(0x4a, bitmap, 3),
    raw(0x2a), op(0x2c, addText), op(SETPROP, N("blendMode")),
    raw(0x2a), op(GETPROP, transform), raw(THIS), get1("_matrix"), op(SETPROP, N("matrix")),
    raw(THIS), get1("_colorTransform"), raw(NULL), branch(IFEQ, noTint),
    raw(0x2a), op(GETPROP, transform), raw(THIS), get1("_colorTransform"), op(SETPROP, N("colorTransform")),
    noTint, branch(JUMP, L[drawAt + 1]),
    ...own,
  ];
  L.splice(slow, 0, ...collect);
  L.splice(fast, 0, ...flush(spriteDraw));

  const extras = silly ? tooMuch(get, addName) : [];

  // Edits as [offset in the original body, bytes removed, hex inserted].
  const edits = [];
  const grown = new Map(); // code block's length field -> bytes added
  for (const m of [load, add, text, log, fill, unlock, tiles, bolt, spriteDraw, ...extras]) {
    const code = encode(m.list), oldEnd = m.start + m.length, head = u30(code.length);
    edits.push([m.lengthAt, oldEnd - m.lengthAt, Buffer.from([...head, ...code]).toString("hex")]);
    grown.set(m.tagLengthAt, (grown.get(m.tagLengthAt) ?? 0) + head.length + code.length - (oldEnd - m.lengthAt));
  }
  for (const m of added.values()) {
    const grow = (pool, items) => {
      if (!items.length) return;
      const n = u30(pool.count + items.length), bytes = items.flat();
      edits.push([pool.countAt, pool.countEnd - pool.countAt, Buffer.from(n).toString("hex")], [pool.end, 0, Buffer.from(bytes).toString("hex")]);
      grown.set(m.tagLengthAt, grown.get(m.tagLengthAt) + n.length - (pool.countEnd - pool.countAt) + bytes.length);
    };
    grow(m.pools.stringPool, m.strings.map((t) => [...u30(t.length), ...Buffer.from(t)]));
    grow(m.pools.namePool, m.multi);
  }
  for (const [at, bytes] of grown) {
    const tag = Buffer.alloc(4);
    tag.writeUInt32LE(body.readUInt32LE(at) + bytes);
    edits.push([at, 4, tag.toString("hex")]);
  }
  return edits.sort((a, b) => a[0] - b[0]);
}

export function applyEdits(body, edits) {
  const parts = [];
  let p = 0;
  for (const [offset, removed, hex] of edits) { parts.push(body.subarray(p, offset), Buffer.from(hex, "hex")); p = offset + removed; }
  return Buffer.concat([...parts, body.subarray(p)]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = Buffer.from(await (await fetch(GAME_URL)).arrayBuffer());
  const body = inflateSync(file.subarray(8));
  const variant = (options) => {
    const edits = buildEdits(body, options), patched = applyEdits(body, edits);
    if (readMethods(patched).size !== readMethods(body).size) throw new Error("patched file lost methods");
    return { patchedSha256: sha256(patched), edits };
  };
  const data = { url: GAME_URL, sha256: sha256(file), ...variant(), tooMuch: variant({ silly: true }) };
  await writeFile(new URL("../src/patch-data.js", import.meta.url),
    `// Generated by tools/make-patch.mjs. Do not edit.\nglobalThis.__pedroSmoothPatch = ${JSON.stringify(data, null, 1)};\n`);
  console.log(`original ${data.sha256}\npatched  ${data.patchedSha256}\ntoo much ${data.tooMuch.patchedSha256}`);
}
