// Regenerates the app icons from public/tiny-toes.svg. Run: node scripts/generate-icons.mjs
// Uses sharp, which ships with Next.js. Outputs: app/icon.svg, app/apple-icon.png, app/favicon.ico,
// public/icon-192.png, public/icon-512.png, public/icon-maskable-512.png.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const SOURCE = "public/tiny-toes.svg";
const GROUND = "#fff7f2";
const BADGE_VIEWBOX = { x: 16.5, y: 32.4, size: 234 };
const SVG_SIZE_ATTRS = 'viewBox="0 0 266 270" width="266" height="270"';

const source = await readFile(SOURCE, "utf8");
if (!source.includes(SVG_SIZE_ATTRS)) throw new Error(`${SOURCE} no longer has the expected viewBox; update the crop.`);

// The artwork has an empty strip above the badge; crop the canvas to a square around the circle.
const cropped = source.replace(
  SVG_SIZE_ATTRS,
  `viewBox="${BADGE_VIEWBOX.x} ${BADGE_VIEWBOX.y} ${BADGE_VIEWBOX.size} ${BADGE_VIEWBOX.size}" width="${BADGE_VIEWBOX.size}" height="${BADGE_VIEWBOX.size}"`,
);

const badgePng = (size) =>
  sharp(Buffer.from(cropped), { density: Math.ceil((72 * size * 2) / BADGE_VIEWBOX.size) })
    .resize(size, size).png().toBuffer();

/** The badge centered on a square canvas; `background` null keeps it transparent. */
async function canvas(size, badgeShare, background) {
  const badgeSize = Math.round(size * badgeShare);
  const offset = Math.round((size - badgeSize) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: background ?? { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await badgePng(badgeSize), left: offset, top: offset }])
    .png().toBuffer();
}

/** An .ico whose frames are PNGs (supported by every current browser). */
function buildIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = 6 + frames.length * 16;
  const entries = frames.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...frames.map((f) => f.data)]);
}

await writeFile("app/icon.svg", cropped);
await writeFile("public/icon-192.png", await canvas(192, 1, null));
await writeFile("public/icon-512.png", await canvas(512, 1, null));
// Maskable icons are cropped to a shape by the OS, so the badge stays inside the central safe zone on a solid ground.
await writeFile("public/icon-maskable-512.png", await canvas(512, 0.7, GROUND));
// iOS ignores transparency and rounds the corners itself.
await writeFile("app/apple-icon.png", await canvas(180, 0.88, GROUND));
const frames = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await canvas(size, 1, null) })));
await writeFile("app/favicon.ico", buildIco(frames));
console.log("icons written");
