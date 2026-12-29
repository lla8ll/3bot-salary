// بناء الموقع الثابت في dist/ دون أي اعتماديات خارجية.
// ملفات الأيقونات الثنائية تولّد هنا من الأصول النصية المضمّنة في public/*-data.mjs.
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_ICON_DATA_URI, FAVICON_DATA_URI } from "../public/logo-data.mjs";
import { APPLE_ICON_DATA_URI, ICON_192_DATA_URI } from "../public/icon-data.mjs";
import { ICON_512_DATA_URI, MASKABLE_ICON_DATA_URI } from "../public/icon512-data.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "icons"), { recursive: true });
mkdirSync(join(dist, ".well-known"), { recursive: true });
cpSync(join(root, "public", ".well-known", "assetlinks.json"), join(dist, ".well-known", "assetlinks.json"));

cpSync(join(root, "index.html"), join(dist, "index.html"));
for (const file of ["suite.mjs", "device.mjs", "styles.css", "app.js", "logic.mjs", "backup.mjs", "logo-data.mjs", "icon-data.mjs", "icon512-data.mjs", "manifest.webmanifest", "sw.js"]) {
  cpSync(join(root, "public", file), join(dist, file));
}

function writeDataUri(dataUri, target) {
  const base64 = dataUri.split(",")[1];
  if (!base64) throw new Error(`أصل مضمّن غير صالح: ${target}`);
  writeFileSync(join(dist, target), Buffer.from(base64, "base64"));
}

writeDataUri(APP_ICON_DATA_URI, "icons/app-icon.webp");
writeDataUri(ICON_192_DATA_URI, "icons/icon-192.webp");
writeDataUri(ICON_512_DATA_URI, "icons/icon-512.webp");
writeDataUri(FAVICON_DATA_URI, "icons/favicon-32.png");
writeDataUri(APPLE_ICON_DATA_URI, "icons/icon-180.png");
writeDataUri(MASKABLE_ICON_DATA_URI, "icons/icon-maskable-512.webp");

const required = [
  "index.html", "styles.css", "app.js", "logic.mjs", "backup.mjs", "logo-data.mjs", "icon-data.mjs", "icon512-data.mjs",
  "manifest.webmanifest", "sw.js", "icons/app-icon.webp", "icons/icon-192.webp",
  "icons/icon-512.webp", "icons/icon-maskable-512.webp", ".well-known/assetlinks.json",
];
for (const file of required) {
  if (!existsSync(join(dist, file))) throw new Error(`ملف مفقود بعد البناء: ${file}`);
}
console.log(`تم البناء في dist/ (${required.length} ملفًا أساسيًا)`);
