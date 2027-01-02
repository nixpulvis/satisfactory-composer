// Another commit in a folder of its own, to compare this one with it on the same computer.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const HERE = path.resolve(import.meta.dirname, "..");
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: ["ignore", "ignore", "inherit"] });

/** The folder has all that the commit needs to run. Take it away with remove(). */
export function checkOut(commit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "commit-")),
    lock = (d) => fs.readFileSync(path.join(d, "package-lock.json"), "utf8");
  run("git", ["worktree", "add", "--detach", "--force", dir, commit], HERE);
  if (lock(dir) === lock(HERE)) fs.symlinkSync(path.join(HERE, "node_modules"), path.join(dir, "node_modules"), "junction");
  else run("npm", ["ci"], dir);
  return dir;
}
export const remove = (dir) => run("git", ["worktree", "remove", "--force", dir], HERE);

/** Build the app of a folder. This returns the folder of the built site, which is only for this run. More options of Vite can follow. */
export function build(dir, ...options) {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
  run(process.execPath, [path.join(HERE, "node_modules/vite/bin/vite.js"), "build", "--outDir", site, "--emptyOutDir", "--logLevel", "error", ...options], dir);
  return site;
}
