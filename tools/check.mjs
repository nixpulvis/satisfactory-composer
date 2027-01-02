// Runs all of checks/ at the same time, each one in its own process. For one of them: node checks/belts.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname, "../checks"),
  /** These have only what the checks share. */
  SHARED = ["lines.mjs", "looks.mjs", "maps.mjs"],
  files = fs.readdirSync(DIR).filter((f) => f.endsWith(".mjs") && !SHARED.includes(f));

const codes = await Promise.all(
  files.map(
    (f) =>
      new Promise((done) => {
        const start = Date.now(),
          run = spawn(process.execPath, [path.join(DIR, f)]);
        let text = "";
        for (const out of [run.stdout, run.stderr]) out.setEncoding("utf8").on("data", (t) => (text += t));
        run.on("close", (code) => {
          console.log(`${code === 0 ? "ok" : "FAILED"}: checks/${f}, ${((Date.now() - start) / 1000).toFixed(1)} s\n${text.trim()}\n`);
          done(code);
        });
      }),
  ),
);
process.exit(codes.every((c) => c === 0) ? 0 : 1);
