/**
 * How long the graph takes with large factories. No test runs this. The factories are in benchmarks/.
 *
 * npm run benchmark                              the numbers of this folder
 * npm run benchmark -- phase-5 computers         only these factories
 * npm run benchmark -- --against origin/master   also those of another commit, on the same computer. It fails if something is clearly slower here.
 * npm run benchmark -- --slow 4                  the changes as on a processor that is 4 times slower
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { folder, launch, open } from "./browser.mjs";

const HERE = path.resolve(import.meta.dirname, ".."),
  PLANS = path.join(HERE, "benchmarks"),
  /** Each factory, with the card that loses a connection and gets it back. */
  CARDS = {
    /** All parts for Phase 5 of the Space Elevator, as "Add automatically" makes them. */
    "phase-5": "e",
    /** Three of them that share their mines, each one in an outpost. */
    "phase-5-in-outposts": "o1",
    /** Two factories of players who wrote that Satisfactory Modeler never finished them, without their outposts. */
    computers: "n58",
    "phase-3": "n134",
    /** The three without outposts, thus with all cards on one level. */
    "phase-5-three-times": "ex0",
  },
  /** How often it measures each change, if that does not take longer than this many milliseconds. The fastest one counts, because nothing else disturbed it. */
  ROUNDS = 5,
  PATIENCE = 15000,
  /** From when on a time is clearly slower: by this factor, and by this many milliseconds. Less than that also changes from run to run. */
  SLOWER = 1.25,
  LEAST = 30;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { against: { type: "string" }, slow: { type: "string", default: "1" } } }),
  slow = Number(values.slow),
  names = positionals.length ? positionals : Object.keys(CARDS),
  unknown = names.filter((n) => !(n in CARDS));
if (unknown.length) throw new Error(`There is no factory ${unknown.join(", ")}. There are ${Object.keys(CARDS).join(", ")}.`);
if (!(slow >= 1)) throw new Error("--slow needs a number from 1 on.");

/** Only the rates, without the page. */
async function ratesIn(dir, text) {
  const from = (file) => import(pathToFileURL(path.join(dir, "src", file)).href),
    [{ readPlan }, { giveWork, work }, { machineSource }, { mineSource }, sinks, { junctionSource }, { elevatorSource }] = await Promise.all(
      ["mend.ts", "plan.ts", "machines.ts", "mines.ts", "sinks.ts", "junctions.ts", "elevator.ts"].map(from),
    ),
    sourceOf = (key) => {
      if (key === sinks.SINK) return sinks.sinkSource();
      if (sinks.isJunction(key)) return junctionSource(key);
      if (key.startsWith("elevator")) return elevatorSource(key);
      if (key.startsWith("mine:")) return mineSource(key);
      return key.startsWith("machine:") ? machineSource(key) : sinks.storageSource(key);
    },
    plan = readPlan(text),
    sources = new Map(plan.places.map(({ source }) => [source, sourceOf(source)]));
  giveWork(plan, sources);
  return fastest(async () => {
    const start = performance.now();
    work(plan, sources);
    return [performance.now() - start];
  });
}
/** Do something several times, and take the fastest of each of its times. */
async function fastest(f) {
  const start = Date.now();
  let least;
  for (let i = 0; i < ROUNDS && (!i || Date.now() - start < PATIENCE); i++) {
    const times = await f();
    least = least ? least.map((t, j) => Math.min(t, times[j])) : times;
  }
  return least;
}

/** The page with one factory: how long until its graph is there, and from a change to the picture after it. */
async function timesIn(browser, dir, name, text) {
  const { page, errors, close } = await open(browser, folder(dir), {
      width: 1600,
      height: 1000,
      timeout: 120000,
      before: `(${prepare})(${JSON.stringify(text)})`,
    }),
    cdp = await page.context().newCDPSession(page),
    timed = (what) => page.evaluate(what);
  await page.waitForFunction(() => window.opened);
  const opened = await page.evaluate(() => window.opened);
  await page.locator(`.card[data-id="${CARDS[name]}"] .name`).evaluate((e) => {
    // A right click opens the details. The card can be outside of the view, where no mouse gets.
    for (const type of ["pointerdown", "pointerup"])
      e.dispatchEvent(new PointerEvent(type, { button: 2, buttons: 2, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true }));
  });
  await page.locator("#details button[title=Disconnect]").first().waitFor({ state: "attached" });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
  const lines = () => page.evaluate(() => [...document.querySelectorAll("svg path")].map((q) => q.getAttribute("d")).join()),
    before = await lines(),
    changes = await fastest(async () => {
      const times = [await timed(() => window.timed(() => document.querySelector("#details button[title=Disconnect]").click()))];
      if ((await lines()) === before) throw new Error(`${name}: nothing was disconnected`);
      times.push(await timed(() => window.timed(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })))));
      if ((await lines()) !== before) throw new Error(`${name}: the connection did not come back`);
      return times;
    });
  await close();
  if (errors.length) throw new Error(`${name}: ${errors.join("\n")}`);
  return [opened, ...changes];
}
/** Runs in the page, before all else. */
function prepare(text) {
  localStorage["satisfactory-composer"] ||= text;
  localStorage["satisfactory-composer views"] = "graph";
  // The layout for the 3D view comes from a worker, and is not what this measures. It never answers here.
  window.Worker = class {
    postMessage() {}
    terminate() {}
  };
  const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  const look = () => (document.querySelector(".card") ? picture().then(() => (window.opened = performance.now())) : setTimeout(look, 5));
  look();
  window.timed = async (f) => {
    const start = performance.now();
    f();
    await picture();
    return performance.now() - start;
  };
}

/** Another commit in a folder of its own, with what it needs. */
function checkOut(commit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "benchmark-")),
    lock = (d) => fs.readFileSync(path.join(d, "package-lock.json"), "utf8");
  run("git", ["worktree", "add", "--detach", "--force", dir, commit], HERE);
  if (lock(dir) === lock(HERE)) fs.symlinkSync(path.join(HERE, "node_modules"), path.join(dir, "node_modules"), "junction");
  else run("npm", ["ci"], dir);
  return dir;
}
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: ["ignore", "ignore", "inherit"] }),
  msText = (ms) => (ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(1)} s`);

const other = values.against && checkOut(values.against),
  /** The other commit first, so that the last column is what is new. */
  dirs = [other, HERE].filter(Boolean),
  sites = dirs.map((_, i) => fs.mkdtempSync(path.join(os.tmpdir(), `benchmark-site-${i}-`))),
  rows = [],
  slower = [];
const browser = await launch();
try {
  dirs.forEach((dir, i) => run(process.execPath, [path.join(HERE, "node_modules/vite/bin/vite.js"), "build", "--outDir", sites[i], "--emptyOutDir", "--logLevel", "error"], dir));
  for (const name of names) {
    const text = fs.readFileSync(path.join(PLANS, name + ".json"), "utf8"),
      times = [];
    for (const [i, dir] of dirs.entries()) times.push([...(await ratesIn(dir, text)), ...(await timesIn(browser, sites[i], name, text))]);
    for (const [j, what] of ["rates only", "open", "disconnect", "connect again"].entries()) {
      const [was, now] = times.length > 1 ? times.map((t) => t[j]) : [undefined, times[0][j]],
        isSlower = was !== undefined && now > was * SLOWER && now > was + LEAST;
      if (isSlower) slower.push(`${name}, ${what}`);
      rows.push([name, what, ...(was === undefined ? [] : [msText(was)]), msText(now), ...(was === undefined ? [] : [`${(now / was).toFixed(2)}×${isSlower ? " slower" : ""}`])]);
      console.log(rows.at(-1).join(" | "));
    }
  }
} finally {
  await browser.close();
  for (const dir of sites) fs.rmSync(dir, { recursive: true, force: true });
  if (other) run("git", ["worktree", "remove", "--force", other], HERE);
}
const end = slower.length ? `Clearly slower than ${values.against}: ${slower.join("; ")}.` : other ? `Nothing is clearly slower than ${values.against}.` : "";
console.log("\n" + end);
// GitHub shows this on the page of the run.
if (process.env.GITHUB_STEP_SUMMARY) {
  const head = ["Factory", "What", ...(other ? [values.against] : []), "Here", ...(other ? ["Change"] : [])],
    table = [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n\n${end}\n`);
}
process.exit(slower.length ? 1 : 0);
