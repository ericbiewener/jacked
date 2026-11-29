import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";

const path = "src/data/database.types.ts";
const types = execFileSync(
  "supabase",
  ["gen", "types", "typescript", "--local", "--schema", "public"],
  { encoding: "utf8" },
);
const formatted = execFileSync("biome", ["format", "--stdin-file-path", path], {
  input: types,
  encoding: "utf8",
});
await writeFile(path, formatted);
