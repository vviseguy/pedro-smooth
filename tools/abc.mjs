/**
 * Just enough of the SWF and ActionScript bytecode (ABC) formats to find a
 * method by "Class.method" and rewrite its instructions.
 */
export const u30 = (n) => {
  const out = [];
  do { out.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n);
  return out;
};

/** Every named method in the SWF body: { start, length, lengthAt, tagLengthAt }. */
export function readMethods(B) {
  const found = new Map();
  let p = Math.ceil((5 + (B[0] >> 3) * 4) / 8) + 4;
  while (p < B.length) {
    const head = B[p] | (B[p + 1] << 8);
    p += 2;
    let length = head & 63, tagLengthAt = null;
    if (length === 63) { tagLengthAt = p; length = B.readUInt32LE(p); p += 4; }
    if (head >> 6 === 82) readAbc(B, p, tagLengthAt, found);
    p += length;
    if (head >> 6 === 0) break;
  }
  return found;
}

function readAbc(B, start, tagLengthAt, found) {
  let p = start + 4;
  while (B[p]) p++;
  p += 5;
  const u = () => { let r = 0, s = 0, b; do { b = B[p++]; r |= (b & 127) << s; s += 7; } while (b & 128 && s < 35); return r >>> 0; };
  const times = (n, f) => { for (let i = 0; i < n; i++) f(i); };
  const pool = (f) => { const countAt = p, count = u(), countEnd = p; times(Math.max(count - 1, 0), f); return { countAt, countEnd, count, end: p }; };
  const strings = [""], names = [null], namespaces = [null], methods = [];
  pool(u); pool(u); pool(() => { p += 8; });
  const stringPool = pool(() => { const n = u(); strings.push(B.toString("utf8", p, p + n)); p += n; });
  const spaces = [null];
  pool(() => { const kind = B[p++]; spaces.push({ kind, name: strings[u()] }); });
  pool(() => times(u(), u));
  const namePool = pool(() => {
    const kind = B[p++]; let name = "?", namespace = null;
    if (kind === 7 || kind === 13) { namespace = u(); name = strings[u()]; }
    else if (kind === 15 || kind === 16) name = strings[u()];
    else if (kind === 9 || kind === 14) { name = strings[u()]; u(); }
    else if (kind === 27 || kind === 28) u();
    else if (kind === 29) { u(); times(u(), u); }
    names.push(name); namespaces.push(kind === 7 ? namespace : null);
  });
  times(u(), () => {
    const params = u(); u(); times(params, u); u();
    const flags = B[p++];
    if (flags & 8) times(u(), () => { u(); p++; });
    if (flags & 128) times(params, u);
    methods.push(null);
  });
  times(u(), () => { u(); times(2 * u(), u); });
  const traits = (owner) => times(u(), () => {
    const name = names[u()], kindByte = B[p++], kind = kindByte & 15;
    if (kind === 0 || kind === 6) { u(); u(); if (u()) p++; }
    else { u(); const m = u(); if (kind < 4 && owner) methods[m] = `${owner}.${name}${["", "", "#get", "#set"][kind]}`; }
    if (kindByte & 64) times(u(), u);
  });
  const classes = [];
  times(u(), (i, count) => { classes.push(null); });
  classes.forEach((_, i) => {
    const name = (classes[i] = names[u()]); u();
    if (B[p++] & 8) u();
    times(u(), u); methods[u()] = `${name}.<ctor>`; traits(name);
  });
  classes.forEach((name) => { methods[u()] = `${name}.<static>`; traits(name); });
  times(u(), () => { u(); traits(); });
  times(u(), () => {
    const m = u(); u(); u(); u(); u();
    const lengthAt = p, length = u();
    if (methods[m]) found.set(methods[m], { start: p, length, lengthAt, tagLengthAt, names, pools: { strings, spaces, namespaces, stringPool, namePool } });
    p += length;
    times(5 * u(), u); traits();
  });
}

const U30_OPS = { 1: [8,0x25,0x2c,0x2d,0x2e,0x2f,0x31,0x40,0x41,0x42,0x49,0x53,0x55,0x56,0x58,0x59,0x5a,0x5d,0x5e,0x60,0x61,0x62,0x63,0x66,0x68,0x6a,0x6c,0x6d,0x80,0x86,0x92,0x94,0xb2,0xc2,0xc3,4,5,6,0xf0,0xf1], 2: [0x43,0x44,0x45,0x46,0x4a,0x4c,0x4e,0x4f,0x32] };
const u30Count = new Map(Object.entries(U30_OPS).flatMap(([n, ops]) => ops.map((op) => [op, +n])));
const isBranch = (op) => op >= 0x0c && op <= 0x1a;

/** Decode to [{ at, op, bytes, args, target }]. Branch targets are absolute. */
export function decode(code) {
  const out = [];
  let p = 0;
  const u = () => { let r = 0, s = 0, b; do { b = code[p++]; r |= (b & 127) << s; s += 7; } while (b & 128 && s < 35); return r >>> 0; };
  while (p < code.length) {
    const at = p, op = code[p++], ins = { at, op, args: [] };
    if (isBranch(op)) { ins.target = p + 3 + (((code[p] | (code[p + 1] << 8) | (code[p + 2] << 16)) << 8) >> 8); p += 3; }
    else if (op === 0x24 || op === 0x65) p++;
    else if (op === 0x1b || op === 0xef) throw new Error(`unsupported op ${op} at ${at}`);
    else for (let i = 0; i < (u30Count.get(op) ?? 0); i++) ins.args.push(u());
    ins.bytes = code.subarray(at, p);
    out.push(ins);
  }
  return out;
}

/** Re-encode, resolving branches whose target is an instruction object. */
export function encode(list) {
  const where = new Map();
  let at = 0;
  for (const ins of list) { where.set(ins, at); at += ins.goto ? 4 : ins.bytes.length; }
  return Buffer.concat(list.map((ins) => {
    if (!ins.goto) return Buffer.from(ins.bytes);
    if (!where.has(ins.goto)) throw new Error("branch to a missing instruction");
    const d = where.get(ins.goto) - (where.get(ins) + 4);
    return Buffer.from([ins.op, d & 255, (d >> 8) & 255, (d >> 16) & 255]);
  }));
}

/** Turn numeric branch targets into object links so instructions can move. */
export function link(list) {
  const byAt = new Map(list.map((ins) => [ins.at, ins]));
  for (const ins of list) if (ins.target !== undefined) {
    ins.goto = byAt.get(ins.target);
    if (!ins.goto) throw new Error(`branch into the middle of an instruction at ${ins.at}`);
  }
  return list;
}
