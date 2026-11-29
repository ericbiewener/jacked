import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = "dist",
  template = await readFile("src/service-worker.js", "utf8");
const entries = await readdir(root, { recursive: true, withFileTypes: true });
const files = entries
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => relative(root, join(f.parentPath, f.name)))
  .sort();
const hash = createHash("sha256").update(template);
for (const file of files)
  hash.update(file).update(await readFile(join(root, file)));
const shell = {
  cacheName: `jacked-shell-${hash.digest("hex").slice(0, 16)}`,
  // Cloudflare serves index.html at / and redirects requests for /index.html.
  assets: files.map((file) => (file === "index.html" ? "/" : `/${file}`)),
};
await writeFile(
  join(root, "sw.js"),
  `self.jackedShell = ${JSON.stringify(shell)};\n${template}`,
);
