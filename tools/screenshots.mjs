/**
 * If the page looks the same here as in another commit. It builds both, does the same in both (screenshot-steps.mjs), takes a screenshot after
 * each step, and compares them pixel by pixel. No test runs this, because a new feature changes screenshots on purpose.
 *
 * npm run screenshots -- --against origin/master          what differs goes to screenshots/: before, after, and the difference in red
 * npm run screenshots -- --against origin/master details  only the stories with this word in their name
 * npm run screenshots -- --unseen                         the style rules of this folder that no screenshot shows. All screenshots go to screenshots/
 *
 * It ends with 1 if something looks different, and with 2 if a step does not work.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { folder, launch, open } from "./browser.mjs";
import { build, checkOut, HERE, remove } from "./other-commit.mjs";
import { SIZES, STORIES } from "./screenshot-steps.mjs";
import { markRules, rulesNow } from "./style-rules.mjs";

const OUT = path.join(HERE, "screenshots"),
  /** How often it looks if the page stands still, before it gives up. */
  LOOKS = 100;
const { values, positionals } = parseArgs({ allowPositionals: true, options: { against: { type: "string" }, unseen: { type: "boolean", default: false } } });
if (!values.against === !values.unseen) throw new Error("Use one of --against <commit> and --unseen.");
const jobs = STORIES.filter((s) => !positionals.length || positionals.some((w) => s.name.includes(w))).flatMap((story) => story.sizes.map((size) => ({ story, size })));
if (!jobs.length) throw new Error(`There is no story with ${positionals.join(" or ")}. There are ${STORIES.map((s) => s.name).join(", ")}.`);

/** A screenshot once nothing moves anymore. Without this, the next step can come before the layout, and then the camera ends somewhere else. */
async function still(page) {
  let last;
  for (let i = 0; i < LOOKS; i++) {
    await page.waitForFunction(() => !document.querySelector("[aria-busy=true], [data-coming]"));
    await page.evaluate(() => document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))))));
    const now = await page.screenshot({ animations: "disabled", caret: "hide" });
    if (last?.equals(now)) return now;
    last = now;
    await page.waitForTimeout(50);
  }
  throw new Error("The page does not stand still.");
}

/** All screenshots of one story in one size, by the names of the steps. */
async function shoot(browser, site, { story, size }, seen) {
  const shots = new Map(),
    { page, errors, close } = await open(browser, folder(site), {
      ...SIZES[size],
      timeout: 10000,
      before: story.plan && `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(story.plan))}`,
    });
  let step = "start",
    error;
  const shot = async (name) => {
    step = name;
    if (shots.has(name)) throw new Error("Two steps have this name.");
    shots.set(name, await still(page));
    if (seen) for (const rule of await page.evaluate(rulesNow)) seen.add(rule);
  };
  try {
    if (seen) await page.evaluate(markRules);
    await still(page);
    await story.steps({ page, size, shot, still: () => still(page) });
  } catch (e) {
    error = `after "${step}": ${String(e).split("\n").slice(0, 3).join(" ")}`;
  }
  if (errors.length) error ??= errors.join("\n");
  await close();
  return { shots, error };
}

/** Do this for all in a list, with as many at the same time as the computer can draw. */
async function each(list, f) {
  const rest = [...list];
  await Promise.all(Array.from({ length: Math.max(2, os.availableParallelism()) }, async () => { while (rest.length) await f(rest.shift()); })); // prettier-ignore
}

/** Some systems and GitHub allow no ":" in the name of a file. */
const fileOf = (name) => path.join(OUT, `${name.replaceAll(":", "")}.png`);
/** Save both, and where they differ. */
function save(name, before, after) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = (what) => fileOf(`${name}, ${what}`);
  if (before) fs.writeFileSync(file("before"), before);
  if (after) fs.writeFileSync(file("after"), after);
  if (!before || !after) return before ? "gone" : "new";
  const [a, b] = [before, after].map((p) => PNG.sync.read(p));
  if (a.width !== b.width || a.height !== b.height) return "another size";
  const difference = new PNG(a),
    n = pixelmatch(a.data, b.data, difference.data, a.width, a.height, { threshold: 0, includeAA: true });
  fs.writeFileSync(file("difference"), PNG.sync.write(difference));
  return `${n} pixels`;
}

const other = values.against && checkOut(values.against),
  sites = [],
  failed = [],
  changed = [],
  seen = values.unseen ? new Set() : undefined,
  start = Date.now();
let count = 0;
fs.rmSync(OUT, { recursive: true, force: true });
// Without this, Chromium draws only the part of the page that changed, and the edge of that part can get a color that is slightly different each time.
const browser = await launch("--disable-partial-raster");
try {
  // Without changes to the styles, their rules have the same texts as in the files.
  for (const dir of [other, HERE].filter(Boolean)) sites.push(build(dir, ...(seen ? ["--minify", "false"] : [])));
  await each(jobs, async (job) => {
    const name = `${job.story.name}, ${job.size}`,
      [now, was] = [await shoot(browser, sites.at(-1), job, seen), other && (await shoot(browser, sites[0], job))];
    count += now.shots.size;
    if (now.error) failed.push(`${name}, ${now.error}`);
    if (!was) {
      fs.mkdirSync(OUT, { recursive: true });
      for (const [step, png] of now.shots) fs.writeFileSync(fileOf(`${name}, ${step}`), png);
      return;
    }
    // The other commit can lack what a new step needs.
    if (was.error && !now.error) console.log(`In ${values.against}, ${name}, ${was.error}`);
    for (const step of new Set([...was.shots.keys(), ...now.shots.keys()])) {
      const [before, after] = [was.shots.get(step), now.shots.get(step)];
      if (!before || !after || !before.equals(after)) changed.push(`${name}, ${step}: ${save(`${name}, ${step}`, before, after)}`);
    }
  });
  if (seen) await unseen();
} finally {
  await browser.close();
  for (const dir of sites) fs.rmSync(dir, { recursive: true, force: true });
  if (other) remove(other);
}

/** The rules of our own files that are on no screenshot. */
async function unseen() {
  const page = await browser.newPage(),
    files = fs.globSync(["src/**/*.css", "packages/*/src/**/*.css"], { cwd: HERE });
  for (const file of files) {
    // The browser writes each selector in one way, thus also those of the files.
    await page.setContent(`<style>${fs.readFileSync(path.join(HERE, file), "utf8").replace(/@import[^;]+;/g, "")}</style>`);
    const rules = await page.evaluate(markRules),
      left = rules.filter((r) => !seen.has(r));
    if (rules.length) console.log(`${file}: ${rules.length - left.length} of ${rules.length} rules are on a screenshot.${left.map((r) => `\n  ${r}`).join("")}`);
  }
}

const time = `${count} screenshots in ${((Date.now() - start) / 1000).toFixed(0)} s`,
  end = [
    ...failed.map((f) => `PROBLEM: ${f}`),
    ...changed.sort(),
    values.unseen
      ? `${time}.`
      : changed.length
        ? `${changed.length} differ from ${values.against}, of ${time}. They are in screenshots/.`
        : `All are equal to ${values.against}: ${time}.`,
  ];
console.log(end.join("\n"));
// GitHub shows this on the page of the run.
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${end.at(-1)}\n\n${end.slice(0, -1).map((l) => `- ${l}`).join("\n")}\n`); // prettier-ignore
process.exit(failed.length ? 2 : changed.length ? 1 : 0);
