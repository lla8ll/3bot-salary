// خادم محلي بسيط لمعاينة dist/ بعد البناء: npm run build && npm run serve
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const port = Number(process.env.PORT || 4173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
};

createServer(async (req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const relative = normalize(urlPath === "/" ? "index.html" : urlPath.slice(1));
  if (relative.startsWith("..")) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const body = await readFile(join(root, relative));
    res.writeHead(200, { "Content-Type": types[extname(relative)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("غير موجود");
  }
}).listen(port, () => console.log(`المعاينة المحلية: http://localhost:${port}`));
