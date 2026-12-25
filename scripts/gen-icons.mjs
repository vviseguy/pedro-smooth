/**
 * Icon generator: renders the mark to PNG at any size with nothing but
 * node:zlib. Icons are build outputs, never checked-in binaries.
 *
 * The mark: two forward chevrons ("faster") on a night-blue rounded square.
 */
import { deflateSync } from "node:zlib";
import { crc32 } from "./lib/crc32.mjs";

const BG = [58, 74, 163]; // the game's sky
const MARK = [245, 190, 60]; // its title gold

const inRoundedSquare = (u, v) => {
  const margin = 0.04;
  const radius = 0.2;
  const x = Math.abs(u - 0.5) - (0.5 - margin - radius);
  const y = Math.abs(v - 0.5) - (0.5 - margin - radius);
  return Math.hypot(Math.max(x, 0), Math.max(y, 0)) <= radius;
};

/** Two chevrons, each a band of constant width bent at mid-height. */
function inMark(u, v) {
  if (Math.abs(v - 0.5) > 0.26) return false;
  const x = u + Math.abs(v - 0.5);
  return (x >= 0.38 && x <= 0.54) || (x >= 0.64 && x <= 0.8);
}

/** Color of one sample point, as [r, g, b, a]. */
function shade(u, v) {
  if (!inRoundedSquare(u, v)) return [0, 0, 0, 0];
  return [...(inMark(u, v) ? MARK : BG), 255];
}

/** One pixel as the average of a 4×4 supersample grid. */
function renderPixel(x, y, size) {
  const sum = [0, 0, 0, 0];
  for (let sy = 0; sy < 4; sy++) {
    for (let sx = 0; sx < 4; sx++) {
      const sample = shade((x + (sx + 0.5) / 4) / size, (y + (sy + 0.5) / 4) / size);
      for (let c = 0; c < 4; c++) sum[c] += sample[c];
    }
  }
  return sum.map((total) => Math.round(total / 16));
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Render the icon at `size` px and encode it as a PNG buffer. */
export function renderIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4)); // filter byte + RGBA per row
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 4);
    for (let x = 0; x < size; x++) {
      raw.set(renderPixel(x, y, size), row + 1 + x * 4);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // color type: RGBA

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
