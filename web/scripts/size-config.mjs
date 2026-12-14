// Writes .size-limit.json for the Overview route's initial JavaScript.
// Names come from the Vite manifest (build.manifest), so hashed file names are never hardcoded.
import { readFileSync, writeFileSync } from "node:fs";

const OVERVIEW_ROUTE = "src/routes/_project/index.tsx?tsr-split=component";
const LIMIT = "180 KB";

const manifest = JSON.parse(readFileSync("dist/.vite/manifest.json", "utf8"));
const entry = Object.values(manifest).find((chunk) => chunk.isEntry);
if (!entry) throw new Error("No entry chunk in dist/.vite/manifest.json. Run `pnpm build` first.");
if (!manifest[OVERVIEW_ROUTE]) {
  throw new Error(`Manifest has no ${OVERVIEW_ROUTE}. Did the Overview route file move?`);
}

// The entry and the Overview route chunk load at once. Each brings its static imports.
const files = new Set();
const visit = (key) => {
  const chunk = manifest[key];
  if (files.has(chunk.file)) return;
  files.add(chunk.file);
  for (const imported of chunk.imports ?? []) visit(imported);
};
visit(Object.keys(manifest).find((key) => manifest[key] === entry));
visit(OVERVIEW_ROUTE);

const config = [
  {
    name: "Overview initial JS",
    path: [...files].filter((file) => file.endsWith(".js")).map((file) => `dist/${file}`),
    limit: LIMIT,
    gzip: true,
  },
];
writeFileSync(".size-limit.json", `${JSON.stringify(config, null, 2)}\n`);
