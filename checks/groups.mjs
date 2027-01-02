// Each group of the browser tests must run on GitHub. One that is missing there would not run at all, and nobody would see it.
import fs from "node:fs";
import { names } from "../tools/groups.mjs";

const file = ".github/workflows/tests.yml",
  listed =
    fs
      .readFileSync(new URL("../" + file, import.meta.url), "utf8")
      .match(/^ +group: \[(.+)\]$/m)?.[1]
      .split(", ") ?? [];
if (listed.toSorted().join() !== names.toSorted().join()) {
  console.log(`PROBLEM: ${file} runs the groups ${listed.join(", ")}, and tools/groups.mjs has ${names.join(", ")}`);
  process.exit(1);
}
console.log(`GitHub runs all ${names.length} groups of the browser tests`);
