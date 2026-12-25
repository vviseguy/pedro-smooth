/**
 * Packager: turns dist/chrome/ into dist/pedro-smooth.zip
 * with nothing but node:zlib.
 *
 * Deterministic on purpose — sorted entries, fixed timestamps — so anyone
 * can rebuild a tag and byte-compare it against the published zip. Names
 * carry no version (the manifest inside does), which keeps the README's
 * releases/latest/download links permanent.
 */
import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { path } from "./build.mjs";
import { crc32 } from "./lib/crc32.mjs";

/** Fixed DOS timestamp (2026-01-01 00:00) for reproducible archives. */
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const DOS_TIME = 0;

/** Build a ZIP from [{ name, data }] entries (deflate, minimal fields). */
export function buildZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // local file header
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); // central directory header
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(8, 10); // deflate
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42); // local header offset
    centrals.push(central, nameBytes);

    offset += 30 + nameBytes.length + compressed.length;
  }

  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, directory, end]);
}

async function zipTarget(target) {
  const dir = path(`dist/${target}`);
  const names = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) =>
      `${entry.parentPath.slice(dir.length)}/${entry.name}`
        .replaceAll("\\", "/")
        .replace(/^\/+/, ""),
    )
    .sort();
  const entries = await Promise.all(
    names.map(async (name) => ({ name, data: await readFile(`${dir}/${name}`) })),
  );
  await writeFile(path("dist/pedro-smooth.zip"), buildZip(entries));
  console.log(`packaged: dist/pedro-smooth.zip (${names.length} files)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const target of ["chrome"]) {
    await access(path(`dist/${target}/manifest.json`)).catch(() => {
      throw new Error(`dist/${target} missing — run \`npm run build\` first`);
    });
    await zipTarget(target);
  }
}
