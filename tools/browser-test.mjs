// Opens the built app in a real browser. With words after the command, only the visits with one of them in their name run.
// With --group, only the visits of one group in groups.mjs run.
//
//   npm run build && node tools/browser-test.mjs phone
//   npm run build && node tools/browser-test.mjs --group storage
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Factory, Plan, Item } from "satisfactory-engine/factory";
import { folder, launch, open } from "./browser.mjs";
import { groupOf, names } from "./groups.mjs";
import { machineKey, usualMachine } from "../src/machines.ts";
import { mineKey } from "../src/mines.ts";
import { DEPOT, SINK, STORAGE } from "../src/sinks.ts";
import { elevatorKey } from "../src/elevator.ts";

const ROOT = path.resolve(import.meta.dirname, ".."),
  files = folder(path.join(ROOT, "dist")),
  fixture = (f) => path.join(ROOT, "test/fixtures", f),
  /** What failed, and when. */
  // TODO: keep only the texts again, and take the time out with tools/touches.mjs, once https://github.com/nixpulvis/satisfactory-composer/issues/163 is solved.
  problems = [];
const check = (what, ok) => {
  console.log(ok ? "ok:" : "PROBLEM:", what);
  if (!ok) problems.push({ what, at: Date.now() });
};
/** The number of colors in the picture of a model. An empty one has one or two. */
const colors = (page, q) =>
  page.evaluate((q) => {
    const c = document.querySelector(q),
      { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    return new Set(new Uint32Array(data.buffer)).size;
  }, q);
/** If the 3D view of the app draws a model. The picture comes a moment after the layout, and on a slow computer later. */
const drawsModel = async (page) => {
  await placed(page);
  for (let i = 0; i < 100; i++) {
    if ((await colors(page, "#view canvas")) > 20) return true;
    await page.waitForTimeout(100);
  }
  return false;
};
// The keys for copy, paste, undo and choose all use ControlOrMeta, which is Cmd on a Mac. There, Ctrl+V pastes nothing and Ctrl+A goes to the start of a field.
const { values, positionals: only } = parseArgs({ options: { group: { type: "string" } }, allowPositionals: true });
if (values.group !== undefined && !names.includes(values.group)) throw new Error(`There is no group "${values.group}". The groups are ${names.join(", ")}.`);
const browser = await launch();
/** Without a graphics card, each page draws 3D with the processor. If too many are open at the same time, one of them can wait so long that its test gives up. */
const MOST = Math.max(2, os.availableParallelism());
let free = MOST;
const waiting = [];
const visit = async (what, address, options, f) => {
  if (only.length && !only.some((w) => what.includes(w))) return;
  if (values.group && groupOf(what) !== values.group) return;
  if (free) free--;
  else await new Promise((go) => waiting.push(go));
  try {
    await visitNow(what, address, options, f);
  } finally {
    // The place goes to the next one.
    if (waiting.length) waiting.shift()();
    else free++;
  }
};
const visitNow = async (what, address, options, f) => {
  let s;
  try {
    // Only a page that hangs needs this long. The usual 30 seconds can be too few on a slow computer.
    s = await open(browser, files, { address: "http://site.test/" + address, timeout: 90000, ...options });
  } catch (e) {
    // The other visits go on.
    check(`${what}: the page loads: ${String(e).split("\n")[0]}`, false);
    return;
  }
  // TODO: take this out with tools/touches.mjs, once https://github.com/nixpulvis/satisfactory-composer/issues/163 is solved.
  const before = problems.length;
  try {
    await f(s.page);
  } catch (e) {
    check(`${what}: ${String(e).split("\n")[0]}`, false);
    // What Playwright waited for.
    console.log(String(e));
  }
  // TODO: take this out with tools/touches.mjs, once https://github.com/nixpulvis/satisfactory-composer/issues/163 is solved.
  // Visits run at the same time, and the texts of most of them start with their name.
  const failed = problems.slice(before).filter((p) => p.what.startsWith(what.split(" ")[0]) || p.what.startsWith(what.split(" ").at(-1)));
  if (s.touches && failed.length) console.log((await s.touches(failed)).join("\n"));
  check(`${what}: no errors ${s.errors.join(" ")}`, !s.errors.length);
  check(`${what}: asks no other site for anything ${s.blocked.join(" ")}`, !s.blocked.length);
  await s.close();
};
/** The colors of the balls in the 3D view: of the inputs, and of the outputs. */
const BLUE = [111, 177, 255],
  ORANGE = [250, 149, 73];
/** Where a ball of this color is in the 3D view, once it stands still. On a slow computer, the layout and the camera can move it for some time. */
const ballOf = async (page, rgb) => {
  const now = () =>
    page.evaluate(([r, g, b]) => {
      const c = document.querySelector("#view canvas"),
        { data, width, height } = c.getContext("2d").getImageData(0, 0, c.width, c.height),
        q = c.getBoundingClientRect(),
        l = [];
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 30) l.push(i / 4);
      const at = l[l.length >> 1];
      return at && { x: q.left + ((at % width) / width) * q.width, y: q.top + (Math.floor(at / width) / height) * q.height };
    }, rgb);
  let last,
    same = 0;
  for (let i = 0; i < 100; i++) {
    const at = await now();
    same = at && last && at.x === last.x && at.y === last.y ? same + 1 : 0;
    if (same === 5) return at;
    last = at;
    await drawn(page, 150);
  }
  throw new Error("The ball in the 3D view does not stand still, or there is none.");
};
/** Wait until the layout is there: the page works it out beside all else. */
const placed = async (page) => {
  // A number that a person typed goes in the plan a moment after the field loses the focus.
  await page.evaluate(() => new Promise((done) => setTimeout(done)));
  await page.waitForSelector("#model:not([aria-busy=true], [data-coming])", { state: "attached", timeout: 60000 });
};
/** Set the slider in the settings of Reflow, close them, and press Here. */
const setSpread = async (page, v) => {
  await page.click("#reflow-name");
  await page.locator("#spread").fill(v);
  await page.keyboard.press("Escape");
  await page.click("#reflow-here");
};
/** While window.held is a list, the answers of the worker wait in it. Thus a test can look at the busy page, however fast the computer is. */
const holdWorker = () => {
  const Real = window.Worker;
  window.Worker = class extends Real {
    set onmessage(f) {
      this.addEventListener("message", (e) => (window.held ? window.held.push(() => f(e)) : f(e)));
    }
  };
  window.release = () => {
    const list = window.held;
    window.held = undefined;
    list.forEach((f) => f());
  };
};
/** The count and the clock speed in the details, also if the page works them out: "3 at 87.5%". */
const sizeOf = (page) => page.evaluate(() => ["limit", "clock"].map((id) => ((i) => i.value || i.placeholder)(document.getElementById(id))).join(" at ") + "%");
/** The title of the open details. That of an outpost is a field. */
const titleOf = (page) => page.evaluate(() => [...document.querySelectorAll("#details h2")].map((h) => h.querySelector("input")?.value ?? h.textContent).join());
/** Safari offers the contacts of the person in a field with "name" in its texts or its id. It does this also with autocomplete off. */
const noContacts = async (page, what, field) => {
  const said = await page.locator(field).evaluate((e) => [e.id, e.getAttribute("name"), e.placeholder, e.ariaLabel, e.title].join(" "));
  check(`${what}: Safari sees no field for a person's name: ${said}`, !/name/i.test(said));
};
/** Give the outpost that is chosen a name. */
const rename = async (page, name) => {
  await page.click("#outpost-title");
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  // The page changes the plan a moment after the field loses the focus.
  await page.locator(".card.outpost.on", { hasText: name }).waitFor();
};
/** The details have two halves: "Plan" and "Build". */
const half = (page, name) => page.click(`#half-${name}`);
/** Wait until the page has drawn after a change of size. The views follow their size only with a frame, and a busy computer can need long for one. */
const drawn = async (page, time) => {
  await page.waitForTimeout(time);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))));
};
/** Close the plan that shows, or another one, and say yes to the question. The tab goes a moment after that. */
const closePlan = async (page, which = ".tab:has([aria-current]) .close") => {
  const cross = await page.locator(which).last().elementHandle();
  await cross.click();
  await page.click(".sure [value=close]");
  await page.waitForFunction((c) => !c.isConnected, cross);
};
/** The example without its outpost, for the visits that need each blueprint of it in the graph. */
const flatExample = async (page) => {
  await page.click("#example");
  await placed(page);
  await page.locator(".card.outpost .name").click({ button: "right" });
  await page.getByRole("button", { name: "Take apart" }).click();
  for (const id of ["#arrange", "#reflow-here"]) await page.click(id);
  await placed(page);
};
/** A click only chooses. A right click, or the button in the corner, opens the details. */
const showsDetails = (page) => page.locator("#details").isVisible();
/** The texts of some elements, each with its color if it is green or red: "+75 MW green". */
const colored = (page, selector) =>
  page.locator(selector).evaluateAll((l) => {
    const names = { "rgb(127, 220, 146)": " green", "rgb(255, 129, 120)": " red" };
    return l.map((e) => e.innerText + (names[getComputedStyle(e).color] ?? ""));
  });
/** Open the details of what is chosen, such as what the page just added, if they are not open already. */
const openDetails = async (page) => (await showsDetails(page)) || page.click("#more");
/** Remove all that is in the plan. The plan itself stays. */
const removeCards = async (page) => {
  while (await page.evaluate(() => document.querySelector("#close").checkVisibility())) await page.click("#close");
  for (let n = await page.locator(".card").count(); n; n--) {
    await page.locator(".card .name").first().click();
    await page.keyboard.press("Delete");
    await page.waitForFunction((n) => document.querySelectorAll(".card").length < n, n);
  }
};
/** The rows of the open list with a text. They can be in another tab, and then this opens it. */
const rowsWith = async (page, hasText) => {
    const rows = page.locator(".choices button:visible", { hasText }),
      tabs = page.locator(".chooser .halves button:enabled");
    // The list of a file opens when the file is read.
    await page.waitForSelector(".choices button");
    for (let i = 0; !(await rows.count()) && i < (await tabs.count()); i++) await tabs.nth(i).click();
    return rows;
  },
  /** The rows of all tabs of the open list. */
  allRows = async (page, what = "button") => {
    const all = await page.locator(`.chooser:not(.tabbed) .choices ${what}, .choices.above ${what}`).allInnerTexts();
    for (const tab of await page.locator(".chooser .halves > button:enabled, .chooser .split > * + button:enabled").all()) {
      await tab.click();
      all.push(...(await page.locator(`.choices:not(.above) ${what}`).allInnerTexts()));
    }
    return all;
  };
/** What several visits do with the page of the app. */
const toolsOf = (page) => {
  const text = (id) => page.locator(id).innerText(),
    // The numbers show on a press, and only if nothing is chosen. This reads all of them, and closes them again.
    total = async () => {
      await shut();
      await page.click("#way [aria-current]");
      await page.evaluate(() => document.querySelectorAll("#total details:not(#unlocks *)").forEach((d) => (d.open = true)));
      const plan = await text("#total");
      await half(page, "Build");
      const t = plan + "\n" + (await text("#total"));
      await half(page, "Plan");
      await shut();
      return t;
    },
    shut = async () => {
      while (await page.locator("#close").isVisible()) await page.click("#close");
      await page.waitForTimeout(100);
    },
    // Add a blueprint with the button.
    add = async (name) => {
      await page.click("#add");
      await page.keyboard.type(name);
      await page.locator(".choices b", { hasText: new RegExp(`^${name}$`) }).click();
      await openDetails(page);
    },
    clear = () => removeCards(page),
    press = (name) => page.locator(".card .name", { hasText: name }).click({ button: "right" }),
    more = async () => (await openDetails(page), page.evaluate(() => document.querySelectorAll("#chosen details").forEach((d) => (d.open = true)))),
    saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
    card = (name) => page.locator(".card", { hasText: name }),
    pull = async (from, x, y) => {
      // The views get another size when the details open.
      await drawn(page, 100);
      const q = await from.boundingBox();
      await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.up();
    },
    sums = async () => (await total()).split(/^(?:Belts|Blueprints)$/m)[0].split(/^Outputs$/m)[1],
    drop = async (from, to) => {
      await drawn(page, 100);
      const q = await to.boundingBox();
      await pull(from, q.x + 60, q.y + 10);
    };
  return { text, total, shut, add, clear, press, more, saved, card, pull, sums, drop };
};
/** Put the cards in order, with all of them in sight for a drag. Arrange alone keeps the view if something is chosen. */
const spaced = async (page) => {
  await page.click("#arrange");
  if (await page.locator("#fit").isVisible()) await page.click("#fit");
  await drawn(page, 100);
};
/** Copy and paste what is chosen, without the clipboard. All pages share that one, thus only the visit "app" uses it. */
const copyHere = (page) =>
  page.evaluate(() => {
    const clipboardData = new DataTransfer(),
      fire = (type) => document.body.dispatchEvent(new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true }));
    fire("copy");
    fire("paste");
  });
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/** A mine that can make more than its smelter needs, with a container for the rest. */
const signsPlan = {
  composer: 1,
  drawn: true,
  places: [
    { id: "mine", source: mineKey(Item.of("Desc_OreCopper"), "normal", "MinerMk2"), at: [0, 0, 0], turns: 0, node: [0, 0], limit: 1, clock: 1 },
    { id: "smelter", source: "machine:Recipe_IngotCopper", at: [60, 0, 0], turns: 0, node: [330, 0], limit: 1 },
    { id: "container", source: STORAGE, at: [60, 0, 60], turns: 0, node: [330, 230] },
  ],
  links: ["smelter", "container"].map((to) => ({ id: to, from: "mine", fromPort: "", to, toPort: "", item: "Desc_OreCopper" })),
};
/** Two smelters for a container in an outpost, whose input takes at least 1/min. */
const ratePlan = {
  composer: 1,
  drawn: true,
  outposts: [{ id: "store", name: "Store", node: [330, 0], rates: { in: { Desc_IronIngot: 1 } }, signs: { "in Desc_IronIngot": ">" } }],
  places: [
    { id: "smelter", source: "machine:Recipe_IngotIron", x: 0, y: 0, z: 0, turn: 0, node: [0, 0], limit: 2, clock: 1 },
    { id: "box", source: "storage", x: 60, y: 0, z: 0, turn: 0, node: [0, 0], in: "store" },
    { id: "depot", source: "depot", x: 90, y: 0, z: 0, turn: 0, node: [330, 0], in: "store" },
  ],
  links: [
    ["smelter", "box"],
    ["box", "depot"],
  ].map(([from, to]) => ({ id: to, from, fromPort: "", to, toPort: "", item: "Desc_IronIngot" })),
};
/** A mine whose nodes give 1,200/min at the most, for a smelter. */
const overPlan = {
  composer: 1,
  drawn: true,
  places: [
    { id: "mine", source: "mine:Desc_OreCopper normal MinerMk2", x: 0, y: 0, z: 0, turn: 0, node: [0, 0], limit: 10, clock: 1 },
    { id: "smelter", source: "machine:Recipe_IngotCopper", x: 60, y: 0, z: 0, turn: 0, node: [330, 0] },
  ],
  links: [{ id: "ore", from: "mine", fromPort: "", to: "smelter", toPort: "", item: "Desc_OreCopper" }],
};
/** A smelter for plates, and for rods that are on standby. */
const lockPlan = {
  composer: 1,
  drawn: true,
  places: [
    { id: "smelter", source: "machine:Recipe_IngotIron", x: 0, y: 0, z: 0, turn: 0, node: [0, 0], clock: 1 },
    { id: "plates", source: "machine:Recipe_IronPlate", x: 60, y: 0, z: 0, turn: 0, node: [330, 0], goal: { item: "Desc_IronPlate", rate: 50 } },
    { id: "rods", source: "machine:Recipe_IronRod", x: 60, y: 0, z: 60, turn: 0, node: [330, 230], limit: 3, standby: true },
  ],
  links: ["plates", "rods"].map((to) => ({ id: to, from: "smelter", fromPort: "", to, toPort: "", item: "Desc_IronIngot" })),
};
/** One of each kind that has details: machines with and without numbers, mines, storage with rates, a sink, a Space Elevator, and outposts with rates. */
const everyPlan = (() => {
  const place = (id, source, x, y, more) => ({ id, source, x: x * 60, y: 0, z: y * 60, turn: 0, node: [x * 330, y * 230], ...more }),
    link = (from, to, item) => ({ id: `${from} ${to}`, from, fromPort: "", to, toPort: "", item }),
    [COPPER_ORE, IRON_ORE, COPPER, IRON] = ["Desc_OreCopper", "Desc_OreIron", "Desc_CopperIngot", "Desc_IronIngot"];
  return {
    composer: 1,
    drawn: true,
    outposts: [
      { id: "works", name: "Copper Works", node: [660, 230], rates: { in: { [COPPER_ORE]: 120 }, out: { [COPPER]: 45 } } },
      { id: "store", name: "Store", node: [990, 690], rates: { in: { [IRON]: 1 } }, signs: { [`in ${IRON}`]: ">" } },
      { id: "later", name: "Later", node: [990, 920], standby: true },
    ],
    places: [
      place("copper", mineKey(COPPER_ORE, "normal", "MinerMk2"), 0, 0),
      place("ingots", "machine:Recipe_IngotCopper", 1, 0, { in: "works" }),
      place("box", STORAGE, 2, 0, { fills: { [COPPER]: 15 }, asks: { [COPPER]: 45 } }),
      place("sink", SINK, 3, 0, { points: 180 }),
      place("iron", mineKey(IRON_ORE, "normal", "MinerMk2"), 0, 2),
      place("smelter", "machine:Recipe_IngotIron", 1, 2, { goal: { item: IRON, rate: 120 }, limit: 4, clock: 2.5 }),
      place("plates", "machine:Recipe_IronPlate", 2, 2, { clock: 1, signs: { clock: "=" } }),
      place("rods", "machine:Recipe_IronRod", 2, 3, { limit: 2, signs: { limit: "<" } }),
      place("elevator", elevatorKey(1), 3, 2, { minutes: 480 }),
      place("plating", "machine:Recipe_SpaceElevatorPart_1", 2, 4),
      place("kept", STORAGE, 0, 0, { in: "store" }),
      place("depot", DEPOT, 1, 0, { in: "store" }),
      place("spare", STORAGE, 0, 0, { in: "later" }),
    ],
    links: [
      link("copper", "ingots", COPPER_ORE),
      link("ingots", "box", COPPER),
      link("box", "sink", COPPER),
      link("iron", "smelter", IRON_ORE),
      link("smelter", "plates", IRON),
      link("smelter", "rods", IRON),
      link("smelter", "kept", IRON),
      link("kept", "depot", IRON),
      link("smelter", "spare", IRON),
      link("plates", "plating", "Desc_IronPlate"),
      link("plating", "elevator", "Desc_SpaceElevatorPart_1"),
    ],
  };
})();
/** Smelters for the plates of one outpost, and a container in another one, which is on standby. */
const builtPlan = {
  composer: 1,
  drawn: true,
  places: [
    { id: "mine", source: mineKey(Item.of("Desc_OreIron"), "normal", "MinerMk2"), x: 0, y: 0, z: 0, turn: 0, node: [0, 0], clock: 1 },
    { id: "smelter", source: "machine:Recipe_IngotIron", x: 60, y: 0, z: 0, turn: 0, node: [330, 0] },
    { id: "plates", source: "machine:Recipe_IronPlate", x: 120, y: 0, z: 0, turn: 0, node: [0, 0], in: "one", goal: { item: "Desc_IronPlate", rate: 50 } },
    { id: "store", source: STORAGE, x: 120, y: 0, z: 60, turn: 0, node: [0, 0], in: "two" },
  ],
  links: [
    { id: "ore", from: "mine", fromPort: "", to: "smelter", toPort: "", item: "Desc_OreIron" },
    ...["plates", "store"].map((to) => ({ id: to, from: "smelter", fromPort: "", to, toPort: "", item: "Desc_IronIngot" })),
  ],
  outposts: [
    { id: "one", name: "One", node: [660, 0], drawn: true },
    { id: "two", name: "Two", node: [660, 300], drawn: true, standby: true },
  ],
};
/** A mine feeds a smelter that needs 30/min and a container. A Dimensional Depot and a Space Elevator are not connected. */
const fullPlan = {
  composer: 1,
  drawn: true,
  places: [
    { id: "mine", source: mineKey(Item.of("Desc_OreIron"), "normal", "MinerMk2"), x: 0, y: 0, z: 0, turn: 0, node: [0, 0] },
    { id: "smelter", source: "machine:Recipe_IngotIron", x: 60, y: 0, z: 0, turn: 0, node: [330, 0], goal: { item: "Desc_IronIngot", rate: 30 } },
    { id: "store", source: STORAGE, x: 60, y: 0, z: 60, turn: 0, node: [330, 230] },
    { id: "depot", source: DEPOT, x: 0, y: 0, z: 120, turn: 0, node: [0, 460] },
    { id: "tower", source: elevatorKey(1), x: 120, y: 0, z: 60, turn: 0, node: [660, 0] },
  ],
  links: ["smelter", "store"].map((to) => ({ id: to, from: "mine", fromPort: "", to, toPort: "", item: "Desc_OreIron" })),
};
/** Two smelters make 60/min of ingots. The constructors for plates and those for rods could each take all of it, and each has a container. */
const evenPlan = {
  composer: 1,
  drawn: true,
  places: [
    { id: "smelter", source: "machine:Recipe_IngotIron", x: 0, y: 0, z: 0, turn: 0, node: [0, 0], limit: 2, clock: 1 },
    { id: "plates", source: "machine:Recipe_IronPlate", x: 60, y: 0, z: 0, turn: 0, node: [330, 0], limit: 2, clock: 1 },
    { id: "rods", source: "machine:Recipe_IronRod", x: 60, y: 0, z: 60, turn: 0, node: [330, 230], limit: 4, clock: 1 },
    { id: "one", source: STORAGE, x: 120, y: 0, z: 0, turn: 0, node: [660, 0] },
    { id: "two", source: STORAGE, x: 120, y: 0, z: 60, turn: 0, node: [660, 230] },
  ],
  links: [
    ["smelter", "plates", "Desc_IronIngot"],
    ["smelter", "rods", "Desc_IronIngot"],
    ["plates", "one", "Desc_IronPlate"],
    ["rods", "two", "Desc_IronRod"],
  ].map(([from, to, item]) => ({ id: to + from, from, fromPort: "", to, toPort: "", item })),
};
/** Two smelters whose ingots wait: those of iron at the input of an outpost, and those of copper at an outpost in it, whose container takes them from its input already. */
const waitingPlan = {
  composer: 1,
  drawn: true,
  manual: true,
  places: [
    { id: "iron", source: "machine:Recipe_IngotIron", x: 0, y: 0, z: 0, turn: 0, node: [0, 0], brings: { Desc_IronIngot: ["extra"] } },
    { id: "copper", source: "machine:Recipe_IngotCopper", x: 0, y: 0, z: 60, turn: 0, node: [0, 230], brings: { Desc_CopperIngot: ["stuck"] } },
    { id: "one", source: STORAGE, x: 60, y: 0, z: 0, turn: 0, node: [0, 0], in: "store", gets: { "any 1": "store" } },
    { id: "two", source: STORAGE, x: 60, y: 0, z: 60, turn: 0, node: [0, 0], in: "stuck", gets: { Desc_CopperIngot: "extra" } },
  ],
  links: [],
  outposts: [
    { id: "extra", name: "Extra", node: [390, 0], drawn: true },
    { id: "store", name: "Iron Storage", in: "extra", node: [0, 0], drawn: true },
    { id: "stuck", name: "Copper Storage", in: "extra", node: [0, 230], drawn: true },
  ],
};
await Promise.all([
  visit("app", "", {}, async (page) => {
    const { text, total, shut, add, clear, press, more } = toolsOf(page);
    await page.click("#add");
    await page.waitForFunction(() => document.querySelectorAll(".choices button").length > 50);
    await page.keyboard.press("Escape");
    await flatExample(page);
    await page.waitForTimeout(500);
    check("app: draws the example", await drawsModel(page));
    const plates = await page.locator("#view .lb").evaluateAll((l) => l.map((e) => e.firstChild.textContent));
    check(
      `app: the 3D labels name the blueprints, and no inputs or outputs: ${plates.join(", ")}`,
      plates.length === 11 && plates.includes("Rotor Assembler") && !plates.includes("Rotor"),
    );
    const far = () => page.locator("#view canvas").evaluate((c) => +c.dataset.cam.split(",")[2]),
      d = await far();
    await page.locator("#view canvas").hover();
    await page.mouse.wheel(0, -300);
    for (let i = 0; i < 50 && (await far()) >= d; i++) await page.waitForTimeout(100);
    check("app: the wheel zooms", (await far()) < d);
    await page.locator("[data-a=reset]").dispatchEvent("click");
    check("app: nothing covers the views at first", !(await page.locator("#details").isVisible()) && /^Plan 1\s+-382\.7 MW$/.test(await text("#way")));
    check("app: a net power below 0 is red", (await colored(page, "#way span")).join() === "-382.7 MW red");
    const sum = await total();
    // The details take a part of the page, and the views get the rest.
    await press("Motor Assembler");
    // The views get their new size a moment after the details open, and on a busy computer later.
    const free = await page
      .waitForFunction(
        () => {
          const box = (q) => document.querySelector(q).getBoundingClientRect(),
            side = box("#details").left;
          return box(".panes").width <= side + 1;
        },
        undefined,
        { timeout: 5000 },
      )
      .catch(() => {});
    check("app: the details cover nothing", !!free);
    check(
      "app: the example has the right numbers",
      [/19 blueprints/, /Motor\s+10\/min/, /Iron Ore\s+315\/min/, /Copper Ore\s+80\/min/, /Coal\s+90\/min/, /Rotor Assembler\s+at 92\.6%\s+−\s+0 of 9/].every((r) => r.test(sum)),
    );
    // A limit makes less.
    await press("Rotor Assembler");
    await page.fill("#limit", "3");
    await page.press("#limit", "Tab");
    await placed(page);
    check("app: a limit makes less", /Motor\s+3\.6\/min/.test(await total()));
    await page.click("#undo");
    check("app: undo", (await total()).includes("Iron Ore\n315/min"));
    // Remove with the keyboard, but not while the person types. And remove what only feeds a blueprint.
    const count = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.length);
    await press("Stator Assembler");
    await page.focus("#limit");
    await page.keyboard.press("Delete");
    check("app: the Delete key in a field removes nothing", (await count()) === 11);
    await page.locator("#limit").blur();
    await page.keyboard.press("Delete");
    check("app: the Delete key removes one", (await count()) === 10);
    check("app: what is left has work", !/Steel Pipe Constructor x4\s+0/.test(await total()));
    await page.click("#undo");
    await press("Stator Assembler");
    // The half that the person looks at stays from one blueprint to the next.
    check("details: the settings are in Plan", (await page.isVisible("#limit")) && !(await page.isVisible("#changes")));
    await half(page, "Build");
    check(
      "details: what to change comes after the buildings",
      await page.evaluate(() => !!(document.querySelector("#all-buildings").compareDocumentPosition(document.querySelector("#changes")) & Node.DOCUMENT_POSITION_FOLLOWING)),
    );
    check("details: what to change is in Build", (await page.isVisible("#changes")) && !(await page.isVisible("#limit")));
    await press("Rotor Assembler");
    check("details: Build stays open for the next blueprint", (await page.isVisible("#place")) && !(await page.isVisible("#limit")));
    await half(page, "Plan");
    const tops = await page.locator(".actions button").evaluateAll((l) => l.map((b) => b.offsetTop));
    check(
      `details: the buttons are in lines of two, and Remove is alone: ${tops}`,
      tops.length === 7 && [0, 2, 4].every((i) => tops[i] === tops[i + 1]) && tops[1] < tops[2] && tops[3] < tops[4] && tops[5] < tops[6],
    );
    check("details: tell the machines and the power", (await sizeOf(page)) === "9 at 92.6%" && /54 machines, -158\.4 MW/.test(await text("#chosen")));
    // The keys on the buttons.
    await page.keyboard.press("b");
    check("keys: B opens Build", await page.isVisible("#place"));
    await page.keyboard.press("p");
    check("keys: P opens Plan", await page.isVisible("#limit"));
    const turns = () =>
      page.evaluate(() =>
        JSON.parse(localStorage["satisfactory-composer"])
          .places.map((p) => p.turns)
          .join(),
      );
    const straight = await turns();
    await page.keyboard.press("r");
    await placed(page);
    check("keys: R rotates", (await turns()) !== straight);
    await page.click("#undo");
    // Copy and paste, with the clipboard of the computer. Only this visit uses it, because all of them share it.
    const places = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.length),
      reach = async (n) => {
        for (let i = 0; i < 50 && (await places()) !== n; i++) await page.waitForTimeout(100);
        return (await places()) === n;
      };
    await page.keyboard.press("c");
    await page.keyboard.press("ControlOrMeta+c");
    check("paste: a copy adds nothing", (await count()) === 11 && (await text("#hint")) === "Copied Rotor Assembler");
    await page.keyboard.press("ControlOrMeta+v");
    check("paste: Ctrl+V adds the copy", (await reach(12)) && (await count()) === 12 && /Rotor Assembler/.test(await text("#chosen h2")));
    await page.keyboard.press("ControlOrMeta+x");
    check("cut: Ctrl+X removes it", (await reach(11)) && (await count()) === 11 && (await text("#hint")) === "Cut Rotor Assembler");
    await page.keyboard.press("ControlOrMeta+v");
    check("cut: and Ctrl+V brings it back", (await reach(12)) && /Rotor Assembler/.test(await text("#chosen h2")));
    await page.click("#more");
    await page.click("#cut");
    check("cut: the button does the same", (await reach(11)) && (await text("#hint")) === "Cut Rotor Assembler");
    await page.click("#undo");
    check("cut: Undo brings it back", await reach(12));
    for (let i = 0; i < 3; i++) await page.click("#undo");
    check("cut: and all is as before", await reach(11));
    // Two that are connected, with the button, into another plan.
    await press("Coal Mine");
    await page.locator(".card .name", { hasText: "Steel Ingot Foundry" }).click({ modifiers: ["Shift"] });
    await page.click("#copy");
    check("paste: the button adds nothing, and the page says how many it copied", (await count()) === 11 && (await text("#hint")) === "Copied 2 items");
    await page.click("#new-plan");
    await page.waitForFunction(() => !document.querySelector(".card"));
    await page.keyboard.press("ControlOrMeta+v");
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 2);
    await placed(page);
    check("paste: two go to another plan with their connection", (await page.locator(".hit").count()) === 1 && (await drawsModel(page)));
    await page.keyboard.press("ControlOrMeta+v");
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 4);
    await placed(page);
    check("paste: the next ones stand in nothing else", !(await page.locator(".card.warned").count()) && (await page.locator(".hit").count()) === 2);
    const boxes = await page.locator(".card").evaluateAll((l) => l.map((c) => c.getBoundingClientRect().toJSON()));
    check(
      "paste: no card covers another",
      boxes.every((a, i) => boxes.slice(i + 1).every((b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)),
    );
    // In a field, the keys are for the text.
    await page.click("#add");
    await noContacts(page, "add", ".chooser [type=search]");
    await page.keyboard.press("ControlOrMeta+v");
    check("paste: a field takes the text itself", (await page.locator(".card").count()) === 4 && /composer/.test(await page.locator(".chooser input").first().inputValue()));
    await page.keyboard.press("Escape");
    await closePlan(page);
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 11);
    await page.click("#add");
    await page.keyboard.type("cpt");
    await page.keyboard.press("Escape");
    await press("Stator Assembler");
    await page.locator("#limit").pressSequentially("c");
    check("keys: letters in a field or a list press nothing", (await count()) === 11);
    await page.click("#remove-all");
    check("app: removes what only feeds it", (await count()) === 4);
    await page.click("#undo");
    // Disconnect, and send an item to a new blueprint.
    await press("Motor Assembler");
    await page.locator("#chosen .off").first().click();
    check("app: disconnects", /Rotor\s+20\/min/.test((await total()).split(/^Inputs$/m)[1]));
    await page.click("#undo");
    await press("Motor Assembler");
    await page.locator("[id='connect-Desc_Motor']").click();
    await (await rowsWith(page, /^Modular Engine Manufacturer/)).click();
    check("app: adds the next step", (await count()) === 12 && /Modular Engine/.test(await page.locator("#chosen h2").innerText()));
    await page.click("#undo");
    check("app: undo after all that", (await total()).includes("19 blueprints"));
    await page.keyboard.press("Escape");

    // The plan is still there after a reload.
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 11);
    check("app: keeps the plan", /Iron Ore\s+315\/min/.test(await total()));

    // A file of the game, two blueprints from the list, and a connection in the 3D view.
    await clear();
    await page.setInputFiles("#file", fixture("container-and-belts.sbp"));
    check("app: a blueprint without machines says so", (await page.locator(".choices button", { hasText: "container-and-belts" }).innerText()).includes("Makes nothing"));
    await (await rowsWith(page, "container-and-belts")).click();
    check("app: places a blueprint of the game", (await text("#chosen")).includes("container-and-belts"));
    await clear();
    await add("Iron Ingot Smelter");
    await add("Iron Plate Constructor x4");
    await page.fill("#goal", "160");
    await page.press("#goal", "Tab");
    await placed(page);
    await page.locator("[id='connect-Desc_IronIngot']").click();
    await (await rowsWith(page, "Iron Ingot Smelter")).first().click();
    check("app: a connection feeds the plates", /Iron Ore\s+240\/min/.test(await total()) && /Iron Ingot Smelter\s+at 100%\s+−\s+0 of 2/.test(await total()));
  }),
  visit("graph", "", {}, async (page) => {
    const { total, add, clear, saved, card, pull } = toolsOf(page);
    await add("Iron Ingot Smelter");
    // The dots of the graph keep their places among the cards at each size: the middle of each dot is where the view says.
    const dotsOff = () =>
        page.evaluate(() => {
          const c = document.querySelector("#graph .dots"),
            [X, Y, K] = document
              .querySelector("#graph .layer")
              .style.transform.match(/-?[\d.]+(e-?\d+)?/g)
              .map(Number),
            { data } = c.getContext("2d").getImageData(0, 0, c.width, c.height);
          let gap = 28 * K,
            worst = 0,
            count = 0;
          while (gap < 28) gap *= 2;
          for (let x = X + gap * Math.ceil((4 - X) / gap); x < c.width - 4; x += gap)
            for (let y = Y + gap * Math.ceil((4 - Y) / gap); y < c.height - 4; y += gap) {
              let [m, sx, sy] = [0, 0, 0];
              for (let i = Math.round(x) - 4; i < Math.round(x) + 4; i++)
                for (let j = Math.round(y) - 4; j < Math.round(y) + 4; j++) {
                  const a = data[(j * c.width + i) * 4 + 3];
                  [m, sx, sy] = [m + a, sx + a * (i + 0.5), sy + a * (j + 0.5)];
                }
              worst = m ? Math.max(worst, Math.hypot(sx / m - x, sy / m - y)) : Infinity;
              count++;
            }
          return count > 20 ? worst : Infinity;
        }),
      offs = [];
    await page.locator("#graph").hover();
    for (const turn of [-100, -100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100]) {
      await page.mouse.wheel(0, turn);
      await page.waitForTimeout(50);
      offs.push(await dotsOff());
    }
    // Smooth edges make up to a quarter of a pixel, which depends on the computer. Dots on full pixels would be 0.7 off.
    check(`graph: the dots stay in place while zooming: ${Math.max(...offs).toFixed(2)} pixels`, Math.max(...offs) < 0.35);

    // The graph: pull an input to an empty place, choose a blueprint, and give it a limit.
    const graph = await page.locator("#graph").boundingBox();
    await clear();
    await page.locator("#empty h1").dblclick();
    await page.keyboard.type("iron plate constructor x4");
    await page.keyboard.press("Enter");
    check("graph: a double click adds a blueprint", (await card("Iron Plate Constructor x4").count()) === 1);
    await pull(page.locator(".card .end.in i"), graph.x + 60, graph.y + 60);
    check(
      "graph: offers only what fits",
      (await allRows(page)).every((t) => /Ingot|^(Storage Container|Conveyor (Merger|Splitter)|Priority Merger|Smart Splitter)/i.test(t)),
    );
    await (await rowsWith(page, "Iron Ingot Smelter")).click();
    let p = await saved();
    check(
      "graph: a pull to an empty place adds and connects",
      p.places.length === 2 && p.links.length === 1 && p.links[0].from === "p2" && p.places[1].node[0] < p.places[0].node[0],
    );
    const smelter = card("Iron Ingot Smelter");
    await pull(smelter.locator(".end.out i"), graph.x + graph.width / 2, graph.y + graph.height - 70);
    await page.keyboard.type("iron rod constructor x4");
    await page.keyboard.press("Enter");
    // Neither end has a rate, so both grow with a limit on the first blueprint, until they use all ingots. Each belt gets the same, 180/min.
    await smelter.locator(".name").click({ button: "right" });
    await page.fill("#limit", "3");
    await page.press("#limit", "Tab");
    await placed(page);
    const made = await total();
    check(
      `graph: the ends use all that a limit permits: ${made}`,
      /at 100%/.test(await smelter.innerText()) && /Iron Rod\s+180\/min/.test(made) && /Iron Plate\s+120\/min/.test(made),
    );
    check("graph: a card has nothing to type in", !(await page.locator(".card input").count()));
    // Connect and disconnect two cards that are there.
    // The sum of the factory opened in the details, thus the graph has another size.
    await drawn(page, 200);
    const plates = await card("Iron Plate Constructor x4").locator(".name").boundingBox();
    await pull(smelter.locator(".end.out i"), plates.x + 60, plates.y + 10);
    check("graph: a second pull disconnects", (await saved()).links.length === 1);
    await pull(smelter.locator(".end.out i"), plates.x + 60, plates.y + 10);
    check("graph: a pull to a card connects", (await saved()).links.length === 2);
    await page.locator(".hit").first().dispatchEvent("pointerdown", { button: 0 });
    await page.keyboard.press("Delete");
    check("graph: the Delete key removes a connection", (await saved()).links.length === 1);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+y");
    check("graph: undo and redo with the keyboard", (await saved()).links.length === 1);
    const old = (await saved()).places[0].node;
    await pull(card("Iron Plate Constructor x4").locator(".name"), plates.x + 40, plates.y + 60);
    p = await saved();
    // The cursor says that a click works, and tells of the move only in a drag.
    const cursorAt = () =>
        page.evaluate(
          () => getComputedStyle([...document.querySelectorAll(".card")].find((c) => c.textContent.includes("Iron Plate Constructor x4")).querySelector(".name")).cursor,
        ),
      title = await card("Iron Plate Constructor x4").locator(".name").boundingBox(),
      rest = await cursorAt();
    await page.mouse.move(title.x + 20, title.y + 10);
    await page.mouse.down();
    await page.mouse.move(title.x + 60, title.y + 10, { steps: 4 });
    const inDrag = await cursorAt();
    await page.mouse.move(title.x + 20, title.y + 10, { steps: 4 });
    await page.mouse.up();
    check(`graph: the cursor in a drag: ${rest}, ${inDrag}`, rest === "pointer" && inDrag === "move" && (await cursorAt()) === "pointer");
    // Only the square starts a connection. The name of the item beside it is a part of the card.
    const before = p.places[0].node;
    await pull(card("Iron Plate Constructor x4").locator(".end.out span"), plates.x + 60, plates.y + 90);
    check("graph: the name of an item moves the card", (await saved()).places[0].node.join() !== before.join() && !(await page.isVisible(".choices")));
    check("graph: moves a card", p.places[0].node.join() !== old.join() && p.drawn);
    check("graph: a drag opens no details", !(await page.locator("#chosen").isVisible()));
    await card("Iron Plate Constructor x4").locator(".name").click({ button: "right" });
    check("graph: a click opens the details", await page.locator("#chosen").isVisible());
    // The details of a blueprint take the place of those of the factory, and closing them does not bring those back.
    await page.click("#close");
    await page.click("#way [aria-current]");
    await card("Iron Plate Constructor x4").locator(".end.out span").click();
    check("graph: a click on the name of an item opens the details", (await page.locator("#chosen h2").innerText()) === "Iron Plate Constructor x4");
    await page.click("#close");
    check("graph: closing them does not go back to the factory", !(await page.isVisible("#details")));
    await card("Iron Plate Constructor x4").locator(".name").click({ button: "right" });
    await page.click("#way [aria-current]");
    check("graph: the factory takes the place of a blueprint too", (await titleOf(page)) === "Plan 1" && !(await page.locator(".card.on").count()));
    // The keys still work after a press on a box.
    await half(page, "Build");
    await page.locator("#total [type=checkbox]").first().check();
    await page.keyboard.press("p");
    check("graph: the keys work after a check mark", !(await page.isVisible("#total [type=checkbox]")));
    await page.keyboard.press("ControlOrMeta+z");
    await page.click("#close");
  }),
  visit("outposts", "", {}, async (page) => {
    const { clear, more, saved, card, sums, drop } = toolsOf(page);
    // Outposts: group two blueprints, look inside, put one more in, and connect the outpost.
    await page.click("#example");
    await placed(page);
    check("outposts: the example has one", /Iron Ore\s+90[^]*Steel Pipe\s+60/.test(await card("Steel Works").innerText()) && (await page.locator(".card").count()) === 9);
    // The second press opens it, and then the empty graph is below the pointer.
    await card("Steel Works").locator(".name").dblclick();
    await page.waitForTimeout(300);
    check("outposts: a double-click opens it, and adds nothing", (await page.locator(".card").count()) === 5 && !(await page.locator(".chooser").count()));
    await page.keyboard.press("Escape");
    await clear();
    await flatExample(page);
    const numbers = await sums(),
      inside = async () => (await saved()).places.filter((q) => q.in === "o1").length;
    await card("Steel Ingot Foundry").locator(".name").click({ button: "right" });
    await card("Steel Pipe Constructor")
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    await page.keyboard.press("g");
    const title = page.locator(".details h2 input");
    check("outposts: a new one does not wait for a name", (await title.inputValue()) === "Outpost 1" && (await page.evaluate(() => !document.activeElement.closest("input"))));
    await title.click();
    await page.keyboard.type("Not this");
    await page.keyboard.press("Escape");
    check("outposts: Esc in the title keeps the old name", (await title.inputValue()) === "Outpost 1" && (await saved()).outposts[0].name === "Outpost 1");
    await rename(page, "Steel works");
    await noContacts(page, "outpost", "#details h2 input");
    const works = page.locator(".card.outpost");
    check("keys: G makes an outpost, and its title is the field for its name", (await saved()).outposts[0].name === "Steel works");
    check(
      "outposts: groups two blueprints",
      (await inside()) === 2 && (await page.locator(".card").count()) === 10 && /Steel works[^]*Coal\s+90[^]*Steel Pipe\s+60/.test(await works.innerText()),
    );
    // The line around the title has the color of the one around the card.
    const lines = () =>
        page.evaluate(() => [getComputedStyle(document.querySelector("#details h2 .kind")).boxShadow, getComputedStyle(document.querySelector(".card.on .outer")).stroke]),
      same = ([title, line]) => title.startsWith(line);
    const violet = await lines();
    await card("Rotor Assembler").locator(".name").click({ button: "right" });
    const blue = await lines();
    check(`outposts: the title has the line of the card, as that of a blueprint: ${[violet, blue].join(" / ")}`, same(violet) && same(blue) && violet[1] !== blue[1]);
    check("outposts: change no number", (await sums()) === numbers);
    await works.locator(".name").dblclick();
    check("outposts: show what goes out", (await page.locator(".card").count()) === 4 && /Steel Pipe\s+60/.test(await page.locator(".card.gate").last().innerText()));
    // The way back shows once in each view.
    const way = page.locator("#way"),
      ways = [];
    for (const v of ["both", "graph", "model"]) {
      await page.click(`#views [value="${v}"]`);
      ways.push((await way.isVisible()) && (await way.locator("b").allInnerTexts()).join(" "));
    }
    // Each step has its power, and a press on the last one opens its details.
    const powers = (await way.locator("span").allInnerTexts()).map(parseFloat);
    check(`outposts: the way back has the power of each level: ${powers}`, powers.length === 2 && powers[1] < 0 && powers[1] > powers[0]);
    await way.locator("[aria-current]").click();
    check("outposts: the last step opens the details of the outpost", (await titleOf(page)) === "Steel works");
    await page.click("#close");
    check(`outposts: each view has the way back: ${ways}`, ways.length === 3 && ways.every((w) => w === "Plan 1 Steel works"));
    // The color of its level is the same in the graph and in the way back, and an outpost in it has another one.
    const tone = (e) => e.evaluate((n) => getComputedStyle(n).getPropertyValue("--tone")),
      outer = await tone(way.locator("button").last());
    await page.click('#views [value="both"]');
    await card("Steel Ingot Foundry").locator(".name").click({ button: "right" });
    // Orange is for what is chosen. The open outpost is not.
    const edges = await way.locator("button").evaluateAll((all) => all.map((b) => getComputedStyle(b).borderColor));
    check(`outposts: the way back does not look chosen: ${edges}`, edges.length === 2 && edges[0] === edges[1]);
    await card("Steel Pipe Constructor")
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    await page.keyboard.press("g");
    await page.keyboard.press("Enter");
    const inner = await tone(works);
    await works.locator(".name").dblclick();
    check(`outposts: each level has its color: ${outer} ${inner}`, outer && inner && outer !== inner && (await tone(way.locator("button").last())) === inner);
    await way.locator("button").nth(1).click();
    await page.click("#undo");
    await page.click('#views [value="model"]');
    await way.locator("button").first().click();
    check("outposts: the way back works in the 3D view", (await way.locator("button").count()) === 1);
    await page.click('#views [value="both"]');
    check("outposts: an outer one has the same color as in the way back", (await tone(works)) === outer);
    await page.click('#views [value="model"]');
    await page.click('#views [value="graph"]');
    await drop(card("Iron Ingot Smelter").locator(".name"), works);
    check("outposts: a drag puts a blueprint in", (await inside()) === 3 && (await sums()) === numbers);
    // The Iron Ingot connection of the outpost goes away, and comes back.
    const ingots = works.locator(".end.out", { hasText: "Iron Ingot" }).locator("i");
    await drop(ingots, card("Rotor Assembler"));
    check("outposts: a pull disconnects", (await saved()).links.length === 10);
    await drop(works.locator(".end.out", { hasText: "Iron Ingot" }).locator("i"), card("Rotor Assembler"));
    check("outposts: a pull connects", (await saved()).links.length === 11 && (await sums()) === numbers);
    await works.locator(".name").click({ button: "right" });
    // R rotates all that is in it, and nothing else. Four times is all the way round.
    const spots = async () => (await saved()).places.map(({ id, in: level, at: [x, , z], turns }) => ({ id, level, at: [x, z, turns].join() })),
      before = await spots();
    await page.keyboard.press("r");
    await placed(page);
    const after = await spots();
    check(
      "outposts: R rotates all in it, and only that",
      after.every((q, i) => (q.at !== before[i].at) === (q.level === "o1")),
    );
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("r");
      await placed(page);
    }
    check("outposts: four times R changes nothing", JSON.stringify(await spots()) === JSON.stringify(before));
    check("outposts: rotating changes no number", (await sums()) === numbers);
    // Each outpost has its own step of the slider, and its Reflow moves nothing else.
    await page.click('#views [value="both"]');
    const step = () => page.inputValue("#spread"),
      slide = async (v) => {
        await setSpread(page, v);
        await placed(page);
      },
      only = (now, old, level) => now.every((q, i) => q.level === level || q.at === old[i].at) && now.some((q, i) => q.at !== old[i].at);
    await slide("1");
    const factory = await spots(),
      // The places in the outpost, from the first one of them.
      shape = (all) => {
        const own = all.filter((q) => q.level === "o1").map((q) => q.at.split(",").map(Number));
        return JSON.stringify(own.map(([x, z, turn]) => [x - own[0][0], z - own[0][1], turn]));
      };
    check("outposts: the slider of the factory keeps them as they are inside", shape(factory) === shape(before) && JSON.stringify(factory) !== JSON.stringify(before));
    const parts = async () => (await page.locator("#reflow .split").innerText()).replace(/\s+/g, " ");
    check(`outposts: Reflow has two parts: ${await parts()}`, (await parts()) === "Reflow Here + Nested");
    await page.click("#reflow-here");
    await placed(page);
    check("outposts: Reflow keeps them too", shape(await spots()) === shape(before));
    await page.click("#reflow-nested");
    await placed(page);
    check("outposts: Reflow all changes what is in them", shape(await spots()) !== shape(before));
    await page.click("#undo");
    await placed(page);
    check("outposts: Undo of Reflow all", JSON.stringify(await spots()) === JSON.stringify(factory));
    await works.locator(".name").dblclick();
    check(`outposts: a new one starts with the step of the factory: ${await step()}`, (await step()) === "2");
    check(`outposts: without another one in it, Reflow has one part: ${await parts()}`, (await parts()) === "Reflow Here" && !(await page.locator("#reflow-nested").isVisible()));
    await slide("4");
    const wide = await spots();
    check("outposts: the slider in one moves nothing else", only(wide, factory, "o1"));
    await slide("0");
    check("outposts: also to less space", only(await spots(), factory, "o1"));
    await page.click("#undo");
    await placed(page);
    check("outposts: Undo of Here keeps the setting", JSON.stringify(await spots()) === JSON.stringify(wide) && (await step()) === "0");
    await page.click("#undo");
    await placed(page);
    check("outposts: the next Undo is for the setting", JSON.stringify(await spots()) === JSON.stringify(wide) && (await step()) === "4");
    await way.locator("button").first().click();
    const steps = await saved();
    check(`outposts: the factory keeps its step: ${await step()}`, (await step()) === "1" && steps.spread === 1 && steps.outposts[0].spread === 4);
    // Reflow can be off for an outpost. Then + Nested leaves what is in it, and Here waits.
    const off = async () => {
      await page.click("#reflow-name");
      await page.click("#fixed");
      await page.keyboard.press("Escape");
    };
    await works.locator(".name").dblclick();
    await off();
    check(
      "outposts: Here and the slider wait while Reflow is off",
      (await page.locator("#reflow-here").isDisabled()) && (await page.locator("#spread").isDisabled()) && (await saved()).outposts[0].fixed === true,
    );
    await page.reload();
    await page.waitForSelector(".card");
    check("outposts: a reload keeps that it is off", (await saved()).outposts[0].fixed === true);
    if ((await way.locator("button").count()) > 1) await way.locator("button").first().click();
    await works.locator(".name").waitFor();
    check("outposts: only for that one", !(await page.locator("#reflow-here").isDisabled()) && !(await page.locator("#fixed").isChecked()));
    const own = shape(await spots());
    await page.click("#reflow-nested");
    await placed(page);
    check("outposts: + Nested leaves what is in it", shape(await spots()) === own);
    await works.locator(".name").dblclick();
    await off();
    check("outposts: and on again", !(await page.locator("#reflow-here").isDisabled()) && !(await page.locator("#spread").isDisabled()) && !(await saved()).outposts[0].fixed);
    await way.locator("button").first().click();
    await page.click("#reflow-nested");
    await placed(page);
    check("outposts: then + Nested changes it", shape(await spots()) !== shape(before) && (await saved()).outposts[0].spread === 4);
    await page.click('#views [value="graph"]');
    await works.locator(".name").click({ button: "right" });
    await copyHere(page);
    await page.waitForFunction(() => document.querySelectorAll(".card.outpost").length === 2);
    check("outposts: copy", (await works.count()) === 2 && (await saved()).places.length === 14);
    await page.keyboard.press("Delete");
    check("outposts: the Delete key removes one with its content", (await works.count()) === 1 && (await saved()).places.length === 11 && (await sums()) === numbers);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 9);
    await works.locator(".name").click({ button: "right" });
    await page.locator("#chosen button", { hasText: "Take apart" }).click();
    check("outposts: take one apart", (await works.count()) === 0 && (await page.locator(".card").count()) === 11 && (await sums()) === numbers);
  }),
  visit("your outposts", "", { width: 1600, height: 900 }, async (page) => {
    const { saved } = toolsOf(page),
      list = async () => {
        await page.click("#add");
        await page.locator(".halves button", { hasText: "Outposts" }).click();
      },
      shown = async () => (await page.locator(".choices:not(.above, .rest)").innerText()).replace(/\s+/g, " "),
      names = () => page.locator(".choices b").allInnerTexts(),
      current = async () => JSON.parse(await page.evaluate(() => Object.entries(localStorage).find(([k]) => / plan \w+$/.test(k))[1]));
    await list();
    const title = () => page.locator(".chooser h2").innerText();
    check(`your outposts: the list has the name of the plan: ${await title()}`, (await title()) === "Add to Plan 1");
    check(`your outposts: without any, only a new one: ${await shown()}`, (await names()).join() === "New outpost");
    await page.keyboard.press("Escape");
    await page.click("#example");
    await placed(page);
    const first = await saved(),
      { name } = first.outposts[0];
    // Another plan has the outposts of this one, with the numbers from when the person left it.
    await page.click("#new-plan");
    await page.waitForSelector("#empty:visible");
    await list();
    const row = await shown();
    check(`your outposts: another plan shows them: ${row}`, (await names())[0] === "New outpost" && row.includes(` Plan 1 ${name} `) && / → /.test(row) && !/\d\/min/.test(row));
    await page.keyboard.press("Escape");
    await page.reload();
    await page.waitForSelector("#empty:visible");
    await list();
    check("your outposts: also after a reload", (await shown()) === row);
    // An item finds it too.
    const made = / → (.*)$/.exec(row)[1];
    await page.fill(".chooser [type=search]", made);
    check(`your outposts: a search for ${made} finds it`, (await names()).includes(name));
    await page.fill(".chooser [type=search]", "");
    await page.locator(".choices button", { hasText: name }).click();
    await page.waitForSelector(".card.outpost.on");
    const copy = await current(),
      inside = (plan) =>
        plan.places
          .filter((p) => p.in === plan.outposts[0].id)
          .map((p) => p.source)
          .sort()
          .join();
    check("your outposts: a press adds a copy with all that is in it", copy.outposts.length === 1 && copy.outposts[0].name === name && inside(copy) === inside(first));
    check("your outposts: and the first plan stays as it is", JSON.stringify((await saved()).places) === JSON.stringify(first.places));
    await list();
    check(`your outposts: those of this plan are first: ${await shown()}`, /^New outpost .* Plan 2 .* Plan 1 /.test(await shown()) && (await names()).length === 3);
    await page.keyboard.press("Escape");
    // What is locked is not in the list.
    await page.click("#way [aria-current]");
    await page.click("#unlock-none");
    await list();
    check("your outposts: none with something locked", (await names()).join() === "New outpost");
    await page.locator(".choices button", { hasText: "New outpost" }).click();
    check("your outposts: a new one", (await current()).outposts.length === 2);
    // It has nothing in it, and is in the list too.
    await list();
    check(`your outposts: an empty one: ${await shown()}`, /^New outpost .* Plan 2 \S.* Empty$/.test(await shown()));
    await page.locator(".choices button", { hasText: "Empty" }).click();
    check("your outposts: a copy of an empty one", (await current()).outposts.length === 3);
    // One in another shows what it is in, and comes right after it.
    await page.click("#way [aria-current]");
    await page.click("#unlock-all");
    await page.locator(".card.outpost", { hasText: name }).getByRole("button", { name: "Open" }).click();
    await list();
    check(`your outposts: in an open outpost, the list has its name: ${await title()}`, (await title()) === `Add to ${name}`);
    await page.locator(".choices button", { hasText: "New outpost" }).click();
    await list();
    const inner = (await current()).outposts.at(-1).name,
      lines = () => page.locator(".choices .line > :first-child").allInnerTexts(),
      paths = await lines();
    check(`your outposts: with their paths, in that order: ${paths}`, paths.indexOf(`${name} / ${inner}`) === paths.indexOf(name) + 1);
    const joined = await page.locator(".choices button.down + button.up .line > :first-child").allInnerTexts();
    check(`your outposts: a line joins it with the one that it is in: ${joined}`, joined.join() === `${name} / ${inner}`);
    await page.fill(".chooser [type=search]", `${name} / ${inner}`);
    check("your outposts: a search for a path", (await lines()).join() === `${name} / ${inner}`);
  }),
  visit("pull an outpost", "", { width: 1600, height: 900 }, async (page) => {
    const { add, shut, saved, pull } = toolsOf(page),
      outposts = page.locator(".card.outpost"),
      names = () => page.locator(".choices:not(.above) b").allInnerTexts(),
      // What the connections between the copy and the rest carry.
      joints = (plan, id) => {
        const inside = (p) => plan.places.find((q) => q.id === p).in === id;
        return plan.links.filter((l) => inside(l.from) !== inside(l.to)).map((l) => `${inside(l.to) ? "to" : "from"} ${l.item}`);
      },
      // The place of the graph that is free of cards, below the middle.
      away = async (from) => {
        const q = await page.locator("#graph").boundingBox();
        await pull(from, q.x + q.width / 2, q.y + q.height - 60);
      },
      apart = () =>
        page.evaluate(() => {
          const all = [...document.querySelectorAll(".card")].map((c) => c.getBoundingClientRect());
          return all.every((a, n) => all.slice(n + 1).every((b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
        }),
      tab = () => page.locator(".halves button", { hasText: "Outposts" });
    await page.click("#example");
    await placed(page);
    const first = await saved(),
      { name } = first.outposts[0],
      ore = page.locator(".card", { hasText: "Iron Ore Mine" }).first().locator(".end.out .dot");
    for (const [what, from, way, item] of [
      ["Iron Ore", () => ore, "to", "Desc_OreIron"],
      ["Steel Pipe", () => page.locator(".card", { hasText: "Stator Assembler" }).locator(".end.in", { hasText: "Steel Pipe" }).locator(".dot"), "from", "Desc_SteelPipe"],
    ]) {
      const before = await saved();
      await away(from());
      await tab().click();
      check(`pull an outpost: the list for ${what} has it, and no new one: ${await names()}`, (await names()).length === before.outposts.length && (await names())[0] === name);
      await page.locator(".choices:not(.above) button", { hasText: name }).first().click();
      await page.waitForFunction((n) => document.querySelectorAll(".card.outpost").length === n, before.outposts.length + 1);
      const now = await saved(),
        copy = now.outposts.find((o) => !before.outposts.some((q) => q.id === o.id)),
        joined = joints(now, copy.id);
      check(`pull an outpost: the copy is connected for ${what}, and for nothing else: ${joined}`, joined.length > 0 && joined.every((j) => j === `${way} ${item}`));
      check(`pull an outpost: no cards cover each other with ${what}`, await apart());
      await page.keyboard.press("ControlOrMeta+z");
      check(
        `pull an outpost: one step back takes it away with ${what}`,
        JSON.stringify((await saved()).outposts) === JSON.stringify(before.outposts) && (await saved()).links.length === before.links.length,
      );
    }
    // Nothing of these has wire.
    await away(page.locator(".card", { hasText: "Wire Constructor" }).locator(".end.out .dot"));
    check("pull an outpost: no tab without one that fits", await tab().isDisabled());
    await page.keyboard.press("Escape");
    // An empty container takes what the outpost makes.
    await page.click("#add");
    await page.fill(".chooser [type=search]", "AWESOME Sink");
    await page.locator(".choices button", { hasText: "AWESOME Sink" }).first().click();
    await away(page.locator(".card", { hasText: "AWESOME Sink" }).locator(".end.in .dot").first());
    await tab().click();
    await page.locator(".choices:not(.above) button", { hasText: name }).first().click();
    await page.waitForFunction(() => document.querySelectorAll(".card.outpost").length === 2);
    const now = await saved(),
      joined = joints(now, now.outposts.at(-1).id);
    check(`pull an outpost: a sink gets its main product: ${joined}`, joined.length > 0 && joined.every((j) => j === "from Desc_SteelPipe"));
    // In 3D, in an open outpost of another plan.
    await page.click("#new-plan");
    await page.waitForSelector("#empty:visible");
    await add("New outpost");
    await shut();
    await outposts.getByRole("button", { name: "Open" }).click();
    await add("Iron Ore Mine");
    await shut();
    await page.click("#views [value=model]");
    await placed(page);
    await page.locator("[data-a=reset]").dispatchEvent("click");
    const view = await page.locator("#view canvas").boundingBox(),
      ball = await ballOf(page, ORANGE);
    await pull({ boundingBox: async () => ({ ...ball, width: 0, height: 0 }) }, view.x + 30, view.y + view.height - 100);
    await tab().click();
    await page.locator(".choices:not(.above) button", { hasText: name }).first().click();
    const last = await page.waitForFunction(() => {
      const plan = Object.entries(localStorage).flatMap(([k, v]) => (/ plan \w+$/.test(k) ? [JSON.parse(v)] : []))[0];
      return plan?.outposts.length === 2 && plan;
    });
    const own = await last.jsonValue(),
      nested = own.outposts.find((o) => o.in);
    check(
      `pull an outpost: in 3D, it goes in the outpost of the mine: ${joints(own, nested?.id)}`,
      nested?.name === name && nested.in === own.outposts.find((o) => !o.in).id && joints(own, nested.id).join() === "to Desc_OreIron",
    );
  }),
  visit("outputs", "", { width: 1600, height: 900 }, async (page) => {
    const { saved, card, drop, pull } = toolsOf(page);
    await page.click("#example");
    await placed(page);
    const works = page.locator(".card.outpost"),
      out = page.locator(".card.gate", { hasText: "Output" }),
      ingots = card("Steel Ingot Foundry").locator(".end.out .dot"),
      sends = async () => (await saved()).places.flatMap((p) => Object.keys(p.sends ?? {}));
    await works.getByRole("button", { name: "Open" }).click();
    await drop(ingots, out);
    check("outputs: a drag to the output of an outpost sends an item there", (await sends()).join() === "Desc_SteelIngot" && /Steel Ingot\s+0/.test(await out.innerText()));
    // A rate for the pipes, and one for the ingots that is more than the pipes need.
    await card("Steel Pipe Constructor").locator(".name").click({ button: "right" });
    await page.fill("#goal", "60");
    await page.keyboard.press("Enter");
    await placed(page);
    await card("Steel Ingot Foundry").locator(".name").click({ button: "right" });
    await page.fill("#goal", "150");
    await page.keyboard.press("Enter");
    await placed(page);
    check("outputs: what is left goes out", /Steel Ingot\s+60/.test(await out.innerText()), await out.innerText());
    check("outputs: the details say so", /Output of Steel Works/.test(await page.locator("#chosen").innerText()));
    await page.click("#close");
    await page.locator("#way button").first().click();
    check("outputs: the outpost shows it", /Steel Ingot\s+60/.test(await works.innerText()));
    // Something outside takes it, and then the way there is not open any more.
    await works.locator('.dot[title*="Steel Ingot"]').click();
    await page.keyboard.type("steel beam");
    await page.locator(".choices button").first().click();
    await placed(page);
    const link = (await saved()).links.filter((l) => l.item === "Desc_SteelIngot");
    check("outputs: a connection outside takes from the same machine", link.length === 2 && link[0].from === link[1].from);
    await page.click("#undo");
    await works.getByRole("button", { name: "Open" }).click();
    // The other way: from the output to a machine that it comes from.
    await drop(out.locator('.dot[title*="Steel Ingot"]'), card("Steel Ingot Foundry"));
    check("outputs: a second pull takes it away", !(await sends()).length && !/Steel Ingot/.test(await out.innerText()));
    await drop(ingots, out);
    const b = await out.boundingBox();
    await pull(out.locator('.dot[title*="Steel Ingot"]'), b.x + 20, b.y + b.height + 150);
    await page.locator(".choices button").first().click();
    await placed(page);
    check("outputs: a new machine can make it too", (await sends()).length === 2);
    // A click on the output opens the rates of the outpost. The most that goes in or out is set there.
    for (let n = 0; n < 4; n++) await page.click("#undo");
    await out.locator(".name").click({ button: "right" });
    await page.locator("#rate-out-Desc_SteelIngot").waitFor();
    const set = async (id, v) => {
      await page.fill(id, v);
      await page.keyboard.press("Enter");
      await placed(page);
    };
    await set("#rate-out-Desc_SteelIngot", "30");
    check("outputs: a rate for what goes out", /Steel Ingot\s+30/.test(await out.innerText()) && (await out.locator(".set").count()) === 1);
    await set("#rate-in-Desc_OreIron", "20");
    const input = page.locator(".card.gate", { hasText: "Input" });
    check("outputs: a rate for what comes in", /Iron Ore\s+20/.test(await input.innerText()), await input.innerText());
    check("outputs: says what the rate holds back", /is needed/.test(await page.locator("#chosen").innerText()));
    await set("#rate-in-Desc_OreIron", "");
    check("outputs: and no more without it", !(await page.locator("#chosen .error").count()));
  }),
  visit("inputs", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card, shut, pull, drop } = toolsOf(page),
      FRAME = "Desc_ModularFrame",
      outposts = page.locator(".card.outpost"),
      gate = page.locator(".card.gate", { has: page.locator(".name", { hasText: /^Input$/ }) }),
      output = page.locator(".card.gate", { has: page.locator(".name", { hasText: /^Output$/ }) }),
      box = card("Storage Container"),
      dot = (c, side, item) => c.locator(`.end.${side}`, { hasText: item }).locator(".dot"),
      enter = (c) => c.getByRole("button", { name: "Open" }).click(),
      leave = () => page.locator("#way button").first().click(),
      gets = async () => (await saved()).places.map((p) => Object.keys(p.gets ?? {}).join()).filter(Boolean),
      lines = () => page.locator("#graph .wire").count();
    // An outpost with a container and a depot.
    for (const name of ["Storage Container", "Dimensional Depot"]) {
      await add(name);
      await shut();
    }
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("g");
    await page.keyboard.press("Enter");
    await shut();
    await enter(outposts);
    await spaced(page);
    check("inputs: an open outpost always has an input", /Drag an input here/.test(await gate.innerText()) && /Drag an output here/.test(await output.innerText()));
    await drop(dot(box, "out", "Any item"), card("Dimensional Depot"));
    await drop(dot(box, "in", "Any item"), gate);
    check(`inputs: a drag to it makes an input for any item: ${await gets()}`, (await gets()).join() === "any 1" && /Any item\s+Storage Container/.test(await gate.innerText()));
    check("inputs: both lines show", (await lines()) === 2);
    await leave();
    check("inputs: the outpost has it", /Any item\s+Storage Container/.test(await outposts.innerText()));
    // Something outside gives it an item.
    await add("Modular Frame Assembler");
    await shut();
    await spaced(page);
    const frames = card("Modular Frame Assembler");
    await drop(dot(frames, "out", "Modular Frame"), outposts);
    let plan = await saved();
    check(
      `inputs: an item from outside goes all the way: ${plan.links.map((l) => l.item)}`,
      plan.links.length === 2 && plan.links.every((l) => l.item === FRAME) && (await gets()).join() === FRAME && !/Any item/.test(await outposts.innerText()),
    );
    // A copy keeps the way, but not the item.
    await outposts.locator(".name").click();
    await copyHere(page);
    await shut();
    await spaced(page);
    plan = await saved();
    const [first, second] = plan.outposts,
      copy = page.locator(`.card.outpost[data-id="${second.id}"]`);
    check(`inputs: a copy has the same name: ${second.name}`, second.name === first.name);
    check(
      `inputs: a copy has an input for any item: ${await copy.innerText()}`,
      plan.links.length === 2 &&
        /Any item\s+Storage Container/.test(await copy.innerText()) &&
        !/Modular Frame/.test(await copy.innerText()) &&
        !(await copy.evaluate((c) => c.classList.contains("warned"))),
    );
    await enter(copy);
    check("inputs: and its lines inside", (await lines()) === 2 && !/Modular Frame/.test(await page.locator("#graph").innerText()));
    await leave();
    await add("Rotor Assembler");
    await shut();
    await spaced(page);
    await drop(dot(copy, "in", "Any item"), card("Rotor Assembler"));
    plan = await saved();
    check(`inputs: another item comes to the copy: ${plan.links.map((l) => l.item)}`, plan.links.filter((l) => l.item === "Desc_Rotor").length === 2);
    await page.click("#undo");
    // An item that nothing takes yet makes a new input.
    const plates = card("Rotor Assembler");
    await drop(dot(plates, "out", "Rotor"), copy);
    await page.click("#undo");
    const original = page.locator(`.card.outpost[data-id="${first.id}"]`);
    await drop(dot(plates, "out", "Rotor"), original);
    plan = await saved();
    check("inputs: a drag onto the outpost makes a new input", plan.places.some((p) => p.brings?.Desc_Rotor) && /Rotor/.test(await original.innerText()));
    await enter(original);
    check("inputs: it shows inside, and goes nowhere yet", /Rotor/.test(await gate.innerText()) && (await lines()) === 2);
    await drop(dot(gate, "out", "Rotor"), card("Dimensional Depot"));
    plan = await saved();
    check("inputs: from there it goes to what takes it", !plan.places.some((p) => p.brings) && plan.links.filter((l) => l.item === "Desc_Rotor").length === 1);
    // A right click on the line takes it away.
    await page.click("#undo");
    await leave();
    const cut = await page.evaluate(() => [...document.querySelectorAll("#graph .hit")].find((h) => /Desc_Rotor/.test(h.dataset.wire))?.dataset.wire);
    check("inputs: the line outside is there", !!cut);
    await page.locator(`#graph .hit[data-wire="${cut}"]`).dispatchEvent("pointerdown", { button: 2, pointerId: 1, isPrimary: true });
    await page.evaluate(() => dispatchEvent(new PointerEvent("pointerup", { button: 2, pointerId: 1, isPrimary: true })));
    check("inputs: a right click takes it away", !(await saved()).places.some((p) => p.brings) && !/Rotor/.test(await original.innerText()));
    // In an outpost with nothing in it.
    await page.click("#add");
    await page.locator(".halves button", { hasText: "Outposts" }).click();
    await page.locator(".choices button", { hasText: "New outpost" }).click();
    await shut();
    await spaced(page);
    const empty = page.locator(".card.outpost", { hasText: "Empty" });
    await drop(dot(plates, "out", "Rotor"), empty);
    await enter(empty);
    await drawn(page, 100);
    check("inputs: an empty outpost has what comes in", /Rotor/.test(await gate.innerText()) && /Drag an output/.test(await output.innerText()));
    const at = await gate.boundingBox();
    await pull(dot(gate, "out", "Rotor"), at.x + at.width + 60, at.y + 30);
    await page.keyboard.type("Storage Container");
    await page.locator(".choices button").first().click();
    await shut();
    plan = await saved();
    check("inputs: a new container takes it", plan.links.some((l) => l.item === "Desc_Rotor") && /Rotor/.test(await box.innerText()));
  }),
  visit(
    "empty outpost",
    "",
    {
      before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify({ composer: 1, drawn: true, manual: true, places: [], links: [], outposts: [{ id: "o", name: "Outpost 1", node: [0, 0], drawn: true }] }))}`,
    },
    async (page) => {
      const { add, shut } = toolsOf(page),
        text = page.locator("#bare-outpost"),
        middle = async (l) => l.boundingBox().then((b) => b.x + b.width / 2),
        // Its angle, and the point that it looks at.
        camera = () => page.locator("#view canvas").evaluate((c) => c.dataset.cam);
      await page.locator(".card.outpost").getByRole("button", { name: "Open" }).click();
      check("empty outpost: says so", (await text.innerText()) === "This outpost is empty.");
      await page.click("#views [value=both]");
      await page.waitForFunction(() => document.querySelector("#view canvas")?.dataset.cam?.startsWith("3.14,"));
      const first = await camera();
      for (const view of ["graph", "both", "model", "both"]) {
        await page.click(`#views [value=${view}]`);
        if (view !== "model") check(`empty outpost: the text is in the middle of ${view}`, Math.abs((await middle(text)) - (await middle(page.locator("#graph")))) < 1);
        check(`empty outpost: the grid stays straight in ${view}`, (await camera()) === first && / 0.00,0.00,0.00$|,0.00,0.00,0.00$/.test(first));
      }
      // The first thing in it shows from the usual angle.
      await add("Iron Plate Constructor x4");
      await shut();
      await page.waitForFunction(() => document.querySelector("#view canvas").dataset.cam.startsWith("-2.85,"));
      check("empty outpost: not with something in it", await text.isHidden());
    },
  ),
  visit("more inputs", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card, shut, pull, drop } = toolsOf(page),
      INGOT = "Desc_IronIngot",
      // The Input has the name of the container too.
      box = page.locator(".card.sink", { hasText: "Storage Container" }),
      outposts = page.locator(".card.outpost"),
      gate = page.locator(".card.gate", { has: page.locator(".name", { hasText: /^Input$/ }) }),
      dot = (c, side, item) => c.locator(`.end.${side}`, { hasText: item }).locator(".dot"),
      enter = (c) => c.getByRole("button", { name: "Open" }).click(),
      gets = async () => (await saved()).places.map((p) => Object.keys(p.gets ?? {}).join("+")).join(),
      undo = () => page.click("#undo"),
      choose = async (name) => {
        await page.keyboard.type(name);
        await page.locator(".choices button").first().click();
        await shut();
      },
      group = async () => {
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.press("g");
        await page.keyboard.press("Enter");
        await shut();
      };
    for (const name of ["Storage Container", "Iron Plate Constructor x4"]) {
      await add(name);
      await shut();
    }
    await group();
    await enter(outposts);
    await spaced(page);
    const plates = card("Iron Plate Constructor x4");
    // The list has the input too, for who does not drag.
    await dot(box, "in", "Any item").click();
    await (await rowsWith(page, /^Input/)).click();
    check("more inputs: from the list", (await gets()) === "any 1,");
    // As with the sinks, a second drag to the same row changes nothing. On the name of the card, it takes the line away.
    await drop(dot(box, "in", "Any item"), gate.locator(".end"));
    check("more inputs: a second drag changes nothing", (await gets()) === "any 1,");
    await drop(dot(gate, "out", "Any item"), box);
    check("more inputs: joined again, it goes away", (await gets()) === ",");
    await undo();
    await drop(dot(plates, "in", "Iron Ingot"), gate);
    check(`more inputs: a machine gets its item from there: ${await gets()}`, (await gets()) === `any 1,${INGOT}` && /Iron Ingot/.test(await gate.innerText()));
    const [needed, comes] = await Promise.all([plates, gate].map(async (c) => /Iron Ingot\s+([\d.]+\/min)/.exec(await c.innerText())?.[1]));
    check(`more inputs: the Input has the rate of the machine: ${comes} and ${needed}`, parseFloat(needed) > 0 && comes === needed);
    await plates.locator(".name").click({ button: "right" });
    check("more inputs: the details say so", /Input of Outpost 1/.test(await page.locator("#chosen").innerText()));
    await shut();
    await undo();
    await drop(dot(gate, "out", "Any item"), dot(plates, "in", "Iron Ingot"));
    check(`more inputs: a machine gives the input its item: ${await gets()}`, (await gets()) === `${INGOT},${INGOT}`);
    await undo();
    // A new container at the input.
    const at = await gate.boundingBox();
    await pull(dot(gate, "out", "Any item"), at.x + 40, at.y + at.height + 120);
    await choose("Dimensional Depot");
    check(`more inputs: a new depot gets it too: ${await gets()}`, (await gets()) === "any 1,,any 1");
    await undo();
    await gate.locator(".name").click({ button: "right" });
    check("more inputs: the details of the outpost have it", /Any item/.test(await page.locator("#chosen").innerText()));
    await shut();
    // From the input of an outpost to that of the one around it.
    await page.locator("#way button").first().click();
    await outposts.locator(".name").click({ button: "right" });
    await page.selectOption("#where", "new");
    await shut();
    await enter(outposts);
    await spaced(page);
    await drop(dot(outposts, "in", "Any item"), gate);
    const plan = await saved();
    check(
      "more inputs: it comes into both outposts",
      plan.places[0].gets["any 1"] === plan.outposts.find((o) => !o.in).id && (await page.locator("#graph .wire").count()) === 1 && /Any item/.test(await gate.innerText()),
    );
    await page.locator("#way button").first().click();
    // Outside, the list has all that can go there.
    await dot(outposts, "in", "Any item").click();
    await choose("Storage Container");
    check("more inputs: an empty container outside brings all", (await saved()).belts?.length === 1 && (await page.locator("#graph .wire").count()) === 1);
    await undo();
    await dot(outposts, "in", "Any item").click();
    await choose("Rotor Assembler");
    check(`more inputs: a blueprint from the list: ${await gets()}`, (await gets()) === "Desc_Rotor,," && (await saved()).links.length === 1);
    await undo();
    // What the storage does not take.
    await add("Crude Oil Well");
    await shut();
    await spaced(page);
    await drop(dot(card("Crude Oil Well"), "out", "Crude Oil"), dot(outposts, "in", "Any item"));
    check("more inputs: no fluid goes to a container", /takes no fluids/.test(await page.locator("#error").innerText()) && !(await saved()).links.length);
    await page.reload();
    await page.locator(".card.outpost").waitFor();
    check("more inputs: the inputs stay after a reload", (await gets()) === "any 1,,");
  }),
  visit("mines", "", {}, async (page) => {
    const { text, total, shut, add, clear, more, saved, card, sums } = toolsOf(page);
    // Mines and resource lines: the example has both. A mine changes with its node, and a connection can go on the ground.
    await flatExample(page);
    const lines = async () => [...(await total()).matchAll(/ m, (\d+) lines?/g)].reduce((sum, m) => sum + +m[1], 0);
    check("mines: the example has three", (await page.locator(".name", { hasText: / Mine$/ }).count()) === 3 && !(await sums()).match(/^Inputs$/m));
    check("resource lines: join the mines", (await lines()) === 4 && /Resource lines[^]*Coal Mine to Steel Ingot Foundry\s+\d+ m/.test(await total()));
    await card("Iron Ore Mine").locator(".name").click({ button: "right" });
    check("mines: count their nodes", (await sizeOf(page)) === "6 at 87.5%");
    await page.selectOption("#node", "pure");
    check("mines: a pure node makes the double", (await sizeOf(page)) === "3 at 87.5%" && (await lines()) === 4);
    await page.locator('.hit[data-wire$="Desc_Coal"]').dispatchEvent("pointerdown", { button: 0 });
    await more();
    check("resource lines: say what to build", /Foundations\s+\d+/.test(await text("#chosen")));
    await page.selectOption("#way-type", "belt");
    await placed(page);
    check("resource lines: a belt on the ground instead", !/Foundations/.test(await text("#chosen")) && (await lines()) === 3);
    await clear();
    await add("Iron Ingot Smelter");
    await shut();
    await page.click("#way [aria-current]");
    await page.click("#add-mines");
    check("mines: a button adds them for the raw items", (await saved()).places[1].source === "mine:Desc_OreIron normal MinerMk1" && (await saved()).links.length === 1);
  }),
  visit("wells", "", { width: 1600, height: 900 }, async (page) => {
    // A resource well has a number of sub-nodes, and oil can come from one too.
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      chosen = async () => (await page.locator("#chosen").innerText()).replace(/\s+/g, " "),
      add = async (name) => {
        await page.click("#add");
        await page.fill(".chooser [type=search]", name);
        const row = page.locator(".choices button:visible", { hasText: name }).first(),
          facts = (await row.innerText()).replace(/\s+/g, " ");
        await row.click();
        return facts;
      };
    const facts = await add("Nitrogen Gas Resource Well");
    check(`wells: the list says what is in one: ${facts}`, facts === "Nitrogen Gas Resource Well 150 MW Resource Well Pressurizer, 6 normal nodes → 360 m³/min Nitrogen Gas");
    await openDetails(page);
    check("wells: draws one", await drawsModel(page));
    await page.fill("#nodes-pure", "4");
    await page.press("#nodes-pure", "Tab");
    await page.waitForFunction(() => document.getElementById("goal").placeholder === "840");
    check("wells: the nodes stay in the plan", (await saved()).places[0].source === "mine:Desc_NitrogenGas 0-6-4 FrackingSmasher");
    await page.fill("#nodes-normal", "0.5");
    await page.press("#nodes-normal", "Tab");
    check("wells: half a node is wrong", /whole number/.test(await chosen()));
    await page.click("#close");
    await add("Crude Oil Well");
    await openDetails(page);
    await page.selectOption("#from", "well");
    await page.waitForSelector("#nodes-normal");
    check(`wells: oil from one: ${await chosen()}`, /Crude Oil Resource Well/.test(await chosen()) && !(await page.locator("#node").count()));
    await page.selectOption("#from", "node");
    await page.waitForSelector("#node");
    check("wells: and from a node again", (await saved()).places[1].source === "mine:Desc_LiquidOil normal OilPump");
  }),
  visit(
    "rows",
    "",
    {
      before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(
        JSON.stringify({
          composer: 1,
          outposts: [
            { id: "o1", name: "Parts", node: [0, 0], drawn: true },
            { id: "o2", name: "Frames", node: [390, 0], drawn: true },
          ],
          places: [
            ["p1", "IronPlate", "o1"],
            ["p2", "Screw", "o1"],
            ["p3", "IronRod", "o1"],
            ["p4", "ModularFrame", "o2", { item: "Desc_ModularFrame", rate: 5 }],
            ["p5", "IronPlateReinforced", "o2"],
          ].map(([id, recipe, outpost, output], i) => ({ id, source: "machine:Recipe_" + recipe, in: outpost, at: [40 * i, 0, 0], turns: 0, node: [390 * (i % 3), 0], output })),
          links: [
            ["p1", "p5", "IronPlate"],
            ["p2", "p5", "IronScrew"],
            ["p3", "p4", "IronRod"],
            ["p5", "p4", "IronPlateReinforced"],
          ].map(([from, to, item], i) => ({ id: "l" + i, from, to, item: "Desc_" + item })),
        }),
      )}`,
    },
    async (page) => {
      const names = (title, side) => page.locator(".card", { hasText: title }).locator(`.end.${side} span`).allInnerTexts(),
        [out, into] = [await names("Parts", "out"), await names("Frames", "in")];
      check(`rows: two outposts have what goes between them in the same order: ${out} to ${into}`, out.length === 3 && out.join() === into.filter((n) => out.includes(n)).join());
    },
  ),
  visit("elevator", "", {}, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      card = page.locator(".card", { hasText: "Space Elevator" }),
      text = async () => (await card.innerText()).replace(/\s+/g, " "),
      time = async () => (await page.locator("#phase-time").evaluate((i) => i.value || i.placeholder)) || (await page.locator("#phase-note").innerText());
    await page.click("#add");
    await page.fill(".chooser [type=search]", "Smart Plating");
    await (await rowsWith(page, /^Smart Plating/)).first().click(); // prettier-ignore
    await placed(page);
    await page.locator(".card", { hasText: "Smart Plating" }).locator(".end.out .dot").click();
    await (await rowsWith(page, /^Space Elevator/)).click();
    await placed(page);
    check(`elevator: a card says how long its phase takes: ${await text()}`, /Smart Plating 2\/min.*Phase 1: 25 min/.test(await text()));
    await card.locator(".name").click({ button: "right" });
    check(`elevator: the details have the time too: ${await time()}`, (await time()) === "0:25");
    await page.selectOption("#phase", "2");
    await placed(page);
    check(`elevator: another phase needs more parts: ${await time()}`, (await time()) === "1 of 3 parts come in");
    check("elevator: its card has all of them", /Smart Plating.*Versatile Framework.*Automated Wiring/.test(await text()) && !/Any item/.test(await text()));
    for (const name of ["Versatile Framework", "Automated Wiring"]) {
      await page.click(`[aria-label="Connect ${name}"]`);
      await (await rowsWith(page, new RegExp(`: ${name}`))).first().click(); // prettier-ignore
      await placed(page);
      await card.locator(".name").click({ button: "right" });
    }
    // 1,000 Smart Plating at 2/min take the longest.
    check(`elevator: the slowest part decides: ${await time()}`, (await time()) === "8:20");
    check("elevator: all three are connected", (await saved()).links.length === 3 && (await drawsModel(page)));
    const setTime = async (id, v) => {
      await page.fill(id, v);
      await page.press(id, "Tab");
      await placed(page);
    };
    await setTime("#phase-time", "8:75");
    check(
      "elevator: a text that is no time changes nothing",
      /Write hours and minutes/.test(await page.locator("#phase-time-error").innerText()) && !(await saved()).places.some((p) => p.minutes),
    );
    await setTime("#phase-time", "2:30");
    const written = (await saved()).places.find((p) => p.minutes)?.minutes;
    await setTime("#phase-time", "2:30:15");
    check(`elevator: a time can have seconds: ${await text()}`, (await time()) === "2:30:15" && /Phase 2: 2 h 30 min 15 s/.test(await text()));
    await setTime("#phase-time", "2.5");
    check(`elevator: 2:30 and 2.5 are the same: ${written}`, written === 150 && (await saved()).places.some((p) => p.minutes === 150));
    check(
      `elevator: a set time decides the rates: ${await time()}, ${await text()}`,
      (await time()) === "2:30" && /Smart Plating 6\.67\/min.*Phase 2: 2 h 30 min/.test(await text()),
    );
    // On standby, all that is only for it stops, and its time stays.
    await page.click("#standby");
    await placed(page);
    check(
      `elevator: on standby, what feeds it stops: ${await text()}`,
      /Smart Plating 0\/min.*Standby$/.test((await text()).trim()) && /Not used/.test(await page.locator(".card", { hasText: "Assembler: Smart Plating" }).innerText()),
    );
    check(
      "elevator: its details have no error then",
      (await page.locator("#phase-note").innerText()) === "Standby" && !(await page.locator("#details .error").count()) && (await time()) === "2:30",
    );
    await page.keyboard.press("s");
    await placed(page);
    check(`elevator: S turns it on again: ${await text()}`, /Smart Plating 6\.67\/min.*Phase 2: 2 h 30 min/.test(await text()));
    // A count that is too low for it.
    const plating = page.locator(".card", { hasText: "Assembler: Smart Plating" });
    await plating.locator(".name").click({ button: "right" });
    await setTime("#limit", "1");
    await card.locator(".name").click({ button: "right" });
    check("elevator: it says if a time is not possible", /It takes at least 8 h 20 min\./.test(await page.locator("#phase-time-error").innerText()));
    await plating.locator(".name").click({ button: "right" });
    await setTime("#limit", "");
    await page.click("#way button");
    const list = async () => (await page.locator("#constraints").innerText()).replace(/\s+/g, " ");
    check(`elevator: the time is one of the constraints: ${await list()}`, /Space Elevator = 2 h 30 min/.test(await list()));
    await page.click('[aria-label="Clear Space Elevator"]');
    await placed(page);
    await card.locator(".name").click({ button: "right" });
    check(`elevator: without it, the machines decide again: ${await time()}`, (await time()) === "8:20");
    await page.selectOption("#phase", "3");
    await placed(page);
    check(
      `elevator: it has only the inputs of its phase: ${await text()}`,
      (await saved()).links.length === 1 && !/Smart Plating|Automated Wiring/.test((await text()) + (await page.locator("#asks").innerText())),
    );
    await page.getByRole("button", { name: "Add automatically" }).click();
    await placed(page);
    check(`elevator: all that it needs comes: ${await time()}`, /^\d+:\d+$/.test(await time()) && (await page.getByRole("button", { name: "Add automatically" }).count()) === 0);
    await page.click("#undo");
    await placed(page);
    await page.click("#undo");
    await placed(page);
    check("elevator: Undo brings the others back", (await saved()).links.length === 3);
    await page.click("#way [aria-current]");
    check("elevator: the plan has it too", /Phase 2: Construction Dock\s+8 h 20 min/.test(await page.locator("#phases").innerText()));
  }),
  visit(
    "mix",
    "",
    {
      before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(
        JSON.stringify({
          composer: 1,
          places: [
            { id: "p1", source: "storage", at: [0, 0, 0], turns: 0 },
            { id: "p2", source: "storage", at: [0, 0, 32], turns: 0 },
            { id: "p3", source: "machine:Recipe_Biomass_Wood", at: [40, 0, 0], turns: 0 },
            { id: "p4", source: "machine:Recipe_Biomass_Leaves", at: [40, 0, 32], turns: 0 },
            { id: "p5", source: "machine:Recipe_Biofuel", at: [80, 0, 16], turns: 0, output: { item: "Desc_Biofuel", rate: 100 } },
          ],
          links: [
            { id: "l1", from: "p1", to: "p3", item: "Desc_Wood" },
            { id: "l2", from: "p2", to: "p4", item: "Desc_Leaves" },
            { id: "l3", from: "p3", to: "p5", item: "Desc_GenericBiomass" },
            { id: "l4", from: "p4", to: "p5", item: "Desc_GenericBiomass" },
          ],
        }),
      )}`,
    },
    async (page) => {
      const { saved } = toolsOf(page),
        chosen = () => page.locator("#chosen").innerText(),
        boxes = async () => (await page.locator(".card", { hasText: "Storage Container" }).locator(".foot b").allInnerTexts()).join(),
        mix = page.locator(".mix"),
        slider = page.locator("#mix-l4"),
        shares = async () => (await mix.locator(".sides").innerText()).replace(/\s+/g, " ");
      await page.locator(".card", { hasText: "Constructor: Solid Biofuel" }).locator(".name").click();
      await openDetails(page);
      const box = mix.locator("input[type=checkbox]");
      check("mix: without the box, there is no slider", !(await box.isChecked()) && !(await slider.count()) && (await boxes()) === "40/min by hand,Nothing to store");
      await box.check();
      check(
        `mix: the box alone moves nothing: ${await shares()}`,
        (await shares()) === "Biomass (Wood) 100% Biomass (Leaves) 0%" && (await boxes()) === "40/min by hand,Nothing to store",
      );
      // The slider stays the same one while all around it changes.
      const drag = async (to) => {
        await slider.scrollIntoViewIfNeeded();
        const { x, y, width, height } = await slider.boundingBox(),
          now = +(await slider.inputValue()) / 100,
          at = (v) => x + 8 + v * (width - 16);
        await page.mouse.move(at(now), y + height / 2);
        await page.mouse.down();
        for (const part of [0.3, 0.7, 1]) await page.mouse.move(at(now + (to - now) * part), y + height / 2);
      };
      await drag(0.5);
      check(`mix: the numbers follow the drag: ${await boxes()}, ${await shares()}`, (await boxes()) === "20/min by hand,200/min by hand" && /50% .* 50%/.test(await shares()));
      await page.mouse.up();
      check("mix: the plan has it", (await saved()).places[4].mix?.Desc_GenericBiomass.l4 === 0.5);
      check(`mix: the list has the rates: ${(await chosen()).match(/Biomass[^]*?100\/min/)?.[0]}`, ((await chosen()).match(/100\/min/g) ?? []).length >= 2);
      await drag(1);
      await page.mouse.up();
      check(`mix: all from one: ${await boxes()}`, (await boxes()) === "Nothing to store,400/min by hand");
      await slider.focus();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      check(`mix: with the keys: ${await shares()}`, /^Biomass \(Wood\) 2%/.test(await shares()) && (await page.evaluate(() => document.activeElement.id)) === "mix-l4");
      for (let i = 0; i < 3; i++) await page.click("#undo");
      check(`mix: one drag is one step back: ${await shares()}`, /50% .* 50%/.test(await shares()));
      await page.reload();
      await page.waitForSelector(".card");
      check("mix: a reload keeps it", (await boxes()) === "20/min by hand,200/min by hand");
      const listed = () => page.locator("#constraints .rate").evaluateAll((l) => l.map((e) => [...e.children].map((c) => c.textContent).join(" ")));
      await page.click("#way [aria-current]");
      check(`mix: it is a constraint: ${await listed()}`, (await listed()).join() === "Biomass (Wood) 50%,Biomass (Leaves) 50%");
      await page.getByLabel("Clear Constructor: Solid Biofuel").click();
      check("mix: the list clears it", !(await saved()).places[4].mix && !(await page.locator("#constraints").count()));
      await page.click("#undo");
      await page.locator(".card", { hasText: "Constructor: Solid Biofuel" }).locator(".name").click();
      await openDetails(page);
      await box.uncheck();
      check("mix: without the box, the page chooses again", !(await slider.count()) && !(await saved()).places[4].mix && (await boxes()) === "40/min by hand,Nothing to store");
      // What the person can put in by hand is a rate of the container.
      await page.locator(".card", { hasText: "Storage Container" }).first().locator(".name").click();
      await openDetails(page);
      await page.fill("#ask-Desc_Wood", "10");
      await page.press("#ask-Desc_Wood", "Tab");
      await drawn(page, 50);
      check(
        `mix: with less wood, leaves bring the rest: ${await boxes()}`,
        (await boxes()) === "10/min by hand,300/min by hand" && (await page.inputValue("#ask-Desc_Wood")) === "10",
      );
    },
  ),
  visit(
    "overlap",
    "",
    {
      before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(
        JSON.stringify({
          composer: 1,
          manual: true,
          places: [
            { id: "p1", source: "example:iron-ingot", at: [0, 0, 0], turns: 0, in: "inner" },
            { id: "p2", source: "example:iron-ingot", at: [0, 0, 32], turns: 0, in: "other" },
          ],
          links: [],
          outposts: [
            { id: "inner", name: "Inner", in: "outer" },
            { id: "outer", name: "Outer" },
            { id: "other", name: "Other" },
          ],
        }),
      )}`,
    },
    async (page) => {
      // The ground of the outposts overlaps in the middle of the view. Each click there chooses the next one.
      const { saved } = toolsOf(page);
      await page.click("#views [value=model]");
      await placed(page);
      await page.locator("[data-a=reset]").dispatchEvent("click");
      await page.click("[data-a=top]");
      await page.waitForTimeout(400);
      const { x, y, width, height } = await page.locator("#view canvas").boundingBox(),
        middle = [x + width / 2, y + height / 2],
        name = () => titleOf(page),
        names = [];
      for (let i = 0; i < 4; i++) {
        await page.mouse.click(...middle);
        await page.waitForTimeout(150);
        names.push(await name());
      }
      check(`overlap: clicks choose one after the other: ${names}`, names.join() === "Inner,Other,Outer,Inner");
      await page.mouse.click(...middle);
      // The pointer can move a little.
      await page.mouse.click(middle[0] + 40, middle[1]);
      check("overlap: a click beside it goes on", (await name()) === "Outer");
      for (let i = 0; i < 2; i++) await page.mouse.click(...middle);
      await page.mouse.move(...middle);
      await page.mouse.down();
      await page.mouse.move(middle[0] + 150, middle[1], { steps: 4 });
      await page.mouse.up();
      const [p1, p2] = (await saved()).places;
      check(`overlap: a drag moves the one that the click chose: ${[p1.at, p2.at]}`, p1.at[0] === 0 && p1.at[2] === 0 && (p2.at[0] !== 0 || p2.at[2] !== 32));
    },
  ),
  visit("model", "", {}, async (page) => {
    const { add, saved, pull } = toolsOf(page),
      graph = await page.locator("#graph").boundingBox();
    // As in the graph: pull the blue ball of an input to an empty place.
    await add("Iron Plate Constructor x4");
    await page.click("#views [value=model]");
    await placed(page);
    await page.locator("[data-a=reset]").dispatchEvent("click");
    await page.waitForTimeout(400);
    const ball = await ballOf(page, BLUE);
    await pull({ boundingBox: async () => ({ ...ball, width: 0, height: 0 }) }, graph.x + 30, graph.y + 400);
    await (await rowsWith(page, "Iron Ingot Smelter")).click();
    const p = await saved();
    check("model: a pull in the 3D view adds and connects", p.places.length === 2 && p.links.length === 1 && p.links[0].from === "p2");

    // Move the plates with the mouse. The middle of the view is on the model after a reset.
    const at = () =>
      page.evaluate(() =>
        JSON.parse(localStorage["satisfactory-composer"])
          .places.map((p) => [p.at[0], p.at[2]])
          .join(" "),
      );
    const before = await at(),
      box = await page.locator("#view canvas").boundingBox();
    await page.locator("[data-a=reset]").dispatchEvent("click");
    await page.click("[data-a=top]");
    if (await page.locator("#close").isVisible()) await page.click("#close");
    await page.waitForTimeout(300);
    for (const dy of [30, -30, 90, -90, 60, -60]) {
      if ((await at()) !== before) break;
      await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + dy);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2 + dy, { steps: 4 });
      await page.mouse.up();
    }
    check("model: moves a blueprint on the grid", (await at()) !== before);
    check("model: a drag in the 3D view opens no details", !(await page.locator("#chosen").isVisible()));
  }),
  // The wire comes from the other end of the assemblers. Its belt goes in there, and the details say what to turn.
  visit(
    "ends",
    "",
    {
      before: () =>
        (localStorage["satisfactory-composer"] = JSON.stringify({
          composer: 1,
          places: [
            { id: "p1", source: "example:wire:2", at: [58, 0, -10], turns: 2, limit: 2 },
            { id: "p2", source: "example:stator:2", at: [0, 0, 0], turns: 0, limit: 2 },
          ],
          links: [{ id: "p1", from: "p1", fromPort: "out ConveyorBeltMk1 8 1 6", to: "p2", toPort: "in ConveyorBeltMk2 -10 6 -12", item: "Desc_Wire" }],
          manual: true,
        })),
    },
    async (page) => {
      check("ends: draws the model", await drawsModel(page));
      await page.locator(".card .name", { hasText: "Stator" }).click({ button: "right" });
      await half(page, "Build");
      const texts = (await page.locator("#changes li").allTextContents()).join(" / ");
      check(`ends: says which input comes in at the other end: ${texts}`, /Wire in[^/]*other end/.test(texts) && !/Steel Pipe in[^/]*other end/.test(texts));
    },
  ),
  // A long row: the belts near its opening are faster than those of the file, and the details say which ones.
  visit("row", "", {}, async (page) => {
    await page.click("#add");
    await page.waitForFunction(() => document.querySelectorAll(".choices button").length > 50);
    await page.keyboard.type("Iron Rod Constructor x4");
    await page.keyboard.press("Enter");
    await openDetails(page);
    const upgrades = async (copies) => {
      await page.fill("#limit", String(copies));
      await page.press("#limit", "Tab");
      await placed(page);
      await page.fill("#rows", "1");
      await page.press("#rows", "Tab");
      await placed(page);
      // The texts of the half that does not show are there too.
      return (await page.locator("#changes li").allTextContents()).join(" / ").replaceAll("\u00a0", " ").replaceAll("\u2060", "");
    };
    check("row: says which belts to upgrade", (await upgrades(5)) === "Iron Ingot inMk.4 (copy 1), Mk.3 (2–3), Mk.2 (4) / Iron Rod outMk.4 (copy 1), Mk.3 (2–3), Mk.2 (4)");
    await half(page, "Build");
    const lines = await page
      .locator("#all-buildings li:has(.swatch)")
      .evaluateAll((l) => l.map((e) => [e.innerText.replace(/\s+/g, " "), getComputedStyle(e.querySelector(".swatch")).backgroundColor]));
    check(
      `row: lists its belts with their colors: ${JSON.stringify(lines)}`,
      lines.length === 4 && lines.every(([text], i) => new RegExp(`^Belt Mk\\.${i + 1} \\d+ m$`).test(text)) && new Set(lines.map(([, color]) => color)).size === 4,
    );
    await half(page, "Plan");
    check("row: a faster belt is no problem", !/It needs a Mk|fast enough/.test(await page.locator("#chosen").innerText()));
    // More than the fastest belt can carry: the copies stand in more rows. One row is not possible, and the field says so.
    await upgrades(30);
    const rows = await Promise.all(["#rows", "#columns", "#floors"].map((id) => page.inputValue(id))),
      says = await page.locator("#chosen").innerText();
    check(
      `row: too much for one belt makes more rows: ${rows}`,
      rows.join() === "1,15,1" &&
        /enough for 20 copies, so 1 row is not possible\. Try 2/.test(await page.locator("#rows-error").innerText()) &&
        /enough for 20 copies/.test(await page.locator("#stack-needs").textContent()) &&
        !/No belt is fast enough/.test(says),
    );
    // Four inputs: the screws are at the opening whose belts are made for them.
    await page.keyboard.press("Escape");
    await page.click("#add");
    await page.keyboard.type("Heavy Modular Frame Manufacturer");
    await page.keyboard.press("Enter");
    await openDetails(page);
    check("row: knows which item is on which belt", (await upgrades(4)) === "Steel Pipe inMk.3 (copy 1), Mk.2 (2–3) / Screws inMk.6 (copy 1), Mk.5 (2), Mk.4 (3), Mk.3 (4)");
  }),
  visit("shared", "", {}, async (page) => {
    await page.click("#example");
    await page.locator(".card .name", { hasText: "Motor Assembler" }).click({ button: "right" });
    await page.locator("#goal").fill("120");
    await page.keyboard.press("Enter");
    // The ingots leave on belts that part later: the list has the belt that carries them all, as in the model.
    await page.locator('.hit[data-wire$="Desc_IronIngot"]').dispatchEvent("pointerdown", { button: 0 });
    await placed(page);
    await page.waitForSelector("#all-buildings li:has(.swatch)");
    const list = (await page.locator("#all-buildings li:has(.swatch)").allInnerTexts()).map((t) => t.split(/\n/)[0].trim());
    check(`shared: a connection lists the belts of the model, each one once: ${list}`, list.includes("Belt Mk.6") && new Set(list).size === list.length);
  }),
  // The numbers that the person set, several blueprints at once, and the lists for the game.
  visit("details", "", {}, async (page) => {
    const card = (name) => page.locator(".card", { hasText: name }).first(),
      open = (name) => card(name).locator(".name").click({ button: "right" }),
      put = async (id, v) => {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      },
      texts = async (q) => (await page.locator(q).allTextContents()).map((s) => s.trim()),
      list = async (q) => Object.fromEntries(await page.locator(`${q} li .pair`).evaluateAll((l) => l.map((e) => [...e.children].map((c) => c.textContent)))),
      saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      factory = async () => {
        await page.click("#close");
        await page.click("#way [aria-current]");
      };
    await flatExample(page);
    await page.click("#way [aria-current]");
    check("details: no constraints at first", !(await page.locator("#constraints").count()));
    await open("Stator Assembler");
    await put("#limit", 2);
    await put("#clock", 150);
    await open("Rotor Assembler");
    await put("#goal", 40);
    await factory();
    const all = await texts("#constraints li");
    check(`details: the factory lists what is set: ${all}`, all.join().includes("= 2 copies, ≤ 150%") && all.join().includes("≤ 40/min") && all.length === 2);
    await page.getByLabel("Clear Rotor Assembler").click();
    check("details: clears one", (await texts("#constraints li")).length === 1 && !(await page.locator("#clear-all").count()));

    await open("Steel Pipe Constructor");
    await card("Wire Constructor")
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    await card("Stator Assembler")
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    const several = await page.locator("#chosen").innerText();
    check(
      `details: several blueprints: ${several.split("\n").slice(0, 3)}`,
      /^3 chosen/.test(several) && /MW/.test(several) && /Outputs\s+Stator/.test(several) && !/Steel Pipe\s/.test(several),
    );
    check("details: their clock speeds are different", (await page.getAttribute("#clock", "placeholder")) === "Different");
    await put("#clock", 200);
    check("details: one clock speed for all of them", (await saved()).places.filter((p) => p.clock === 2).length === 3 && (await page.inputValue("#clock")) === "200");
    await page.click("#clear-all");
    check("details: clears all", !(await saved()).places.some((p) => p.clock || p.limit) && !(await page.locator("#constraints").count()));

    // One of several: a right click would keep all of them.
    await card("Stator Assembler").locator(".name").click();
    await put("#limit", 2);
    await put("#clock", 150);
    await half(page, "Build");
    const place = await list("#place"),
      parts = await list("#all-buildings"),
      added = await list("#other-buildings");
    check(`details: says what to place: ${JSON.stringify(place)}`, /^2/.test(place.Copies) && place["Clock of each machine"] === "150%" && place["Power Shards"] === "4");
    check(`details: all buildings, and what the blueprints do not have: ${JSON.stringify(added)}`, parts.Assembler === "4" && !added.Assembler);
    const inside = await list("#in-blueprints"),
      count = (l, key) => +(l[key] ?? "0").replace(/[^\d.]/g, "");
    check(
      `details: the blueprints and the rest are all: ${JSON.stringify(inside)}`,
      inside.Assembler === "4" && Object.keys(parts).every((key) => Math.abs(count(inside, key) + count(added, key) - count(parts, key)) <= 1),
    );
    await page.getByRole("button", { name: "Other", exact: true }).click();
    check(
      "details: shows one group of buildings",
      (await page.isVisible("#other-buildings")) && !(await page.isVisible("#all-buildings")) && !(await page.isVisible("#in-blueprints")),
    );
    const costOf = async (name) => {
        await page.getByRole("button", { name, exact: true }).click();
        return list("#cost");
      },
      [cost, costInside, costAdded] = [await costOf("All"), await costOf("Blueprints"), await costOf("Other")];
    check(
      `details: the cost of all, and of each group: ${JSON.stringify([cost, costInside, costAdded])}`,
      count(costInside, "Rotor") >= 16 && !costAdded.Rotor && Object.keys(cost).every((key) => Math.abs(count(costInside, key) + count(costAdded, key) - count(cost, key)) <= 1),
    );
    await page.getByRole("button", { name: "All", exact: true }).click();
    await page.getByLabel("Stator Assembler x2: built").check();
    check("details: the card shows what is built", (await card("Stator Assembler").locator(".is-built").count()) === 1);
    await half(page, "Plan");
    await put("#limit", 3);
    const built = () => card("Stator Assembler").locator(".is-built").allInnerTexts();
    check("details: more copies are not built yet", (await built()).join() === "2 built");
    await half(page, "Build");
    const steps = () => page.locator(".pair", { has: page.getByLabel("Stator Assembler x2: built") }).last();
    check("details: says how many are built", /2 of 3/.test(await steps().innerText()));
    await steps().getByTitle("One more is built").click();
    check(
      "details: one more is all",
      (await built()).join() === "✓" && (await page.getByLabel("Stator Assembler x2: built").isChecked()) && (await steps().getByTitle("One more is built").isDisabled()),
    );
    await steps().getByTitle("One less is built").click();
    await factory();
    await steps().getByTitle("One less is built").click();
    check("details: the list of the factory counts too", /1 of 3/.test(await steps().innerText()) && (await saved()).places.some((p) => p.built === 1));
    check(
      "details: one copy has the same buttons",
      (await page.locator(".to-build .steps").count()) === (await page.locator(".to-build li").count()) && /0 of 1/.test(await page.locator(".to-build").first().innerText()),
    );
    const whole = await list("#other-buildings");
    check(`details: the factory has all that is added: ${JSON.stringify(whole)}`, whole["Miner Mk.1"] && whole.Hypertube && (await page.locator("#to-change li").count()) > 0);
    const slotted = await list("#in-machines");
    check(`details: the factory counts its Power Shards: ${JSON.stringify(slotted)}`, slotted["Power Shards"] === "6" && !slotted.Somersloops);
    // Single machines are in no blueprint, thus there is one list.
    await page.locator("#close").click();
    await open("Iron Ore Mine");
    check("details: a mine has one list of buildings", (await page.locator("#all-buildings").count()) === 1 && !(await page.locator("#other-buildings").count()));
    await page.setViewportSize({ width: 1280, height: 450 });
    await drawn(page, 200);
    // Of a long name, a second line. While the rest scrolls, the title stays, and nothing gets below the close button.
    await page.evaluate(() => (document.querySelector("#details h2").firstChild.textContent = "A blueprint with a name that needs a second line"));
    const top = () =>
        page.evaluate(() => {
          const h = document.querySelector("#details h2"),
            words = document.createRange(),
            cross = document.querySelector("#close").getBoundingClientRect();
          words.selectNodeContents(h);
          const title = h.getBoundingClientRect();
          return { at: [title.top, cross.top].join(), free: words.getBoundingClientRect().right < cross.left && cross.bottom < title.bottom, high: title.height > 60 };
        }),
      first = await top();
    const scrolled = await page.evaluate(() => (document.querySelector("#details").scrollTop = 150) && document.querySelector("#details").scrollTop);
    const then = await top();
    check(
      `details: the title and the close button stay, and nothing overlaps: ${JSON.stringify([first, then])}`,
      scrolled === 150 && first.free && first.high && then.free && first.at === then.at,
    );
  }),
  visit("sloops", "", { width: 1400, height: 900 }, async (page) => {
    const { press, shut } = toolsOf(page),
      list = async (q) => Object.fromEntries(await page.locator(`${q} li .pair`).evaluateAll((l) => l.map((e) => [...e.children].map((c) => c.textContent)))),
      name = "Rotor Assembler Mk.2",
      file = fs.readFileSync(fixture(name + ".sbp")),
      original = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
      factory = Factory.readBlueprint(name, original),
      { sbp } = factory.withSettings((machine) => machine.type === "AssemblerMk1" && { somersloops: 2 }).writeBlueprint({ original });
    await page.setInputFiles("#file", { name: name + ".sbp", mimeType: "", buffer: Buffer.from(sbp) });
    await (await rowsWith(page, name)).first().click();
    await placed(page);
    await press(name);
    for (const [id, v] of [
      ["#limit", "3"],
      ["#clock", "150"],
    ]) {
      await page.fill(id, v);
      await page.press(id, "Tab");
      await placed(page);
    }
    await half(page, "Build");
    // Two in the Assembler of each copy, and one shard in each of its seven machines.
    const right = (l) => l.Somersloops === "6" && l["Power Shards"] === "21",
      place = await list("#place");
    check(`sloops: of one blueprint: ${JSON.stringify(place)}`, right(place));
    await shut();
    await page.click("#way [aria-current]");
    const whole = await list("#in-machines");
    check(`sloops: of the whole plan: ${JSON.stringify(whole)}`, right(whole));
  }),
  visit("choose", "", { width: 1400, height: 900 }, async (page) => {
    await flatExample(page);
    const card = (name) => page.locator(".card", { hasText: name }).first(),
      more = page.locator("#more"),
      shows = () => showsDetails(page),
      text = async () => (await more.innerText()).replace(/\s+/g, " "),
      turns = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.map((p) => p.turns).join()), // prettier-ignore
      click = (name, options) => card(name).locator(".name").click(options);
    check("choose: no button while nothing is chosen", !(await more.isVisible()));
    await click("Rotor Assembler");
    check(`choose: a click opens no details, and the button has the name: ${await text()}`, !(await shows()) && /^Rotor Assembler.* Details$/.test(await text()));
    // The connections of the chosen cards have a color for in and one for out, and the others stay gray.
    const wireColors = () =>
        page.evaluate(() => {
          const on = new Set([...document.querySelectorAll(".card.on")].map((c) => c.dataset.id)),
            colors = { both: "rgb(250, 149, 73)", out: "rgb(250, 149, 73)", in: "rgb(111, 177, 255)", none: "rgb(141, 145, 158)" },
            all = [...document.querySelectorAll(".wires .hit")].map((hit) => {
              const [from, to] = hit.dataset.wire.split(" "),
                want = on.has(from) && on.has(to) ? "both" : on.has(from) ? "out" : on.has(to) ? "in" : "none";
              return { want, right: getComputedStyle(hit.previousElementSibling).stroke === colors[want] };
            });
          return { wrong: all.filter((w) => !w.right).length, kinds: ["in", "out", "none", "both"].map((k) => all.filter((w) => w.want === k).length) };
        }),
      one = await wireColors();
    check(`choose: its inputs are blue, its outputs orange, the others gray: ${JSON.stringify(one)}`, !one.wrong && one.kinds.slice(0, 3).every((n) => n) && !one.kinds[3]);
    // The pointer on an input or an output shows all its connections, and only those.
    const white = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".wires .hit")]
          .filter((h) => getComputedStyle(h.previousElementSibling).stroke === "rgb(255, 255, 255)")
          .map((h) => h.dataset.wire)
          .sort()
          .join(),
      );
    /** What is wrong with the highlight of these connections: their rates show and no others, and so do the squares at both ends. */
    const wrong = (want) =>
      page.evaluate((want) => {
        const seen = (s, f) =>
            [...document.querySelectorAll(s)]
              .filter(f)
              .map((e) => e.dataset.wire ?? `${e.dataset.out} ${e.closest(".card").dataset.id} ${e.dataset.item}`)
              .sort()
              .join(),
          texts = [...document.querySelectorAll(".flow")].map((e) => e.dataset.wire),
          ends = want.map((w) => w.split(" ")).flatMap(([from, to, item]) => [`1 ${from} ${item}`, `0 ${to} ${item}`]);
        return [
          seen(".flow", (e) => getComputedStyle(e).visibility === "visible") !==
            texts
              .filter((w) => !want.length || want.includes(w))
              .sort()
              .join() && "rates",
          seen(".end", (e) => e.querySelector("i") && getComputedStyle(e.querySelector("i")).borderColor === "rgb(255, 255, 255)") !== [...new Set(ends)].sort().join() && "ends",
        ].filter(Boolean);
      }, want);
    check("choose: there are rates to hide", (await page.locator(".flow").count()) > 1);
    for (const side of ["in", "out"]) {
      // The one with the most connections.
      const { item, id, want } = await page.evaluate((side) => {
          const wires = [...document.querySelectorAll(".wires .hit")].map((h) => h.dataset.wire),
            of = (e) => {
              const id = e.closest(".card").dataset.id,
                item = e.dataset.item;
              return { id, item, want: wires.filter((w) => w.split(" ")[side === "in" ? 1 : 0] === id && w.split(" ")[2] === item).sort() };
            };
          return [...document.querySelectorAll(`.end.${side}.joined`)].map(of).sort((a, b) => b.want.length - a.want.length)[0];
        }, side),
        end = page.locator(`.card[data-id="${id}"] .end.${side}[data-item="${item}"]`);
      await end.locator(".dot").hover();
      check(`choose: the pointer on an ${side}put highlights its connections: ${want}`, want.length > (side === "out") && (await white()) === want.join());
      check(`choose: with both ends, and only their rates: ${await wrong(want)}`, !(await wrong(want)).length);
      await page.mouse.move(5, 5);
      check(`choose: and not after it left the ${side}put`, !(await white()) && !(await wrong([])).length);
    }
    // A drag lights up the card and the input that it goes to, wherever on the card the pointer is.
    const [mine, smelter] = await page.evaluate(() => {
        const [from, to] = [...document.querySelectorAll(".wires .hit")].map((h) => h.dataset.wire.split(" ")).find((w) => w[2] === "Desc_OreIron");
        return [from, to];
      }),
      goal = page.locator(`.card[data-id="${smelter}"]`),
      ore = page.locator(`.card[data-id="${mine}"] .end.out .dot`);
    await ore.hover();
    await page.mouse.down();
    for (const on of [".name", ".end.in span", ".foot b"]) {
      const q = await goal.locator(on).first().boundingBox();
      await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 4 });
      const lit = await page.locator("#graph .over").evaluateAll((l) => l.map((e) => (e.matches(".end") ? e.dataset.item : e.dataset.id)).join());
      check(`choose: a drag on ${on} lights up the card and its input: ${lit}`, lit === `${smelter},Desc_OreIron`);
    }
    await ore.hover();
    await page.mouse.up();
    check("choose: and nothing after it", !(await page.locator("#graph .over").count()));
    await page.mouse.move(5, 5);
    // The highlight of one connection, also after the click that chooses it, which draws the graph again.
    const wireAt = await page.evaluate(() => {
      const hits = [...document.querySelectorAll(".wires .hit")];
      for (const h of hits)
        for (let i = 1; i < 20; i++) {
          const p = h.getPointAtLength((h.getTotalLength() * i) / 20).matrixTransform(h.getScreenCTM());
          if (document.elementFromPoint(p.x, p.y) === h) return { id: h.dataset.wire, x: p.x, y: p.y };
        }
    });
    await page.mouse.move(wireAt.x, wireAt.y);
    check(`choose: the pointer on a connection highlights it: ${wireAt.id}`, (await white()) === wireAt.id && !(await wrong([wireAt.id])).length);
    await page.mouse.click(wireAt.x, wireAt.y);
    await page.waitForTimeout(300);
    check("choose: a click on it keeps that", (await white()) === wireAt.id && !(await wrong([wireAt.id])).length);
    await page.mouse.move(5, 5);
    await click("Rotor Assembler");
    await page.mouse.move(5, 5);
    const at = await more.boundingBox(),
      panes = await page.locator(".panes").boundingBox();
    check("choose: the button is in the top right corner", panes.x + panes.width - at.x - at.width < 12 && at.y - panes.y < 12);
    const was = await card("Rotor Assembler").boundingBox();
    await page.mouse.move(was.x + 60, was.y + 10);
    await page.mouse.down();
    await page.mouse.move(was.x + 100, was.y - 50, { steps: 5 });
    await page.mouse.up();
    await placed(page);
    const now = await card("Rotor Assembler").boundingBox(),
      still = await more.boundingBox();
    check("choose: a drag moves it without the details", !(await shows()) && Math.abs(now.y - was.y + 60) < 2);
    check("choose: the button does not move along", still.x === at.x && still.y === at.y);
    // A press and a drag right after it is not a double click.
    const again = [now.x + 60, now.y + 10];
    await page.waitForTimeout(500);
    await page.mouse.click(...again);
    await page.mouse.down();
    await page.mouse.move(again[0], again[1] - 40, { steps: 5 });
    await page.mouse.up();
    await placed(page);
    check("choose: a drag right after a click opens nothing", (await card("Rotor Assembler").count()) === 1 && !(await shows()) && (await more.isVisible()));
    await more.click();
    check("choose: the button opens the details", (await shows()) && !(await more.isVisible()));
    await click("Stator Assembler");
    await click("Motor Assembler", { modifiers: ["Shift"] });
    const two = await wireColors();
    check(`choose: between two chosen ones it is orange: ${JSON.stringify(two)}`, !two.wrong && two.kinds[3] === 1);
    await click("Stator Assembler");
    check("choose: open details show the next one", (await shows()) && /Stator Assembler/.test(await page.locator("#chosen h2").innerText()));
    await page.click("#close");
    check("choose: it stays chosen when the details close", !(await shows()) && /^Stator Assembler/.test(await text()));
    const before = await turns();
    await page.keyboard.press("r");
    await placed(page);
    check("choose: the keys work without the details", (await turns()) !== before && !(await shows()));
    await page.keyboard.press("b");
    check("choose: B opens Build", (await shows()) && (await page.isVisible("#place")));
    await page.keyboard.press("p");
    await page.keyboard.press("Escape");
    check("choose: Esc first closes the details", !(await shows()) && (await more.isVisible()));
    await page.keyboard.press("Escape");
    check("choose: and then nothing is chosen", !(await more.isVisible()) && !(await page.locator(".card.on").count()));
    // After all was closed, a press opens nothing again.
    await click("Rotor Assembler");
    await click("Stator Assembler", { modifiers: ["Shift"] });
    check(`choose: several: ${await text()}`, !(await shows()) && (await text()) === "2 chosen Details");
    await click("Stator Assembler", { button: "right" });
    check("choose: a right click on one of several opens the details of all", (await shows()) && /2 chosen/.test(await page.locator("#chosen h2").innerText()));
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    // A connection is the same. The middle of its line can be below a card, thus the event goes to the line itself.
    const lines = await page.locator(".hit").count(),
      line = (button) =>
        page.locator(".hit").first().evaluate((h, button) => {
          h.dispatchEvent(new PointerEvent("pointerdown", { button, bubbles: true, pointerId: 1 }));
          window.dispatchEvent(new PointerEvent("pointerup", { button, bubbles: true, pointerId: 1 }));
        }, button); // prettier-ignore
    await line(0);
    check(`choose: a connection: ${await text()}`, !(await shows()) && (await more.isVisible()));
    await more.click();
    check("choose: the button opens the details of a connection", await page.isVisible("#way-type"));
    await line(2);
    check("choose: a right click on a connection takes it away", (await page.locator(".hit").count()) === lines - 1);
    await page.click("#undo");
    check("choose: and Undo brings it back", (await page.locator(".hit").count()) === lines);
    // The numbers of the plan are not something to choose.
    await page.click("#way [aria-current]");
    await page.click("#close");
    check("choose: no button after the numbers of the plan", !(await shows()) && !(await more.isVisible()));
  }),
  visit("choose all", "", { width: 1400, height: 900 }, async (page) => {
    await page.click("#example");
    await placed(page);
    const on = () => page.locator(".card.on").count(),
      all = () => page.locator(".card:not(.gate)").count(),
      marked = () => page.evaluate(() => getSelection().toString()),
      saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.length),
      cards = await all(),
      places = await saved();
    await page.keyboard.press("ControlOrMeta+a");
    check(`choose all: Ctrl+A chooses all ${cards} cards`, cards === 9 && (await on()) === cards && (await page.locator("#more").innerText()).includes(`${cards} chosen`));
    check("choose all: it marks no text and opens no details", !(await marked()) && !(await showsDetails(page)));
    // In a field, the keys are for the text.
    await page.keyboard.press("Escape");
    await page.click("#add");
    await page.keyboard.type("cpt");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("x");
    check("choose all: a field takes the keys itself", (await page.locator(".chooser input").first().inputValue()) === "x" && !(await on()));
    await page.keyboard.press("Escape");
    // An open outpost: only what is in it, and not its input and output.
    await page.locator(".card.outpost .name").dblclick();
    await page.locator(".card.gate").first().waitFor();
    const inside = await all();
    await page.keyboard.press("ControlOrMeta+a");
    check(`choose all: only the ${inside} in an open outpost`, inside > 1 && inside < cards && (await on()) === inside && !(await page.locator(".card.gate.on").count()));
    await page.keyboard.press("Delete");
    await placed(page);
    check("choose all: Del removes them, and nothing else", !(await all()) && (await saved()) === places - inside);
  }),
  visit("choose in 3D", "", { width: 1400, height: 900 }, async (page) => {
    await page.click("#example");
    await placed(page);
    await page.click("#views [value=model]");
    await drawsModel(page);
    const view = await page.locator("#view canvas").boundingBox(),
      find = async (button, wanted) => {
        for (let y = 0.3; y < 0.8; y += 0.05)
          for (let x = 0.2; x < 0.8; x += 0.05) {
            await page.mouse.click(view.x + view.width * x, view.y + view.height * y, { button });
            if (await wanted()) return [view.x + view.width * x, view.y + view.height * y];
          }
      },
      more = page.locator("#more"),
      where = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.map((p) => [p.at[0], p.at[2]]).join()), // prettier-ignore
      drag = async ([x, y]) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 120, y + 60, { steps: 6 });
        await page.mouse.up();
        await placed(page);
      };
    const outpost = await find("left", async () => /^Steel Works/.test(await more.textContent()));
    check("choose in 3D: a click chooses an outpost and opens nothing", !!outpost && !(await showsDetails(page)));
    check("choose in 3D: its card has the border", (await page.locator(".card.outpost.on").count()) === 1);
    const nested = await find("left", async () => /^(Coal Mine|Steel Ingot Foundry|Steel Pipe Constructor)/.test(await more.textContent()));
    check(
      "choose in 3D: a blueprint in the closed outpost has the buttons, and the card of the outpost has no border",
      !!nested && (await page.locator("#copy-chosen").isVisible()) && (await page.locator("#remove-chosen").isVisible()) && !(await page.locator(".card.on").count()),
    );
    await page.keyboard.press("Escape");
    await find("left", async () => /^Steel Works/.test(await more.textContent()));
    const was = await where();
    await drag(outpost);
    check("choose in 3D: a drag moves the outpost without the details", (await where()) !== was && !(await showsDetails(page)));
    await page.click("#undo");
    await placed(page);
    await page.keyboard.press("Escape");
    check("choose in 3D: a right click opens the details", !!(await find("right", () => showsDetails(page))));
  }),
  visit("choose on a phone", "", { width: 390, height: 844, isMobile: true, hasTouch: true }, async (page) => {
    await page.tap("#example");
    await placed(page);
    await page.locator(".card .name").first().tap();
    const more = page.locator("#more");
    check(`choose on a phone: a small button without the name: ${await more.innerText()}`, !(await showsDetails(page)) && (await more.innerText()).trim() === "Details");
    check("choose on a phone: it fits", await fits(page));
    await more.tap();
    check("choose on a phone: a tap on it opens the details", await showsDetails(page));
  }),
  visit("paste on a phone", "", { width: 390, height: 844, isMobile: true, hasTouch: true }, async (page) => {
    // The clipboard belongs to the visit "app". The button pastes the last copy of the page.
    await page.evaluate(() => void (document.execCommand = () => false));
    await page.tap("#example");
    await placed(page);
    const paste = page.locator("#paste"),
      hint = () => page.locator("#hint").innerText(),
      count = () => page.locator(".card").count(),
      before = await count();
    check("paste on a phone: no button before a copy", !(await paste.isVisible()));
    await page.locator(".card .name").first().tap();
    await page.tap("#more");
    await page.tap("#copy");
    check(`paste on a phone: Copy closes the details, and the page says what it copied: ${await hint()}`, !(await showsDetails(page)) && /^Copied \S/.test(await hint()));
    check("paste on a phone: the button is there, and the bar fits", (await paste.isVisible()) && (await fits(page)));
    await paste.tap();
    await page.waitForFunction((n) => document.querySelectorAll(".card").length > n, before);
    check(`paste on a phone: one more card: ${before} to ${await count()}`, (await count()) === before + 1);
    // To another plan, after a cut. The details of what is gone are closed, thus the bar shows.
    await page.tap("#more");
    await page.tap("#cut");
    await page.waitForFunction((n) => document.querySelectorAll(".card").length === n, before);
    check(`paste on a phone: the page says what it cut: ${await hint()}`, /^Cut \S/.test(await hint()) && (await paste.isVisible()));
    await page.tap("#new-plan");
    await paste.tap();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 1);
    check("paste on a phone: it goes to another plan too", (await count()) === 1);
  }),
  // The README says that a screen has at least 360 px.
  ...[360, 382, 701, 761, 1280].map((width) =>
    visit(`actions ${width}`, "", { width, height: 579, ...(width < 701 && { isMobile: true, hasTouch: true }) }, async (page) => {
      await page.evaluate(() => void (document.execCommand = () => false));
      await page.click("#example");
      await placed(page);
      const small = width < 701,
        shows = () =>
          page
            .locator("#copy-chosen, #remove-chosen, #paste")
            .evaluateAll((l) => l.flatMap((b) => (b.checkVisibility() ? [b.ariaLabel + (b.innerText.trim() && ":" + b.innerText.trim())] : [])).join(" ")),
        // No button has its name cut off, and none gets another size when others show or hide.
        sizes = {},
        room = async () => {
          const now = await page
            .locator(".bar > *, #views button")
            .evaluateAll((l) => l.filter((b) => b.checkVisibility()).map((b) => [b.id + b.innerText, b.getBoundingClientRect().width, b.scrollWidth <= b.clientWidth + 1]));
          return now.every(([id, w, whole]) => whole && Math.abs((sizes[id] ??= w) - w) < 0.1) && (await page.locator(".bar").evaluate((b) => b.scrollWidth <= b.clientWidth));
        },
        is = async (what, names) => {
          const now = await shows(),
            good = names.map((n) => (width < 761 ? n : `${n}:${n}`)).join(" ");
          check(`actions ${width}: ${what}: ${now}`, now === good && (await fits(page)) && (await room()));
        },
        count = () => page.locator(".card").count(),
        before = await count(),
        card = page.locator(".card .name").first();
      await is("none when nothing is chosen", []);
      await card.click();
      await is("for a card", ["Copy", "Remove"]);
      await page.click("#copy-chosen");
      await is("after a copy", small ? ["Paste"] : ["Copy", "Remove", "Paste"]);
      await page.click("#paste");
      await page.waitForFunction((n) => document.querySelectorAll(".card").length > n, before);
      await is("the pasted one is chosen", small ? ["Copy", "Remove"] : ["Copy", "Remove", "Paste"]);
      await page.click("#remove-chosen");
      await page.waitForFunction((n) => document.querySelectorAll(".card").length === n, before);
      await is("after Remove", ["Paste"]);
      await page.click("#undo");
      await page.waitForFunction((n) => document.querySelectorAll(".card").length > n, before);
      await card.click();
      await is("with Redo", small ? ["Copy", "Remove"] : ["Copy", "Remove", "Paste"]);
      await page.click("#redo");
      const lines = () => page.locator(".hit").count(),
        all = await lines();
      await page.locator(".hit").first().dispatchEvent("pointerdown", { button: 0, isPrimary: true, pointerId: 9 });
      await is("for a connection", ["Disconnect", "Paste"]);
      await page.click("#remove-chosen");
      await page.waitForFunction((n) => document.querySelectorAll(".hit").length < n, all);
      // The name at the top left chooses the open outpost, which is not in the view.
      await page.click("#undo");
      await page.locator(".card.outpost .name").first().dblclick();
      await page.waitForFunction(() => document.querySelectorAll("#way button").length > 1);
      await page.locator("#way button").last().click();
      check(
        `actions ${width}: the open outpost is not there to remove`,
        (await showsDetails(page)) && (await page.locator("#copy-chosen, #remove-chosen").evaluateAll((l) => l.every((b) => b.hidden))),
      );
      if (width < 1280) return;
      // What is gone from the view has no buttons.
      await page.locator("#way button").first().click();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      const middle = async (name) => {
          const { x, y, width: w } = await page.locator(".card .name", { hasText: name }).first().boundingBox();
          return [x + w / 2, y + 8];
        },
        gone = () => page.locator("#copy-chosen, #remove-chosen").evaluateAll((l) => l.every((b) => b.hidden)),
        cards = await count();
      const into = async () => {
        await page.mouse.move(...(await middle("Copper Ore Mine")));
        await page.mouse.down();
        await page.mouse.move(...(await middle("Steel Works")), { steps: 8 });
        await page.mouse.up();
        await page.waitForFunction((n) => document.querySelectorAll(".card").length < n, cards);
      };
      await page.mouse.click(...(await middle("Copper Ore Mine")));
      check(`actions ${width}: a card is chosen`, !(await gone()));
      await into();
      check(
        `actions ${width}: what went into an outpost is not chosen any more`,
        (await gone()) && !(await page.locator("#more").isVisible()) && !(await page.locator(".card.on").count()),
      );
      const left = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.length),
        places = await left();
      await page.keyboard.press("Delete");
      check(`actions ${width}: thus the Delete key does not remove it`, (await left()) === places);
      await page.click("#undo");
      await page.waitForFunction((n) => document.querySelectorAll(".card").length === n, cards);
      await page.mouse.click(...(await middle("Copper Ore Mine")));
      await page.click("#more");
      await into();
      check(`actions ${width}: open details keep it`, /Copper Ore Mine/.test(await page.locator("#chosen h2").innerText()));
      await page.click("#close");
      // Undo of a new connection while it is chosen.
      await page.click("#undo");
      await page.locator(".hit").first().dispatchEvent("pointerdown", { button: 0, isPrimary: true, pointerId: 9 });
      await page.click("#remove-chosen");
      await page.click("#undo");
      await page.locator(".hit").first().dispatchEvent("pointerdown", { button: 0, isPrimary: true, pointerId: 9 });
      check(`actions ${width}: a connection is chosen`, !(await gone()));
      await page.click("#redo");
      check(`actions ${width}: no button for a connection that Redo took away`, await gone());
      // The button pastes what was copied last, as Ctrl+V does, also if that was in another window.
      const other = await page.context().newPage();
      await other.goto(page.url());
      await placed(other);
      await other.evaluate(() => void (document.execCommand = () => false));
      await other.locator(".card .name", { hasText: "Iron Ore Mine" }).click();
      await other.click("#copy-chosen");
      await other.close();
      const mines = page.locator(".card .name", { hasText: "Iron Ore Mine" }),
        had = await mines.count();
      await page.click("#paste");
      await page.waitForFunction((n) => [...document.querySelectorAll(".card .name")].filter((e) => e.textContent.includes("Iron Ore Mine")).length > n, had);
      check(`actions ${width}: Paste brings the copy of another window`, (await mines.count()) === had + 1);
    }),
  ),
  visit("taller details", "", { width: 382, height: 579, isMobile: true, hasTouch: true }, async (page) => {
    await page.tap("#example");
    await placed(page);
    const grip = page.locator("#grip"),
      client = await page.context().newCDPSession(page),
      touch = (type, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 190, y }] }),
      tall = async () => Math.round((await page.locator("#details").boundingBox()).height),
      views = async () => Math.round((await page.locator(".panes").boundingBox()).height),
      /** A finger pulls the handle up by so many pixels. */
      pull = async (up) => {
        const q = await grip.boundingBox(),
          y = q.y + q.height / 2;
        // One after the other and without a rest at the end, as a quick finger. The taps after it must still work.
        await touch("touchStart", y);
        for (const k of [1, 2, 3, 4]) await touch("touchMove", y - (up * k) / 4);
        await touch("touchEnd");
        await drawn(page, 200);
        return tall();
      },
      openDetails = async () => {
        await page.locator(".card .name", { hasText: "Motor Assembler" }).tap();
        await page.locator("#more").tap();
      };
    check("taller details: no handle without the details", !(await grip.isVisible()));
    await openDetails();
    const usual = await tall(),
      clock = await page.locator("#clock").boundingBox(),
      bars = async () => [await page.locator(".head").isVisible(), await page.locator(".bar").isVisible()].join();
    check(`taller details: Count and Clock show at the usual size: ${clock.y + clock.height}`, clock.y + clock.height <= 579);
    check("taller details: the details take the space of the bars", (await bars()) === "false,false" && Math.abs((await views()) + 14 + usual - 579) < 2);
    await page.locator("#close").tap();
    check("taller details: the bars come back", (await bars()) === "true,true");
    await openDetails();
    const pulled = await pull(60);
    check(`taller details: the handle follows the finger: ${usual} ${pulled}`, Math.abs(pulled - usual - 60) < 3 && (await fits(page)));
    await page.reload();
    await placed(page);
    await openDetails();
    check(`taller details: the browser remembers the size: ${await tall()}`, Math.abs((await tall()) - pulled) < 3);
    const most = await pull(450);
    check(`taller details: the views keep some space: ${await views()}`, most > pulled && (await views()) === 96 && (await fits(page)));
    await grip.press("ArrowDown");
    check(`taller details: the arrow keys work too: ${await tall()}`, (await tall()) < most - 20);
    /** What shows of the details that are open. */
    const smallest = async (what) => {
      const seen = await page.evaluate(() => {
        const q = [...document.querySelectorAll("#details :is(h2, h2 + p, .halves)")].map((e) => e.getBoundingClientRect());
        return { words: q[1].bottom <= innerHeight, tabs: q[2].top < innerHeight };
      });
      check(`taller details: the smallest size has the title and the line below it, without the tabs: ${what} ${JSON.stringify(seen)}`, seen.words && !seen.tabs);
    };
    const chosen = await tall();
    await pull(-450);
    await smallest("a blueprint");
    await page.locator("#least").tap();
    check(`taller details: Restore brings the height back: ${await tall()}`, (await tall()) === chosen);
    await page.locator("#least").tap();
    await smallest("Minimize");
    await page.locator("#most").tap();
    const all = await page.locator("#details").boundingBox(),
      over = await page.evaluate(() => [[20, 20], [190, 300], [360, 570]].every(([x, y]) => document.elementFromPoint(x, y).closest("#details"))); // prettier-ignore
    check(`taller details: Maximize takes the whole screen: ${JSON.stringify(all)}`, over && all.y === 0 && all.height === 579 && all.width === 382);
    await page.locator("#most").tap();
    check(`taller details: Restore brings the height back from there too: ${await tall()}`, (await tall()) === chosen && (await grip.isVisible()));
    await page.locator("#most").tap();
    await page.locator("#close").tap();
    await openDetails();
    check(`taller details: the next ones open at the usual height: ${await tall()}`, (await tall()) === chosen);
    await page.locator("#least").tap();
    await page.locator("#way [aria-current]").tap();
    await smallest("the plan");
  }),
  // A press before the page has loaded all of its parts still opens the example.
  visit("a slow start", "", { width: 1400, height: 900, late: 1500 }, async (page) => {
    await page.click("#example");
    await page.locator(".card .name").first().waitFor({ timeout: 20000 });
    await placed(page);
    check("a slow start: the example stays", (await page.locator(".card .name").count()) > 1);
  }),
  visit("typing", "", { width: 1400, height: 900 }, async (page) => {
    /** Start with the same numbers, go to the clock, and type a 7 there. */
    const typed = async (go) => {
      for (const [id, v] of [
        ["#limit", 12],
        ["#clock", 150],
      ]) {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      }
      await page.evaluate(() => document.activeElement.blur());
      await go();
      await placed(page);
      await page.keyboard.type("7");
      return page.inputValue("#clock");
    };
    const at = (x) => page.click("#clock", { position: { x, y: 19 } });
    await page.click("#example");
    await placed(page);
    await page.locator(".card .name", { hasText: "Motor Assembler" }).click();
    await openDetails(page);
    for (const [how, go] of [
      ["a press before the number", () => at(41)],
      ["a press on the number", () => at(56)],
      ["a press after the number", () => at(90)],
      ["a press on its label", () => page.locator("label", { has: page.locator("#clock") }).locator("span").first().click()], // prettier-ignore
      ["a press after a change of the count", () => page.fill("#limit", "11").then(() => at(90))],
      ["the Tab key after a change of the count", () => page.fill("#limit", "11").then(() => page.keyboard.press("Tab"))],
    ]) {
      const v = await typed(go);
      check(`typing: replaces the number after ${how}: ${v}`, v === "7");
    }
    const second = await typed(async () => {
      await at(90);
      // Not a double click, which selects a word.
      await page.waitForTimeout(700);
      await at(90);
    });
    check(`typing: a second press puts the cursor in the number: ${second}`, second === "1507");
    const part = await typed(async () => {
      const b = await page.locator("#clock").boundingBox();
      await page.mouse.move(b.x + 90, b.y + 19);
      await page.mouse.down();
      await page.mouse.move(b.x + 56, b.y + 19, { steps: 4 });
      await page.mouse.up();
    });
    check(`typing: a drag selects a part of the number: ${part}`, /^1.*7$/.test(part));
  }),
  visit("details open at the top", "", { width: 1400, height: 900 }, async (page) => {
    const open = (name) => page.locator(".card", { hasText: name }).first().locator(".name").click({ button: "right" }),
      top = () => page.locator("#details").evaluate((d) => d.scrollTop),
      down = async () => {
        await page.locator("#details").evaluate((d) => (d.scrollTop = 60));
        check("top: the details scroll", (await top()) === 60);
      };
    await flatExample(page);
    // Low enough that all details have more than what fits.
    await page.setViewportSize({ width: 1400, height: 500 });
    await drawn(page, 200);
    await open("Stator Assembler");
    await down();
    await page.locator("#clock").evaluate((e) => ((e.value = "150"), e.dispatchEvent(new Event("change"))));
    await placed(page);
    check(`top: a change in the open details does not scroll them: ${await top()}`, (await top()) === 60);
    await open("Rotor Assembler");
    check(`top: the next blueprint opens at the top: ${await top()}`, (await top()) === 0);
    await down();
    await page.click("#close");
    await open("Rotor Assembler");
    check(`top: the same blueprint opens again at the top: ${await top()}`, (await top()) === 0);
    await down();
    await page.click("#way [aria-current]");
    check(`top: the numbers of the plan open at the top: ${await top()}`, (await top()) === 0);
  }),
  // Two blueprints share a belt of ingots. One of them needs few, thus its belts are slower than in its file, inside and outside.
  visit("slow", "", {}, async (page) => {
    const at = { y: 0, turn: 0 },
      link = (id, from, to, toPort) => ({ id, from, fromPort: "out ConveyorBeltMk2 16 2 6", to, toPort, item: "Desc_SteelIngot" });
    await page.evaluate(
      (text) => (localStorage["satisfactory-composer"] = text),
      JSON.stringify({
        composer: 1,
        places: [
          { id: "a", source: "example:steel-ingot", x: 0, z: 0, ...at },
          { id: "b", source: "example:steel-pipe:4", x: 80, z: -40, ...at, output: { item: "Desc_SteelPipe", rate: 15 } },
          { id: "c", source: "example:steel-beam:4", x: 80, z: 40, ...at, output: { item: "Desc_SteelPlate", rate: 60 } },
        ],
        links: [link("ab", "a", "b", "in ConveyorBeltMk2 -16 2 -6"), link("ac", "a", "c", "in ConveyorBeltMk3 -16 2 -6")],
      }),
    );
    await page.reload();
    await page.waitForSelector(".card");
    await placed(page);
    const lines = async () => {
        await page.waitForSelector("#all-buildings li:has(.swatch)");
        return (await page.locator("#all-buildings li:has(.swatch)").allInnerTexts()).map((t) => t.split(/\n/)[0].trim()).join();
      },
      inside = async (name) => {
        await page.locator(".card .name", { hasText: name }).click({ button: "right" });
        return lines();
      };
    await page.locator(".card .name").first().click({ button: "right" });
    await half(page, "Build");
    const pipe = await inside("Steel Pipe Constructor x4"),
      beam = await inside("Steel Beam Constructor x4");
    check(`slow: the belts in a blueprint follow its speed: ${pipe} / ${beam}`, pipe === "Belt Mk.1" && beam.includes("Belt Mk.3"));
    const todo = (await page.locator("#changes li").allInnerTexts()).join(" / ");
    check(`slow: says what to change: ${todo}`, /^Steel Ingot in\s+Mk\.3$/.test(todo));
    await page.locator('.hit[data-wire="a b Desc_SteelIngot"]').dispatchEvent("pointerdown", { button: 0 });
    const outside = await lines();
    check(`slow: the belt outside is the same: ${outside}`, outside === "Belt Mk.1,Belt Mk.3");
  }),
  visit("room", "", {}, async (page) => {
    const plan = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      put = async (p) => {
        await page.evaluate((text) => (localStorage["satisfactory-composer"] = text), JSON.stringify(p));
        await page.reload();
        // The page loads the plan after its files.
        await page.waitForSelector(".card");
        await placed(page);
      },
      warned = () => page.locator(".card.warned").count();
    await page.click("#example");
    await placed(page);
    // The person moved something, thus the page keeps all places.
    await put({ ...(await plan()), manual: true });
    await page.locator(".card .name", { hasText: "Motor Assembler" }).click({ button: "right" });
    const old = (await plan()).places;
    await page.locator("#goal").fill("60");
    await page.keyboard.press("Enter");
    await placed(page);
    const now = await plan();
    check("room: a blueprint that grows moves the others away", now.manual && !(await warned()) && now.places.some((p, i) => p.at[2] !== old[i].at[2]));
    // Two in the same space, as after a drag.
    const [a, b] = now.places;
    b.at = [a.at[0], b.at[1], a.at[2]];
    await put(now);
    check("room: says that two are in the same space", (await warned()) > 0);
    await page
      .locator(".card.warned")
      .first()
      .click({ position: { x: 20, y: 10 }, button: "right" });
    await page.getByRole("button", { name: "Make room" }).first().click();
    await placed(page);
    check("room: one press moves them apart", !(await warned()));
  }),
  visit("standby", "", { width: 1600, height: 1000 }, async (page) => {
    const foot = (name) =>
        page
          .locator(".card", { has: page.locator(".name", { hasText: name }) })
          .locator(".foot b")
          .innerText(),
      press = (name, o) => page.locator(".card .name", { hasText: name }).first().click(o),
      undo = () => page.click("#undo");
    await page.click("#example");
    await placed(page);
    const rotor = await foot("Rotor Assembler");
    await press("Rotor Assembler");
    await page.keyboard.press("s");
    check(`standby: S turns a blueprint off: ${await foot("Rotor Assembler")}`, (await foot("Rotor Assembler")) === "Standby" && !(await showsDetails(page)));
    check(`standby: what needs it stops: ${await foot("Motor Assembler")}`, (await foot("Motor Assembler")) === "Not used");
    await press("Rotor Assembler", { button: "right" });
    check("standby: the button shows it", (await page.getAttribute("#standby", "aria-pressed")) === "true" && !(await page.locator("#details .error").count()));
    await placed(page);
    await page.reload();
    await page.waitForSelector(".card");
    check("standby: it stays after a reload", (await foot("Rotor Assembler")) === "Standby");
    await press("Rotor Assembler", { button: "right" });
    await page.click("#standby");
    check("standby: a second press turns it on", (await foot("Rotor Assembler")) === rotor);
    // An outpost, and what is in it.
    await press("Steel Works", { button: "right" });
    await page.keyboard.press("s");
    check("standby: an outpost", (await foot("Steel Works")) === "Standby" && (await foot("Stator Assembler")) === "Not used");
    await page.keyboard.press("o");
    const inside = await page.locator(".card:not(.gate) .foot b").allInnerTexts();
    check(`standby: all in the outpost: ${inside}`, inside.length > 1 && inside.every((t) => t === "Standby"));
    await page.locator(".card:not(.gate) .name").first().click({ button: "right" });
    check("standby: the details name the outpost", (await page.locator("#standby-by").innerText()) === "On standby with Steel Works.");
    await page.click("#standby-by button");
    check("standby: and lead to it", (await page.inputValue("#outpost-title")) === "Steel Works");
    await page.keyboard.press("s");
    check("standby: the outpost works again", (await foot("Steel Works")) !== "Standby");
    // Several at the same time: one that is on goes off with the others.
    await press("Rotor Assembler");
    await page.keyboard.press("s");
    await press("Stator Assembler", { modifiers: ["Shift"] });
    await page.keyboard.press("s");
    check("standby: several", (await foot("Rotor Assembler")) === "Standby" && (await foot("Stator Assembler")) === "Standby");
    await page.keyboard.press("s");
    check("standby: several on again", (await foot("Rotor Assembler")) === rotor && (await foot("Stator Assembler")) !== "Standby");
    await undo();
    check("standby: Undo brings it back", (await foot("Rotor Assembler")) === "Standby");
  }),
  visit("waiting", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(waitingPlan))}` }, async (page) => {
    const { saved, drop } = toolsOf(page),
      card = (name) => page.locator(".card", { has: page.locator(".name", { hasText: name }) }),
      dot = (c, side, item) => c.locator(`.end.${side}`, { hasText: item }).locator(".dot"),
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " "),
      links = async () => (await saved()).links.map((l) => `${l.from} ${l.to}`).sort().join(); // prettier-ignore
    await placed(page);
    await card("Extra").getByRole("button", { name: "Open" }).click();
    // The input for any item is then for this one, and the item goes on to the container behind it.
    await drop(dot(card(/^Input$/), "out", "Iron Ingot"), dot(card("Iron Storage"), "in", "Any item"));
    check(`waiting: from the Input to an input for any item: ${await links()}`, (await links()) === "copper two,iron one" && !(await saved()).places.some((p) => p.brings));
    await page.locator("#way button").first().click();
    const made = await foot("Smelter: Iron Ingot");
    await card("Extra").locator(".name").click();
    await page.keyboard.press("s");
    check(
      `waiting: nothing runs for containers on standby: ${made}, ${await foot("Smelter: Iron Ingot")}`,
      made !== "Not used" && (await foot("Smelter: Iron Ingot")) === "Not used" && (await foot("Smelter: Copper Ingot")) === "Not used",
    );
    await page.keyboard.press("s");
    check("waiting: and it runs again after it", (await foot("Smelter: Iron Ingot")) === made);
  }),
  // What asks for the items is the rate of the outpost, and nothing in it has a number.
  visit("rate", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(ratePlan))}` }, async (page) => {
    const smelter = page.locator(".card .name", { hasText: "Smelter" }),
      comes = async () => (await page.locator(".card", { has: page.locator(".name", { hasText: "Store" }) }).locator(".end.in small").innerText()).replace(/\s+/g, " ").trim(); // prettier-ignore
    await page.waitForSelector(".card .end.in small");
    // The rate is at least, thus the container takes all that the smelters make, with a lock and without one.
    check(`rate: the card says how much comes in: ${await comes()}`, (await comes()) === "60 of ≥ 1/min");
    await smelter.click({ button: "right" });
    await page.keyboard.press("l");
    await page.waitForSelector("#locked");
    check(`rate: a lock changes nothing: ${await comes()}`, (await comes()) === "60 of ≥ 1/min" && !(await page.locator("#unused").count()));
    await page.keyboard.press("l");
    check(`rate: and it unlocks: ${await comes()}`, !(await page.locator("#locked").count()) && (await comes()) === "60 of ≥ 1/min");
  }),
  visit(
    "rate, exactly",
    "",
    { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(ratePlan).replace('">"', '"="'))}` },
    async (page) => {
      await page.locator(".card .name", { hasText: "Smelter" }).click({ button: "right" });
      check("rate: the details say who needs it", (await page.locator("#details").innerText()).includes("Store asks for 1/min of Iron Ingot at its Input."));
    },
  ),
  visit("just over", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(overPlan))}` }, async (page) => {
    await page.locator(".card .name", { hasText: "Smelter" }).click({ button: "right" });
    for (const [rate, text] of [
      [1200, ""],
      [1200.1, "Only 1,200/min is possible. Copper Ore Mine is limited to 10 nodes at 100%."],
      [1201, "Only 1,200/min is possible. Copper Ore Mine is limited to 10 nodes at 100%."],
    ]) {
      await page.fill("#goal", `${rate}`);
      await page.press("#goal", "Tab");
      await placed(page);
      const error = (await page.locator("#goal-error").allInnerTexts()).join(),
        note = (await page.locator("#less").allInnerTexts()).join();
      check(`just over: ${rate}: ${error} ${note}`, error === text && !note);
    }
  }),
  // The details of each node open, whatever is locked or on standby. A number that one of them can't show would stop the page.
  visit("every", "", { width: 1500, height: 1100, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(everyPlan))}` }, async (page) => {
    const names = () => page.locator(".card .name").allInnerTexts(),
      /** The title of the details. An outpost has its own in a field. */
      title = async () => [(await page.locator("#details").innerText()).split("\n")[0], await page.locator("#details input").first().inputValue()],
      /** Open the details of each card that shows, and say which of them did not come. Input and Output are those of the outpost. */
      openAll = async () => {
        const missed = [];
        for (const [i, name] of (await names()).entries()) {
          // A press first, because a right click on one of several that are chosen is for all of them.
          await page.locator(".card .name").nth(i).click();
          await page.locator(".card .name").nth(i).click({ button: "right" });
          if (!["Input", "Output"].includes(name) && !(await title()).includes(name)) missed.push(name);
        }
        return missed;
      },
      /** The same for all that is in an outpost, too. */
      sweep = async () => {
        const missed = await openAll();
        for (const o of everyPlan.outposts) {
          await page.locator(".card .name", { hasText: o.name }).click();
          await page.keyboard.press("o");
          missed.push(...(await openAll()));
          await page.keyboard.press("Escape");
          await page.keyboard.press("Escape");
        }
        return missed;
      },
      all = async (key) => {
        await page.locator(".card .name").first().click();
        await page.keyboard.press("Control+a");
        await page.keyboard.press(key);
      },
      standby = async (name) => {
        await page.locator(".card .name", { hasText: name }).click();
        await page.keyboard.press("s");
      };
    await page.waitForSelector(".card");
    const fine = async (name, also = true) => {
      const missed = await sweep();
      check(`every: ${name}: ${missed}`, !missed.length && also);
    };
    await all("l");
    await fine("all details open with a lock", (await names()).length === 12 && (await page.locator(".card .padlock").count()) > 5);
    await standby("Later");
    await standby("Store");
    await fine("and with other outposts on standby");
    await standby("Copper Works");
    await standby("Space Elevator");
    await fine("and with more of them");
  }),
  visit("built", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(builtPlan))}` }, async (page) => {
    const card = (name) => page.locator(".card", { has: page.locator(".name", { hasText: name }) }),
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " ").trim(),
      press = async (name, key) => {
        await card(name).locator(".name").click();
        await page.keyboard.press(key);
      },
      note = async (name) => {
        await card(name).locator(".name").click({ button: "right" });
        return (await page.locator("#unused").innerText()).replace(/\s+/g, " ").trim();
      };
    await page.waitForSelector(".card");
    const sized = [await foot("Mine"), await foot("Smelter")];
    check(`built: three smelters for the plates: ${sized}`, sized.join() === "1 × at 62.5% of 100%,3 × at 83.3%");
    await press("Mine", "l");
    await press("Smelter", "l");
    check("built: the press changes no number", [await foot("Mine"), await foot("Smelter")].join() === sized.join());
    const swap = async () => {
      await press("One", "s");
      await press("Two", "s");
    };
    // The plates stop, and the container of the other outpost takes what the smelters make. They stay at the 83.3% that showed at the lock.
    await swap();
    const kept = [await foot("Mine"), await foot("Smelter")];
    check(`built: the clock speed that shows stays: ${kept}`, kept.join() === sized.join() && (await card("Two").innerText()).includes("75/min"));
    // With 100% set first, the lock builds them at 100%, and the container takes all of it, as in the game.
    await swap();
    await press("Smelter", "l");
    await card("Smelter").locator(".name").click({ button: "right" });
    await page.locator("#clock").evaluate((e) => ((e.value = "100"), e.dispatchEvent(new Event("change"))));
    // The card follows a moment after the field.
    await card("Smelter")
      .locator(".foot", { hasText: "of 100%" })
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    check(`built: 100% is set: ${await foot("Smelter")}`, (await foot("Smelter")) === "3 × at 83.3% of 100%");
    await press("Smelter", "l");
    await swap();
    const full = [await foot("Mine"), await foot("Smelter"), await foot("Two")];
    check(`built: the smelters fill the container: ${full}`, full.slice(0, 2).join() === "1 × at 75% of 100%,3 × at 100%" && (await card("Two").innerText()).includes("90/min"));
    const why = await note("Mine");
    check(`built: the details of the mine say why: ${why}`, why === "Only 75% is needed, because Smelter: Iron Ingot is locked.");
    // Without the lock, there are only as many as the plan needs.
    await press("Smelter", "l");
    check(`built: without the lock, the smelters are not there: ${await foot("Smelter")}`, !(await foot("Smelter")).startsWith("3 ×"));
  }),
  visit("full", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(fullPlan))}` }, async (page) => {
    const card = (name) => page.locator(".card", { has: page.locator(".name", { hasText: name }) }),
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " ").trim(),
      now = async () => `${await foot("Storage Container")}, ${await foot("Mine")}`;
    await page.waitForSelector(".card");
    check(`full: a container fills, and the mine works in full: ${await now()}`, (await now()) === "90/min, 1 × at 100%");
    await card("Mine").locator(".name").click({ button: "right" });
    check("full: a mine can't be full", (await page.locator("#full").count()) === 0);
    await card("Storage Container").locator(".name").click({ button: "right" });
    check("full: the button in the details", (await page.locator("#full").getAttribute("aria-pressed")) === "false");
    await page.locator("#full").click();
    check(`full: it takes in nothing more: ${await now()}`, (await now()) === "Full, 1 × at 25%" && (await page.locator("#full").getAttribute("aria-pressed")) === "true");
    // The person set it, so it is green, as each number of the person.
    const greens = [card("Storage Container").locator(".foot b"), page.locator("#details .set", { hasText: "Full" }), page.locator("#full")],
      colors = await Promise.all([...greens, card("Smelter").locator(".set").first()].map((q) => q.evaluate((e) => getComputedStyle(e).color)));
    check(`full: it is green: ${colors}`, new Set(colors).size === 1);
    await page.keyboard.press("f");
    check(`full: the key F: ${await now()}`, (await now()) === "90/min, 1 × at 100%");
    // For all that is chosen, and it stays with the plan.
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("f");
    await page.reload();
    await page.waitForSelector(".card");
    check(`full: it stays with the plan: ${await now()}`, (await now()) === "Full, 1 × at 25%");
    await page.click("#way button");
    const list = page.locator("#constraints li", { hasText: "Storage Container" });
    check("full: it is a constraint of the plan", (await list.locator(".set").innerText()).startsWith("Full"));
    await list.getByRole("button", { name: "Clear" }).click();
    check(`full: the list can clear it: ${await now()}`, (await now()) === "90/min, 1 × at 100%");
    for (const [name, text] of [
      ["Dimensional Depot", "Full"],
      ["Space Elevator", "Phase 1: Full"],
    ]) {
      check(`full: ${name}: ${await foot(name)}`, (await foot(name)) === text);
      await card(name).locator(".name").click({ button: "right" });
      await page.locator("#full[aria-pressed=true]").click();
      check(`full: ${name}, and not full: ${await foot(name)}`, !(await foot(name)).includes("Full"));
    }
  }),
  visit("evenly", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(evenPlan))}` }, async (page) => {
    const card = (name) => page.locator(".card", { has: page.locator(".name", { hasText: name }) }),
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " ").trim();
    await page.waitForSelector(".card");
    for (const name of ["Smelter", "Iron Plate", "Iron Rod"]) {
      await card(name).locator(".name").click();
      await page.keyboard.press("l");
    }
    // As at a splitter in the game, each gets the same: 30/min, which is half of what its machines can take.
    const now = [await foot("Iron Plate"), await foot("Iron Rod")];
    check(`evenly: two that want more get the same: ${now}`, now.join() === "2 × at 50% of 100%,4 × at 50% of 100%");
    await card("Iron Plate").locator(".name").click({ button: "right" });
    const why = (await page.locator("#unused").innerText()).replace(/\s+/g, " ").trim();
    check(`evenly: the details say why: ${why}`, why === "Only 50% is possible. Smelter: Iron Ingot is limited to 2 machines at 100%.");
  }),
  visit("lock", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(lockPlan))}` }, async (page) => {
    const card = (name) => page.locator(".card", { has: page.locator(".name", { hasText: name }) }),
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " ").trim(),
      press = async (name, key) => {
        await card(name).locator(".name").click();
        await page.keyboard.press(key);
      },
      green = (name) => card(name).locator(".foot .set").count();
    await page.waitForSelector(".card");
    check("lock: the clock speed is the one of the person", (await foot("Smelter")) === "3 × at 83.3% of 100%" && (await green("Smelter")) === 1);
    await press("Smelter", "l");
    check("lock: only the clock speed of the person is green", (await foot("Smelter")) === "3 × at 83.3% of 100%" && (await green("Smelter")) === 1);
    await card("Smelter").locator(".name").click({ button: "right" });
    check("lock: nothing can change", (await page.locator("#goal, #limit, #clock, #recipe").evaluateAll((l) => l.length === 4 && l.every((e) => e.matches(":disabled")))) === true);
    check(
      "lock: it comes to the sign",
      (await page.locator(".unit:has(#clock) .sign").innerText()) === "≤" && (await page.locator(".unit:has(#clock) .sign .padlock").count()) === 1,
    );
    check(
      "lock: the output is not locked, thus it has no padlock",
      (await page.locator(".unit:has(#goal) .padlock").count()) === 0 && (await page.locator(".unit:has(#limit) .padlock").count()) === 1,
    );
    check("lock: the fields show the numbers", (await page.locator("#limit").getAttribute("placeholder")) === "3" && (await page.locator("#clock").inputValue()) === "100");
    // The title stays below the line around the card: nothing in it has a place of its own, and the padlock is inside it.
    const title = await page
      .locator(".card:has(.padlock) .name")
      .first()
      .evaluate((name) => {
        const [box, lock] = [name, name.querySelector(".padlock")].map((e) => e.getBoundingClientRect());
        return (
          [name, ...name.children].every((e) => getComputedStyle(e).position === "static") && lock.top > box.top + 4 && lock.bottom < box.bottom - 4 && lock.right < box.right - 4
        );
      });
    check("lock: the padlock is a part of the title, and nothing covers the line around the card", title);
    await press("Plate", "s");
    await press("Rod", "s");
    check(`lock: it goes slower: ${await foot("Smelter")}`, (await foot("Smelter")) === "3 × at 50% of 100%" && (await foot("Rod")).startsWith("3 ×"));
    await placed(page);
    await page.reload();
    await page.waitForSelector(".card .padlock");
    await press("Smelter", "l");
    check("lock: the number of the person is back", (await foot("Smelter")) === "2 × at 75% of 100%" && !(await page.locator(".padlock").count()));
    // What is on standby has no numbers to lock.
    await card("Plate").locator(".name").click({ button: "right" });
    check("lock: what has no numbers shows the button, but it does nothing", await page.locator("#lock").isDisabled());
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("l");
    check("lock: all that works", (await page.locator(".card .padlock").count()) === 2);
    await page.keyboard.press("l");
    check("lock: and back", !(await page.locator(".card .padlock").count()) && (await green("Smelter")) === 1);
  }),
  visit("signs", "", { width: 1400, height: 1000, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(signsPlan))}` }, async (page) => {
    const { saved } = toolsOf(page),
      card = (name) => page.locator(".card", { has: page.locator(".name", { hasText: name }) }),
      open = (name) => card(name).locator(".name").click({ button: "right" }),
      sign = (id) => page.locator(`.unit:has(#${id}) .sign select`),
      shown = (id) => page.locator(`.unit:has(#${id}) .sign span`).innerText(),
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " ");
    await placed(page);
    await open("Copper Ore Mine");
    check("signs: an empty field has the one that its number would have", (await shown("goal")) === "=" && (await shown("limit")) === "=");
    check("signs: a clock speed is at most", (await sign("clock").inputValue()) === "<" && (await foot("Storage Container")) === "90/min");
    await sign("clock").selectOption("=");
    check(
      `signs: a mine in full fills the container: ${await foot("Storage Container")}`,
      (await foot("Storage Container")) === "90/min" && (await foot("Copper Ore Mine")).endsWith("= 100%"),
    );
    // The container takes 15 of it, and then the rest has no place.
    await open("Storage Container");
    await page.fill("#ask-Desc_OreCopper", "15");
    await page.press("#ask-Desc_OreCopper", "Enter");
    await open("Copper Ore Mine");
    check("signs: the field says what has no place", /75\/min of Copper Ore has nowhere to go/.test(await page.locator("#efficiency.error").innerText()));
    check("signs: the card shows the efficiency", /\b37\.5% efficiency$/.test(await foot("Copper Ore Mine")));
    await open("Storage Container");
    await sign("ask-Desc_OreCopper").selectOption(">");
    check("signs: at least takes the rest", (await foot("Storage Container")) === "90/min" && /left over, it is 90\/min/.test(await page.locator("#details").innerText()));
    await placed(page);
    await page.reload();
    await page.waitForSelector(".card");
    check("signs: they stay after a reload", (await foot("Storage Container")) === "90/min");
    // In the field, the keys do it too, also with a number that is only typed yet.
    await open("Storage Container");
    await page.fill("#ask-Desc_OreCopper", "90");
    await page.keyboard.press("=");
    await placed(page);
    const now = (await saved()).places.find((p) => p.id === "container");
    check(
      `signs: a key changes it: ${JSON.stringify(now)}`,
      now.asks.Desc_OreCopper === 90 && now.signs["asks Desc_OreCopper"] === "=" && (await page.inputValue("#ask-Desc_OreCopper")) === "90",
    );
    // The sign goes with its number.
    const mine = async () => (await saved()).places.find((p) => p.id === "mine");
    await open("Copper Ore Mine");
    await page.fill("#clock", "");
    await page.press("#clock", "Enter");
    await placed(page);
    check("signs: a removed number has none", !(await mine()).signs && (await shown("clock")) === "≤");
    // In an empty field, a sign sets the number that the field shows, also if it is the sign that is there.
    for (const [id, to, number] of [
      ["clock", "=", "100"],
      ["goal", "=", "120"],
    ]) {
      await sign(id).selectOption(to);
      await placed(page);
      check(`signs: ${to} in an empty field sets its number: ${await page.inputValue("#" + id)}`, (await page.inputValue("#" + id)) === number && (await shown(id)) === to);
    }
    check("signs: then it is a constraint", (await mine()).clock === 1 && (await mine()).output.rate === 120 && (await mine()).signs.output === "=");
    // A sign and then a number: the number replaces the one that the sign set.
    await page.fill("#goal", "");
    await page.press("#goal", "Enter");
    await placed(page);
    await page.focus("#goal");
    await page.keyboard.press(">");
    await placed(page);
    await page.keyboard.type("45");
    await page.keyboard.press("Enter");
    await placed(page);
    check(`signs: a key and then a number: ${JSON.stringify(await mine())}`, (await mine()).signs.output === ">" && (await mine()).output.rate === 45);
    // The list stays open beside a number that is only typed yet, and the number comes with the sign, or when the person goes on.
    const list = await sign("goal").elementHandle();
    await page.fill("#goal", "50");
    await sign("goal").focus();
    await page.waitForTimeout(200);
    check("signs: the list stays open beside a new number", await list.evaluate((q) => q.isConnected));
    await list.selectOption("<");
    await placed(page);
    check("signs: the new number and its sign", (await mine()).output.rate === 50 && (await mine()).signs.output === "<");
    await page.fill("#goal", "55");
    await sign("goal").focus();
    await page.focus("#limit");
    await placed(page);
    check("signs: a new number without a new sign", (await mine()).output.rate === 55 && (await mine()).signs.output === "<");
    // After a wrong number, the keys work again.
    await page.fill("#goal", "0");
    await page.press("#goal", "Enter");
    await page.fill("#goal", "60");
    await page.keyboard.press(">");
    await placed(page);
    check("signs: a key after a wrong number", (await mine()).output.rate === 60 && (await mine()).signs.output === ">");
  }),
  // Only Reflow and Arrange put things in order. Nobody moved anything here, and still all of it stays.
  visit("stays", "", {}, async (page) => {
    const saved = () =>
        page.evaluate(() => {
          const { open } = JSON.parse(localStorage["satisfactory-composer plans"]);
          return JSON.parse(localStorage["satisfactory-composer" + (open && " plan " + open)]);
        }),
      spots = ({ places }, n = 11) => places.slice(0, n).map((p) => [p.id, ...p.at, p.turns, p.stack?.rows, p.stack?.floors].join(" ")).join("\n"), // prettier-ignore
      nodes = ({ places }, n = 11) => places.slice(0, n).map((p) => p.node.join(" ")).join("\n"), // prettier-ignore
      open = (name) => page.locator(".card .name", { hasText: name }).click({ button: "right" }),
      put = async (id, v) => {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      },
      /** What is not where it was: in the 3D view, in the graph, or both. */
      moved = async (old, n) => {
        const now = await saved();
        return [...(spots(now, n) === spots(old, n) ? [] : ["3D view"]), ...(nodes(now, n) === nodes(old, n) ? [] : ["graph"])].join(" and ");
      };
    await flatExample(page);
    const first = await saved();
    await open("Rotor Assembler");
    await put("#limit", 3);
    check(`stays: a limit moves nothing: ${await moved(first)}`, !(await moved(first)));
    await put("#limit", "");
    await open("Motor Assembler");
    await put("#goal", 5);
    check(`stays: a lower rate moves nothing: ${await moved(first)}`, !(await moved(first)));
    await put("#goal", 10);
    check(`stays: the old rate again moves nothing: ${await moved(first)}`, !(await moved(first)));
    await page.click("#add");
    await page.keyboard.type("Computer");
    await (await rowsWith(page, /^Computer/)).first().click(); // prettier-ignore
    await placed(page);
    check(`stays: a new blueprint moves nothing: ${await moved(first)}`, (await saved()).places.length === 12 && !(await moved(first)));
    await copyHere(page);
    await page.waitForFunction(() => JSON.parse(localStorage["satisfactory-composer"]).places.length === 13);
    await placed(page);
    check("stays: a copy stands in nothing else", (await saved()).places.length === 13 && !(await page.locator(".card.warned").count()) && !(await moved(first)));
    await page.getByRole("button", { name: "Add automatically" }).click();
    await placed(page);
    const more = await saved();
    check(`stays: all that it needs finds a place: ${more.places.length} blueprints`, more.places.length > 13 && !(await page.locator(".card.warned").count()));
    await page.reload();
    await page.waitForSelector(".card");
    await placed(page);
    check(`stays: a reload moves nothing: ${await moved(more, 99)}`, !(await moved(more, 99)));
    await page.click("#reflow-here");
    await placed(page);
    const order = await saved();
    check(`stays: Reflow moves only the 3D view: ${await moved(more, 99)}`, (await moved(more, 99)) === "3D view");
    await page.click("#undo");
    await placed(page);
    check("stays: undo brings the own order back", !(await moved(more, 99)));
    await page.click("#redo");
    await placed(page);
    check("stays: redo has the order of Reflow again", !(await moved(order, 99)));
    // Fewer nodes, and another mine: the numbers of all others stay.
    await open("Coal Mine");
    await put("#limit", 1);
    await put("#clock", 250);
    check(`stays: another number of nodes moves nothing: ${await moved(order, 99)}`, !(await moved(order, 99)));
    // One more mine for the same foundry, from its input in the graph.
    await page.click("#close");
    await drawn(page, 200);
    const from = await page.locator(".card", { hasText: "Steel Ingot Foundry" }).locator(".end.in", { hasText: "Coal" }).locator("i").boundingBox(); // prettier-ignore
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    // An empty place, below all cards.
    await page.mouse.move(60, 720, { steps: 5 });
    await page.mouse.up();
    await (await rowsWith(page, "Coal Mine")).first().click();
    await placed(page);
    const n = order.places.length,
      mines = (await saved()).places.filter((p) => p.source.startsWith("mine:Desc_Coal")).length;
    check(`stays: another mine moves nothing: ${await moved(order, n)}`, mines === 2 && !(await moved(order, n)));
    // A file has the whole layout: it comes back in an empty plan.
    const text = JSON.stringify({ composer: 1, ...(await saved()) });
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]),
      file = await download.path(),
      kept = await saved();
    await removeCards(page);
    await page.setInputFiles("#open", file);
    await page.waitForSelector(".card");
    await placed(page);
    check(`stays: a saved file has the layout: ${await moved(kept, 99)}`, (await saved()).places.length === kept.places.length && !(await moved(kept, 99)));
    // A file of an older version does not say that the places are fixed.
    const older = JSON.parse(text);
    delete older.manual;
    delete older.drawn;
    older.places[0].at[2] -= 80;
    await page.setInputFiles("#open", { name: "older.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(older)) });
    await page.waitForFunction(() => document.querySelectorAll(".tab").length === 2);
    await placed(page);
    check(`stays: an older file keeps its layout: ${await moved(older, 99)}`, !(await moved(older, 99)));
    await closePlan(page);
    await placed(page);
    await page.keyboard.press("Escape");
    const zoomIn = async () => {
        await page.locator("#graph").hover();
        await page.mouse.wheel(0, -300);
      },
      shows = () => page.evaluate(() => document.querySelector("[data-whole]").dataset.whole),
      look = () => page.evaluate(() => document.querySelector("[data-look]").dataset.look),
      chosen = page.locator(".card.on"),
      where = async () =>
        Object.values(await chosen.boundingBox())
          .map(Math.round)
          .join();
    await zoomIn();
    check("stays: nothing is chosen, and not all shows", !(await chosen.count()) && (await shows()) === "false");
    await page.click("#arrange");
    await placed(page);
    check(`stays: Arrange moves only the graph: ${await moved(order, n)}`, (await moved(order, n)) === "graph");
    check("stays: Arrange shows all if nothing is chosen", (await shows()) === "true");
    // With a chosen card, that one stays where it is on the screen, and the others go around it.
    const arranged = nodes(await saved(), 99),
      last = page.locator(".card:not(.gate)").last(),
      { x, y } = await last.locator(".name").boundingBox();
    await page.mouse.move(x + 5, y + 5);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 90, { steps: 4 });
    await page.mouse.up();
    await last.locator(".name").click();
    await zoomIn();
    const [before, view] = [await where(), await look()];
    check("stays: a card was dragged, and is chosen", (await chosen.count()) === 1 && nodes(await saved(), 99) !== arranged);
    await page.click("#arrange");
    await placed(page);
    const around = (text) => {
      const at = text.split("\n").map((t) => t.split(" ").map(Number));
      return at.map(([a, b]) => [a - at[0][0], b - at[0][1]].join(" ")).join("\n");
    };
    check(`stays: Arrange keeps the chosen card in its place: ${before} ${await where()}`, (await where()) === before && (await look()) === view);
    check("stays: the others are in order around it", around(nodes(await saved(), 99)) === around(arranged));
  }),
  visit("impossible", "", {}, async (page) => {
    const open = (name) => page.locator(".card .name", { hasText: name }).click({ button: "right" }),
      put = async (id, v) => {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      },
      saved = () => page.evaluate(() => localStorage["satisfactory-composer"]),
      /** The number in a field, and what is wrong with it. */
      field = async (id) => {
        const error = page.locator(id + "-error"),
          red = (await page.getAttribute(id, "aria-invalid")) === "true";
        return [await page.inputValue(id), red ? await error.innerText() : (await error.count()) ? "not red" : ""].join(": ");
      };
    await page.click("#example");
    await placed(page);
    await open("Motor Assembler");
    check(
      "impossible: a new factory starts with an empty rate",
      (await page.inputValue("#goal")) === "" &&
        (await page.getAttribute("#goal", "placeholder")) === "10" &&
        /^Motor/.test(await page.locator("label", { has: page.locator("#goal") }).innerText()),
    );
    const before = await saved();
    for (const [id, v, text] of [
      ["#goal", 0, "This must be more than 0. Leave it empty to make as much as possible."],
      ["#goal", -5, "This must be more than 0. Leave it empty to make as much as possible."],
      ["#limit", -1, "This must be from 0 to 1,000."],
      ["#limit", 1001, "This must be from 0 to 1,000."],
      ["#clock", 400, "This must be from 1 to 250."],
    ]) {
      await put(id, v);
      check(`impossible: ${v} stays in ${id} and changes nothing: ${await field(id)}`, (await field(id)) === `${v}: ${text}` && (await saved()) === before);
    }
    await put("#goal", 30);
    check("impossible: a good number takes the errors away", !(await page.locator("#details .error").count()));
    await put("#rows", 50);
    check(`impossible: too many rows: ${await field("#rows")}`, (await field("#rows")) === "50: This must be from 1 to 3.");
    await put("#limit", 2);
    check(
      `impossible: a limit is too low for the rate: ${await field("#goal")} ${await field("#limit")}`,
      (await field("#goal")) === "30: Only 20/min is possible." && (await field("#limit")) === "2: 30/min needs 3 copies. Overclock to 150%",
    );
    await page.click("#overclock");
    await placed(page);
    check(
      "impossible: a higher clock speed repairs it",
      !(await page.locator("#details .error").count()) &&
        (await page.inputValue("#clock")) === "150" &&
        (await page.inputValue("#limit")) === "2" &&
        (await page.locator("#shards").innerText()) === "4 Power Shards",
    );
    // The card shows in color what the person set.
    const set = () => page.locator(".card .set").allInnerTexts();
    check(`impossible: the numbers of the person have a color: ${await set()}`, (await set()).join() === "30/min,2 ×,at 150%");
    // A limit at another blueprint: both say so, with the way to the other one.
    await open("Rotor Assembler");
    await put("#limit", 4);
    check(`impossible: a limit says who needs more: ${await field("#limit")}`, /^4: Motor Assembler x2 needs \d+ copies here\./.test(await field("#limit")));
    const beside = await page.evaluate(() => {
      const b = document.querySelector(".card.warned .foot b");
      return b && b.offsetLeft - b.parentElement.offsetLeft;
    });
    check(`impossible: the count is beside the sign of a problem: ${beside}`, beside && beside < 50);
    check("impossible: the limit is red in the graph too", (await page.locator(".card .foot .held").count()) === 1);
    await page.locator("#limit-error button").first().click();
    check(`impossible: the rate names the limit: ${await field("#goal")}`, /is possible\. Rotor Assembler is limited to 4 copies\.$/.test(await field("#goal")));
    // Without a rate, the end of the line makes what the limit permits, and follows it.
    const label = () => page.locator("label", { has: page.locator("#goal") }).innerText(),
      rate = async () =>
        `${await page.inputValue("#goal")}|${await page.getAttribute("#goal", "placeholder")}|${(await label()).split("\n")[0]}|${await page.locator("#goal-note").innerText()}`;
    await put("#goal", "");
    check(
      `impossible: an empty rate is as much as possible: ${await rate()}`,
      (await rate()) === "|4.8|Motor|As much as possible." && !(await page.locator("#details .error").count()),
    );
    await open("Rotor Assembler");
    await put("#limit", 8);
    await open("Motor Assembler");
    check(`impossible: it follows the limit: ${await rate()}`, (await rate()) === "|9.6|Motor|As much as possible.");
    await page.reload();
    await page.waitForSelector(".card");
    await open("Rotor Assembler");
    await put("#limit", "");
    await open("Motor Assembler");
    check(`impossible: its own limit counts too: ${await rate()}`, (await rate()) === "|30|Motor|As much as possible.");
    await put("#limit", "");
    // Its highest clock is still 150%.
    check(`impossible: without a limit, it is one copy at its highest clock: ${await rate()}`, (await rate()) === "|15|Motor|One copy, because no count is set.");
    await put("#clock", 250);
    check(`impossible: one copy follows the clock: ${await rate()}`, (await rate()).startsWith("|25|") && (await page.getAttribute("#limit", "placeholder")) === "1");
    // A clock speed in the middle makes the end grow, if nothing else says how large the factory is.
    await put("#clock", "");
    await open("Stator Assembler");
    await put("#clock", 250);
    const chosen = page.locator(".card.on");
    check(`impossible: a set clock is used: ${await chosen.innerText()}`, /1 ×\s+at 250%/.test(await chosen.innerText()) && !(await page.locator("#unused").count()));
    await open("Motor Assembler");
    check("impossible: the end grows with it", (await page.getAttribute("#goal", "placeholder")) === "12.5" && !(await page.locator("#goal-note").count()));
    // An output in the middle is the most that it makes in all, and the end follows it.
    await open("Stator Assembler");
    await put("#goal", 12);
    const stators = () => page.locator(".card", { hasText: "Stator Assembler" }).locator(".end.out small");
    check(
      `impossible: an output in the middle is kept: ${await stators().innerText()}`,
      (await stators().innerText()) === "12/min" && (await stators().getAttribute("class")) === "set",
    );
    check(`impossible: its speed follows the output: ${await page.innerText("#unused")}`, /^Only 120% is needed for 12\/min\.$/.test(await page.innerText("#unused")));
    await put("#clock", "");
    await open("Rotor Assembler");
    await put("#limit", 2);
    await open("Stator Assembler");
    const less = [await stators().innerText(), await page.innerText("#less")];
    check(
      `impossible: less than the output says why: ${less.join(" / ")}`,
      /^[\d.]+ of 12\/min$/.test(less[0]) && /^Only [\d.]+\/min is needed, because Rotor Assembler has a count of 2\.$/.test(less[1]),
    );
    // An end that needs more makes the output red.
    await open("Rotor Assembler");
    await put("#limit", "");
    await open("Motor Assembler");
    await put("#goal", 20);
    check(
      `impossible: an output is too low: ${await field("#goal")}`,
      (await field("#goal")) === "20: Only 6/min is possible. Stator Assembler x2 is limited to 12/min of Stator.",
    );
    await page.locator("#goal-error button").click();
    check(`impossible: says who needs more: ${await field("#goal")}`, (await field("#goal")) === "12: Motor Assembler x2 needs 40/min here.");
    await put("#goal", "");
    await put("#clock", 250);
    await open("Motor Assembler");
    await put("#goal", "");
    // Two clock speeds: the page says which one sets the size, and the other one can take over.
    await open("Rotor Assembler");
    await put("#clock", 200);
    const unused = () => page.locator("#unused").innerText();
    check(
      `impossible: says which clock speed sets the size: ${await unused()}`,
      /^Only [\d.]+% is needed, because Stator Assembler x2 at 250% sets the size of the plan\. Use 200% here instead$/.test(await unused()) &&
        /at [\d.]+% of 200%/.test(await chosen.innerText()),
    );
    await page.click("#size-by");
    await placed(page);
    check(`impossible: the other one takes over: ${await chosen.innerText()}`, /\d+ ×\s+at 200%/.test(await chosen.innerText()) && !(await page.locator("#unused").count()));
    await open("Stator Assembler");
    check(`impossible: a count sets the size: ${await unused()}`, /^Only [\d.]+% is needed, because Rotor Assembler has a count of \d+\.$/.test(await unused()));
    await put("#clock", "");
    await open("Rotor Assembler");
    await put("#clock", "");
    await put("#limit", "");
    await open("Motor Assembler");
    // What the person sets is what there is. The page works out the rest.
    await put("#goal", 15);
    await put("#clock", "");
    await put("#limit", 3);
    check("impossible: all copies share the work", (await page.getAttribute("#clock", "placeholder")) === "50" && (await page.locator(".card.on .speed").innerText()) === "at 50%");
    await put("#clock", 200);
    check(
      "impossible: says that less speed is enough",
      (await page.locator("#unused").innerText()) === "Only 50% is needed for 15/min." && (await page.locator(".card.on .speed").innerText()) === "at 50% of 200%",
    );
    check(
      "impossible: a set speed that is not used is yellow, not red",
      (await page.locator("#unused").evaluate((e) => getComputedStyle(e).color)) === "rgb(245, 220, 85)" && !(await page.locator("#clock[aria-invalid=true]").count()),
    );
    await put("#limit", "");
    await put("#goal", "");
    await put("#clock", "");
    check(`impossible: and back: ${await rate()}`, (await rate()).startsWith("|10|"));
  }),
  visit("reflow one", "", { width: 1400, height: 900 }, async (page) => {
    const { saved } = toolsOf(page),
      shows = () => page.locator("#reflow").isVisible(),
      values = () => page.locator(".stack input").evaluateAll((l) => l.map((i) => i.value || i.placeholder).join());
    await page.click("#add");
    await (await rowsWith(page, /^Iron Ingot/)).first().click();
    await placed(page);
    check("reflow one: not for a single copy", !(await shows()));
    await openDetails(page);
    await page.fill("#limit", "20");
    await page.press("#limit", "Tab");
    await placed(page);
    check("reflow one: for many copies of one blueprint", await shows());
    const all = [];
    for (const v of ["4", "2", "1", "0"]) {
      await setSpread(page, v);
      await placed(page);
      all.push(await values());
    }
    check(`reflow one: each step has its own rows: ${all.join(" / ")}`, all[0] === "1,20,1" && all.slice(1).every((v) => v !== all[0]) && /,[2-9]$/.test(all[3]));
    await page.click("#undo");
    await placed(page);
    check("reflow one: Undo", (await values()) === all[2]);
    await page.fill("#rows", "1");
    await page.press("#rows", "Tab");
    await placed(page);
    await page.click("#reflow-here");
    await placed(page);
    check("reflow one: the rows of the person stay", (await saved()).places[0].stack.rows === 1 && !(await saved()).places[0].stack.auto);
  }),
  visit("layout", "", {}, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      width = (p) => Math.max(...p.places.map((q) => q.at[0])) - Math.min(...p.places.map((q) => q.at[0])),
      put = async (id, v) => {
        await page.fill(id, String(v));
        await page.press(id, "Tab");
        await placed(page);
      },
      slide = async (v) => {
        await setSpread(page, v);
        await placed(page);
      },
      // What Reflow chose stands in an empty field.
      values = () => page.locator(".stack input").evaluateAll((l) => l.map((i) => i.value || i.placeholder)),
      chosen = () => page.locator(".stack input").evaluateAll((l) => l.some((i) => i.value));
    check("layout: no Reflow without a factory", !(await page.locator("#reflow").isVisible()));
    await flatExample(page);
    await page.locator(".card .name", { hasText: "Rotor Assembler" }).click({ button: "right" });
    check(`layout: Reflow puts nine copies in rows: ${await values()}`, (await values()).join() === "3,3,1");
    const needs = () => page.locator("#stack-needs").textContent(),
      three = await needs();
    check("layout: the inputs come first, and then the output", (await page.locator("#goal").boundingBox()).y > (await page.locator(".items").first().boundingBox()).y);
    check("layout: the rows are at Layout, below all rates", (await page.locator("#rows").boundingBox()).y > (await page.locator(".items").last().boundingBox()).y);
    check("layout: nothing to reset at first", !(await chosen()) && !(await page.locator("#reset-rows").count()));
    check("layout: the note does not show at first", !(await page.locator("#stack-needs").isVisible()));
    await page.locator("#layout .info button").hover();
    check("layout: the note shows under the pointer", await page.locator("#stack-needs").isVisible());
    check(`layout: says what the rows need: ${three}`, /^A row of 3 needs up to Mk\.2 belts\. Reflow chooses the gray numbers\. All 9 copies take \d+ × \d+ × \d+ m/.test(three));
    await put("#rows", 1);
    check(`layout: a longer row needs a faster belt: ${await needs()}`, /^A row of 9 needs up to Mk\.3 belts/.test(await needs()));
    await put("#rows", 3);
    check("layout: three rows", (await values()).join() === "3,3,1");
    await put("#floors", 3);
    check("layout: three floors", (await values()).join() === "3,1,3");
    await put("#rows", 1);
    await put("#columns", 5);
    check("layout: long rows need fewer floors", (await values()).join() === "1,5,2");
    await put("#floors", 1);
    await put("#columns", 5);
    check("layout: five columns are two rows", (await values()).join() === "2,5,1");
    const usual = await saved();
    await slide("0");
    const small = await saved();
    await slide("4");
    const large = await saved();
    check("layout: the slider moves the blueprints", small.spread === 0 && large.spread === 4 && width(small) < width(usual) && JSON.stringify(large) !== JSON.stringify(usual));
    const rotor = (p) => p.places.find((q) => q.stack && !q.stack.auto);
    check("layout: the slider keeps the rows of the person", rotor(small)?.stack.rows === 2 && rotor(large)?.stack.rows === 2);
    await slide("0");
    check("layout: shows what the person chose", await chosen());
    await page.click("#reset-rows");
    await placed(page);
    const [rows, , floors] = await values();
    check(`layout: compact uses rows and floors: ${rows} and ${floors}`, floors > 1 && !rotor(await saved()) && !(await chosen()));
    await put("#rows", 3);
    await put("#floors", "");
    check("layout: an empty field gives all three back to Reflow", !rotor(await saved()) && !(await chosen()));
    await slide("4");
    check("layout: one row in chains", (await values()).join() === "1,9,1");
    large.places = (await saved()).places;
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 11);
    await placed(page);
    check("layout: a reload keeps it", JSON.stringify((await saved()).places) === JSON.stringify(large.places) && (await page.inputValue("#spread")) === "4");
    await page.evaluate(() => (document.querySelector("#reflow").hidden = false));
    // Beside the graph, the 3D view has no space between the layout on the left and the camera on the right.
    await page.click("#views [value=model]");
    const [reflow, top] = await Promise.all(["#reflow", "[data-a=top]"].map((q) => page.locator(q).boundingBox()));
    check("layout: Reflow is on the left, the camera on the right", top.x - reflow.x - reflow.width > 100);
    // Labels is one word, and its border says if they show.
    const labels = page.locator("[data-a=labels]"),
      sign = async () => {
        await page.mouse.move(640, 300);
        return labels.evaluate((b) => [b.innerText, b.ariaPressed, !document.querySelector("#view").classList.contains("bare"), getComputedStyle(b).borderColor]);
      },
      hides = await sign();
    await labels.click();
    const names = await sign();
    await labels.click();
    check(
      `layout: the Labels button: ${hides} and ${names}`,
      hides.slice(0, 3).join() === "Labels,false,false" && names.slice(0, 3).join() === "Labels,true,true" && hides[3] !== names[3],
    );
    check("layout: and off again", (await sign()).join() === hides.join());
    check("layout: no Reset view", !(await page.locator("[data-a=reset]").isVisible()));
    // The mouse on its name opens the settings, and they stay while it is on them.
    const settings = page.locator("#reflow-settings"),
      shows = () => settings.isVisible(),
      away = () => page.mouse.move(640, 300),
      later = () => page.waitForTimeout(500),
      places = async () => JSON.stringify((await saved()).places),
      still = await places(),
      turned = () => page.locator("#reflow-name .chevron").evaluate((c) => new DOMMatrix(getComputedStyle(c).transform).d === -1);
    await away();
    await later();
    check("reflow settings: closed at first", !(await shows()) && !(await turned()));
    await page.hover("#reflow-name");
    const box = await settings.boundingBox();
    check("reflow settings: the mouse opens them, above the button", !!box && box.y + box.height <= reflow.y && Math.abs(box.x - reflow.x) < 20);
    check("reflow settings: the chevron turns", await turned());
    await page.hover("#spread");
    await later();
    check("reflow settings: they stay while the mouse is on them", await shows());
    await away();
    await later();
    check("reflow settings: they close when it leaves, and the chevron turns back", !(await shows()) && !(await turned()));
    await page.hover("#reflow-name");
    await page.click("#reflow-name");
    await away();
    await later();
    check("reflow settings: after a press, they stay", await shows());
    await page.click("#reflow-name");
    check("reflow settings: the second press closes them", !(await shows()));
    await away();
    await page.focus("#reflow-name");
    await page.keyboard.press("Enter");
    check("reflow settings: the keyboard opens them", await shows());
    await later();
    check("reflow settings: the mouse that just left does not close them", await shows());
    await page.keyboard.press("Tab");
    check("reflow settings: the slider is next", (await page.evaluate(() => document.activeElement.id)) === "spread");
    await page.keyboard.press("ArrowLeft");
    const left = await page.inputValue("#spread");
    await page.keyboard.press("ArrowRight");
    check(`reflow settings: the arrow keys move the slider: ${left}`, left === "3" && (await page.inputValue("#spread")) === "4");
    await page.keyboard.press("Escape");
    check("reflow settings: Esc closes them", !(await shows()));
    check("reflow settings: to open them moves nothing", (await places()) === still);
    // Only Here and + Nested put things in order.
    await page.click("#reflow-name");
    await page.locator("#spread").fill("0");
    check("reflow settings: a change waits for no layout", (await page.locator("#model").getAttribute("aria-busy")) === "false");
    await page.keyboard.press("Escape");
    check("reflow settings: a change moves nothing", (await saved()).spread === 0 && (await places()) === still);
    await page.click("#reflow-here");
    await placed(page);
    check("reflow settings: Here uses them", (await places()) !== still);
    // A drag away and back is no change. The next one is still a step of its own for Undo.
    const drag = async (...stops) => {
      await page.click("#reflow-name");
      const { x, y, width, height } = await page.locator("#spread").boundingBox();
      for (const [i, part] of stops.entries()) {
        await page.mouse.move(x + 8 + (width - 16) * part, y + height / 2);
        if (!i) await page.mouse.down();
      }
      await page.mouse.up();
      await page.keyboard.press("Escape");
    };
    await drag(0, 1, 0);
    await page.click("#undo");
    await page.click("#redo");
    const mid = (await saved()).spread;
    await drag(0, 1);
    const end = (await saved()).spread;
    await page.click("#undo");
    check(`reflow settings: each drag is one step for Undo: ${mid}, ${end}, ${(await saved()).spread}`, mid === 0 && end === 4 && (await saved()).spread === 0);
    // The controls stay in one row, however narrow the view is.
    await page.evaluate(() => document.querySelectorAll("#reflow button").forEach((b) => (b.hidden = false)));
    for (const width of [1280, 700, 600, 430, 390, 375, 360, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(200);
      const row = await page.evaluate(() => {
        const all = [...document.querySelectorAll("#reflow button, #controls > button:not([hidden])")].map((e) => e.getBoundingClientRect());
        return { apart: all.every((b, i) => !i || b.left >= all[i - 1].right), left: Math.min(...all.map((b) => b.left)), right: Math.max(...all.map((b) => b.right)) };
      });
      check(`layout: the controls are one row at ${width} px: ${JSON.stringify(row)}`, row.apart && row.left >= 0 && row.right <= width - 8);
      await page.click("#reflow-name");
      const box = await page.locator("#reflow-settings").boundingBox();
      check(`reflow settings: all of them show at ${width} px`, box.x >= 0 && box.x + box.width <= width);
      await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    check("layout: draws it", await drawsModel(page));
  }),
  ...[true, false].map((worker) =>
    visit(worker ? "busy" : "busy without a worker", "", { before: worker ? holdWorker : () => delete window.Worker }, async (page) => {
      const what = worker ? "busy" : "busy without a worker",
        saved = () =>
          page.evaluate(() =>
            JSON.parse(localStorage["satisfactory-composer"])
              .places.map((p) => [p.at[0], p.at[2], p.turns, p.stack])
              .join(),
          ),
        slide = (...list) =>
          page.evaluate((list) => {
            const input = document.querySelector("#spread");
            for (const v of list) {
              input.value = v;
              input.dispatchEvent(new Event("input"));
              document.querySelector("#reflow-here").click();
            }
          }, list);
      await flatExample(page);
      const usual = await saved();
      await page.evaluate(() =>
        new MutationObserver((_, o) => {
          if (document.querySelector("#working").hidden) return;
          window.signed = true;
          o.disconnect();
        }).observe(document.querySelector("#working"), { attributes: true }),
      );
      if (worker) await page.evaluate(() => (window.held = []));
      // Short belts take the longest. The answer waits for the test, or the page works it out itself, thus the factory can be small.
      await slide(0);
      await page.waitForFunction(() => window.signed, undefined, { timeout: 60000 });
      if (worker) {
        // The numbers and the graph still work, and the details open at once.
        await page.locator(".card .name", { hasText: "Stator Assembler" }).click({ button: "right" });
        check("busy: the page still works", /Stator/.test(await page.locator("#chosen h2").innerText()) && (await page.locator("#working").isVisible()));
        // Something that needs the places waits for them.
        await page.getByRole("button", { name: "Rotate" }).click();
        check("busy: Rotate waits", await page.evaluate(() => !JSON.parse(localStorage["satisfactory-composer"]).manual));
        await page.evaluate(() => window.release());
        await page.waitForFunction(() => JSON.parse(localStorage["satisfactory-composer"]).manual, undefined, { timeout: 60000 });
        await page.click("#undo");
        // A copy does not wait for the belts of the one before.
        await placed(page);
        await page.evaluate(() => (window.held = []));
        const cards = await page.locator(".card").count();
        await page.locator(".card .name", { hasText: "Stator Assembler" }).first().click();
        for (const n of [1, 2, 3]) {
          await copyHere(page);
          await page.waitForFunction((n) => document.querySelectorAll(".card").length === n, cards + n, { timeout: 10000 });
        }
        // Nor does a turn.
        const turnNow = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]).places.at(-1).turns),
          turn = await turnNow();
        await page.keyboard.press("r");
        await page.keyboard.press("r");
        check("busy: Rotate does not wait for the belts", (await turnNow()) === (turn + 2) % 4);
        check("busy: copies do not wait for the belts", (await page.locator("#model").getAttribute("aria-busy")) === "true");
        await page.evaluate(() => window.release());
        await placed(page);
        check("busy: the copies stand in nothing else", !(await page.locator(".card.warned").count()));
        for (let i = 0; i < 5; i++) await page.click("#undo");
      }
      await placed(page);
      check(`${what}: the sign goes away`, !(await page.locator("#working").isVisible()));
      const compact = await saved();
      check(`${what}: the blueprints move`, compact !== usual);
      // Only the last one of some quick changes counts, also if the page knows its layout already.
      await slide(1, 3, 2);
      check(`${what}: goes back to a layout that it knows at once`, (await saved()) === usual && (await page.locator("#model").getAttribute("aria-busy")) === "false");
      if (worker) {
        // What the person types stays when a layout comes in.
        await slide(1);
        await page.locator(".card .name", { hasText: "Motor Assembler" }).click({ button: "right" });
        await page.locator("#limit").pressSequentially("50");
        await placed(page);
        check("busy: a layout does not disturb the person who types", (await page.inputValue("#limit")) === "50");
        await page.locator("#limit").fill("");
      }
      await slide(4, 1, 0);
      await page.waitForTimeout(500);
      check(`${what}: an old layout does not come back`, (await saved()) === compact);
    }),
  ),
  visit(
    "preview",
    "pr-preview/pr-7/",
    {
      before: () => {
        // What the live app and another preview keep: two plans, and all settings.
        const plan = JSON.stringify({ composer: 1, places: [{ id: "p1", source: "example:motor:2", at: [0, 0, 0], turns: 0 }], links: [] });
        for (const key of ["satisfactory-composer", "satisfactory-composer/pr-preview/pr-8/"])
          Object.assign(localStorage, {
            [key]: plan,
            [key + " plan b"]: plan,
            [key + " plans"]: JSON.stringify({ open: "b", tabs: [{ id: "", name: "A" }, { id: "b", name: "B" }] }), // prettier-ignore
            [key + " views"]: "graph",
            [key + " both"]: "above",
            [key + " share"]: "0.3",
            [key + " add"]: "Blueprints",
          });
        window.others = () => JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.includes("/pr-7/")).sort()); // prettier-ignore
        window.first = window.others();
      },
    },
    async (page) => {
      await page.waitForSelector("#empty:visible");
      check(
        "preview: starts without the plans and settings of the others",
        (await page.locator(".tab").allInnerTexts()).join().trim() === "Plan 1" && (await page.locator("#views [value=both][aria-pressed=true]").count()) === 1,
      );
      await page.click("#example");
      await page.waitForSelector(".card");
      await page.click("#new-plan");
      await page.click("#views [value=model]");
      const { same, own } = await page.evaluate(() => ({ same: window.others() === window.first, own: Object.keys(localStorage).filter((k) => k.includes("/pr-7/")) }));
      check("preview: does not change what the others have", same);
      check("preview: keeps its own plans and settings", own.length === 5 && [" plans", " views", " outposts"].every((end) => own.some((k) => k.endsWith(end))), own.join());
    },
  ),
  visit(
    "tabs",
    "",
    {
      // A plan from before there were tabs.
      before: () => {
        if (!Object.keys(localStorage).length)
          localStorage["satisfactory-composer"] = JSON.stringify({
            composer: 1,
            places: [{ id: "p1", source: "example:motor:2", at: [40, 0, 80], turns: 1, node: [300, 200] }],
            links: [],
            manual: true,
            drawn: true,
          });
      },
    },
    async (page) => {
      const stored = (key = "") => page.evaluate((k) => localStorage["satisfactory-composer" + k], key),
        list = async () => JSON.parse(await stored(" plans")),
        second = async () => stored(" plan " + (await list()).tabs[1].id),
        names = () => page.locator(".tab .plan-name").allInnerTexts().then(String),
        cards = (n) => page.waitForFunction((n) => document.querySelectorAll(".card").length === n, n),
        tab = (name) => page.locator(".tab .plan-name", { hasText: name }).click(),
        spots = (text) => JSON.stringify(JSON.parse(text).places.map(({ at, turns, node }) => [at[0], at[2], turns, node]));
      await cards(1);
      await placed(page);
      const first = await stored();
      check("tabs: an old plan opens as the first one, and nothing in it moves", (await names()) === "Plan 1" && spots(first) === "[[40,80,1,[300,200]]]");

      // The layout of the example is not there yet when the person goes to the other plan, and back.
      await page.click("#new-plan");
      check("tabs: a new plan is empty", (await names()) === "Plan 1,Plan 2" && (await page.locator("#empty").isVisible()));
      await page.click("#example");
      await tab("Plan 1");
      await cards(1);
      await placed(page);
      await page.waitForTimeout(500);
      check("tabs: a layout of another plan changes nothing here", (await stored()) === first);
      await tab("Plan 2");
      await cards(9);
      check("tabs: draws the other plan", await drawsModel(page));

      // Each plan has its own steps to undo, and its own view of the graph.
      const view = () => page.locator(".card").first().boundingBox().then(JSON.stringify);
      await page.locator("#graph").hover();
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(100);
      const [before, at] = [await second(), await view()];
      await tab("Plan 1");
      await cards(1);
      check("tabs: undo is only for the plan that shows", !(await page.locator("#undo").isVisible()));
      await tab("Plan 2");
      await cards(9);
      check("tabs: the plan and its view are as before", (await second()) === before && (await view()) === at);
      await page.click("#undo");
      check("tabs: undo works after coming back", (await page.locator("#empty").isVisible()) && (await stored()) === first);
      await page.click("#redo");

      await page.locator(".tab .plan-name", { hasText: "Plan 2" }).click();
      await noContacts(page, "tabs", ".tab input");
      await page.keyboard.type("Motors");
      await page.keyboard.press("Enter");
      check("tabs: Enter ends the rename", !(await page.locator(".tab input").count()));
      await page.click("#way [aria-current]");
      check("tabs: the details have the name of the plan", (await titleOf(page)) === "Motors");
      const typed = async (name, key) => {
        await page.click("#plan-title");
        await page.keyboard.type(name);
        await page.keyboard.press(key);
      };
      await typed("Nothing", "Escape");
      check("tabs: Esc in the title keeps the old name", (await titleOf(page)) === "Motors" && (await names()) === "Plan 1,Motors");
      await typed("Engines", "Enter");
      await page.locator(".tab", { hasText: "Engines" }).waitFor();
      check("tabs: the title of the details renames the plan", (await titleOf(page)) === "Engines" && (await names()) === "Plan 1,Engines");
      await typed("Motors", "Enter");
      await page.locator(".tab", { hasText: "Motors" }).waitFor();
      await page.click("#close");
      await page.reload();
      await cards(9);
      check("tabs: a reload keeps the names and the open plan", (await names()) === "Plan 1,Motors" && (await page.locator(".tab [aria-current]").innerText()) === "Motors");

      // Close it, and take that back.
      await placed(page);
      const cross = page.locator("[aria-label='Close Motors']"),
        /** The question goes a moment after the press. */
        gone = () =>
          page.waitForSelector(".sure", { state: "detached", timeout: 10000 }).then(
            () => true,
            () => false,
          );
      await cross.click();
      check("tabs: asks before a plan closes", /Close Motors\?/.test(await page.locator(".sure").innerText()));
      await page.keyboard.press("ControlOrMeta+z");
      await page.keyboard.press("Enter");
      check(
        "tabs: Enter is Cancel, and no key goes to the plan behind the question",
        (await gone()) && (await names()) === "Plan 1,Motors" && (await page.locator(".card").count()) === 9,
      );
      await cross.click();
      await page.keyboard.press("Escape");
      check("tabs: Escape closes only the question", (await gone()) && (await names()) === "Plan 1,Motors");
      await cross.click();
      await page.mouse.click(5, 400);
      check("tabs: a press beside the question is a no", (await gone()) && (await names()) === "Plan 1,Motors");
      // Each tab has the button, also one that does not show.
      await tab("Plan 1");
      await cards(1);
      await closePlan(page, "[aria-label='Close Motors']");
      check("tabs: closes a plan that does not show, and the open one stays", (await page.locator(".card").count()) === 1 && (await stored()) === first);
      await page.click("#undo");
      await cards(9);
      check("tabs: undo brings back that one too", (await names()) === "Plan 1,Motors" && spots(await second()) === spots(before));
      await page.click("#new-plan");
      await tab("Motors");
      await cards(9);
      await page.click("[aria-label='Close Plan 2']");
      check("tabs: an empty plan closes without a question", !(await page.locator(".sure").count()) && (await names()) === "Plan 1,Motors");
      await placed(page);
      await closePlan(page);
      await cards(1);
      check("tabs: closes a plan", (await names()) === "Plan 1" && !(await stored(" plan " + (await list()).tabs[1]?.id)));
      await page.click("#undo");
      await cards(9);
      check("tabs: undo brings back a closed plan", (await names()) === "Plan 1,Motors" && spots(await second()) === spots(before));
      check("tabs: undo is then for the plan again", !(await page.locator("#undo").isVisible()));

      // A file opens beside the others. One that is not a plan changes nothing.
      const file = (name, text) => page.setInputFiles("#open", { name, mimeType: "application/json", buffer: Buffer.from(text) });
      await file("bad.json", "{}");
      await page.waitForSelector("#error:visible");
      check("tabs: a bad file changes nothing", (await names()) === "Plan 1,Motors" && (await page.locator(".card").count()) === 9);
      await file("From a file.json", first);
      await cards(1);
      check("tabs: a file gets its own tab", (await names()) === "Plan 1,Motors,From a file");

      // So do files that a person drops, and blueprints beside them are for the last one. A bad one has a message.
      const drop = (...files) =>
        page.evaluate((files) => {
          const dataTransfer = new DataTransfer();
          for (const [name, text] of files) dataTransfer.items.add(new File([text], name));
          document.body.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
        }, files);
      await drop(["Dropped.sfcpl", first], ["Broken.sfcpl", "{}"]);
      await page.waitForSelector("#error:visible");
      check(
        `tabs: a dropped plan opens, and a broken one does not: ${await names()}`,
        (await names()) === "Plan 1,Motors,From a file,Dropped" && /^Broken\.sfcpl is not a plan/.test(await page.textContent("#error")),
      );
      await closePlan(page, ".tab:last-of-type .close");

      // Another window has the same plans.
      const other = await page.context().newPage();
      await other.route("**/*", (r) => r.fulfill({ body: "", contentType: "text/html" }));
      await other.goto("http://site.test/other");
      await other.evaluate(() => {
        const key = "satisfactory-composer plans",
          l = JSON.parse(localStorage[key]);
        localStorage["satisfactory-composer plan other"] = JSON.stringify({ composer: 1, places: [], links: [] });
        localStorage[key] = JSON.stringify({ ...l, tabs: [...l.tabs, { id: "other", name: "Other window" }] });
      });
      await page.waitForFunction(() => document.querySelectorAll(".tab").length === 4);
      await other.close();
      await tab("Plan 1");
      await page.waitForTimeout(200);
      check("tabs: keeps a plan of another window", (await list()).tabs.length === 4);

      // The browser has a plan that the page can't read.
      await page.evaluate(() => (localStorage["satisfactory-composer plan other"] = "broken"));
      await tab("Other window");
      await page.waitForSelector("#error:visible");
      check("tabs: a plan that can't open stays in the browser", (await stored(" plan other")) === "broken" && (await stored()) === first);
      for (let i = 4; i--;) await closePlan(page, ".tab .close");
      check("tabs: there is always one plan", (await names()) === "Plan 1" && (await page.locator("#empty").isVisible()));

      // The only plan makes place for a new one with the first name, and undo takes that back too.
      await page.click("#example");
      await cards(9);
      await closePlan(page);
      check("tabs: a new Plan 1 comes after the old one", (await names()) === "Plan 1" && (await page.locator("#empty").isVisible()));
      await page.keyboard.press("ControlOrMeta+z");
      await cards(9);
      check("tabs: undo brings back the only plan", (await names()) === "Plan 1" && (await list()).tabs.length === 1);
    },
  ),
  visit("two windows", "", { width: 1400, height: 900 }, async (page) => {
    const other = await page.context().newPage(),
      stored = () => page.evaluate(() => localStorage["satisfactory-composer"]),
      count = (p) => p.locator(".card").count(),
      cards = (p, n) => p.waitForFunction((n) => document.querySelectorAll(".card").length === n, n),
      remove = async (p, name) => {
        await p.locator(".card", { hasText: name }).locator(".name").first().click();
        await p.keyboard.press("Delete");
      };
    await page.click("#example");
    await placed(page);
    const all = await count(page);
    await other.goto("http://site.test/");
    await cards(other, all);
    await placed(other);

    // What changes in one window comes to the other one, which keeps its view.
    await page.locator(".card.outpost .name").click({ button: "right" });
    await other.bringToFront();
    await remove(other, "Motor Assembler");
    await cards(page, all - 1);
    check("two windows: a change comes to the other window", (await count(other)) === all - 1);
    check("two windows: the details stay open", await showsDetails(page));
    check("two windows: undo is only where the change was", !(await page.locator("#undo").isVisible()) && (await other.locator("#undo").isVisible()));
    await placed(page);
    await placed(other);
    const text = await stored();
    await page.waitForTimeout(600);
    check("two windows: the other one does not write the plan again", (await stored()) === text);

    // The other way round, nothing of the first change is lost.
    await page.bringToFront();
    await remove(page, "Rotor Assembler");
    await cards(other, all - 2);
    const names = JSON.parse(await stored()).places.map((p) => p.source);
    check(`two windows: both changes are in the plan: ${names}`, !names.some((s) => /^example:(motor|rotor)/.test(s)) && names.length > 3);
    // Two changes right after each other, and undo.
    await other.bringToFront();
    await remove(other, "Stator Assembler");
    await remove(other, "Wire Constructor");
    await cards(page, all - 4);
    await other.keyboard.press("ControlOrMeta+z");
    await cards(page, all - 3);
    check("two windows: undo comes too", (await count(other)) === all - 3);

    // Another plan in one window leaves the first one alone.
    await page.bringToFront();
    await page.click("#new-plan");
    await other.bringToFront();
    await remove(other, "Wire Constructor");
    await cards(other, all - 4);
    await page.waitForTimeout(400);
    check("two windows: an empty plan stays empty", !(await count(page)));
    await page.locator(".tab .plan-name", { hasText: "Plan 1" }).click();
    await cards(page, all - 4);
    await other.close();
  }),
  visit("move tabs", "", { width: 600, height: 800, hasTouch: true }, async (page) => {
    const names = () => page.locator(".tab .plan-name").allInnerTexts().then(String),
      open = () => page.locator(".tab [aria-current]").innerText(),
      box = (name) => page.locator(".tab .plan-name", { hasText: name }).boundingBox(),
      grab = async (name) => {
        const q = await box(name);
        await page.mouse.move(q.x + 10, q.y + 20);
        await page.mouse.down();
        return q;
      };
    for (let i = 0; i < 2; i++) await page.click("#new-plan");
    const first = await box("Plan 1");
    await grab("Plan 3");
    await page.mouse.move(first.x + 12, first.y + 20, { steps: 5 });
    check("move tabs: the list changes only when the person lets go", (await names()) === "Plan 1,Plan 2,Plan 3");
    await page.mouse.up();
    check("move tabs: a tab goes to the start, and no rename opens", (await names()) === "Plan 3,Plan 1,Plan 2" && !(await page.locator(".tab input").count()));
    await grab("Plan 1");
    await page.mouse.move(590, 300, { steps: 5 });
    await page.mouse.up();
    check("move tabs: a tab that is not open goes to the end and does not open", (await names()) === "Plan 3,Plan 2,Plan 1" && (await open()) === "Plan 3");
    const q = await grab("Plan 2");
    await page.mouse.move(q.x + 20, q.y + 20, { steps: 3 });
    await page.mouse.up();
    check("move tabs: a short way changes nothing", (await names()) === "Plan 3,Plan 2,Plan 1" && (await open()) === "Plan 3");
    // By the ×, and with the text of the page selected, which the browser would drag itself.
    const cross = async (name, x) => {
      const q = await page.locator(`[aria-label="Close ${name}"]`).boundingBox();
      await page.mouse.move(q.x + 15, q.y + 20);
      await page.mouse.down();
      await page.mouse.move(x, q.y + 20, { steps: 5 });
      await page.mouse.up();
    };
    await cross("Plan 1", first.x);
    check("move tabs: the × moves a tab too, and does not close it", (await names()) === "Plan 1,Plan 3,Plan 2");
    await page.evaluate(() => getSelection().selectAllChildren(document.body));
    await grab("Plan 1");
    await page.mouse.move(590, 20, { steps: 5 });
    await page.mouse.up();
    check("move tabs: also while text of the page is selected", (await names()) === "Plan 3,Plan 2,Plan 1");
    await page.evaluate(() => getSelection().removeAllRanges());
    await page.reload();
    check("move tabs: a reload keeps the order", (await names()) === "Plan 3,Plan 2,Plan 1" && (await open()) === "Plan 3");
    await page.click(".tab [aria-current]");
    check("move tabs: a press still renames", (await page.locator(".tab input").count()) === 1);
    await page.keyboard.press("Escape");

    // If all tabs fit, a finger moves one at once.
    const client = await page.context().newCDPSession(page),
      touch = (type, x) => client.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: 20 }] }),
      /** While the page is busy, Chromium can take a touch back (pointercancel), and then nothing moves. A person does it again, and so does this. */
      swipe = async (name, by, wait) => {
        for (let i = 0; i < 5; i++) {
          await page.evaluate(() => {
            window.cancelled = false;
            addEventListener("pointercancel", () => (window.cancelled = true), { once: true });
          });
          await swipeOnce(name, by, wait);
          if (!(await page.evaluate(() => window.cancelled))) return;
        }
      },
      swipeOnce = async (name, by, wait) => {
        const q = await box(name),
          x = q.x + q.width / 2;
        // The first touch and the first move go out together. On a slow computer, an answer between them can take longer than a hold.
        const down = touch("touchStart", x);
        if (wait) {
          // No finger is quite still while it holds something.
          await touch("touchMove", x + 4);
          await page.waitForTimeout(wait);
        }
        await Promise.all([down, ...Array.from({ length: 10 }, (_, i) => touch("touchMove", x + (by * (i + 1)) / 10))]);
        await touch("touchEnd");
        await page.waitForTimeout(100);
      };
    await swipe("Plan 3", 120, 0);
    check(`move tabs: a finger moves a tab at once if all fit: ${await names()}`, (await names()) === "Plan 2,Plan 3,Plan 1");
    await swipe("Plan 2", 120, 0);

    // More tabs than the window has room for.
    for (let i = 0; i < 5; i++) await page.click("#new-plan");
    const left = () => page.evaluate(() => document.querySelector("#plans").scrollLeft);
    await grab("Plan 8");
    await page.mouse.move(first.x + 2, 20, { steps: 5 });
    await page.waitForFunction(() => !document.querySelector("#plans").scrollLeft);
    await page.mouse.up();
    check("move tabs: the list scrolls at its end", (await names()).startsWith("Plan 8,Plan 3,Plan 2"));

    // A finger scrolls, and after a hold it moves the tab.
    const before = await names();
    await swipe("Plan 2", -150, 0);
    check(`move tabs: a finger scrolls the tabs: ${await left()}`, (await names()) === before && (await left()) > 50);
    // The list goes on for a moment after the finger, until the next touch. Two long ones bring it back to the start, also on a slow computer, where the
    // finger stops before it lets go and throws nothing.
    for (let i = 0; i < 2; i++) {
      // All at once, as in swipe, so that the first touch never becomes a hold.
      await Promise.all([touch("touchStart", 200), ...Array.from({ length: 19 }, (_, k) => touch("touchMove", 220 + 20 * k))]);
      await page.waitForTimeout(100);
      await touch("touchEnd");
    }
    await page.waitForFunction(() => !document.querySelector("#plans").scrollLeft);
    await swipe("Plan 3", 100, 600);
    check(`move tabs: a finger moves a tab after a hold: ${await names()}`, (await names()).startsWith("Plan 8,Plan 2,Plan 3") && !(await left()));
  }),
  ...[390, 1400].map((width) =>
    visit(`top bar ${width}`, "", { width, height: 800 }, async (page) => {
      const at = await page.evaluate(() =>
        [document.querySelector("#open + span"), ...["#save", "#share", ".tab", "#new-plan"].map((q) => document.querySelector(q))].map((e) => {
          const { left, right, top, height } = e.getBoundingClientRect();
          return { left, right, middle: top + height / 2 };
        }),
      );
      check(
        `top bar ${width}: Open, Save and Share are in one line before the tabs: ${at.map((q) => Math.round(q.left))}`,
        at.every((q, i) => !i || (q.left >= at[i - 1].right - 0.5 && Math.abs(q.middle - at[0].middle) < 1)) && at.at(-1).right <= width,
      );
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#open + span")]);
      check(`top bar ${width}: Open asks for a file`, !chooser.isMultiple());
      const [download] = await Promise.all([page.waitForEvent("download"), page.click("#save")]);
      check(`top bar ${width}: Save gives a file with the name of the plan`, download.suggestedFilename() === "Plan 1.sfcpl");
      const [byKey] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("ControlOrMeta+s")]);
      check(`top bar ${width}: Ctrl+S saves too`, byKey.suggestedFilename() === "Plan 1.sfcpl");
      await page.click("#share");
      check(`top bar ${width}: Share opens the link`, await page.locator("#share-link").isVisible());
    }),
  ),
  visit("both views", "", { width: 1400, height: 900 }, async (page) => {
    await page.click("#example");
    await page.waitForSelector(".card");
    const both = page.locator("#views [value=both]"),
      /** How the two views stand, and if both have a good size and all cards are in sight. */
      now = async () => {
        const [g, m] = [await page.locator("#graph").boundingBox(), await page.locator("#view canvas").boundingBox()],
          cards = await Promise.all((await page.locator(".card").all()).map((c) => c.boundingBox())),
          good =
            Math.min(g.width, g.height, m.width, m.height) > 250 && cards.every((c) => c.x >= g.x && c.x + c.width <= g.x + g.width + 1 && c.y + c.height <= g.y + g.height + 1);
        return (good ? "" : "bad ") + (g.x + g.width <= m.x + 1 ? "side" : g.y + g.height <= m.y + 1 ? "above" : "over");
      },
      /** The views get their new size a moment after a press, and on a busy computer later. */
      stand = async (as) => {
        await drawn(page, 300);
        for (let i = 0; i < 50 && (await now()) !== as; i++) await page.waitForTimeout(100);
        return now();
      };
    check("both views: side by side in a landscape window", (await stand("side")) === "side" && (await fits(page)));
    await page.setViewportSize({ width: 1100, height: 1100 });
    check("both views: the graph is above in a square window", (await stand("above")) === "above");
    await page.setViewportSize({ width: 1100, height: 1400 });
    await page.reload();
    await page.waitForSelector(".card");
    check("both views: the graph starts above in a portrait window", (await stand("above")) === "above");
    await both.click();
    check("both views: a second press puts them side by side", (await stand("side")) === "side" && (await fits(page)));
    await page.setViewportSize({ width: 1400, height: 900 });
    check("both views: draws the model at the side", await drawsModel(page));
    await page.click("#views [value=graph]");
    check("both views: the graph alone takes all", !(await page.locator("#view").isVisible()) && (await page.locator("#graph").boundingBox()).width > 1390);
    await both.click();
    check("both views: come back as they were", (await stand("side")) === "side");
    // The line between the views follows the pointer, and stops before a view is too small.
    const line = page.locator("#divide"),
      graph = async () => Math.round((await page.locator("#graph").boundingBox())[(await line.getAttribute("aria-orientation")) === "vertical" ? "width" : "height"]),
      drag = async (x, y) => {
        const q = await line.boundingBox();
        await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
        await page.mouse.down();
        await page.mouse.move(x, y, { steps: 4 });
        await page.mouse.up();
        return graph();
      },
      usual = await graph();
    const wide = await drag(900, 400);
    check(`both views: the line follows the pointer: ${wide}`, Math.abs(wide - 900) < 3 && (await stand("side")) === "side");
    const small = await drag(5, 400);
    check(`both views: the graph keeps some space: ${small}`, Math.abs(small - 160) < 3);
    const large = await drag(1395, 400);
    check(`both views: the 3D view keeps some space: ${large}`, Math.abs(large - 1240) < 3);
    await line.dblclick();
    check("both views: a double click brings back the usual size", (await graph()) === usual);
    await line.press("ArrowLeft");
    check("both views: the arrow keys move the line", (await graph()) < usual - 50);
    await drag(800, 400);
    await page.reload();
    await page.waitForSelector(".card");
    check("both views: the browser remembers all of it", (await stand("side")) === "side" && Math.abs((await graph()) - 800) < 3);
    await both.click();
    check("both views: another press puts the graph above again", (await stand("above")) === "above");
    await page.reload();
    await page.waitForSelector(".card");
    check("both views: what the person chose counts more than the window", (await stand("above")) === "above");
    const high = await drag(700, 300),
      top = (await page.locator(".panes").boundingBox()).y;
    check(`both views: the line moves up and down too: ${high}`, Math.abs(high + top - 300) < 3);
  }),
  // When the details open, the views keep their zoom and slide, and they slide back when the details close.
  ...[
    ["on a computer", { width: 1400, height: 900 }, ["graph", "both", "model"]],
    ["on a phone", { width: 390, height: 844 }, ["graph", "model"]],
  ].map(([where, size, all]) =>
    visit(`slide ${where}`, "", size, async (page) => {
      await page.click("#example");
      await page.click("#views [value=model]");
      check(`slide ${where}: draws the model`, await drawsModel(page));
      /** Keep what the views show now. */
      const keep = async () => {
          await drawn(page, 300);
          await page.evaluate(() => {
            const c = document.querySelector("#view canvas"),
              g = document.querySelector("#graph");
            window.kept = {
              look: g.dataset.look,
              size: [g.clientWidth, g.clientHeight],
              w: c.width,
              h: c.height,
              data: c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
            };
          });
        },
        /** How far the cards are from where they would be if the middle of the graph stayed in the middle, the change of the zoom, and the same for the model as a part of its picture. */
        moved = async () => {
          await drawn(page, 300);
          return page.evaluate(() => {
            const c = document.querySelector("#view canvas"),
              g = document.querySelector("#graph"),
              { look, size, w, h, data } = window.kept,
              now = c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
              [X, Y, K] = look.split(",").map(Number),
              [x1, y1, k1] = g.dataset.look.split(",").map(Number),
              [dx, dy] = [Math.round((w - c.width) / 2), Math.round((h - c.height) / 2)];
            let n = 0;
            for (let y = 0; y < c.height; y++)
              for (let x = 0; x < c.width; x++) if ([0, 1, 2].some((k) => Math.abs(now[(y * c.width + x) * 4 + k] - data[((y + dy) * w + x + dx) * 4 + k]) > 24)) n++;
            const off = Math.hypot(X - x1 - (g.clientWidth && (size[0] - g.clientWidth) / 2), Y - y1 - (g.clientWidth && (size[1] - g.clientHeight) / 2));
            return { graph: +off.toFixed(2), zoom: k1 - K, model: +(n / (c.width * c.height)).toFixed(4), size: w !== c.width || h !== c.height };
          });
        },
        // An odd number of pixels has its middle between two of them.
        good = (m) => m.graph < 1 && !m.zoom && m.model < 0.02,
        // The camera comes back with a rounding error, which shows at some edges of the model.
        same = (m) => m.graph < 0.01 && !m.zoom && m.model < 0.002 && !m.size,
        inSight = async (q) => {
          const [g, c] = [await page.locator("#graph").boundingBox(), await page.locator(q).boundingBox()];
          return c.x >= g.x && c.x + c.width <= g.x + g.width && c.y >= g.y && c.y + c.height <= g.y + g.height;
        };
      for (const view of all) {
        await page.click(`#views [value=${view}]`);
        for (const zoomed of [false, true]) {
          if (zoomed)
            for (const q of ["#graph", "#view canvas"])
              if (await page.locator(q).isVisible()) {
                await page.locator(q).hover();
                await page.mouse.wheel(0, -200);
              }
          const what = `slide ${where}: ${view}${zoomed ? ", zoomed in" : ""}`;
          await keep();
          await page.click("#way [aria-current]");
          const opened = await moved();
          check(`${what}: the middle stays the middle beside the details ${JSON.stringify(opened)}`, good(opened) && (view === "graph" || opened.size));
          await page.click("#close");
          const closed = await moved();
          check(`${what}: slides back ${JSON.stringify(closed)}`, same(closed));
        }
        if (view === "model") continue;
        // Each card that a person chooses stays in sight, also one at the edge.
        await page.click("#fit");
        for (const name of ["Motor Assembler", "Copper Ore Mine", "Iron Ingot Smelter"]) {
          await keep();
          await page.locator(".card .name", { hasText: name }).click({ button: "right" });
          const { zoom } = await moved(),
            seen = await inSight(".card.on");
          await page.click("#close");
          const closed = await moved();
          check(`slide ${where}: ${view}: ${name} stays in sight ${JSON.stringify(closed)}`, !zoom && seen && same(closed));
        }
        // A link in the details brings its card in sight.
        await page.locator(".card .name", { hasText: "Motor Assembler" }).click({ button: "right" });
        await drawn(page, 200);
        for (const name of ["Stator Assembler x2", "Wire Constructor x4", "Copper Ingot Smelter", "Copper Ore Mine"])
          await page.locator("#chosen button", { hasText: name }).first().click();
        check(`slide ${where}: ${view}: a link brings its card in sight`, await inSight(".card.on"));
        await page.click("#close");
      }
      // What is chosen has a color of its own in the picture.
      await page.keyboard.press("Escape");
      await keep();
      const { x, y, width, height } = await page.locator("#view canvas").boundingBox();
      for (let i = 0.3; i < 0.7 && !(await page.locator("#details").isVisible()); i += 0.05) await page.mouse.click(x + width * 0.5, y + height * i, { button: "right" });
      const cam = await page.locator("#view canvas").getAttribute("data-cam");
      await drawn(page, 300);
      check(
        `slide ${where}: a click in the 3D view keeps the camera`,
        (await page.locator("#details").isVisible()) && cam === (await page.locator("#view canvas").getAttribute("data-cam")),
      );
      await page.click("#close");
      await page.keyboard.press("Escape");
      const back = await moved();
      check(`slide ${where}: and slides back ${JSON.stringify(back)}`, same(back));
    }),
  ),
  visit("last view", "", { width: 1400, height: 900 }, async (page) => {
    await page.click("#example");
    await page.waitForSelector(".card");
    const shows = () => page.locator("#views [aria-pressed=true]").getAttribute("value"),
      again = async () => {
        await page.reload();
        await page.waitForSelector(".card", { state: "attached" });
        return shows();
      };
    check("last view: both in a large window at first", (await shows()) === "both" && (await again()) === "both");
    await page.click("#views [value=model]");
    check("last view: 3D is there after a reload", (await again()) === "model" && !(await page.locator("#graph").isVisible()) && (await drawsModel(page)));
    // The graph had no size until now.
    await page.click("#views [value=graph]");
    await drawn(page, 300);
    const g = await page.locator("#graph").boundingBox(),
      cards = await Promise.all((await page.locator(".card").all()).map((c) => c.boundingBox()));
    check(
      "last view: the graph then has all cards in sight",
      cards.length > 1 &&
        cards.every((c) => c.x >= g.x && c.x + c.width <= g.x + g.width + 1 && c.y >= g.y && c.y + c.height <= g.y + g.height + 1) &&
        Math.max(...cards.map((c) => c.width)) > 60,
    );
    check("last view: the graph is there after a reload", (await again()) === "graph" && !(await page.locator("#view").isVisible()));
    await page.click("#views [value=both]");
    check("last view: both are there after a reload", (await again()) === "both");
    await page.evaluate(() => localStorage.setItem("satisfactory-composer views", "other"));
    check("last view: an unknown one counts as none", (await again()) === "both");
  }),
  visit("graph first", "", { width: 1400, height: 900 }, async (page) => {
    await page.click("#example");
    await page.waitForSelector(".card");
    await drawsModel(page);
    // The label of the picture has the number of blueprints in the model.
    const model = () => page.locator("#view canvas").getAttribute("aria-label"),
      card = () => page.locator(".card[data-id=p1]").innerText(),
      [first, one] = [await model(), await card()];
    await page.click("#views [value=graph]");
    await page.locator(".card[data-id=p1]").click({ button: "right" });
    await page.fill("#limit", "7");
    await page.press("#limit", "Tab");
    await placed(page);
    await drawn(page, 300);
    const seven = await card();
    check("graph first: the graph alone makes no model", seven !== one && (await model()) === first);
    await page.click("#views [value=model]");
    await placed(page);
    const second = await model();
    check(`graph first: the 3D view then has the model of now: ${first} / ${second}`, second !== first && (await drawsModel(page)));
    await page.click("#views [value=both]");
    await placed(page);
    // The layout for the plan before is known, thus only the picture is between the two.
    const now = await page.evaluate(() => {
      document.getElementById("undo").click();
      return [
        document.querySelector(".card[data-id=p1]").innerText,
        document.querySelector("#view canvas").ariaLabel,
        document.getElementById("model").hasAttribute("data-coming"),
      ];
    });
    check(`graph first: with both, the graph changes before the model: ${now.slice(1)}`, now[0] !== seven && now[1] === second && now[2]);
    await placed(page);
    check("graph first: and the model follows", (await model()) === first);
  }),
  visit("phone", "", { width: 390, height: 844 }, async (page) => {
    await page.click("#example");
    await page.waitForTimeout(400);
    for (let i = 0; i < 5; i++) await page.click("#new-plan");
    check("phone: fits with many tabs", (await fits(page)) && (await page.locator(".tab [aria-current]").innerText()) === "Plan 6");
    for (let i = 0; i < 5; i++) await page.locator(".tab .close").last().click();
    await page.waitForSelector(".card");
    check("phone: fits", await fits(page));
    await page.locator(".card .name", { hasText: "Stator" }).click({ button: "right" });
    await drawn(page, 200);
    const d = await page.locator("#details").boundingBox();
    const views = await page.locator(".panes").boundingBox();
    const grip = await page.locator("#grip").boundingBox();
    check(
      "phone: the details are below the views, with the handle between them",
      Math.abs(views.y + views.height - grip.y) < 2 && Math.abs(grip.y + grip.height - d.y) < 2 && views.height > 300,
    );
    await page.click("#close");
    check("phone: shows the graph", (await page.locator(".card").count()) === 9 && (await page.locator("#graph").isVisible()));
    // The list to add from fills the width, and has a button to close it.
    await page.click("#add");
    const size = page.viewportSize(),
      sheet = () => page.locator(".chooser").boundingBox(),
      s = await sheet();
    check("phone: the list fills the width, from the bottom", s.x === 0 && s.width === size.width && Math.abs(s.y + s.height - size.height) < 2 && s.y >= 0);
    const low = await page.locator(".chooser :is(button, summary):visible").evaluateAll((l) => l.filter((b) => b.getBoundingClientRect().height < 38).map((b) => b.innerText));
    check(`phone: all of the list is large enough for a finger ${low}`, !low.length);
    for (const width of [320, size.width]) {
      await page.setViewportSize({ width, height: size.height });
      const tight = await page.locator(".chooser .halves button").evaluateAll((l) => l.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.innerText));
      check(`phone ${width}: the tabs of the list have space for their names ${tight}`, !tight.length);
    }
    // On its side, with a keyboard, there is little space.
    await page.setViewportSize({ width: size.width, height: 170 });
    await page.fill(".chooser [type=search]", "iron");
    const [all, found] = [await sheet(), await page.locator(".choices:not(.above)").first().boundingBox()];
    check(`phone: results show also in a low window: ${found.height}`, all.y >= 0 && found.height > 50);
    await page.setViewportSize(size);
    await page.locator(".chooser .shut").click();
    check("phone: closes the list", !(await page.locator(".chooser").count()));
    // Each step is as wide as its text, also the only one.
    const cut = () =>
      page.locator("#way button").evaluateAll(
        (all) =>
          all.filter((b) => {
            const right = b.getBoundingClientRect().right,
              range = document.createRange();
            return [...b.children].some((c) => (range.selectNodeContents(c), c.scrollWidth > c.clientWidth || range.getBoundingClientRect().right > right - 8));
          }).length,
      );
    check("phone: the text of the plan fits in the way back", (await cut()) === 0);
    // The way back from an outpost does not cover the cards.
    await page.locator(".card.outpost").getByRole("button", { name: "Open" }).click();
    for (const v of ["model", "graph"]) {
      await page.click(`#views [value="${v}"]`);
      await drawn(page, 200);
      const way = await page.locator("#way").boundingBox();
      check(`phone: the way back is one row: ${v}`, way.height === 36);
      const views = await page.locator(".panes").boundingBox();
      check(`phone: the way back is at the top: ${v}`, Math.abs(way.y - views.y - 10) < 2);
      const tops = await page.locator(".card:visible").evaluateAll((l) => l.map((c) => c.getBoundingClientRect().top));
      check(
        `phone: the way back covers no card: ${v}`,
        tops.every((y) => y >= way.y + way.height),
      );
    }
    check("phone: the text of each step fits", (await cut()) === 0);
    // A long way back takes more than one row, with space between the lines around the names.
    const rows = await page.evaluate(() => {
      const way = document.querySelector("#way"),
        more = [1, 2].map(() => way.lastChild.cloneNode(true));
      way.append(...more);
      const at = [...way.children].map((b) => b.getBoundingClientRect()),
        slashes = [...way.children].map((b) => getComputedStyle(b, "::after").content),
        room = at.slice(0, -1).map((b) => way.getBoundingClientRect().right - b.right);
      more.forEach((b) => b.remove());
      return { gaps: at.filter((b) => b.top > at[0].top).map((b) => b.top - at[0].bottom), slashes, room };
    });
    check(`phone: the rows of the way back do not touch ${rows.gaps}`, rows.gaps.length > 0 && rows.gaps.every((y) => y >= 16));
    check(
      `phone: a "/" with its space is after each name but the last, also at the end of a row: ${rows.slashes} ${rows.room}`,
      rows.slashes.every((s, i, all) => (s === '"/"') === i < all.length - 1) && rows.room.every((x) => x >= 24),
    );
    // Also in a blueprint.
    await page.locator(".card", { hasText: "Steel Ingot Foundry" }).getByRole("button", { name: "Open" }).click();
    for (const v of ["model", "graph"]) {
      await page.click(`#views [value="${v}"]`);
      const [way, views] = [await page.locator("#way").boundingBox(), await page.locator(".panes").boundingBox()];
      check(`phone: the way back is at the top in a blueprint: ${v}`, Math.abs(way.y - views.y - 10) < 2);
    }
  }),
  visit("fingers", "", { width: 390, height: 844, isMobile: true, hasTouch: true }, async (page) => {
    const finger = await page.context().newCDPSession(page),
      scale = () => page.evaluate(() => visualViewport.scale),
      middle = async (at) => {
        const b = await page.locator(at).first().boundingBox();
        return [b.x + b.width / 2, b.y + b.height / 2];
      },
      touch = (type, ...touchPoints) => finger.send("Input.dispatchTouchEvent", { type, touchPoints }),
      // Two fingers move apart, and their middle moves too.
      pinch = async ([x, y], [right, below] = [0, 0], wider = 65) => {
        const two = (part) => [-1, 1].map((side, id) => ({ x: x + right * part + side * (15 + wider * part), y: y + below * part, id }));
        await touch("touchStart", two(0)[0]);
        await touch("touchStart", ...two(0));
        // The first step is a clear move, because two fingers that rest make a box after a while.
        for (let i = 3; i <= 13; i++) {
          await touch("touchMove", ...two(i / 13));
          await page.waitForTimeout(16);
        }
        await touch("touchEnd");
        await page.waitForTimeout(100);
      };
    await page.tap("#example");
    await page.waitForSelector(".card");
    await drawn(page, 200);
    // The button for the details comes below the finger. The end of the same tap must not press it.
    await page.locator(".card .name").first().tap();
    const corner = await middle("#more");
    await page.keyboard.press("Escape");
    await drawn(page, 200);
    const name = await middle(".card .name");
    // Put the card where that button comes.
    await touch("touchStart", { x: 60, y: 150 });
    for (let i = 1; i <= 10; i++) await touch("touchMove", { x: 60 + ((corner[0] - name[0]) * i) / 10, y: 150 + ((corner[1] - name[1]) * i) / 10 });
    await touch("touchEnd");
    await drawn(page, 200);
    await page.touchscreen.tap(...(await middle(".card .name")));
    await page.waitForTimeout(300);
    check("fingers: a tap on a card below the button for the details opens nothing", (await page.isVisible("#more")) && !(await showsDetails(page)));
    await page.tap("#fit");
    await drawn(page, 200);
    for (const at of ["#plans", "#way button", ".bar", "#graph"]) {
      await pinch(await middle(at));
      check(`fingers: a pinch does not zoom the page: ${at} ${await scale()}`, (await scale()) === 1);
    }
    await openDetails(page);
    await pinch(await middle("#details"));
    check(`fingers: a pinch on the details does not zoom the page: ${await scale()}`, (await scale()) === 1);
    // Chromium can't show what Safari does: there each part that scrolls starts again with the default.
    // tools/browser.mjs looks at the other half of this, the onclick.
    const wrong = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((e) => {
            const scrolls = (q) => /auto|scroll/.test(getComputedStyle(q).overflow),
              touch = getComputedStyle(e).touchAction;
            let part = e;
            while (part && !scrolls(part)) part = part.parentElement;
            return part && part.id !== "plans" ? touch !== "pan-x pan-y" : touch !== "none";
          })
          .map((e) => e.id || e.className || e.tagName),
      );
    let bad = await wrong();
    check(`fingers: the details let fingers only scroll, and the rest nothing ${bad.slice(0, 5)}`, !bad.length);
    const [dx, dy] = await middle("#details");
    await touch("touchStart", { x: dx, y: dy });
    for (let i = 1; i <= 10; i++) {
      await touch("touchMove", { x: dx, y: dy - 10 * i });
      await page.waitForTimeout(16);
    }
    await touch("touchEnd");
    await page.waitForTimeout(100);
    const down = await page.locator("#details").evaluate((d) => d.scrollTop);
    check(`fingers: a finger still scrolls the details: ${down}`, down > 50);
    await page.tap("#close");
    await drawn(page, 200);
    const wide = () => page.evaluate(() => document.querySelector(".card").getBoundingClientRect().width),
      before = await wide(),
      [x, y] = await page.evaluate(() => {
        const b = document.getElementById("graph").getBoundingClientRect();
        for (let y = b.top + 60; y < b.bottom - 60; y += 10)
          for (let x = b.left + 60; x < b.right - 60; x += 10)
            if ([-15, 0, 15].every((d) => document.elementFromPoint(x + d, y)?.closest("#graph") && !document.elementFromPoint(x + d, y).closest(".card, .hit"))) return [x, y];
      });
    await pinch([x, y]);
    check(`fingers: a pinch still zooms the graph: ${before} to ${await wide()}`, (await wide()) > before * 1.1 && (await scale()) === 1);
    // What was between the fingers at the start is between them at the end.
    await page.tap("#fit");
    await drawn(page, 200);
    const look = () => page.locator("#graph").evaluate((g) => g.dataset.look.split(",").map(Number)),
      frame = await page.locator("#graph").boundingBox(),
      under = ([X, Y, K], [px, py]) => [(px - frame.x - X) / K, (py - frame.y - Y) / K];
    {
      const old = await look();
      await pinch([x, y], [20, 30], 65);
      const now = await look(),
        [a, b] = [under(old, [x, y]), under(now, [x + 20, y + 30])],
        off = Math.hypot(a[0] - b[0], a[1] - b[1]) * now[2];
      check(`fingers: a pinch zooms and moves the graph at once: ${off.toFixed(1)} px off, ${(now[2] / old[2]).toFixed(2)} times the size`, off < 12 && now[2] > 2 * old[2]);
    }
    // One finger moves the view, until a second one comes. If both stay still, there is a box between the two.
    await page.tap("#fit");
    await drawn(page, 200);
    {
      const at = (id, x, y) => ({ id, x, y }),
        on = () => page.evaluate(() => [...document.querySelectorAll(".card.on")].map((c) => c.dataset.id).join()),
        // The middle of the first card that is a good way off, after one finger moved the view by 30 px.
        [goal, tx, ty] = await page.evaluate(
          ([x, y]) => {
            for (const c of document.querySelectorAll(".card:not(.gate)")) {
              const b = c.getBoundingClientRect(),
                [tx, ty] = [b.x + b.width / 2, b.y + b.height / 2];
              if (Math.hypot(tx - x, ty - y) > 60) return [c.dataset.id, tx + 30, ty];
            }
          },
          [x, y],
        ),
        old = await look(),
        // The second finger comes down beside the first one, and goes to the card. The first one can go along a part of the way.
        two = (part, along = 0) => [at(0, x + along * part, y + along * part), at(1, x + 40 + (tx - x - 40) * part, y + (ty - y) * part)],
        drag = async (along) => {
          await touch("touchStart", at(0, x - 30, y));
          for (let i = 1; i <= 3; i++) await touch("touchMove", at(0, x - 30 + 10 * i, y));
          // The browser answers before the page gets the move, and a busy computer can need long for that.
          await drawn(page, 50);
          const panned = await look();
          await touch("touchStart", ...two(0, along));
          // A finger that rests is never quite still.
          await touch("touchMove", ...two(0, along).map((p) => ({ ...p, y: p.y + 3 })));
          await page.waitForSelector(".lasso", { timeout: 20000 });
          for (let i = 1; i <= 10; i++) {
            await touch("touchMove", ...two(i / 10, along));
            await page.waitForTimeout(16);
          }
          await drawn(page, 50);
          return panned;
        },
        /** How far the corners of the box are from the two fingers. */
        off = async (along) => {
          const b = await page.locator(".lasso").boundingBox(),
            [p, q] = two(1, along);
          return Math.max(
            Math.abs(b.x - Math.min(p.x, q.x)),
            Math.abs(b.y - Math.min(p.y, q.y)),
            Math.abs(b.x + b.width - Math.max(p.x, q.x)),
            Math.abs(b.y + b.height - Math.max(p.y, q.y)),
          );
        };
      const panned = await drag(0);
      check(`fingers: one finger moves the view before the second one: ${panned[0] - old[0]}`, panned[0] - old[0] > 20);
      check(`fingers: the box is between the two fingers: ${await off(0)} px off`, (await off(0)) < 2);
      // One finger goes up first. The other one no longer changes anything.
      await touch("touchEnd", at(1, tx, ty));
      await touch("touchMove", at(0, x, y));
      await touch("touchEnd");
      await page.waitForTimeout(100);
      const ids = await on();
      check(`fingers: the box chooses what is in it: ${goal} in ${ids}`, ids.split(",").includes(goal));
      check("fingers: the box goes away, and the view stays", !(await page.locator(".lasso").count()) && (await look()).join() === panned.join());
      check("fingers: a box opens no details", !(await showsDetails(page)));
      // What a phone takes back chooses nothing.
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(100);
      await drag(40);
      check(`fingers: the box is between two fingers that go the same way too: ${await off(40)} px off`, (await off(40)) < 2);
      await touch("touchCancel");
      await page.waitForTimeout(100);
      check("fingers: a box that the phone stops chooses nothing", !(await on()) && !(await page.locator(".lasso").count()));
      // Two fingers that rest on a card start a box too, and the card stays.
      await page.tap("#fit");
      await drawn(page, 200);
      {
        const [px, py] = await middle(".card .name"),
          spots = await page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => c.style.cssText).join());
        await touch("touchStart", at(0, px, py));
        await touch("touchStart", at(0, px, py), at(1, px + 40, py + 10));
        await page.waitForSelector(".lasso", { timeout: 20000 });
        await touch("touchMove", at(0, px, py), at(1, px + 60, py + 20));
        await drawn(page, 50);
        await touch("touchEnd");
        await page.waitForTimeout(100);
        check("fingers: a box can start on a card", !!(await on()) && !(await page.locator(".lasso").count()));
        check("fingers: that card stays", (await page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => c.style.cssText).join())) === spots);
        await page.touchscreen.tap(x, y);
        await page.waitForTimeout(100);
      }
      const before = await look();
      await touch("touchStart", at(0, x, y));
      for (let i = 1; i <= 4; i++) await touch("touchMove", at(0, x + 10 * i, y));
      await touch("touchEnd");
      await page.waitForTimeout(100);
      check("fingers: after a box, one finger moves the view", Math.abs((await look())[0] - before[0] - 40) < 6);
    }
    // While a card is held, the view stays still.
    await page.tap("#fit");
    await drawn(page, 200);
    const still = await look(),
      [cx, cy] = await middle(".card .name"),
      place = () => page.locator(".card").first().boundingBox(),
      from = await place(),
      at = (id, x, y) => ({ id, x, y }),
      turn = () => page.locator("#graph").evaluate((g) => g.dispatchEvent(new WheelEvent("wheel", { deltaY: -300, clientX: 200, clientY: 200, bubbles: true, cancelable: true })));
    await touch("touchStart", at(0, cx, cy));
    await touch("touchMove", at(0, cx + 20, cy + 40));
    // A second finger that comes at once would make a pinch of it.
    await page.waitForTimeout(300);
    await touch("touchStart", at(0, cx + 20, cy + 40), at(1, x, y));
    for (let i = 1; i <= 6; i++) await touch("touchMove", at(0, cx + 20 + 5 * i, cy + 40), at(1, x, y + 15 * i));
    await turn();
    await page.waitForTimeout(100);
    // On a slow computer, the last step of the finger comes later.
    let to = await place();
    for (let i = 0; i < 20 && Math.abs(to.x - from.x - 50) >= 3; i++) {
      await page.waitForTimeout(100);
      to = await place();
    }
    check(`fingers: a second finger and the wheel do not move the graph while a card moves: ${await look()}`, (await look()).join() === still.join());
    check(`fingers: the card follows its finger: ${to.x - from.x}, ${to.y - from.y}`, Math.abs(to.x - from.x - 50) < 3 && Math.abs(to.y - from.y - 40) < 3);
    await touch("touchEnd");
    await turn();
    await page.waitForTimeout(100);
    check("fingers: after that, the graph zooms again", (await look())[2] > still[2]);
    // The other way round, the finger on the card belongs to the pinch.
    await page.tap("#fit");
    await drawn(page, 200);
    const [bx, by] = await middle(".card .name"),
      cards = () => page.evaluate(() => [...document.querySelectorAll(".card")].map((c) => c.style.transform + c.style.left + c.style.top).join()),
      [size, spots] = [(await look())[2], await cards()];
    await touch("touchStart", at(0, x, y));
    await touch("touchStart", at(0, x, y), at(1, bx, by));
    for (let i = 3; i <= 6; i++) await touch("touchMove", at(0, x - (bx - x) * 0.03 * i, y - (by - y) * 0.03 * i), at(1, bx + (bx - x) * 0.05 * i, by + (by - y) * 0.05 * i));
    await touch("touchEnd");
    await page.waitForTimeout(100);
    check(
      `fingers: a pinch that ends on a card zooms, and the card stays: ${size} to ${(await look())[2]}`,
      (await look())[2] > size * 1.1 && !(await page.locator(".card.moves").count()),
    );
    await page.tap("#fit");
    await drawn(page, 200);
    check("fingers: no card has moved", (await cards()) === spots);
    // Two fingers zoom wherever they are, also if one of them stays still or has moved a card a little.
    const wire = await page.evaluate(() => {
        for (const h of document.querySelectorAll(".hit"))
          // Not near its ends, where a tap goes to the output or the input.
          for (let i = 8; i <= 12; i++) {
            const p = h.getPointAtLength((h.getTotalLength() * i) / 20).matrixTransform(h.getScreenCTM());
            if (document.elementFromPoint(p.x, p.y) === h) return [p.x, p.y];
          }
      }),
      starts = { "the background": [x, y], "a card": await middle(".card .name"), "an output": await middle(".card .out .dot"), "a connection": wire };
    for (const [what, [px, py]] of Object.entries(starts))
      for (const early of [0, 12]) {
        const old = await look(),
          side = px < 195 ? 1 : -1,
          second = (part) => at(1, px + side * (40 + 90 * part), py + early);
        // The times say that the second finger comes at once, also if this computer is slow.
        const start = Date.now() / 1000,
          soon = (type, after, ...touchPoints) => finger.send("Input.dispatchTouchEvent", { type, touchPoints, timestamp: start + after });
        await soon("touchStart", 0, at(0, px, py));
        if (early) await soon("touchMove", 0.03, at(0, px, py + early));
        await soon("touchStart", 0.06, at(0, px, py + early), second(0));
        for (let i = 1; i <= 6; i++) {
          await touch("touchMove", at(0, px, py + early), second(i / 6));
          await page.waitForTimeout(16);
        }
        await touch("touchEnd");
        await drawn(page, 100);
        const now = await look(),
          left = await page.evaluate(() => document.querySelectorAll(".lasso, .pull, .card.moves, .card.on, .wire.on, .chooser").length);
        check(`fingers: a pinch with one still finger on ${what} zooms${early ? ", after a small move" : ""}: ${old[2]} to ${now[2]}`, now[2] > old[2] * 1.5);
        check(`fingers: that pinch on ${what} chooses, moves and pulls nothing: ${left}`, !left && (await cards()) === spots);
        await page.tap("#fit");
        await drawn(page, 200);
      }
    // From nearby, because the browser gives a tap to a button close to it.
    await page.locator("#graph").evaluate((g, [clientX, clientY]) => {
      for (let i = 0; i < 12; i++) g.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX, clientY, bubbles: true, cancelable: true }));
    }, wire);
    await drawn(page, 200);
    await page.touchscreen.tap(...wire);
    await drawn(page, 100);
    check("fingers: a tap on a connection chooses it", (await page.locator(".wire.on").count()) === 1);
    await page.tap("#add");
    await page.waitForSelector(".chooser");
    await pinch(await middle(".chooser"));
    check("fingers: a pinch does not zoom the list", (await scale()) === 1);
    bad = await wrong();
    check(`fingers: the list lets fingers only scroll ${bad.slice(0, 5)}`, !bad.length);
    const own = await page.evaluate(() => ["#graph", "#view canvas", "#divide"].map((s) => getComputedStyle(document.querySelector(s)).touchAction));
    check(
      `fingers: the views and the line between them do all themselves: ${own}`,
      own.every((t) => t === "none"),
    );
  }),
  visit("pipes", "", {}, async (page) => {
    await page.click("#add");
    await page.fill(".chooser [type=search]", "Alumina Solution");
    await page.waitForTimeout(100);
    await page.locator('.choices [data-part="Blueprints"] ~ section button').first().click();
    await openDetails(page);
    // Two copies need more water than one Mk.1 pipe brings, and each of them alone does not.
    await page.fill("#limit", "2");
    await page.press("#limit", "Tab");
    await placed(page);
    await half(page, "Build");
    const pipes = await page
      .locator("#all-buildings li:has(.swatch)", { hasText: "Pipe Mk." })
      .evaluateAll((l) => l.map((e) => [e.textContent.slice(0, 9), getComputedStyle(e.querySelector(".swatch")).backgroundColor]));
    check(`pipes: each mark has a color of its own: ${JSON.stringify(pipes)}`, pipes.map(([name]) => name).join() === "Pipe Mk.1,Pipe Mk.2" && pipes[0][1] !== pipes[1][1]);
  }),
  visit("icons", "", {}, async (page) => {
    await page.click("#add");
    for (const [tab, without] of [
      ["Base", ""],
      ["Alternate", ""],
      ["Logistics", "Sinks and storage,Mergers and splitters,Project Assembly"],
    ]) {
      await page.locator(".halves button", { hasText: tab }).click();
      const bare = await page
        .locator(".choices:not(.rest) :is(h3, button)")
        .evaluateAll((l) => l.filter((e) => !(e.querySelector(".item-icon")?.getBoundingClientRect().width > 20)).map((e) => (e.querySelector("b") ?? e).textContent));
      check(`icons: each machine and each row of ${tab} has one: ${bare}`, bare.join() === without);
    }
    await page.fill(".chooser [type=search]", "Alumina Solution");
    await page.waitForTimeout(100);
    await page.locator('.choices button:not([data-part="Blueprints"] ~ section *)', { hasText: "Alumina Solution" }).first().click();
    await placed(page);
    const ends = await page.locator(".card .end").evaluateAll((l) =>
      l.map((e) => {
        const icon = e.querySelector(".item-icon"),
          [i, n] = [icon, e.querySelector("span")].map((q) => q?.getBoundingClientRect());
        return { item: e.dataset.item, spot: icon?.style.backgroundPosition, beside: !!i && i.width > 5 && (e.dataset.out === "1" ? n.right <= i.left : i.right <= n.left) };
      }),
    );
    check(
      `icons: each item has one of its own beside its name: ${JSON.stringify(ends)}`,
      ends.length === 4 && ends.every((e) => e.beside) && new Set(ends.map((e) => e.spot)).size === 4,
    );
    await page.click("#add");
    await page.fill(".chooser [type=search]", "Bauxite Mine");
    await page.waitForTimeout(100);
    await page.locator(".choices button").first().click();
    await page.waitForTimeout(500);
    await page.locator('.card .out[data-item="Desc_OreBauxite"] .dot').click();
    await page.locator(".halves button", { hasText: "Base" }).click();
    const spots = await page
      .locator(".choices button", { hasText: "Refinery: Alumina Solution" })
      .evaluateAll((l) => l.map((e) => e.querySelector(".item-icon")?.style.backgroundPosition));
    check(`icons: a card to connect to has the same one as the machine in the list: ${spots}`, spots.length === 2 && !!spots[0] && spots[0] === spots[1]);
    await page.keyboard.press("Escape");
    await page.locator(".card .name", { hasText: "Refinery: Alumina Solution" }).click({ button: "right" });
    const shown = async (rows) =>
      page.locator("#details").evaluate((d, rows) => [...d.querySelectorAll(rows)].map((e) => `${e.textContent}${e.querySelector(".item-icon") ? "" : " without"}`).join(), rows);
    await half(page, "Plan");
    const names = await shown("h2, .fields label.all > span:first-child");
    check(
      `icons: the title and each item of the details have one: ${names}`,
      names.startsWith("Refinery: Alumina Solution,Recipe without,Bauxite,Water,Alumina Solution,Silica,") && !/(Solution|Bauxite|Water|Silica) without/.test(names),
    );
    await half(page, "Build");
    const built = await shown("#all-buildings .pair > :first-child, #cost .pair > :first-child");
    check(`icons: so do the buildings and the cost: ${built}`, built.startsWith("Refinery,") && !/(Refinery|Motor|Cable) without/.test(built));
  }),
  visit("beside", "", {}, async (page) => {
    await page.click("#add");
    await page.fill(".chooser [type=search]", "Aluminum Ingot");
    await page.waitForTimeout(100);
    // The machines come before the heading of the blueprints.
    await page.locator('.choices button:not([data-part="Blueprints"] ~ section *)', { hasText: "Aluminum Ingot" }).first().click();
    await openDetails(page);
    await page.locator("#chosen .primary", { hasText: "Add automatically" }).click();
    await placed(page);
    const cards = await page.locator(".card").allInnerTexts();
    check(
      `beside: the refineries make all of the silica: ${cards.map((t) => t.replace(/\s+/g, " ")).join(" | ")}`,
      !cards.some((t) => /Quartz|Constructor/.test(t)) && cards.some((t) => /AWESOME Sink/.test(t) && /180\/min/.test(t)),
    );
    check("beside: no machine has a problem", !(await page.locator(".card.warned").count()));
  }),
  visit("loop", "", { width: 1600, height: 900 }, async (page) => {
    await page.click("#add");
    await page.fill(".chooser [type=search]", "Aluminum Ingot");
    await page.waitForTimeout(100);
    await page.locator('.choices [data-part="Blueprints"] ~ section button').first().click();
    await openDetails(page);
    await page.locator("#chosen .primary", { hasText: "Add automatically" }).click();
    await page.waitForTimeout(200);
    await page.locator("#close").click();
    await page.click("#way [aria-current]");
    check("loop: all that it needs has the pump too", !(await page.locator("#add-mines").count()));
    await page.click("#close");
    // The cards stay where they are when new ones come, thus only the arranged graph has few lines that cross.
    await page.click("#arrange");
    await page.waitForTimeout(200);
    const card = (name) => page.locator(".card", { hasText: name }).first().innerText();
    check("loop: the pump brings what does not come back", /180 m³\/min/.test(await card("Water Pump")));
    check("loop: no blueprint has a problem", !(await page.locator(".card.warned").count()));
    const behind = await page.evaluate(() =>
      [...document.querySelectorAll(".wires .hit")].some((w) => {
        const n = w.getTotalLength(),
          m = w.getScreenCTM();
        return [...Array(60)].some((_, i) => {
          const p = w.getPointAtLength((n * (i + 1)) / 61).matrixTransform(m);
          return [...document.querySelectorAll(".card")].some((c) =>
            ((q) => p.x > q.left + 20 && p.x < q.right - 20 && p.y > q.top + 4 && p.y < q.bottom - 4)(c.getBoundingClientRect()),
          );
        });
      }),
    );
    check("loop: no connection is behind a card", !behind);
    // Two connections of the same output or input can share their way.
    const meet = await page.evaluate(() => {
      const all = [...document.querySelectorAll(".wires .hit")].map((w) => ({
        ends: w.dataset.wire.split(" "),
        points: [...Array(200)].map((_, i) => w.getPointAtLength((w.getTotalLength() * i) / 199)),
      }));
      return all.flatMap((a, i) =>
        all.slice(i + 1).filter((b) => {
          const [f, t, item] = a.ends;
          if (item === b.ends[2] && (f === b.ends[0] || t === b.ends[1])) return false;
          return a.points.some((p) => b.points.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 4));
        }),
      ).length;
    });
    // The coal comes from the first column. Its line can go to the machine inside the loop only across the loop.
    check("loop: only the line of the coal crosses the loop", meet <= 1);
    // A slow drag with a hand that is not steady: the connections go with the card, and do not jump.
    const lines = () =>
        page.evaluate(() =>
          Object.fromEntries(
            [...document.querySelectorAll(".wires .hit")].map((w) => [
              w.dataset.wire,
              [...Array(60)].map((_, i) => ((p) => [p.x, p.y])(w.getPointAtLength((w.getTotalLength() * i) / 59))),
            ]),
          ),
        ),
      jumped = (a, b) =>
        Object.keys(a).filter((id) => {
          const off = (p, q) => Math.max(...p.map(([x, y]) => Math.min(...q.map(([u, v]) => Math.hypot(x - u, y - v)))));
          return Math.max(off(a[id], b[id]), off(b[id], a[id])) > 25;
        }).length,
      name = await page.locator(".card", { hasText: "Aluminum Ingot Foundry" }).first().locator(".name").boundingBox();
    let old = await lines(),
      jumps = 0;
    await page.mouse.move(name.x + 30, name.y + 8);
    await page.mouse.down();
    for (let i = 1; i <= 40; i++) {
      await page.mouse.move(name.x + 30 - (i % 2), name.y + 8 + i - (i % 3));
      const now = await lines();
      jumps += jumped(old, now);
      old = now;
    }
    check("loop: the connections stay in place during a drag", jumps <= 1);
    const ways = () => page.evaluate(() => [...document.querySelectorAll(".wires .hit")].map((w) => w.dataset.wire + w.getAttribute("d")).join());
    const end = await ways();
    await page.mouse.up();
    check("loop: the end of a drag moves no connection", (await ways()) === end);
    // Away and back on another way.
    const at = await page.locator(".card", { hasText: "Aluminum Ingot Foundry" }).first().locator(".name").boundingBox(),
      [x, y] = [at.x + 30, at.y + 8];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const [u, v] of [[-300, 200], [100, 300], [250, -90], [0, 0]]) await page.mouse.move(x + u, y + v, { steps: 6 }); // prettier-ignore
    await page.mouse.up();
    check("loop: the connections depend only on where the cards are", (await ways()) === end);
  }),
  visit("junctions", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card } = toolsOf(page),
      merger = page.locator(".card", { hasText: "Conveyor Merger" }),
      details = () => page.locator("#chosen").innerText();
    await add("Iron Ore Mine");
    await page.fill("#limit", "1");
    await page.press("#limit", "Tab");
    await placed(page);
    await card("Iron Ore Mine").locator(".end.out .dot").click();
    await (await rowsWith(page, /^Conveyor Merger/)).click();
    await placed(page);
    check("junctions: a merger shows what comes in", /Iron Ore\s+60\/min\s+Any item\s+Iron Ore\s+60\/min/.test(await merger.innerText()));
    // Another miner, with another setting, on the same belt.
    await merger.locator(".end.in .dot").first().click();
    await (await rowsWith(page, /^Iron Ore Mine/)).click();
    await page.fill("#limit", "2");
    await page.press("#limit", "Tab");
    await placed(page);
    check("junctions: it adds the two", /180\/min/.test(await merger.innerText()));
    // Their belts have openings of their own.
    const { links } = await saved();
    check("junctions: each belt has its opening", links.length === 2 && links[0].toPort !== links[1].toPort);
    await merger.locator(".name").click({ button: "right" });
    check("junctions: the details count the inputs", /2 of 3 inputs used/.test(await details()) && !/points|MW/.test(await details()));
    check("junctions: the 3D view shows it", await drawsModel(page));
    await page.keyboard.press("Escape");
    await merger.locator(".end.out .dot").click();
    await (await rowsWith(page, /^Conveyor Splitter/)).click();
    await placed(page);
    const splitter = page.locator(".card", { hasText: "Conveyor Splitter" });
    check("junctions: a splitter goes on", /180\/min/.test(await splitter.innerText()));
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 4);
    check("junctions: a reload keeps them", (await saved()).places.filter((p) => ["merger", "splitter"].includes(p.source)).length === 2);
  }),
  visit("smart", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card } = toolsOf(page),
      smart = page.locator(".card", { hasText: "Smart Splitter" }),
      out = (n) => smart.locator(".end.out").nth(n),
      choose = async (name) => {
        await (await rowsWith(page, name)).first().click();
        await placed(page);
      },
      state = async () => {
        const { places, links } = await saved(),
          { id, rules } = places.find((p) => p.source === "smart splitter");
        return { rules, out: links.filter((l) => l.from === id), ways: new Set(links.filter((l) => l.from === id).map((l) => l.fromPort)).size };
      };
    await add("Iron Ore Mine");
    await card("Iron Ore Mine").locator(".end.out .dot").click();
    await choose(/^Smart Splitter/);
    check("smart: three outputs for any item", /Any item\s+Left\s+Any item\s+Center\s+Any item\s+Right/.test(await smart.innerText()));
    // Something else comes on the same belt.
    await smart.locator(".end.in .dot").last().click();
    await choose(/^Copper Ore Mine/);
    await out(0).locator(".dot").click();
    check("smart: an output offers what comes in", /Iron Ore or Copper Ore/.test(await page.locator(".chooser").innerText()));
    await choose(/^Smelter: Iron Ingot/);
    check("smart: a connection sets the item", (await state()).rules.left === "Desc_OreIron" && /^Iron Ore\s+Left · /.test((await out(0).innerText()).trim()));
    await out(2).locator(".dot").click();
    await choose(/^AWESOME Sink/);
    // The rule in the details decides what goes there.
    await page.keyboard.press("Escape");
    await smart.locator(".name").click({ button: "right" });
    await page.selectOption("#output-right", "overflow");
    await placed(page);
    const rest = await state();
    check("smart: overflow brings all items to the sink", rest.rules.right === "overflow" && rest.out.length === 3 && rest.ways === 2);
    check("smart: the 3D view shows it", await drawsModel(page));
    await page.selectOption("#output-left", "Desc_OreCopper");
    await placed(page);
    check("smart: what does not take the new item is not connected any more", (await state()).out.length === 2);
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await placed(page);
    check("smart: undo", (await state()).rules.left === "Desc_OreIron" && (await state()).out.length === 3);
    // From one card to the other: the output that the person lets go on, or starts at.
    const drag = async (from, to) => {
      const [a, b] = [await from.boundingBox(), await to.boundingBox()];
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await page.mouse.up();
      await placed(page);
    };
    // Another output goes there already. All of the card still takes this one.
    const ends = card("AWESOME Sink").locator(".end.in"),
      [there, free] = [await out(1).locator(".dot").boundingBox(), await ends.count()];
    await page.mouse.move(there.x + 9, there.y + 9);
    await page.mouse.down();
    const dark = [],
      lit = new Set();
    for (const part of [card("AWESOME Sink").locator(".name"), ...(await ends.all()), card("AWESOME Sink").locator(".foot b")]) {
      const q = await part.boundingBox();
      await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 4 });
      if (!(await page.locator(".card.over", { hasText: "AWESOME Sink" }).count())) dark.push(await part.innerText());
      for (const name of await page.locator(".end.over span").allInnerTexts()) lit.add(name);
    }
    await page.mouse.move(there.x + 9, there.y + 9);
    await page.mouse.up();
    check(`smart: the whole sink lights up for another output: ${free} inputs, dark: ${dark}`, free > 1 && !dark.length);
    check(`smart: and always its input for any item, because all items come: ${[...lit]}`, [...lit].join() === "Any item");
    // The row of one item takes all items too.
    await drag(out(1).locator(".dot"), ends.first());
    // It is a belt, and thus needs no setting.
    check("smart: any item goes to a sink without a question", !(await page.locator(".chooser").isVisible()) && (await state()).rules.center === "any");
    await smart.locator(".name").click({ button: "right" });
    await page.selectOption("#output-center", "undefined");
    await placed(page);
    const both = await state();
    check("smart: the items without an output go there", both.rules.center === "undefined" && both.out.length >= 3);
    // A right click on one of the lines of a general rule takes the whole belt away.
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 5);
    check("smart: a reload keeps the rules", JSON.stringify((await state()).rules) === JSON.stringify(both.rules));
    // The same at a Priority Merger. An input that is in use does not change what the output lets through: the belt gets a free one.
    await add("Priority Merger");
    await page.keyboard.press("Escape");
    const priority = page.locator(".card", { hasText: "Priority Merger" }),
      into = priority.locator(".end.in");
    await into.first().locator(".dot").click();
    await page.locator(".halves button", { hasText: "Machines" }).click();
    await (await rowsWith(page, /^Iron Ore Mine/)).last().click();
    await placed(page);
    await page.keyboard.press("Escape");
    await page
      .locator("#fit")
      .click()
      .catch(() => {});
    await drag(out(1).locator(".dot"), into.first().locator(".dot"));
    check(
      "smart: a belt with all items goes to the free input of a Priority Merger",
      !(await page.locator(".chooser").isVisible()) &&
        (await state()).rules.center === "undefined" &&
        /^Iron Ore/.test((await into.first().innerText()).trim()) &&
        (await into.nth(1).locator(".dot").count()) === 1 &&
        !/^Any item/.test((await into.nth(1).innerText()).trim()),
    );
  }),
  visit("priority", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card } = toolsOf(page),
      merger = page.locator(".card", { hasText: "Priority Merger" }),
      input = (n) => merger.locator(".end.in").nth(n),
      choose = async (name) => {
        await (await rowsWith(page, name)).first().click();
        await placed(page);
      },
      state = async () => {
        const { places, links } = await saved(),
          { id, priorities } = places.find((p) => p.source === "priority merger"),
          into = links.filter((l) => l.to === id);
        return { priorities, into, ports: new Set(into.map((l) => l.toPort)).size };
      };
    await add("Priority Merger");
    check("priority: three inputs with a low priority", /Any item\s+Left · Low\s+Any item\s+Center · Low\s+Any item\s+Right · Low/.test(await merger.innerText()));
    // The input that the person starts at gets the belt.
    await input(2).locator(".dot").click();
    await choose(/^Iron Ore Mine/);
    check("priority: a mine at the right input", /^Iron Ore\s+Right · Low$/.test((await input(2).innerText()).trim()) && /^Any item/.test((await input(0).innerText()).trim()));
    await page.fill("#limit", "1");
    await page.press("#limit", "Tab");
    await input(0).locator(".dot").click();
    await choose(/^Conveyor Merger/);
    check("priority: an empty merger has its input too", (await saved()).belts[0].toPort !== (await state()).into[0].toPort);
    await page.locator(".card", { hasText: "Conveyor Merger" }).locator(".end.in .dot").last().click();
    // The last one is a new mine, and not the one that is there.
    await page.locator(".halves button", { hasText: "Machines" }).click();
    await (await rowsWith(page, /^Iron Ore Mine/)).last().click();
    await placed(page);
    check("priority: what comes later goes there", (await state()).ports === 2 && /^Iron Ore\s+Left · Low$/.test((await input(0).innerText()).trim()));
    await merger.locator(".end.out .dot").click();
    await choose(/^Smelter: Iron Ingot/);
    await page.fill("#limit", "2");
    await page.press("#limit", "Tab");
    await placed(page);
    await page.keyboard.press("Escape");
    await merger.locator(".name").click({ button: "right" });
    const rates = () => page.locator("#chosen .fields .items .pair").evaluateAll((all) => all.map((e) => e.lastElementChild.textContent));
    for (const [side, other, want] of [
      ["left", "right", "60/min,0/min"],
      ["right", "left", "0/min,60/min"],
    ]) {
      await page.selectOption("#input-" + side, "2");
      await page.selectOption("#input-" + other, "0");
      await placed(page);
      check(`priority: the ${side} one comes first`, (await rates()).join() === want);
    }
    check("priority: the card shows it", /Right · High/.test(await merger.innerText()) && (await state()).priorities.right === 2);
    check("priority: the 3D view shows it", await drawsModel(page));
    // A pull to another input moves the belt.
    const [a, b] = [await card("Conveyor Merger").locator(".end.out .dot").boundingBox(), await input(1).locator(".dot").boundingBox()],
      before = (await state()).into.length;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    await placed(page);
    check("priority: a pull to another input moves the belt", (await state()).into.length === before && /^Any item/.test((await input(0).innerText()).trim()) && /^Iron Ore/.test((await input(1).innerText()).trim())); // prettier-ignore
    const was = JSON.stringify(await state());
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 5);
    check("priority: a reload keeps it", JSON.stringify(await state()) === was);
  }),
  // Silica that is left over beside Alumina Solution, together with new silica: in a merger it can wait, and without one the page puts it first.
  ...[true, false].map((merged) => {
    const at = (id, source, more = {}) => ({ id, source, at: [0, 0, 0], turns: 0, ...more }),
      made = (item) => machineKey(usualMachine(Item.of(item))),
      silica = (from, to) => [from, to, "Desc_Silica"],
      plan = {
        composer: 1,
        places: [
          at("solution", made("Desc_AluminaSolution")),
          at("scrap", made("Desc_AluminumScrap")),
          at("silica", made("Desc_Silica")),
          at("ingot", made("Desc_AluminumIngot"), { output: { item: "Desc_AluminumIngot", rate: 240 } }),
          ...(merged ? [at("merger", "merger")] : []),
        ],
        links: [
          ["solution", "scrap", "Desc_AluminaSolution"],
          ["scrap", "ingot", "Desc_AluminumScrap"],
          ...(merged ? [silica("solution", "merger"), silica("silica", "merger"), silica("merger", "ingot")] : [silica("solution", "ingot"), silica("silica", "ingot")]),
        ].map(([from, to, item], i) => ({ id: "l" + i, from, to, fromPort: "", toPort: "", item })),
      };
    return visit("priority", "", { width: 1600, height: 900, before: `localStorage["satisfactory-composer"] ||= ${JSON.stringify(JSON.stringify(plan))}` }, async (page) => {
      const { saved } = toolsOf(page),
        details = () => page.locator("#chosen").innerText();
      await placed(page);
      await page
        .locator(".card", { hasText: merged ? "Conveyor Merger" : "Foundry" })
        .locator(".name")
        .click({ button: "right" });
      if (!merged) {
        check("priority: the page says what goes in first", /Refinery: Alumina Solution has priority\./.test(await details()));
        const space = await page
          .locator("#chosen p", { hasText: "has priority" })
          .evaluate((e) => e.getBoundingClientRect().top - e.previousElementSibling.getBoundingClientRect().bottom);
        return check(`priority: the text has room above it: ${space} px`, space >= 6);
      }
      check("priority: a merger where something left over can wait", /Other Silica can block Refinery: Alumina Solution/.test(await details()));
      await page.locator("#chosen").getByRole("button", { name: "Use a Priority Merger" }).click();
      await placed(page);
      const { places, links } = await saved(),
        { source, priorities } = places.find((p) => p.id === "merger");
      check("priority: one press puts it first", source === "priority merger" && Object.values(priorities).join() === "2" && links.length === 5);
      check("priority: then nothing waits", /High/.test(await page.locator(".card", { hasText: "Priority Merger" }).innerText()) && !/can block/.test(await details()));
    });
  }),
  // The splitters and containers first, and what comes there later.
  visit("empty", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card } = toolsOf(page),
      smart = page.locator(".card", { hasText: "Smart Splitter" }),
      merger = page.locator(".card", { hasText: "Conveyor Merger" }),
      names = () => allRows(page),
      choose = async (name) => {
        await (await rowsWith(page, name)).first().click();
        await placed(page);
      };
    await add("Smart Splitter");
    await smart.locator(".end.in .dot").click();
    const before = (await names()).join();
    check("empty: a merger and a container can come before it", /Conveyor Merger/.test(before) && /Storage Container/.test(before) && !/AWESOME|Depot/.test(before));
    await choose(/^Conveyor Merger/);
    await smart.locator(".end.out .dot").last().click();
    check("empty: a sink and a depot can come after it", /AWESOME Sink/.test((await names()).join()) && /Dimensional Depot/.test((await names()).join()));
    await choose(/^Storage Container/);
    // The details can connect too, and the new card goes to the right of this one.
    await smart.locator(".name").click({ button: "right" });
    await page.locator("#connect-left-").click();
    await choose(/^Conveyor Splitter/);
    {
      const [a, b] = [await smart.boundingBox(), await card("Conveyor Splitter").boundingBox()];
      check("empty: a card that the details connect comes after it", b.x >= a.x + a.width);
    }
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await placed(page);
    const state = await saved();
    check("empty: two lines that carry nothing yet", state.belts.length === 2 && !state.links.length && (await page.locator(".hit").count()) === 2);
    check("empty: the output lets all through", state.places.find((p) => p.source === "smart splitter").rules.right === "any");
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3 && document.querySelectorAll(".hit").length === 2);
    for (const [i, name] of ["Iron Ore Mine", "Copper Ore Mine"].entries()) {
      await merger.locator(".end.in .dot").last().click();
      await choose(new RegExp("^" + name));
      check(`empty: ${name} goes on to the end`, (await saved()).links.length === 3 * (i + 1));
    }
    check("empty: no line without an item any more", (await page.locator(".hit").count()) === 6);
    await card("Storage Container").locator(".name").click();
    await page.keyboard.press("Delete");
    await placed(page);
    check("empty: its line goes away with it", (await saved()).belts.length === 1);
    check(
      "empty: the output is for any item again",
      /Any item\s+Right$/.test((await smart.innerText()).split("120/min")[0].trim()) && !(await saved()).places.find((p) => p.source === "smart splitter").rules.right,
    );
    // A pull from one empty card to another one connects them, and a right click on the line takes that away.
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 4);
    await add("Conveyor Splitter");
    await placed(page);
    await page.keyboard.press("Escape");
    const [from, to] = [
      await page.locator(".card", { hasText: "Conveyor Splitter" }).locator(".end.out .dot").boundingBox(),
      await merger.locator(".end.in .dot").last().boundingBox(),
    ];
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await placed(page);
    check("empty: a pull connects two of them", (await saved()).belts.length === 2);
    await page.locator('.hit[data-wire^="all "]').dispatchEvent("pointerdown", { button: 0, isPrimary: true });
    await page.keyboard.press("Delete");
    await placed(page);
    check("empty: Delete takes the line away", (await saved()).belts.length === 1);
  }),
  visit("max belt", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, shut } = toolsOf(page),
      settings = async () => {
        await shut();
        await page.click("#way [aria-current]");
      },
      /** How the copies stand, from the Build list. */
      build = async () => {
        await half(page, "Build");
        const t = await page.locator("#total").innerText();
        await half(page, "Plan");
        return t;
      };
    await add("Iron Ingot Smelter");
    await page.fill("#goal", "600");
    await page.press("#goal", "Tab");
    await placed(page);
    await settings();
    check("max belt: at first, it is the fastest one of the game", (await page.inputValue("#max-belt")) === "6" && !("belt" in (await saved())));
    const before = await build();
    check("max belt: a row can use a fast one", /Belt Mk\.5/.test(before));
    await page.selectOption("#max-belt", "3");
    await placed(page);
    const after = await build();
    check("max belt: no belt is faster than that", (await saved()).belt === 3 && /Belt Mk\.3/.test(after) && !/Belt Mk\.[456]/.test(after));
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 1);
    await settings();
    check("max belt: a reload keeps it", (await page.inputValue("#max-belt")) === "3");
    await page.selectOption("#max-belt", "6");
    await placed(page);
    check("max belt: the fastest one is as before", !("belt" in (await saved())) && (await build()) === before);
  }),
  visit("unlocks", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, shut, card, text } = toolsOf(page),
      rows = () => page.locator(".choices b").allInnerTexts(),
      counted = () => text("#unlocks .unlocked span"),
      open = async (title) => page.locator("#unlocks summary", { hasText: title }).click();
    // New starts an empty plan, with all unlocked or only Tier 0.
    const isNew = () => page.locator("#empty").isVisible();
    check(
      "unlocks: a button to start a plan",
      (await text("#new .split")).split(/\s+/).join() === "New,Start,Unlocked" && (await page.locator("#new .split button").count()) === 2 && (await isNew()),
    );
    await page.click("#new-start");
    check("unlocks: Start locks all but Tier 0, and shows the unlocks", !(await isNew()) && (await saved()).unlocked.length === 6 && (await page.locator("#unlocks").isVisible()));
    check("unlocks: its details open at the top", (await page.locator("#details").evaluate((d) => d.scrollTop)) === 0);
    await page.click("#undo");
    check("unlocks: Undo goes back to the start", await isNew());
    await page.click("#new-unlocked");
    await page.reload();
    await page.waitForSelector("#way:visible");
    check("unlocks: a plan that is still empty stays after a reload", !(await isNew()));
    await page.click("#add");
    const all = await rows();
    await page.keyboard.press("Escape");
    await page.click("#way [aria-current]");
    const [, n, of] = /^(\d+) of (\d+) unlocked$/.exec(await counted()) ?? [];
    check("unlocks: at first, all is unlocked", +n > 150 && n === of && !("unlocked" in (await saved())) && (await page.isDisabled("#unlock-all")), await counted());
    await page.click("#info");
    check("unlocks: the app info has the version of the game", /game version \d+(\.\d+)+, checked on \w+ \d+, \d{4}\.$/.test(await text("#game-version")));
    await page.locator("dialog button").click();
    // The page removes a closed dialog a moment later.
    check("unlocks: and closes again", !(await page.locator("dialog[open]").count()));
    await page.click("#unlock-none");
    check("unlocks: one press locks all but Tier 0", (await counted()).startsWith("6 of") && (await saved()).unlocked.length === 6 && (await page.isDisabled("#unlock-none")));
    await page.click("#add");
    const early = await rows();
    await page.click(".chooser .under button");
    check("unlocks: a line below Add goes to the unlocks", !(await page.locator(".chooser").count()) && (await page.locator("#unlocks").isVisible()));
    await page.click("#add");
    await page.keyboard.type("Plastic");
    check("unlocks: a search shows that line too", /Nothing found\.[^]*What is locked/.test(await text(".chooser")));
    check("unlocks: then Add still has Tier 0", early.includes("Iron Plate") && !early.includes("Reinforced Iron Plate") && early.length < 40, early);
    await page.keyboard.press("Escape");
    // The first tiers bring iron, but no oil.
    await open("Milestones");
    for (const tier of [1, 2]) await page.check(`[id="unlock-milestone Tier ${tier}"]`);
    check("unlocks: a tier is a part of the milestones", await page.locator("#unlock-milestone").evaluate((b) => b.indeterminate && !b.checked));
    await page.click("#add");
    await page.keyboard.type("Iron P");
    const some = await rows();
    check("unlocks: Add has what those bring", some.includes("Iron Plate") && !some.some((t) => /Coated|Steel Cast/.test(t)) && all.length > some.length, some);
    await page.keyboard.press("Escape");
    await add("Iron Plate");
    const choices = await page.locator("#recipe option").allInnerTexts();
    check("unlocks: the recipes of a machine", choices.includes("Iron Rod") && !choices.some((t) => t.startsWith("Alternate") || t === "Steel Beam"), choices);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 1);
    await page.click("#way [aria-current]");
    check("unlocks: a reload keeps them", /^12 of/.test(await counted()), await counted());
    check("unlocks: Max belt has only those", (await page.locator("#max-belt option").count()) === 2 && (await page.inputValue("#max-belt")) === "2");
    await open("Milestones");
    check(
      "unlocks: nobody can lock Tier 0",
      await page.evaluate(() => ["Tier 0 - HUB Upgrade 4", "milestone Tier 0"].every((id) => ((b) => b.checked && b.disabled)(document.getElementById(`unlock-${id}`)))),
    );
    // One of a later phase brings those of the phases before it.
    await page.locator(`[id="unlock-Tier 5 - Oil Processing"]`).check();
    const isOn = (id) => page.locator(`[id="unlock-${id}"]`).isChecked();
    check("unlocks: a milestone unlocks the phases before it", (await isOn("Phase 1")) && (await isOn("Phase 2")) && !(await isOn("Phase 3")) && !(await isOn("Phase 4")));
    // What is there already stays, and one press unlocks it.
    await shut();
    await add("Reinforced Iron Plate");
    await shut();
    await page.click("#way [aria-current]");
    await page.click("#unlock-none");
    await shut();
    await card("Reinforced Iron Plate").locator(".name").click({ button: "right" });
    const warning = page.locator("#chosen .warn", { hasText: "is locked" });
    check("unlocks: what is there says what it needs", /It needs Part Assembly \(Tier 2\)\./.test(await warning.innerText()), await warning.innerText());
    await warning.getByRole("button", { name: "Unlock", exact: true }).click();
    check("unlocks: a press unlocks it", (await warning.count()) === 0 && (await saved()).unlocked.includes("Tier 2 - Part Assembly"));
    await page.click("#undo");
    check("unlocks: Undo takes it back", (await saved()).unlocked.length === 6);
    await shut();
    await page.click("#way [aria-current]");
    await page.click("#unlock-all");
    check("unlocks: one press unlocks all again", !("unlocked" in (await saved())) && (await page.inputValue("#max-belt")) === "6");
  }),
  visit("storage", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card, shut } = toolsOf(page);
    await add("Iron Ingot Smelter");
    await page.fill("#goal", "180");
    await page.press("#goal", "Tab");
    await placed(page);
    await card("Iron Ingot Smelter").locator(".end.out .dot").click();
    await (await rowsWith(page, /^Storage Container/)).click();
    const box = page.locator(".card", { hasText: "Storage Container" });
    check("storage: takes what is left over", /Iron Ingot\s+180\/min\s+Any item\s+Iron Ingot\s+180\/min/.test(await box.innerText()));
    await box.locator(".name").click({ button: "right" });
    const text = await page.locator("#chosen").innerText();
    check("storage: has no points and no power", /Iron Ingot/.test(text) && !/points|MW/.test(text));
    await page.keyboard.press("Escape");
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 2);
    check("storage: a reload keeps it", (await saved()).places.some((p) => p.source === "storage") && /180\/min/.test(await box.innerText()));
    // Its output brings the same to a depot, which then stands on it.
    await box.locator(".end.out .dot").click();
    await (await rowsWith(page, /^Dimensional Depot/)).click();
    await placed(page);
    const depot = page.locator(".card", { hasText: "Dimensional Depot" }),
      places = async () => ["storage", "depot"].map(async (key) => (await saved()).places.find((p) => p.source === key)),
      together = async () => {
        const [a, b] = await Promise.all(await places());
        return a.at.join() === b.at.join();
      };
    check("storage: a depot on its output", (await page.locator(".card").count()) === 3);
    check("storage: the depot stands on the container", await together());
    await openDetails(page);
    check(
      "storage: a depot uploads 15/min without research, and the rest stays in the container",
      (await page.inputValue("#upload")) === "15" && /\s15\/min/.test(await depot.innerText()) && /180\/min[^]*\s15\/min/.test(await box.innerText()),
    );
    await page.selectOption("#upload", "240");
    await placed(page);
    check("storage: with all research it is faster", /180\/min/.test(await depot.innerText()) && (await saved()).upload === 240);
    // An industrial container keeps its depot, beside a second connection.
    await page.keyboard.press("Escape");
    await box.locator(".name").click({ button: "right" });
    await page.check("#industrial");
    await placed(page);
    const large = page.locator(".card", { hasText: "Industrial Storage Container" });
    check("storage: a checkbox makes it industrial", (await large.count()) === 1 && (await saved()).places.some((p) => p.source === "storage industrial"));
    await page.keyboard.press("Escape");
    await large.locator(".end.out .dot").first().click();
    await (await rowsWith(page, "Iron Plate")).first().click();
    await placed(page);
    const on = async () => {
      const { places } = await saved(),
        c = places.find((p) => p.source.startsWith("storage")),
        d = places.find((p) => p.source === "depot");
      return c.at[0] === d.at[0] && c.at[2] === d.at[2];
    };
    check("storage: an industrial one has a depot on top and another connection", (await on()) && (await saved()).links.length === 3);
    await page.keyboard.press("Escape");
    await large.locator(".name").click({ button: "right" });
    // A machine without a number gets what is left after this. A rate that is set comes first, and so does the depot then.
    const fill = async (v) => {
        await page.fill("#fill-Desc_IronIngot", v);
        await page.press("#fill-Desc_IronIngot", "Tab");
        await drawn(page, 50);
      },
      foot = () => large.locator(".foot").innerText();
    await fill("20");
    check("storage: it fills before a machine without a number", /180\/min\s*20\/min fill/.test(await foot()) && /160/.test(await large.locator(".end.out").innerText()));
    await page.keyboard.press("Escape");
    await page.locator(".card", { hasText: "Constructor: Iron Plate" }).locator(".name").click({ button: "right" });
    await page.fill("#goal", "80");
    await page.press("#goal", "Tab");
    await placed(page);
    await page.keyboard.press("Escape");
    await large.locator(".name").click({ button: "right" });
    check("storage: what goes on takes all, thus nothing fills it", /180\/min\s*0 of 20\/min fill/.test(await foot()));
    check("storage: the field says so", /Only 0\/min is left/.test(await page.locator("#fills").innerText()));
    await page.keyboard.press("Escape");
    await depot.locator(".name").click({ button: "right" });
    await page.selectOption("#upload", "30");
    await placed(page);
    check("storage: with less that goes on, it fills", /180\/min\s*20\/min fill/.test(await foot()));
    await page.keyboard.press("Escape");
    await large.locator(".name").click({ button: "right" });
    check("storage: then the field has no error", !(await page.locator("#fills .error").count()));
    const headings = (await page.locator("#chosen h3").allInnerTexts()).join();
    check(`storage: Fill is a section between Inputs and Outputs: ${headings}`, /Inputs,Fill,Outputs/i.test(headings));
    check("storage: an input has only its rate and its source", (await page.locator("#asks input").count()) === 1 && (await page.locator("#asks .items").count()) === 1);
    for (let i = 0; i < 3; i++) await page.click("#undo");
    check("storage: without the rate again", !(await saved()).places.some((p) => p.fills));
    await page.uncheck("#industrial");
    await placed(page);
    check("storage: a usual one has only one output, thus the depot stands beside it", !(await on()));
    for (let i = 0; i < 3; i++) await page.click("#undo");
    await placed(page);
    check("storage: three steps back", (await together()) && (await saved()).places.length === 3);
    await page.keyboard.press("Escape");
    await depot.locator(".name").click({ button: "right" });
    const turn = (await saved()).places.map((p) => p.turns);
    await page.locator("#chosen button", { hasText: "Rotate" }).click();
    await placed(page);
    check("storage: both turn together", (await together()) && (await saved()).places.filter((p, i) => p.turns !== turn[i]).length === 2);
    await page.locator("#chosen button", { hasText: "Remove" }).first().click();
    await placed(page);
    check("storage: without the depot, all stays in the container", (await page.locator(".card").count()) === 2 && /180\/min/.test(await box.innerText()));
    // An empty container has an output too.
    await page.keyboard.press("Escape");
    await add("Storage Container");
    const empty = page.locator(".card", { hasText: "Nothing to store" });
    check("storage: an empty container has an output", (await empty.locator(".end.out").count()) === 1);
    await empty.locator(".end.out .dot").click();
    await (await rowsWith(page, "Iron Plate")).first().click();
    await placed(page);
    const link = (await saved()).links.at(-1);
    check("storage: its output opens a list of what needs parts", link.item === "Desc_IronIngot" && (await saved()).places.at(-1).id === link.to);
    const byHand = page.locator(".card", { hasText: "30/min by hand" });
    check(
      "storage: a container that nothing fills says that it is filled by hand",
      (await byHand.count()) === 1 && /By hand/.test(await byHand.locator(".end:not(.out)").first().innerText()) && /30\/min/.test(await byHand.locator(".end.out").innerText()),
    );
    for (let i = 0; i < 2; i++) await page.click("#undo");
    await placed(page);
    check("storage: two steps back", (await page.locator(".card").count()) === 2);
    // A depot is also a card of its own. Without a rate, the two share what is left over.
    await page.keyboard.press("Escape");
    await card("Iron Ingot Smelter").locator(".end.out .dot").click();
    await (await rowsWith(page, /^Dimensional Depot/)).click();
    check("storage: a depot needs no container", (await saved()).places.some((p) => p.source === "depot") && /90\/min/.test(await depot.innerText()) && !(await together()));
    await openDetails(page);
    // With a rate, it gets that, and the container gets the rest.
    const ask = async (v) => {
      await page.fill("#ask-Desc_IronIngot", v);
      await page.press("#ask-Desc_IronIngot", "Tab");
      await drawn(page, 50);
    };
    await ask("50");
    check("storage: a rate goes to the depot", /50\/min/.test(await depot.innerText()) && /130\/min/.test(await box.innerText()));
    await ask("200");
    check(
      "storage: a rate that is too high says so",
      /Only 90\/min is possible/.test(await page.locator("#chosen").innerText()) && /90 of 200\/min/.test(await depot.innerText()) && /90\/min/.test(await box.innerText()),
    );
    await ask("50");
    await shut();
    await page.click("#way [aria-current]");
    check(
      "storage: the whole plan lists what is stored",
      (await page.locator("#storage li").count()) === 2 && /Dimensional Depot\s+50\/min/.test(await page.locator("#storage").innerText()),
    );
    check("storage: its rate is a constraint", /Dimensional Depot\s+= 50\/min/.test(await page.locator("#constraints").innerText()));
    await page.locator("#storage button", { hasText: "Dimensional Depot" }).click();
    check("storage: its name in the list goes to it", (await page.inputValue("#ask-Desc_IronIngot")) === "50");
    // The field has the rate already.
    const asks = await page.locator("#asks .items").innerText();
    check(`storage: a single connection does not say the rate again: ${asks}`, /Iron Ingot Smelter/.test(asks) && !/min/.test(asks));
    // An outpost lists it below its outputs.
    await page.locator("#chosen label", { hasText: "New outpost" }).locator("select").selectOption("new");
    await page.keyboard.press("Escape");
    await page.locator(".card.outpost .name").click({ button: "right" });
    check("storage: so does an outpost", /Storage\s+Iron Ingot\s+Dimensional Depot\s+50\/min/i.test(await page.locator("#chosen").innerText()));
  }),
  visit("more", "", { width: 1600, height: 900 }, async (page) => {
    const { saved, card, add, clear, shut, pull } = toolsOf(page),
      from = async (item) => (await saved()).links.filter((l) => l.item === item),
      choose = async (item, name) => {
        await page.locator(`[id='connect-${item}']`).click();
        await (await rowsWith(page, name)).first().click();
      };
    await page.click("#example");
    await placed(page);
    // An output of an outpost, which is connected already.
    const outpost = card("Steel Works").locator(".name");
    await outpost.click({ button: "right" });
    const [first] = await from("Desc_SteelPipe");
    await choose("Desc_SteelPipe", /^Dimensional Depot/);
    const two = await from("Desc_SteelPipe");
    check("more: an outpost connects its output to another one", two.length === 2 && two[1].from === first.from && two[1].to !== first.to);
    // The same from inside, and what the details list.
    await outpost.click({ button: "right" });
    const listed = await page.locator("#rates-out").innerText();
    check("more: the details list both, each with its rate", /Stator Assembler x2[^]*\d\/min[^]*Dimensional Depot[^]*\d\/min[^]*Connect another/.test(listed));
    await page.locator("#chosen button", { hasText: "Open" }).click();
    await page.click("#way [aria-current]");
    await choose("Desc_SteelPipe", /^Storage Container/);
    check("more: an open outpost connects to what is outside", (await from("Desc_SteelPipe")).length === 3 && !(await saved()).places.at(-1).in);
    await outpost.click({ button: "right" });
    await page.locator("#rates-out").getByRole("button", { name: "Disconnect Dimensional Depot" }).click();
    check("more: × takes only one away", (await from("Desc_SteelPipe")).length === 2);
    // A blueprint.
    await card("Rotor Assembler").first().locator(".name").click({ button: "right" });
    await choose("Desc_Rotor", /^Storage Container/);
    check("more: a blueprint connects its output to another one", (await from("Desc_Rotor")).length === 2);
    // The graph.
    await page.keyboard.press("Escape");
    await card("Rotor Assembler").first().locator(".end.out .dot").click();
    await (await rowsWith(page, /^Dimensional Depot/)).first().click();
    check("more: so does its card", (await from("Desc_Rotor")).length === 3);
    // The 3D view.
    await clear();
    await add("Rotor Assembler");
    await shut();
    await card("Rotor Assembler").first().locator(".end.out .dot").click();
    await (await rowsWith(page, /^Storage Container/)).first().click();
    await shut();
    // What is chosen has an orange box in 3D, as orange as the ball.
    await page.keyboard.press("Escape");
    await page.click("#views [value=model]");
    await placed(page);
    await drawn(page, 400);
    const ball = await ballOf(page, ORANGE),
      view = await page.locator("#view").boundingBox();
    await pull({ boundingBox: async () => ({ ...ball, width: 0, height: 0 }) }, view.x + 200, view.y + 200);
    await (await rowsWith(page, /^Dimensional Depot/)).first().click();
    check("more: so does its ball in the 3D view", (await from("Desc_Rotor")).length === 2);
  }),
  visit("mixed", "", { width: 1600, height: 900 }, async (page) => {
    const { saved } = toolsOf(page),
      place = (id, source, x, z) => ({ id, source, at: [x, 0, z], turns: 0 }),
      link = (id, to, item) => ({ id, from: "box", fromPort: "", to, toPort: "", item }),
      places = [place("box", "storage", 0, 16), place("a", "depot", 40, 0), place("b", "depot", 40, 32)],
      plan = { composer: 1, manual: true, places, links: [link("1", "a", "Desc_IronIngot"), link("2", "b", "Desc_CopperIngot")] };
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles({ name: "mixed.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(plan)) });
    await page.locator(".card").nth(2).waitFor({ state: "attached" });
    await page.click("#views [value=model]");
    await placed(page);
    await drawn(page, 400);
    // The only output is where the shared belt starts. Its ball is on the belt, and a right click there means the belt.
    const at = await ballOf(page, ORANGE),
      text = () => page.locator("#chosen").innerText();
    await page.mouse.click(at.x, at.y, { button: "right" });
    check("mixed: a belt chooses all that it carries", (await page.locator("#carries li").count()) === 2 && /^2 items/.test(await text()));
    check("mixed: its details say how to sort", /Smart Splitter\s+Dimensional Depot\s+Iron Ingot\s+Dimensional Depot\s+Copper Ingot/i.test(await text()));
    await page.locator("#carries button").first().click();
    check("mixed: one of them alone", !(await page.locator("#carries").count()) && /^Iron Ingot\s/.test(await text()));
    await page.mouse.click(at.x, at.y, { button: "right" });
    await page.keyboard.press("Delete");
    await drawn(page, 50);
    check("mixed: Delete takes all away", !(await saved()).links.length);
    await page.click("#undo");
    await drawn(page, 50);
    check("mixed: one step back brings all", (await saved()).links.length === 2);
    // A step can take one end of the chosen belt away, before the new belts are there.
    await page.click("#views [value=graph]");
    await page.locator(".card", { hasText: "Dimensional Depot" }).last().locator(".name").click();
    await page.keyboard.press("Delete");
    await page.click("#undo");
    await placed(page);
    await page.click("#views [value=model]");
    await drawn(page, 400);
    const now = await ballOf(page, ORANGE);
    await page.mouse.click(now.x, now.y, { button: "right" });
    const both = await page.locator("#carries li").count();
    await page.click("#redo");
    await placed(page);
    check("mixed: a chosen belt loses one of its ends", both === 2 && /^Iron Ingot\s/.test(await text()) && (await saved()).places.length === 2);
  }),
  // Two mines without a count, and a Foundry of at least one before a sink. It grows until the mines work in full.
  visit("use up", "", { width: 1600, height: 900 }, async (page) => {
    const { card } = toolsOf(page),
      place = (id, source, x, z, more) => ({ id, source, at: [x, 0, z], turns: 0, ...more }),
      link = (from, to, item) => ({ id: from + to, from, fromPort: "", to, toPort: "", item: `Desc_${item}` }),
      places = [
        place("coal", "mine:Desc_Coal normal MinerMk2", 0, 0),
        place("ore", "mine:Desc_OreIron normal MinerMk2", 0, 60),
        place("steel", "machine:Recipe_IngotSteel", 40, 0),
        place("sink", "sink", 120, 0),
      ],
      links = [link("coal", "steel", "Coal"), link("ore", "steel", "OreIron"), link("steel", "sink", "SteelIngot")],
      foot = async (name) => (await card(name).locator(".foot").innerText()).replace(/\s+/g, " ").trim(),
      all = async () => (await Promise.all(["Coal Mine", "Iron Ore Mine", "Foundry"].map(foot))).join(", ");
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles({ name: "steel.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ composer: 1, manual: true, places, links })) });
    await page.locator(".card").nth(3).waitFor({ state: "attached" });
    check("use up: without a number, it is one copy", (await all()) === "1 × at 37.5%, 1 × at 37.5%, 1 × at 100%");
    await card("Foundry").locator(".name").click({ button: "right" });
    await page.fill("#limit", "1");
    await page.press("#limit", ">");
    await page.press("#limit", "Tab");
    await drawn(page, 50);
    const now = await all();
    check(`use up: at least one takes all that the mines bring: ${now}`, now === "1 × at 100%, 1 × at 100%, 3 × of ≥ 1 at 88.9%");
    check("use up: nothing is wrong", !(await page.locator("#chosen .warn").count()));
  }),
  // A mine at its full clock speed brings too little for a machine and a container. Both get the same, and the page names the mine.
  visit("even parts", "", { width: 1600, height: 900 }, async (page) => {
    const { saved, card } = toolsOf(page),
      place = (id, source, x, z, more) => ({ id, source, at: [x, 0, z], turns: 0, ...more }),
      link = (from, to, item) => ({ id: from + to, from, fromPort: "", to, toPort: "", item: `Desc_${item}` }),
      places = [
        place("stone", "mine:Desc_Stone normal MinerMk2", 0, 0, { limit: 1, clock: 1 }),
        place("steel", "machine:Recipe_IngotSteel", 0, 60, { output: { item: "Desc_SteelIngot", rate: 400 } }),
        place("pipes", "machine:Recipe_SteelBeam", 40, 60),
        place("concrete", "machine:Recipe_Concrete", 40, 0),
        place("beams", "machine:Recipe_EncasedIndustrialBeam", 80, 0, { output: { item: "Desc_SteelPlateReinforced", rate: 6 } }),
        place("box", "storage", 80, 40),
      ],
      links = [
        link("stone", "concrete", "Stone"),
        link("steel", "pipes", "SteelIngot"),
        link("pipes", "beams", "SteelPlate"),
        link("concrete", "beams", "Cement"),
        link("concrete", "box", "Cement"),
      ];
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles({ name: "even.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ composer: 1, manual: true, places, links })) });
    await page.locator(".card").nth(5).waitFor({ state: "attached" });
    const box = card("Storage Container");
    // 120/min of Limestone is 40/min of Concrete.
    check("even parts: the container gets as much as the machine", /20\/min/.test(await box.innerText()));
    await card("Encased Industrial Beam").locator(".name").click({ button: "right" });
    const why = await page.locator("#chosen").innerText();
    check("even parts: the details name what holds it back", /Limestone Mine is limited to/.test(why) && !/Iron Ore Mine/.test(why));
    await card("Concrete").first().locator(".name").click({ button: "right" });
    const warning = page.locator("#chosen .warn", { hasText: "Storage Container takes too much" });
    check("even parts: the page says what takes too much", (await warning.count()) === 1);
    await warning.locator("button").click();
    await drawn(page, 50);
    const splitter = (await saved()).places.filter((p) => p.source === "smart splitter");
    check("even parts: one press gives the container only the overflow", splitter.length === 1 && /4\/min/.test(await box.innerText()));
    const columns = Object.fromEntries((await saved()).places.map((p) => [p.id, p.node[0]]));
    check(
      "even parts: the splitter is between the others in the graph",
      columns.concrete < columns[splitter[0].id] && columns[splitter[0].id] < columns.box && columns.box === columns.beams,
    );
    await page.click("#undo");
    await drawn(page, 50);
    check("even parts: one step back", (await saved()).places.length === 6 && /20\/min/.test(await box.innerText()));
  }),
  // A container takes in what its belt carries. What the screws then don't take goes to the other container.
  visit("full belt", "", { width: 1600, height: 900 }, async (page) => {
    const { card } = toolsOf(page),
      place = (id, source, x, z, more) => ({ id, source, at: [x, 0, z], turns: 0, ...more }),
      link = (from, to, item) => ({ id: from + to, from, fromPort: "", to, toPort: "", item: `Desc_${item}` }),
      places = [
        place("mine", "mine:Desc_OreIron normal MinerMk1", 0, 0, { limit: 3 }),
        place("ingots", "machine:Recipe_IngotIron", 40, 0),
        place("plates", "machine:Recipe_IronPlate", 80, 0),
        place("rods", "machine:Recipe_IronRod", 80, 80),
        place("screws", "machine:Recipe_Screw", 120, 120),
        place("box1", "storage", 160, 0),
        place("box2", "storage", 160, 60),
        place("box3", "storage", 160, 120),
      ],
      links = [
        link("mine", "ingots", "OreIron"),
        link("ingots", "plates", "IronIngot"),
        link("ingots", "rods", "IronIngot"),
        link("rods", "screws", "IronRod"),
        link("plates", "box1", "IronPlate"),
        link("rods", "box2", "IronRod"),
        link("screws", "box3", "IronScrew"),
      ];
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles({ name: "belt.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ composer: 1, belt: 2, places, links })) });
    await page.locator(".card").nth(7).waitFor({ state: "attached" });
    await drawn(page, 50);
    const boxes = card("Storage Container"),
      rates = async () => (await boxes.allInnerTexts()).map((t) => t.trim().split("\n").at(-1)).sort().join(); // prettier-ignore
    check("full belt: each container gets what its belt carries", (await rates()) === "120/min,60/min,60/min");
    check("full belt: nothing is wrong", !(await page.locator(".card .wrong, .card .alert").count()));
    await card("Constructor: Screw").locator(".name").click({ button: "right" });
    await page.locator("#clock").fill("110");
    await page.locator("#clock").press("Enter");
    await page.locator("#unused").waitFor();
    const why = await page.locator("#unused").innerText();
    check(`full belt: the machines before it say why they make less: ${why}`, /because the belt into the Storage Container is full/.test(why));
    await page.click("#undo");
    await boxes.filter({ hasText: "Screw" }).locator(".name").click({ button: "right" });
    const note = page.locator("#full-belt");
    check("full belt: the details say so", /The belt is full\. Mk\.2 carries only 120\/min\./.test(await note.innerText()));
  }),
  visit("full storage", "", { width: 1600, height: 900 }, async (page) => {
    const { saved, card } = toolsOf(page),
      place = (id, source, x, z, more) => ({ id, source, at: [x, 0, z], turns: 0, ...more }),
      link = (id, from, to, item) => ({ id, from, fromPort: "", to, toPort: "", item }),
      [iron, bauxite] = ["Desc_IronIngot", "Desc_OreBauxite"],
      places = [
        place("m", "machine:Recipe_IngotIron", 0, 0),
        place("n", "mine:Desc_OreBauxite normal MinerMk2", 0, 40),
        place("box", "storage", 40, 16, { fills: { [iron]: 10, [bauxite]: 10 }, asks: { [bauxite]: 15 }, signs: { [`fills ${iron}`]: ">", [`fills ${bauxite}`]: ">" } }),
        place("a", "machine:Recipe_IronPlate", 80, 0),
        place("b", "machine:Recipe_AluminaSolution", 80, 48),
      ],
      links = [link("1", "m", "box", iron), link("2", "n", "box", bauxite), link("3", "box", "a", iron), link("4", "box", "b", bauxite)];
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles({ name: "full.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ composer: 1, manual: true, places, links })) });
    await page.locator(".card").nth(4).waitFor({ state: "attached" });
    await card("Storage Container").locator(".name").click({ button: "right" });
    const warning = page.locator("#chosen .warn");
    check("full storage: the container says what stops its belt", /full of Iron Ingot and Bauxite, that stops the other items/.test(await warning.innerText()));
    await warning.locator("button").click();
    await drawn(page, 50);
    const boxes = (await saved()).places.filter((p) => p.source === "storage"),
      texts = await card("Storage Container").allInnerTexts();
    check(
      "full storage: each item gets a container of its own, which fills as before",
      boxes.length === 2 && boxes.every((p) => Object.values(p.fills).join() === "10") && texts.every((t) => /10\/min fill/.test(t)),
    );
    check("full storage: then nothing is wrong", !(await page.locator("#chosen .warn").count()) && !(await page.locator(".card .wrong, .card .alert").count()));
    check("full storage: they do not cover each other", boxes[0].node[0] === boxes[1].node[0] && Math.abs(boxes[0].node[1] - boxes[1].node[1]) > 100);
    await page.click("#undo");
    await drawn(page, 50);
    check("full storage: one step back", (await saved()).places.length === 5);
  }),
  visit("points", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card } = toolsOf(page),
      sink = card("AWESOME Sink"),
      set = async (id, v) => {
        await page.fill(id, v);
        await page.press(id, "Tab");
        await drawn(page, 50);
      };
    await add("Iron Plate Constructor x4");
    await card("Iron Plate Constructor x4").locator(".end.out .dot").click();
    await (await rowsWith(page, /^AWESOME Sink/)).click();
    await set("#points", "300");
    check("points: the factory makes what the points need", /Iron Plate\s+50\/min[^]*300 points\/min/.test(await sink.innerText()));
    await page.locator("#points").waitFor();
    check(
      "points: the plan keeps them",
      (await saved()).places.some((p) => p.points === 300),
    );
    // One section has the rates and where the items come from, and all headings look the same.
    const inputs = await page.locator("#asks").innerText();
    check(
      "points: Inputs has the rates and the connections",
      /Iron Plate[^]*←/.test(inputs) &&
        !(await page.locator("#chosen h3", { hasText: "Rates" }).count()) &&
        (await page.locator("#chosen h3", { hasText: "Inputs" }).count()) === 1,
    );
    check(
      "points: each heading has its line",
      await page.evaluate(() => [...document.querySelectorAll("#chosen h3")].every((h) => getComputedStyle(h).borderBottomWidth === "1px")),
    );
    await set("#ask-Desc_IronPlate", "20");
    check(
      "points: a rate of the only item comes first",
      /The rates that are set give 120 points\/min/.test(await page.locator("#chosen").innerText()) && /120 points\/min/.test(await sink.innerText()),
    );
    await set("#points", "");
    check(
      "points: a rate alone",
      !(await saved()).places.some((p) => p.points) &&
        /Iron Plate\s+20\/min/.test(await sink.innerText()) &&
        !/The rates that are set/.test(await page.locator("#chosen").innerText()),
    );
    // A copy without its connection keeps what the person set, also after a reload.
    await set("#points", "300");
    await page.keyboard.press("Escape");
    await sink.locator(".name").click();
    await copyHere(page);
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
    await placed(page);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
    const sinks = (await saved()).places.filter((p) => p.source === "sink");
    check(`points: a copy keeps the points and the rates: ${JSON.stringify(sinks)}`, sinks.length === 2 && sinks.every((p) => p.points === 300 && p.asks?.Desc_IronPlate === 20));
    check("points: a copy shows them", /0 of 20\/min/.test(await sink.last().innerText()));
  }),
  visit("constraints of a sink", "", { width: 1600, height: 900 }, async (page) => {
    const { saved } = toolsOf(page),
      rows = () => page.locator("#constraints li > *").evaluateAll((l) => l.map((e) => [...e.children].map((c) => c.textContent).join(" "))),
      looks = () => page.locator("#constraints .rate > :last-child").evaluateAll((l) => l.map((e) => e.className)),
      piece = (key) => ({ source: machineKey(usualMachine(Item.of(key))) }),
      items = ["Desc_IronIngot", "Desc_Wire", "Desc_CopperIngot"],
      load = async (asks, more = {}) => {
        const plan = {
          composer: 1,
          places: [...items.map((item, n) => ({ id: item, ...piece(item), at: [0, 0, n * 40], turns: 0 })), { id: "sink", source: "sink", at: [60, 0, 0], turns: 0, ...asks }],
          links: items.map((item) => ({ id: `to ${item}`, from: item, to: "sink", item })),
          ...more,
        };
        // The page must not save the plan before over this one.
        await placed(page);
        await page.evaluate((p) => (localStorage["satisfactory-composer"] = JSON.stringify(p)), plan);
        await page.reload();
        await placed(page);
        await page.click("#way [aria-current]");
      };
    await load({ asks: { Desc_IronIngot: 20, Desc_CopperIngot: 25 } });
    const all = await rows();
    check(`constraints: a sink has the rates that are set, with their items: ${all}`, all.length === 3 && all[1] === "Iron Ingot = 20/min" && all[2] === "Copper Ingot = 25/min");
    check(`constraints: they are green: ${await looks()}`, (await looks()).join() === "set,set");
    const total = await page.locator("#total").innerText();
    check("constraints: the plan lists all that goes to sinks", /To AWESOME Sinks[^]*Iron Ingot\s+20\/min[^]*Wire\s[^]*Copper Ingot\s+25\/min/.test(total));
    await page.getByLabel("Clear AWESOME Sink").click();
    check("constraints: clears the rates of a sink", !(await saved()).places.some((p) => Object.keys(p.asks ?? {}).length) && !(await page.locator("#constraints").count()));
    await load({ points: 300 });
    check(`constraints: points alone have no rates: ${await rows()}`, (await rows()).length === 1);
    // In an outpost, with a rate for what comes in.
    const chosen = page.locator("#chosen");
    await load({ in: "o1" }, { outposts: [{ id: "o1", name: "Sinks", rates: { in: { Desc_IronIngot: 15, Desc_Wire: 20 } } }] });
    const gates = await rows();
    check(`constraints: the rates of an outpost have their items: ${gates}`, gates.length === 4 && gates[1] === "Iron Ingot = 15/min" && gates[3] === "Wire = 20/min");
    const inSinks = /To AWESOME Sinks[^]*Iron Ingot\s+15\/min[^]*Wire\s+20\/min[^]*Copper Ingot\s+30\/min/;
    await page.locator(".card.outpost .name").click({ button: "right" });
    check("constraints: an outpost lists what its sinks take", inSinks.test(await chosen.innerText()));
    await page
      .locator(".card", { hasText: "Constructor: Wire" })
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    check("constraints: so do several that are chosen", /^2 chosen/.test(await chosen.innerText()) && inSinks.test(await chosen.innerText()));
    // Points and a rate at the same time.
    await load({ points: 300, asks: { Desc_IronIngot: 20 } });
    await page.locator(".card", { hasText: "Smelter: Iron Ingot" }).locator(".name").click({ button: "right" });
    await page.fill("#clock", "200");
    await page.press("#clock", "Tab");
    await page.locator("#unused").waitFor();
    const why = await page.innerText("#unused");
    check(`constraints: a note has all that a sink asks for: ${why}`, /because AWESOME Sink asks for 300 points\/min and 20\/min of Iron Ingot\.$/.test(why));
  }),
  visit("any item", "", { width: 1600, height: 900 }, async (page) => {
    const { add, saved, card, clear, shut } = toolsOf(page),
      any = card("Dimensional Depot").locator(".end", { hasText: "Any item" }).locator(".dot"),
      titles = () => allRows(page, "button b"),
      pull = async (from, [x, y]) => {
        const a = await from.boundingBox();
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
        await page.mouse.down();
        await page.mouse.move(x, y, { steps: 6 });
        await page.mouse.up();
      };
    await add("Dimensional Depot");
    await page.keyboard.press("Escape");
    const at = await any.boundingBox();
    await pull(any, [at.x - 120, at.y + 60]);
    check("any item: a drag from an empty depot opens the list", /Iron Ore.*Storage Container/.test((await titles()).join()) && !/AWESOME Sink/.test((await titles()).join()));
    await page.keyboard.type("Iron Plate");
    await (await rowsWith(page, /^Iron Plate/)).first().click();
    let plan = await saved();
    check(
      "any item: what the person chooses feeds it",
      plan.places.length === 2 && plan.links.length === 1 && plan.links[0].item === "Desc_IronPlate" && plan.links[0].to === plan.places[0].id,
    );
    // A card that is there already.
    await page.keyboard.press("Escape");
    await add("Iron Ingot Smelter");
    await page.keyboard.press("Escape");
    const smelter = await card("Iron Ingot Smelter").boundingBox();
    await pull(any, [smelter.x + smelter.width / 2, smelter.y + 10]);
    plan = await saved();
    check("any item: it joins the card where the person lets go", plan.links.length === 2 && plan.links[1].item === "Desc_IronIngot");
    await any.click();
    check("any item: a press opens the list too", (await titles()).length > 10);
    await page.keyboard.press("Escape");
    // An outpost with two outputs: only a drop beside both asks which one.
    await clear();
    for (const name of ["Iron Ingot Smelter", "Copper Ingot Smelter"]) {
      await add(name);
      await shut();
    }
    await card("Iron Ingot Smelter").locator(".name").click();
    await card("Copper Ingot Smelter")
      .locator(".name")
      .click({ modifiers: ["Shift"] });
    await page.keyboard.press("g");
    await page.keyboard.press("Enter");
    await shut();
    await add("Dimensional Depot");
    await shut();
    const outpost = page.locator(".card.outpost"),
      copper = outpost.locator(".end.out", { hasText: "Copper Ingot" }).locator(".dot"),
      middle = async (o) => {
        const q = await o.boundingBox();
        return [q.x + q.width / 2, q.y + q.height / 2];
      },
      links = async () => (await saved()).links.map((l) => l.item).join();
    // What has the outline while the person drags to a place, and then lets go there. Only what the connection goes to has it, with its card.
    let white;
    const over = async (o) => {
      const [from, to] = [await middle(any), await middle(o)];
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(...to, { steps: 6 });
      // The squares that are white: only the one that the connection goes to.
      white = await page.locator("#graph .end i").evaluateAll((l) =>
        l
          .filter((e) => getComputedStyle(e).borderTopColor === "rgb(255, 255, 255)")
          .map((e) => e.closest(".end").dataset.item)
          .join(),
      );
      const found = await page.locator("#graph .over").evaluateAll((l) => l.map((e) => (e.matches(".end") ? e.dataset.item : "card")).join());
      await page.mouse.up();
      return found;
    };
    check("any item: on the name of a card, the card has the outline", (await over(outpost.locator(".name"))) === "card" && white === "");
    check("any item: a drop on the name of a card with two outputs asks", (await titles()).length === 2 && (await links()) === "");
    await page.keyboard.press("Escape");
    check("any item: on an output, its card has the outline too, and only its square is white", (await over(copper)) === "card,Desc_CopperIngot" && white === "Desc_CopperIngot");
    check("any item: a drop on an output connects it, and asks nothing", (await links()) === "Desc_CopperIngot" && !(await titles()).length);
    check("any item: an output that goes there already is not white", (await over(copper)) === "" && white === "");
    check("any item: a second drop there changes nothing", (await links()) === "Desc_CopperIngot" && !(await titles()).length);
    check("any item: no outline stays", !(await page.locator("#graph .over").count()));
    // The pointer on the connection that is there: it is white, but not while the person drags another one.
    const spot = await page.evaluate(() => {
        const hit = document.querySelector("#graph .hit"),
          m = hit.getScreenCTM(),
          long = hit.getTotalLength();
        for (let i = 1; i < 40; i++) {
          const { x, y } = hit.getPointAtLength((long * i) / 40).matrixTransform(m);
          if (document.elementFromPoint(x, y) === hit) return [x, y];
        }
      }),
      stroke = () => page.locator("#graph .wire").evaluate((w) => getComputedStyle(w).stroke);
    await page.mouse.move(...spot);
    const free = await stroke();
    await page.mouse.move(...(await middle(any)));
    await page.mouse.down();
    await page.mouse.move(...spot, { steps: 6 });
    const during = await stroke();
    await page.mouse.move(...(await middle(copper)), { steps: 6 });
    await page.mouse.up();
    check(`any item: a drag past a connection does not mark it: ${free}, ${during}`, free === "rgb(255, 255, 255)" && during !== free);
    // The same in 3D.
    await page.click("#new-plan");
    await add("Storage Container");
    await page.click("#views [value=model]");
    await placed(page);
    await page.waitForTimeout(400);
    const ball = await ballOf(page, BLUE),
      view = await page.locator("#view").boundingBox();
    await pull({ boundingBox: async () => ({ ...ball, width: 0, height: 0 }) }, [view.x + 60, view.y + 300]);
    await (await rowsWith(page, /^Iron Ingot/)).first().click();
    plan = await page.evaluate(
      () =>
        Object.keys(localStorage)
          .filter((k) => /composer/.test(k))
          .map((k) => localStorage[k])
          .filter((v) => /"storage"/.test(v))
          .map((v) => JSON.parse(v))[0],
    );
    check("any item: a pull in the 3D view opens the list too", plan.places.length === 2 && plan.links.length === 1 && plan.links[0].to === plan.places[0].id);
  }),
  visit("sinks", "", { width: 1600, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      card = (name) => page.locator(".card", { hasText: name }),
      add = async (name) => {
        await page.click("#add");
        await page.keyboard.type(name);
        await (await rowsWith(page, new RegExp(`^${name}`))).first().click();
        await openDetails(page);
      },
      offers = async (name, item) => {
        await card(name).locator(".end.out", { hasText: item }).locator(".dot").click();
        const all = await page.locator(".choices button").allInnerTexts();
        await page.keyboard.press("Escape");
        return all.some((t) => t.startsWith("AWESOME Sink"));
      };
    await add("Iron Ingot Smelter");
    await page.fill("#goal", "180");
    await page.press("#goal", "Tab");
    await placed(page);
    await page.locator("[id='connect-Desc_IronIngot']").click();
    await page.keyboard.type("iron plate constructor x4");
    await page.keyboard.press("Enter");
    await page.fill("#limit", "1");
    await page.press("#limit", "Tab");
    await placed(page);
    await card("Iron Ingot Smelter").locator(".name").click({ button: "right" });
    await page.locator("#chosen button", { hasText: "Sink the other 60/min" }).click();
    const sink = page.locator(".card.sink", { hasText: "AWESOME Sink" });
    check("sinks: a button sinks what is left over", /Iron Ingot\s+60\/min\s+Any item\s+120 points\/min/.test(await sink.innerText()));
    const overflow = (await saved()).places.filter((p) => p.source === "smart splitter").map((p) => Object.values(p.rules).filter((rule) => rule === "overflow").length);
    check("sinks: a Smart Splitter sends it the overflow", overflow.join() === "1");
    // The same sink takes more, with a pull to its card.
    const plates = await card("Iron Plate Constructor x4").locator(".end.out i").boundingBox(),
      to = await sink.locator(".name").boundingBox();
    await page.mouse.move(plates.x + plates.width / 2, plates.y + plates.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, to.y + 10, { steps: 5 });
    await page.mouse.up();
    check("sinks: a pull to the card adds an item", (await saved()).links.length === 4 && /600 points\/min/.test(await sink.innerText()));
    await sink.locator(".name").click({ button: "right" });
    check("sinks: tell their power and their points", /140\/min, -30 MW[^]*Iron Plate\s[^/]*\/min[^/]*480 points/.test(await page.locator("#chosen").innerText()));
    await page.keyboard.press("Delete");
    check("sinks: the Delete key removes one", (await saved()).places.length === 3 && (await saved()).links.length === 2);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
    await add("AWESOME Sink");
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 4);
    check("sinks: an empty one stays in the plan", /Nothing to sink/.test(await sink.innerText()));
    await add("Alumina Solution");
    check("sinks: take no fluids", (await offers("Alumina Solution", "Silica")) && !(await offers("Alumina Solution", "Alumina Solution")));
  }),
  // A blueprint opens like an outpost. It shows its machines, and nobody can change them there.
  visit("inside", "", { width: 1400, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      picture = () => page.evaluate(() => document.querySelector("#view canvas").toDataURL()),
      card = (name) => page.locator(".card", { hasText: name });
    await page.click("#example");
    await placed(page);
    check("inside: only blueprints and outposts open", (await page.locator(".card .open").count()) === 7);
    const plan = JSON.stringify(await saved()),
      factory = await picture();
    await card("Motor Assembler").getByRole("button", { name: "Open" }).click();
    await drawn(page, 500);
    const texts = await page.locator(".card.part").allInnerTexts();
    check(`inside: shows both machines: ${texts}`, texts.length === 2 && texts.every((t) => /Assembler: Motor/.test(t) && /Rotor\s+10\/min/.test(t) && /100%, 15 MW/.test(t)));
    const gates = page.locator(".card.gate"),
      names = await gates.locator(".name").allInnerTexts(),
      wide = async (l) => (await l.boundingBox()).width;
    check(
      `inside: Input and Output are smaller than the machines: ${names}`,
      names.join() === "Input,Output" && (await wide(gates.first())) < 0.75 * (await wide(page.locator(".card.part").first())),
    );
    // Between two pixels of the screen, a side of a thin line is blurred or goes away.
    const box = await page.locator("#graph").boundingBox();
    let between = 0;
    for (let i = 0; i < 8; i++) {
      await page.mouse.move(box.x + 200 + 13 * i, box.y + 200 + 7 * i);
      await page.mouse.wheel(0, i < 5 ? 70 : -110);
      await page.waitForTimeout(50);
      between += await page.locator(".card").evaluateAll((l) => {
        const off = (v) => Math.abs(v * devicePixelRatio - Math.round(v * devicePixelRatio)) > 0.02;
        return l.filter((c) => {
          const { left, top } = c.getBoundingClientRect(),
            rect = c.querySelector(".edge rect"),
            size = getComputedStyle(rect),
            zoom = new DOMMatrix(getComputedStyle(c.parentElement).transform).a;
          return [left, top, parseFloat(size.strokeWidth) * zoom, parseFloat(size.width) * zoom, parseFloat(size.height) * zoom].some(off);
        }).length;
      });
    }
    check(`inside: the edges of the cards are on full pixels at each zoom: ${between}`, between === 0);
    check("inside: joins them to what comes in and goes out", (await gates.count()) === 2 && (await page.locator(".wires .hit").count()) === 6);
    check("inside: the way back has its name", (await page.locator("#way b").allInnerTexts()).join(" ") === "Plan 1 Motor Assembler x2");
    const model = await picture();
    check("inside: the 3D view shows only this blueprint", model !== factory);
    await page.locator(".card.part .name").first().click();
    await drawn(page, 300);
    check("inside: a machine is chosen in both views", (await page.locator(".card.part.on").count()) === 1 && (await picture()) !== model);
    // Nothing of the plan changes here.
    await page.keyboard.press("Delete");
    await page.locator(".wires .hit").first().dispatchEvent("contextmenu");
    check("inside: nobody can add or remove something", (await page.locator("#add").isDisabled()) && JSON.stringify(await saved()) === plan);
    await page.locator("#way button", { hasText: "Plan 1" }).click();
    check("inside: goes back to the factory", (await page.locator(".card").count()) === 9 && (await page.locator("#way button").count()) === 1);
    const { x, y } = await card("Rotor Assembler").locator(".name").boundingBox();
    await page.mouse.dblclick(x + 30, y + 10);
    check("inside: a double-click opens it too", /Rotor Assembler/.test(await page.locator("#way").innerText()));
    // Esc takes one step back: what is chosen, then the blueprint, then each outpost.
    const esc = () => page.keyboard.press("Escape"),
      where = async () => (await page.locator("#way b").allInnerTexts()).join(" ");
    await page.locator(".card.part .name").first().click();
    await esc();
    check("inside: Esc first lets go of the machine", !(await page.locator(".card.part.on").count()) && /Rotor Assembler/.test(await where()));
    await esc();
    check(`inside: Esc goes back to the factory: ${await where()}`, (await where()) === "Plan 1" && (await page.locator(".card").count()) === 9);
    for (const name of ["Outer", "Inner"]) {
      await card("Motor Assembler").locator(".name").click({ button: "right" });
      await card("Rotor Assembler")
        .locator(".name")
        .click({ modifiers: ["Shift"] });
      await page.keyboard.press("g");
      await rename(page, name);
      await card(name).locator(".name").dblclick();
    }
    await card("Motor Assembler").getByRole("button", { name: "Open" }).click();
    const steps = [await where()];
    for (let i = 0; i < 3; i++) steps.push((await esc(), await where()));
    check(`inside: Esc goes up one level at a time: ${steps}`, steps.join() === "Plan 1 Outer Inner Motor Assembler x2,Plan 1 Outer Inner,Plan 1 Outer,Plan 1");
    await card("Outer").getByRole("button", { name: "Open" }).click();
    await card("Inner").locator(".name").click({ button: "right" });
    const details = await page.locator("#details").isVisible();
    await esc();
    check("inside: Esc closes the details before the outpost", details && !(await page.locator("#details").isVisible()) && (await where()) === "Plan 1 Outer");
    // The last step opens the details of what is open, also in a blueprint.
    const here = async () => (await page.locator("#way [aria-current]").click(), await titleOf(page));
    await card("Inner").getByRole("button", { name: "Open" }).click();
    await card("Motor Assembler").getByRole("button", { name: "Open" }).click();
    check("inside: the last step opens the details of the blueprint", (await here()) === "Motor Assembler x2");
    await esc();
    await esc();
    check("inside: and of an outpost", (await here()) === "Inner");
    await page.getByRole("button", { name: "Take apart" }).click();
    check(`inside: without the open outpost, the one around it shows: ${await where()}`, (await where()) === "Plan 1 Outer" && (await card("Motor Assembler").count()) === 1);
  }),
  visit("sections", "", { width: 1600, height: 1000 }, async (page) => {
    const chosen = page.locator("#chosen"),
      choice = (name) => page.locator(".choices button:visible", { hasText: name }).first(),
      add = async (search, name) => {
        await page.click("#add");
        await page.fill(".chooser [type=search]", search);
        await choice(name).click();
        await placed(page);
      },
      // All kinds of details have their sections in this order. Those of the tab Build are not visible.
      ORDER = ["Inputs", "Storage", "Outputs", "Constraints", "To AWESOME Sinks", "Resources", "Layout"],
      look = async (what, want, where = chosen) => {
        const all = (await where.locator("h3").allInnerTexts()).filter((t) => t && ORDER.includes(t));
        check(`sections: ${what}: ${all}`, all.join() === want.join() && want.join() === ORDER.filter((t) => want.includes(t)).join());
        const labels = (await where.locator("label > span:first-child").allInnerTexts()).filter(Boolean);
        check(`sections: ${what}: no field is there twice: ${labels}`, new Set(labels).size === labels.length && !labels.includes("Output"));
      };
    await add("smelter", /^Iron Ingot/);
    await openDetails(page);
    await look("a machine", ["Inputs", "Outputs", "Layout"]);
    check(
      "sections: the output has one rate",
      (await page.locator("#makes").innerText()).match(/Iron Ingot/g).length === 1 && !/\d/.test(await page.locator("#makes .items").innerText()),
    );
    await page.locator("[id='connect-Desc_IronIngot']").click();
    await (await rowsWith(page, /^Storage Container/)).first().click();
    await placed(page);
    await look("a container", ["Inputs", "Outputs", "Layout"]);
    await page.selectOption("#where", "new");
    await placed(page);
    await page.locator(".card.outpost .name").click({ button: "right" });
    await look("an outpost", ["Inputs", "Storage", "Layout"]);
    await page.click("#way [aria-current]");
    await look("the plan", ["Inputs", "Storage", "Layout"], page.locator("#total"));
    // Each of two outputs has its field, and one number sets both.
    await page.click("#new-plan");
    await add("alumina solution", /^Alumina Solution/);
    await openDetails(page);
    await look("two outputs", ["Inputs", "Outputs", "Layout"]);
    const fields = page.locator("#makes input");
    check("sections: a field for each output", (await fields.count()) === 2);
    const was = await fields.nth(0).getAttribute("placeholder");
    await fields.nth(1).fill("100");
    await fields.nth(1).press("Tab");
    await page.waitForFunction((was) => document.querySelector("#goal").placeholder !== was, was);
    check("sections: the other output follows", (await fields.nth(0).inputValue()) === "" && (await fields.nth(1).inputValue()) === "100");
    await fields.nth(0).fill("480");
    await fields.nth(0).press("Tab");
    await page.waitForFunction(() => document.querySelectorAll("#makes input")[1].value === "");
    check("sections: the last number counts", (await fields.nth(0).inputValue()) === "480" && (await fields.nth(1).getAttribute("placeholder")) !== "100");
  }),
  visit("machine inputs", "", { width: 1600, height: 1000 }, async (page) => {
    const INGOT = "#need-Desc_IronIngot",
      output = async () => (await page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"]))).places[0].output,
      shown = (q) => page.getAttribute(q, "placeholder"),
      value = (q) => page.inputValue(q),
      card = async () => (await page.locator(".card").first().innerText()).replace(/\s+/g, " "),
      set = async (q, v) => {
        await page.fill(q, v);
        await page.press(q, "Tab");
        await placed(page);
      };
    await page.click("#add");
    await page.fill(".chooser [type=search]", "iron plate");
    await page
      .locator(".choices button:visible", { hasText: /^Iron Plate/ })
      .first()
      .click();
    await placed(page);
    await openDetails(page);
    check("machine inputs: an empty field shows what comes in", (await value(INGOT)) === "" && (await shown(INGOT)) === "30");
    await set(INGOT, "100");
    check("machine inputs: the output follows", (await value(INGOT)) === "100" && (await value("#goal")) === "" && (await shown("#goal")) === "66.7");
    check(`machine inputs: so does the count: ${await sizeOf(page)}`, /^4 at/.test(await sizeOf(page)));
    check(
      "machine inputs: on the card, the input is the set number",
      (await page.locator(".card .end.in .set").innerText()) === "100/min" && !(await page.locator(".card .end.out .set").count()),
    );
    await page.locator("#way [aria-current]").click();
    check("machine inputs: Constraints has it with its name", /Iron Ingot\s+= 100\/min/.test(await page.locator("#constraints").innerText()));
    await page.reload();
    await placed(page);
    await page.locator(".card .name").click({ button: "right" });
    check("machine inputs: a reload keeps it", (await value(INGOT)) === "100" && (await output()).input === "Desc_IronIngot");
    await set("#limit", "2");
    check(
      "machine inputs: a count that is too low says so at the input",
      /Only 60\/min is possible/.test(await page.locator("#takes .error").innerText()) && /60 of 100\/min/.test(await card()),
    );
    await page.click("#undo");
    await placed(page);
    // Iron Rod takes the same ingots, and makes one rod of each.
    await page.selectOption("#recipe", "machine:Recipe_IronRod");
    await placed(page);
    check(`machine inputs: another recipe keeps it: ${await shown("#goal")}`, (await value(INGOT)) === "100" && (await shown("#goal")) === "100");
    await page.click("#undo");
    await placed(page);
    await set("#goal", "40");
    check("machine inputs: the last number counts", (await value(INGOT)) === "" && (await shown(INGOT)) === "60" && !(await output()).input);
    await set(INGOT, "30");
    await set(INGOT, "");
    check("machine inputs: empty again, nothing is set", (await output()).auto && (await shown("#goal")) === "20" && (await value("#goal")) === "");
  }),
  visit("power", "", { width: 1600, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      card = (name) => page.locator(".card", { hasText: name }),
      text = async (q) => (await q.innerText()).replace(/\s+/g, " "),
      chosen = () => text(page.locator("#chosen")),
      choice = (name) => page.locator(".choices button:visible", { hasText: name }).first(),
      add = async (search, name) => {
        await page.click("#add");
        await page.fill(".chooser [type=search]", search);
        const facts = await text(choice(name));
        await choice(name).click();
        return facts;
      };
    // A single generator, with all that it needs.
    const facts = await add("coal generator", /^Coal\s*15/);
    check(`power: the list says what a generator burns and makes: ${facts}`, facts === "Coal 15/min Coal + 45 m³/min Water → 75 MW");
    check(`power: the card has the power: ${await text(card("Coal Generator: Coal"))}`, /Power 75 MW/.test(await text(card("Coal Generator: Coal"))));
    check(`power: no minus if nothing needs power: ${await text(page.locator("#way"))}`, / \+75 MW$/.test(await text(page.locator("#way"))));
    check("power: nothing connects to it", (await card("Coal Generator: Coal").locator(".end.out .dot").count()) === 0);
    await openDetails(page);
    const top = async () => (await colored(page, "#chosen .power span")).join();
    check(`power: a generator has what it makes at the top, in green: ${await top()}`, (await top()) === "+75 MW green");
    await page.fill("#goal", "1500");
    await page.press("#goal", "Tab");
    // The page changes the plan a moment after the field loses the focus.
    await page.waitForFunction(() => document.getElementById("limit").placeholder !== "1");
    check(
      `power: as many as the output needs: ${await sizeOf(page)}`,
      (await sizeOf(page)) === "20 at 100%" && (await page.getAttribute("#need-Desc_Coal", "placeholder")) === "300",
    );
    check("power: the output is in MW", /MW/.test(await text(page.locator("label:has(#goal)"))));
    await page.getByRole("button", { name: "Add automatically" }).click();
    await placed(page);
    check("power: brings the coal and the water", (await saved()).places.length === 3 && (await saved()).links.length === 2);
    const [net] = await colored(page, "#way span");
    await page.click("#way [aria-current]");
    const sum = await colored(page, "#details .power span"),
      [made, needed, left] = sum.map((s) => +s.replace(/[^\d.]/g, ""));
    check(`power: the details have what is made, what is needed and the net of the button: ${sum}`, /^\+1,500 green,- [\d.]+ red,/.test(sum.join()) && sum[2] === net);
    check(`power: the net is not red above 0: ${net}`, /^\+[\d.,]+ MW$/.test(net) && Math.abs(left - (made - needed)) < 0.6);
    check("power: draws the generators", await drawsModel(page));
    // One generator is not enough for 20 miners.
    await page.click("#new-plan");
    await add("coal generator", /^Coal\s*15/);
    await add("iron ore", /^Iron Ore Mine/);
    await openDetails(page);
    await page.fill("#limit", "20");
    await page.press("#limit", "Tab");
    await page.waitForFunction(() => document.querySelector("#way .lacking"));
    check(`power: a machine has what it needs at the top, in red: ${await top()}`, (await top()) === "-100 MW red");
    await page.click("#way [aria-current]");
    const both = [await colored(page, "#way span"), await colored(page, "#details .power span")].join();
    check(`power: a net below 0 is red on the button and in the details: ${both}`, both === "-25 MW red,+75 green,- 100 red,-25 MW red");
    // The blueprints of the example. Their files do not say what they burn.
    await page.click("#new-plan");
    const own = await add("fuel generator", /^Fuel Generator/);
    check(`power: a blueprint of generators has its usual fuel: ${own}`, /20 m³\/min Fuel → 250 MW/.test(own));
    await openDetails(page);
    await page.fill("#goal", "1000");
    await page.press("#goal", "Tab");
    await page.waitForFunction(() => document.getElementById("limit").placeholder !== "1");
    await page.getByRole("button", { name: "Connect Fuel" }).click();
    await (await rowsWith(page, /^Refinery: Fuel/)).first().click();
    await card("Fuel Generator").first().locator(".name").click();
    await page.selectOption("#fuel", { label: "Turbofuel" });
    check(`power: another fuel: ${await text(card("Fuel Generator").first())}`, /Turbofuel 30 m³\/min .*Power 1,000 MW/.test(await text(card("Fuel Generator").first())));
    check("power: the connection for the old fuel goes away", !(await page.locator(".wire").count()));
    await page.reload();
    await placed(page);
    check("power: the fuel stays in the plan", /Turbofuel 30 m³/.test(await text(card("Fuel Generator").first())));
    // With a fuel that is not its usual one, it is still a blueprint of the example.
    await page.click("#new-plan");
    await add("liquid biofuel", /^Liquid Biofuel/);
    await card("Liquid Biofuel").locator(".end.out .dot").click();
    await page.locator(".chooser .halves button", { hasText: "Blueprints" }).click();
    const fueled = (await page.locator(".choices:not(.above) :is(h3, b)").allInnerTexts()).join();
    check(`power: each list has it below the same heading: ${fueled}`, fueled === "Example: the blueprint guide,Fuel Generator");
    await page.keyboard.press("Escape");
    // The same with a file of the person. The plan keeps the file, also if only the blueprint with another fuel uses it.
    await page.click("#new-plan");
    await page.setInputFiles("#file", fixture("My Plant.sbp"));
    await choice(/^My Plant/).click();
    await openDetails(page);
    await page.selectOption("#fuel", { label: "Rocket Fuel" });
    const mine = () => page.evaluate(() => Object.entries(localStorage).find(([k, v]) => k.startsWith("satisfactory-composer") && v.includes("file:My Plant"))[1]);
    check(
      "power: an own file has a choice of fuel, and the plan has the file",
      /Rocket Fuel 4.17 m³/.test(await text(card("My Plant"))) && JSON.parse(await mine()).files?.length === 1,
    );
    await page.reload();
    await placed(page);
    check("power: an own file keeps its fuel", /Rocket Fuel 4.17 m³/.test(await text(card("My Plant"))));
    // A plan with only the name of the file, and the file after that.
    const bare = Plan.read((await mine()).replaceAll("file:My Plant", "file:Other Plant"));
    bare.name = "Bare";
    await page.goto(await bare.linkTo("http://site.test/", { files: false }));
    await page.waitForSelector("text=Add 1 blueprint file");
    check("power: asks for the file by its name, without the fuel", (await page.locator("#lacking").innerText()) === "Other Plant");
    await page.setInputFiles("#file", { name: "Other Plant.sbp", mimeType: "application/octet-stream", buffer: fs.readFileSync(fixture("My Plant.sbp")) });
    await page.waitForFunction(() => /Rocket Fuel/.test(document.querySelector(".card")?.innerText) && !/Needs its file/.test(document.querySelector(".card").innerText));
    check("power: a file that comes later gets the fuel of the plan", /Power 250 MW/.test(await text(card("Other Plant"))));
  }),
  visit("machines", "", { width: 1600, height: 900 }, async (page) => {
    const saved = () => page.evaluate(() => JSON.parse(localStorage["satisfactory-composer"])),
      card = (name) => page.locator(".card", { hasText: name }),
      chosen = () => page.locator("#chosen").innerText();
    // The list has three tabs. A search looks in all, and says which results are which.
    const tab = (name) => page.locator(".halves button", { hasText: name }),
      choice = (text) => page.locator(".choices button:visible", { hasText: text }),
      parts = async () => (await page.locator(".choices .part").allInnerTexts()).map((t) => t.replace(/\s*\d+$/, "")).join();
    await page.click("#add");
    const row = async (name) => (await choice(name).first().innerText()).replace(/\s+/g, " ");
    check(`machines: a row has the rates and the power: ${await row(/^Iron Plate/)}`, (await row(/^Iron Plate/)) === "Iron Plate 4 MW 30/min Iron Ingot → 20/min Iron Plate");
    check(
      `machines: a miner says what it stands for: ${await row(/^Iron Ore Mine/)}`,
      (await row(/^Iron Ore Mine/)) === "Iron Ore Mine 5 MW Miner Mk.1, normal node → 60/min Iron Ore",
    );
    check("machines: each mine is there once", (await choice(/^Iron Ore Mine/).count()) === 1);
    check("machines: alternate recipes are not between the others", !(await choice(/Alternate|^Stitched Iron Plate/).count()));
    await tab("Alternate").click();
    check(
      `machines: they have a tab: ${await row(/Encased Industrial Pipe/)}`,
      (await row(/Encased Industrial Pipe/)) === "Encased Industrial Pipe 15 MW 24/min Steel Pipe + 20/min Concrete → 4/min Encased Industrial Beam",
    );
    check("machines: the switch is a part of the Machines tab", (await tab("Machines").getAttribute("aria-pressed")) === "true");
    await tab("Blueprints").click();
    await tab("Machines").click();
    check("machines: the tab opens where it was", (await tab("Alternate").getAttribute("aria-pressed")) === "true");
    await tab("Base").click();
    check("machines: have a tab of their own", !(await choice(/^AWESOME Sink|^Storage|^Conveyor|^Iron Plate Constructor x4/).count()));
    const titles = await page.locator(".choices h3").allInnerTexts();
    check(
      `machines: stand below the name of their machine, and mines are at the top: ${titles}`,
      titles[0] === "Extractors" && titles[1] === "Smelter" && titles.includes("Constructor") && !titles.some((t) => /Sinks|Mergers/.test(t)),
    );
    await tab("Logistics").click();
    const others = await page.locator(".choices h3").allInnerTexts();
    check(
      `machines: what has no recipe has a tab: ${others}`,
      others.join() === "Sinks and storage,Mergers and splitters,Project Assembly" &&
        (await choice(/^(AWESOME Sink|Storage Container|Conveyor Merger|Smart Splitter)/).count()) === 4,
    );
    check(`machines: the sink has its rate and power: ${await row(/^AWESOME/)}`, /30 MW Up to 1,?200\/min .* → points/.test(await row(/^AWESOME/)));
    await tab("Base").click();
    const top = await page
      .locator(".choices:not(.above)")
      .first()
      .evaluate((list) => {
        const h = [...list.querySelectorAll("h3")].find((e) => e.textContent === "Assembler");
        list.scrollTop = h.offsetTop + 600;
        return [h, list].map((e) => e.getBoundingClientRect().top);
      });
    check(`machines: the name of the machine stays in view, on a whole pixel, so that nothing shows above it: ${top}`, top[0] === top[1] && Number.isInteger(top[1]));
    // At any place of the results of a search, only one name of a group is below the name of its part.
    await page.fill(".chooser [type=search]", "iron");
    const names = await page
      .locator(".choices:not(.above)")
      .first()
      .evaluate((list) => {
        const all = [...list.querySelectorAll("h3:not(.part)")],
          most = [];
        for (let at = 0; at < list.scrollHeight - list.clientHeight; at += 15) {
          list.scrollTop = at;
          const boxes = all.map((h) => h.getBoundingClientRect());
          most.push(boxes.filter((a, i) => boxes.some((b, j) => j !== i && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length);
        }
        return [most.length, Math.max(...most)];
      });
    check(`machines: no name of a group stands on another one: ${names}`, names[0] > 20 && names[1] === 0);
    await page.click(".chooser .clear");
    check(
      "machines: the x clears the search, and the field keeps the keys",
      (await page.evaluate(() => document.activeElement.type + document.activeElement.value)) === "search" &&
        !(await page.locator(".choices .part").count()) &&
        !(await page.locator(".chooser .clear").isVisible()),
    );
    await tab("Blueprints").click();
    const [files, first] = [await page.locator("#load").boundingBox(), await choice(/^Iron Plate Constructor x4/).boundingBox()];
    check(
      `machines: own files are above the list, and a blueprint has its rates: ${await row(/^Iron Plate Constructor x4/)}`,
      files.y < first.y && /Iron Ingot → 80\/min Iron Plate/.test(await row(/^Iron Plate Constructor x4/)),
    );
    check("machines: do not show beside the blueprints", (await choice(/^Iron Plate Constructor x4/).count()) === 1 && !(await choice(/^AWESOME Sink/).count()));
    const [whole, foot] = [await page.locator(".chooser").boundingBox(), await page.locator("#add").boundingBox()];
    check(
      `machines: the list stands on its button: ${[whole.x - foot.x, foot.y - whole.y - whole.height]}`,
      whole.x === foot.x && Math.abs(foot.y + 1 - whole.y - whole.height) < 0.1,
    );
    await page.click("#add");
    check("machines: a second press on the button closes it", !(await page.locator(".chooser").count()));
    await page.click("#add");
    await page.locator(".choices h3").first().click();
    await page.keyboard.press("Escape");
    check("machines: Escape closes the list after a press on a heading", !(await page.locator(".chooser").count()));
    await page.dblclick("#add");
    check("machines: a double-click leaves it open", (await page.locator(".chooser").count()) === 1);
    check("machines: outposts are not between the machines", !(await choice(/^Outpost/).count()));
    await tab("Outposts").click();
    check(
      "machines: they have a tab beside Blueprints, in one group",
      (await page.locator(".choices button", { hasText: "New outpost" }).isVisible()) &&
        (await page.locator(".split.untitled.open button").allInnerTexts()).join() === "Blueprints,Outposts",
    );
    await tab("Base").click();
    await page.fill(".chooser [type=search]", "iron plate");
    // The arrow keys bring no choice below a heading.
    const seen = () =>
      page.evaluate(() => {
        const e = document.activeElement,
          { left, top } = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(left + 30, top + 6));
      });
    let covered = 0;
    for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowDown");
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("ArrowUp");
      covered += !(await seen());
    }
    check(`machines: no heading covers what the arrow keys choose: ${covered}`, covered === 0);
    // The order is the same from each tab.
    const order = "Machines,Machines, with alternate recipes,Blueprints";
    check(`machines: a search finds all, base recipes first: ${await parts()}`, (await parts()) === order);
    await tab("Blueprints").click();
    const [list, group] = [await page.locator(".choices:not(.above)").first().boundingBox(), await page.locator('.choices [data-part="Blueprints"]').boundingBox()];
    check(`machines: a press on a tab goes to its results: ${group.y - list.y}`, (await parts()) === order && Math.abs(group.y - list.y) < 2);
    await tab("Base").click();
    check(
      "machines: and back to the first ones",
      (await page
        .locator(".choices:not(.above)")
        .first()
        .evaluate((l) => l.scrollTop)) === 0,
    );
    // A typo, and the first letters of a name.
    for (const [typed, name] of [
      ["iorn plate", /^Iron Plate/],
      ["rip", /^Reinforced Iron Plate/],
    ]) {
      await page.fill(".chooser [type=search]", typed);
      check(`machines: "${typed}" finds what is close, in the same order`, (await choice(name).count()) > 0 && order.startsWith((await parts()).split(",")[0]));
    }
    await page.fill(".chooser [type=search]", "awesome sink");
    check("machines: a tab without results says so", (await tab("Blueprints").isDisabled()) && (await tab("Machines").isDisabled()) && (await tab("Logistics").isEnabled()));
    check(`machines: a search names the tab of the sink: ${await parts()}`, (await parts()) === "Logistics");
    await page.fill(".chooser [type=search]", "");
    await tab("Blueprints").click();
    await page.reload();
    await page.click("#add");
    check("machines: the list opens at the last tab", (await tab("Blueprints").getAttribute("aria-pressed")) === "true");
    await tab("Machines").click();
    await (await rowsWith(page, /^Iron Plate/)).first().click();
    await openDetails(page);
    check("machines: adds one with its recipe", /^Constructor: Iron Plate\s/.test(await chosen()) && (await sizeOf(page)) === "1 at 100%");
    await page.fill("#goal", "90");
    await page.press("#goal", "Tab");
    await placed(page);
    check("machines: as many as the rate needs", (await sizeOf(page)) === "5 at 90%" && (await page.getAttribute("#need-Desc_IronIngot", "placeholder")) === "135");
    // The list of an input has the tabs of Add, and it opens at the same one. Only what fits is there.
    const tabs = async () => (await page.locator(".halves button").allInnerTexts()).join(),
      input = card("Constructor: Iron Plate").locator(".end.in .dot"),
      up = async (name) => (await tab(name).getAttribute("aria-pressed")) === "true";
    await page.click("#add");
    const ofAdd = await tabs();
    await tab("Logistics").click();
    await page.keyboard.press("Escape");
    await input.click();
    check(`machines: a connection has the tabs of Add: ${await tabs()}`, (await tabs()) === ofAdd && (await up("Logistics")));
    check("machines: a container or a merger can bring what an input needs", (await choice(/^(Storage Container|Conveyor Merger)/).count()) === 2);
    await tab("Blueprints").click();
    check("machines: and a blueprint", (await choice(/^Iron Ingot Smelter/).count()) > 0 && !(await choice(/^Smelter: |^Iron Plate Constructor/).count()));
    await tab("Alternate").click();
    check("machines: and alternate recipes", (await choice(/^Foundry: /).count()) > 0 && !(await choice(/^Smelter: Iron Ingot/).count()));
    await page.fill(".chooser [type=search]", "iron ingot");
    check(`machines: a search there has the order of Add: ${await parts()}`, (await parts()) === order);
    await page.keyboard.press("Escape");
    // A tab without anything that fits is off. If it was open, the first one with something shows.
    await page.click("#add");
    await tab("Logistics").click();
    await page.keyboard.press("Escape");
    await page.click("#add");
    await page.fill(".chooser [type=search]", "coal generator");
    await choice(/^Coal\s*15/)
      .first()
      .click();
    await card("Coal Generator: Coal").locator(".end.in .dot").last().click();
    check(`machines: no belt part brings water: ${await page.locator(".halves button:disabled").allInnerTexts()}`, (await tab("Logistics").isDisabled()) && (await up("Base")));
    await page.keyboard.press("Escape");
    await page.click("#undo");
    await page.click("#add");
    check("machines: Add is still at its tab", await up("Logistics"));
    await tab("Base").click();
    await page.keyboard.press("Escape");
    await input.click();
    check("machines: an alternate recipe says so only in the heading", !(await choice(/Alternate:/).count()));
    await page.keyboard.press("Enter");
    check(
      "machines: a pull adds the next one",
      (await saved()).links.length === 1 &&
        /at 90%/.test(await card("Smelter: Iron Ingot").innerText()) &&
        (await card("Smelter: Iron Ingot").locator(".foot b").innerText()) === "5 ×",
    );
    // All that a machine needs comes from machines and mines.
    await openDetails(page);
    await page.locator("#chosen .primary", { hasText: "Add automatically" }).click();
    check("machines: get their ore from a mine", (await saved()).places.at(-1).source.startsWith("mine:Desc_OreIron"));
    // The purity of the node is in the details, thus the list has one mine.
    await card("Smelter: Iron Ingot").locator(".end.in .dot").click();
    const mine = await page.locator(".choices button, .choices h3").allInnerTexts();
    check(`machines: a mine is first for its ore, and there is one: ${mine.slice(0, 2)}`, mine[0] === "Extractors" && mine.filter((t) => / Mine\b/.test(t)).length === 1);
    await page.keyboard.press("Escape");
    // Another recipe keeps the connections for its items.
    await card("Constructor: Iron Plate").locator(".name").click({ button: "right" });
    await page.selectOption("#recipe", { label: "Iron Rod" });
    check("machines: another recipe keeps what fits", (await saved()).links.length === 2 && (await page.getAttribute("#goal", "placeholder")) === "15");
    await page.selectOption("#recipe", { label: "Wire" });
    check("machines: another recipe lets go of the rest", (await saved()).links.length === 1);
    await page.click("#undo");
    // They stay after a reload.
    await page.click("#add");
    await page.keyboard.type("Assembler");
    check("machines: the search finds all recipes of one", (await page.locator(".choices button", { hasText: "/min" }).count()) > 40);
    await page.keyboard.press("Escape");
    const before = JSON.stringify((await saved()).places);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
    check("machines: a reload keeps them", JSON.stringify((await saved()).places) === before);
    check("machines: draws them", await drawsModel(page));
    // On Windows, the menu of the browser comes when the right button goes up. By then, the list is below the mouse.
    const menus = await page.evaluate(() => {
      const r = document.getElementById("graph").getBoundingClientRect(),
        [x, y] = [r.left + 60, r.bottom - 60],
        send = (type, more) =>
          document
            .elementFromPoint(x, y)
            .dispatchEvent(new (type === "contextmenu" ? MouseEvent : PointerEvent)(type, { clientX: x, clientY: y, button: 2, bubbles: true, cancelable: true, ...more }));
      send("pointerdown", { pointerId: 1, buttons: 2 });
      send("pointerup", { pointerId: 1 });
      const list = !!document.elementFromPoint(x, y).closest(".chooser");
      return { list, first: send("contextmenu"), next: send("contextmenu") };
    });
    check(`machines: a right click opens only our list: ${JSON.stringify(menus)}`, menus.list && !menus.first && menus.next);
    await page.keyboard.press("Escape");
    // Blueprints have a second line around them, as outposts have, but blue. Machines and mines do not.
    await page.click("#add");
    await tab("Blueprints").click();
    await choice(/^Iron Rod Constructor x4/).click();
    await page.keyboard.press("Escape");
    const borders = await page.locator(".card .edge rect").evaluateAll((l) => l.map((c) => getComputedStyle(c).stroke)),
      blue = borders.filter((b) => b.includes("rgb(74, 120, 168)"));
    check(`machines: only the blueprint has a second line, a blue one: ${blue.length} of ${borders.length}`, blue.length === 1 && borders.length === 5);
    await page.click("#undo");
    await page.click("#way [aria-current]");
    await half(page, "Build");
    const sum = await page.locator("#total").innerText();
    check("machines: do not count as blueprints", /^Machines$/m.test(sum) && !/blueprint/i.test(sum));
  }),
  visit("share", "", { width: 1400, height: 900 }, async (page) => {
    const { add, saved, card, press, total, drop } = toolsOf(page),
      FRAME = "Modular Frame Assembler",
      ROTOR = "Rotor Assembler Mk.2",
      own = (name) => fixture(name + ".sbp"),
      cards = (p) => p.locator(".card").count(),
      /** What must be the same for the other person. */
      core = ({ places, links }) => JSON.stringify([places.map(({ id, source, at, turns, node, output, limit }) => [id, source, ...at, turns, node, output, limit]), links]),
      share = async (withFiles) => {
        await page.click("#share");
        if (withFiles !== undefined) await page.setChecked("#share-files", withFiles);
        await page.waitForSelector("#copy-link:enabled");
        const link = await page.inputValue("#share-link");
        await page.keyboard.press("Escape");
        return link;
      },
      /** Another person, with nothing in the browser. */
      other = async (link, f) => {
        const s = await open(browser, files, { address: link, width: 1400, height: 900 });
        try {
          await f(s.page, toolsOf(s.page));
        } finally {
          await s.close();
        }
        check(`share: no errors for the other person ${s.errors.join(" ")}`, !s.errors.length);
      };
    // A plan with only blueprints of the example.
    await add("Iron Ingot Smelter");
    await placed(page);
    const small = await share();
    check(`share: a small plan has a short link: ${small.length}`, small.length < 1000);
    await page.setInputFiles("#file", [own(FRAME), own(ROTOR)]);
    await page.locator(".choices button", { hasText: FRAME }).first().waitFor();
    await page.keyboard.press("Escape");
    for (const name of [FRAME, ROTOR]) {
      await page.click("#add");
      await page.keyboard.type(name);
      await (await rowsWith(page, name)).first().click();
      await placed(page);
    }
    await drop(card("Iron Ingot Smelter").locator(".end.out .dot"), card(FRAME));
    await drop(card("Iron Ingot Smelter").locator(".end.out .dot"), card(ROTOR));
    await press(FRAME);
    await page.fill("#goal", "4");
    await page.press("#goal", "Tab");
    await placed(page);
    const mine = await saved(),
      numbers = await total();
    check(
      `share: the plan has its own blueprints: ${mine.places.map((p) => p.source)}`,
      mine.places.filter((p) => p.source.startsWith("file:")).length === 2 && mine.links.length === 2,
    );

    const whole = await share(true),
      names = await share(false);
    check(`share: a link with only the names is much shorter: ${names.length} and ${whole.length}`, names.length < 1500 && whole.length > 5 * names.length);
    await other(whole, async (page, { saved, total }) => {
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
      await placed(page);
      check("share: the link has the whole plan", core(await saved()) === core(mine) && (await total()) === numbers);
      check("share: with the files, it asks for nothing", !(await page.locator("dialog").count()));
      check("share: the address does not keep the plan", !new URL(page.url()).hash);
      await page.reload();
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
      check("share: a reload opens it only once", (await page.locator(".tab").count()) === 1);
      // A link to a page that is open comes as a new plan.
      await page.evaluate((hash) => (location.hash = hash), new URL(small).hash);
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 1);
      check("share: a link does not touch the plans that are there", (await page.locator(".tab").count()) === 2);
    });
    await other(names, async (page, { saved, total, card }) => {
      await page.waitForSelector("#lacking");
      check("share: asks for the files by their names", (await page.locator("#lacking li").allInnerTexts()).join() === [FRAME, ROTOR].join());
      check("share: all blueprints keep their places without the files", core(await saved()) === core(mine));
      await page.setInputFiles("#file", fixture("container-and-belts.sbp"));
      check("share: says that no file has the right name", /None of the files/.test(await page.locator("dialog .warn").innerText()));
      // The name of a file on another computer can have other capitals.
      await page.setInputFiles("#file", { name: ROTOR.toUpperCase() + ".sbp", mimeType: "", buffer: fs.readFileSync(own(ROTOR)) });
      await page.waitForFunction(() => document.querySelectorAll("#lacking li").length === 1);
      await page.locator("dialog button", { hasText: "Later" }).click();
      check("share: the card says what it needs", /Needs its file/.test(await card(FRAME).innerText()) && !/Needs its file/.test(await card(ROTOR).innerText()));
      await page.reload();
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
      check("share: a reload keeps what still needs its file", (await saved()).links.length === 2 && /Needs its file/.test(await card(FRAME).innerText()));
      // Its connections come back after Undo, and after a look at another plan.
      await card(FRAME).locator(".name").click({ button: "right" });
      await page.keyboard.press("Delete");
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 2);
      await page.keyboard.press("ControlOrMeta+z");
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
      check("share: Undo brings back what needs its file, with its connection", core(await saved()) === core(mine));
      await page.evaluate((hash) => (location.hash = hash), new URL(small).hash);
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 1);
      await page.locator(".tab").first().click();
      await page.waitForFunction(() => document.querySelectorAll(".card").length === 3);
      check("share: another plan does not change what needs its file", core(await saved()) === core(mine) && /Needs its file/.test(await card(FRAME).innerText()));
      await placed(page);
      // The press from before must not count for the double click.
      await page.waitForTimeout(450);
      await card(FRAME).locator(".name").dblclick();
      await page.waitForSelector("#lacking");
      check("share: a double click asks for the file", (await cards(page)) === 3);
      await page.locator("dialog button", { hasText: "Later" }).click();
      await page.waitForFunction(() => document.getElementById("chosen").textContent);
      check("share: the details say so too", /needs its file/.test(await page.locator("#chosen").innerText()));
      await page.setInputFiles("#file", own(FRAME));
      await page.waitForFunction(() => !/Needs its file/.test(document.getElementById("graph").textContent));
      await placed(page);
      check("share: with the files, the plan is the same", core(await saved()) === core(mine) && (await total()) === numbers);
      check("share: the 3D view has them too", await drawsModel(page));
    });
    // Somebody changed the plan by hand, or a program damaged it. The page shows what it can.
    const damaged = {
      manual: true,
      places: [
        { id: "a", source: "example:iron-ingot", at: [0, 0, 0], turns: 0, clock: 0, stack: { rows: -1, floors: null } },
        { id: "b", source: "example:iron-rod:2", at: [1e12, "5", 48], turns: 9, limit: 1e9, output: {} },
        { id: "c", source: "file:<img src=x onerror=alert(1)>", at: [80, 0, 0], turns: 0 },
        null,
      ],
      links: [null, { id: "l", from: "a", to: "b", item: "Desc_IronIngot" }],
      files: [{ name: "<img src=x onerror=alert(1)>", sbp: "%%%" }],
    };
    await other(await new Plan({ name: "<img src=x>", data: damaged }).linkTo("http://site.test/"), async (page, { saved }) => {
      await page.waitForSelector("#lacking");
      await page.locator("dialog button", { hasText: "Later" }).click();
      check("share: a damaged plan shows what is good in it", (await cards(page)) === 3 && (await drawsModel(page)));
      check("share: names are only text", !(await page.locator("img[src=x]").count()) && /<img/.test(await page.locator(".tab").innerText()));
      check("share: a file that the page can't read stays in the plan", (await saved()).files.length === 1);
    });
    await other(whole.slice(0, -400), async (page) => {
      await page.waitForSelector("#error:not([hidden])");
      check("share: says when a part of the link is gone", /no plan that Composer can read/.test(await page.locator("#error").innerText()) && !(await cards(page)));
    });
  }),
]);
await browser.close();
console.log(problems.length ? `FAILED: ${problems.length} problems` : "OK");
process.exit(problems.length ? 1 : 0);
