/**
 * Packs a bright-star catalogue into public/sky.bin (6 bytes per star).
 *
 *   node scripts/build-sky.ts path/to/stars.6.json
 *
 * Source: d3-celestial data/stars.6.json (BSD-3-Clause, Olaf Frohn), derived
 * from the XHIP catalogue. All stars to magnitude 6, roughly the naked-eye limit.
 * Layout, little-endian: ra uint16 (0–360°), dec int16 (±90°),
 * magnitude uint8 ((mag + 2) * 25), B−V colour uint8 ((bv + 0.5) * 80).
 */
import { readFileSync, writeFileSync } from "node:fs";

interface Star {
  properties: { mag: number; bv: string };
  geometry: { coordinates: [number, number] };
}

const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/build-sky.ts <stars.6.json>");
const { features } = JSON.parse(readFileSync(source, "utf8")) as { features: Star[] };
const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const stars = [...features].sort((a, b) => a.properties.mag - b.properties.mag);
const out = Buffer.alloc(stars.length * 6);

stars.forEach(({ properties, geometry }, i) => {
  const ra = (geometry.coordinates[0] + 360) % 360;
  const bv = Number.parseFloat(properties.bv);
  out.writeUInt16LE(Math.min(65535, Math.round((ra / 360) * 65535)), i * 6);
  out.writeInt16LE(Math.round((geometry.coordinates[1] / 90) * 32767), i * 6 + 2);
  out.writeUInt8(byte((properties.mag + 2) * 25), i * 6 + 4);
  out.writeUInt8(byte(((Number.isFinite(bv) ? bv : 0.6) + 0.5) * 80), i * 6 + 5);
});

writeFileSync("public/sky.bin", out);
console.log(`Packed ${stars.length} stars, ${out.length} bytes.`);
