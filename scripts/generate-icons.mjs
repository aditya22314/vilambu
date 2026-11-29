/**
 * Generates PWA / favicon assets from the brand mark SVG.
 *
 *   node scripts/generate-icons.mjs
 *
 * Inputs:  public/brand/vilambu-mark.svg (rounded tile, 64×64 viewBox)
 * Outputs: public/icon-192.png, public/icon-512.png        (manifest "any")
 *          public/icon-maskable-512.png                      (manifest "maskable", full-bleed, 80% safe zone)
 *          public/apple-touch-icon.png                       (180×180, full-bleed; iOS rounds it)
 *          src/app/icon.svg                                  (Next file-convention favicon)
 *          src/app/favicon.ico                               (16/32/48 PNG-in-ICO)
 */
import { readFile, writeFile, copyFile } from "node:fs/promises";
import sharp from "sharp";

const root = new URL("../", import.meta.url);
const p = (rel) => new URL(rel, root);

const svg = await readFile(p("public/brand/vilambu-mark.svg"), "utf8");

/** Full-bleed square (no rounded corners) with the artwork scaled into the centre. */
function fullBleed(scale) {
  const inner = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<rect[^>]*\/>/, "");
  const offset = (64 - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#1d5a33"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${inner}</g>
</svg>`;
}

async function png(input, size, out) {
  const buf = await sharp(Buffer.from(input), { density: Math.ceil((size / 64) * 72 * 2) })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
  if (out) await writeFile(p(out), buf);
  return buf;
}

await png(svg, 192, "public/icon-192.png");
await png(svg, 512, "public/icon-512.png");
await png(fullBleed(0.8), 512, "public/icon-maskable-512.png");
await png(fullBleed(0.92), 180, "public/apple-touch-icon.png");
await copyFile(p("public/brand/vilambu-mark.svg"), p("src/app/icon.svg"));

// ICO container with embedded PNGs (supported by every current browser).
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((s) => png(svg, s)));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const e = 6 + i * 16;
  header.writeUInt8(s, e);
  header.writeUInt8(s, e + 1);
  header.writeUInt8(0, e + 2);
  header.writeUInt8(0, e + 3);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(images[i].length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
await writeFile(p("src/app/favicon.ico"), Buffer.concat([header, ...images]));

console.log("Icons written.");
