/**
 * Build: assembles dist/chrome/, ready to load unpacked in Chrome or Edge, and
 * dist/pedro-smooth.user.js, the same code as a userscript for other browsers.
 * Nothing is compiled; the version comes from package.json, its only home.
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { renderIconPng } from "./gen-icons.mjs";

const root = new URL("..", import.meta.url);
export const path = (relative) => fileURLToPath(new URL(relative, root));
export const ICON_SIZES = [16, 32, 48, 128];

export async function makeManifest() {
  const pkg = JSON.parse(await readFile(path("package.json"), "utf8"));
  return { ...JSON.parse(await readFile(path("manifest/base.json"), "utf8")), version: pkg.version };
}

/** The same files in the same order, for Tampermonkey and similar add-ons. */
export async function makeUserscript() {
  const manifest = await makeManifest();
  const [entry] = manifest.content_scripts;
  const code = await Promise.all(entry.js.map((file) => readFile(path(`src/${file}`), "utf8")));
  return `// ==UserScript==
// @name         ${manifest.name}
// @namespace    pedro-smooth
// @version      ${manifest.version}
// @description  ${manifest.description}
${entry.matches.map((match) => `// @match        ${match}`).join("\n")}
// @run-at       document-start
// @inject-into  page
// @grant        none
// ==/UserScript==

${code.join("\n")}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest = await makeManifest();
  await rm(path("dist"), { recursive: true, force: true });
  await mkdir(path("dist/chrome/icons"), { recursive: true });
  await writeFile(path("dist/chrome/manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  for (const file of manifest.content_scripts[0].js) await cp(path(`src/${file}`), path(`dist/chrome/${file}`));
  for (const size of ICON_SIZES) await writeFile(path(`dist/chrome/icons/icon-${size}.png`), renderIconPng(size));
  await writeFile(path("dist/pedro-smooth.user.js"), await makeUserscript());
  console.log("built: dist/chrome, dist/pedro-smooth.user.js");
}
