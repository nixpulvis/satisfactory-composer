// Ends without a number share what the machines before them make as a splitter does: each belt gets the same, and what one can't take goes to the
// others. What has a number of its own gets its part first. The answers here are worked out without the page.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { lock } from "../src/lock.ts";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { junctionSource } from "../src/junctions.ts";
import { setPriority } from "../src/priority.ts";
import { MERGER, PRIORITY, SMART, SPLITTER, STORAGE, storageSource } from "../src/sinks.ts";
import { portOf, setRule } from "../src/smart.ts";
import { check, finish } from "./looks.mjs";

const ORE = Item.of("Desc_OreIron"),
  INGOT = Item.of("Desc_IronIngot"),
  ROD = Item.of("Desc_IronRod"),
  MINE = mineKey(ORE),
  SMELTER = "machine:Recipe_IngotIron",
  PLATES = "machine:Recipe_IronPlate",
  RODS = "machine:Recipe_IronRod",
  SCREWS = "machine:Recipe_Screw",
  /** What one machine takes in a minute. */
  TAKES = { [PLATES]: 30, [RODS]: 15, [SCREWS]: 10 },
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...[SMELTER, PLATES, RODS, SCREWS].map((k) => [k, machineSource(k)]),
    [STORAGE, storageSource(STORAGE)],
    ...[MERGER, PRIORITY, SPLITTER, SMART].map((k) => [k, junctionSource(k)]),
  ]);
let seed = +(process.env.SEED ?? 1);
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648),
  pick = (list) => list[Math.floor(random() * list.length)],
  sum = (list) => list.reduce((a, b) => a + b, 0),
  atMost = (n) => ({ limit: n, signs: { limit: "<" } });
/** Each gets the same, until it has enough. */
function even(rate, wants) {
  const got = wants.map(() => 0),
    order = wants.map((_, i) => i).sort((a, b) => wants[a] - wants[b]);
  order.forEach((i, n) => {
    got[i] = Math.min(wants[i], rate / (order.length - n));
    rate -= got[i];
  });
  return got;
}
/**
 * places: by their ids, the source and the numbers. links: "from to", and "from to overflow" for the Overflow output of a Smart Splitter. What
 * comes to each place is the result.
 */
function run(places, links, change) {
  const plan = { places: Object.entries(places).map(([id, [source, q]], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...q })), links: [] },
    at = (id) => plan.places.find((p) => p.id === id),
    /** What comes out of a merger or a splitter is what went in. */
    itemOf = (p) => makes[p.source] ?? plan.links.find((l) => l.to === p.id).item,
    makes = { [MINE]: ORE, [SMELTER]: INGOT, [PLATES]: Item.of("Desc_IronPlate"), [RODS]: ROD, [SCREWS]: Item.of("Desc_IronScrew") };
  for (const l of links) {
    const [a, b, overflow] = l.split(" ");
    if (overflow) setRule(plan, sources, at(a), "right", "overflow", true);
    const wrong = connect(plan, sources, at(a), at(b), itemOf(at(a)), overflow && { from: { id: portOf("right") } });
    if (wrong) throw new Error(`${l}: ${wrong}`);
  }
  giveWork(plan, sources);
  change?.(plan);
  const r = work(plan, sources);
  return { plan, r, at, to: (id) => plan.links.reduce((n, l) => n + (l.to === id ? (r.flows[l.id] ?? 0) : 0), 0) };
}
const near = (a, b) => Math.abs(a - b) < 0.01 + 1e-4 * Math.abs(b),
  same = (what, now, wanted) =>
    check(now.length === wanted.length && now.every((v, i) => near(v, wanted[i])), `${what}: ${now.map((v) => +v.toFixed(2))}, not ${wanted.map((v) => +v.toFixed(2))}`);

// The plan of the person who asked for this: two smelters make 40/min. Plates and rods each get 20/min, with the screws behind the rods, without
// them, and with them on standby. The container takes all rods that the screws leave. If it is full, a count behind the rods that takes less
// leaves the rest to the plates.
{
  const line = (screws, standby, q = {}) =>
      run(
        {
          m: [MINE],
          a: [SMELTER, { limit: 2, clock: 2 / 3 }],
          c: [PLATES, atMost(4)],
          r: [RODS],
          ...(screws && { w: [SCREWS, { ...screws, ...(standby && { standby: true }) }] }),
          k: [STORAGE],
          q: [STORAGE, q],
        },
        ["m a", "a c", "a r", ...(screws ? ["r w", "w k"] : []), "r q", "c k"],
      ),
    gets = (f) => [f.to("c"), f.to("r")];
  same("with the screws", gets(line(atMost(10))), [20, 20]);
  same("without the screws", gets(line()), [20, 20]);
  same("with the screws on standby", gets(line(atMost(10), true)), [20, 20]);
  same("one Screw constructor takes 10/min, and the container the other rods", gets(line(atMost(1))), [20, 20]);
  same("one Screw constructor takes 10/min, and the plates get the rest", gets(line(atMost(1), false, { full: true })), [30, 10]);
  same("with room for 5/min, the rods get 15/min", gets(line(atMost(1), false, { asks: new ItemMap([[ROD, 5]]) })), [25, 15]);
  same("nothing takes the rods", gets(line(atMost(1), true, { full: true })), [40, 0]);
  same("and on standby it holds nothing back", gets(line(atMost(1), true)), [20, 20]);
  same("half of the rods become 40/min of screws", [line(atMost(10)).to("k")], [13.333 + 40]);
  // A number of its own comes first, and the other end gets what is left.
  const first = run({ m: [MINE], a: [SMELTER, { limit: 2, clock: 2 / 3 }], c: [PLATES, { output: { item: Item.of("Desc_IronPlate"), rate: 20 } }], r: [RODS], k: [STORAGE] }, [
    "m a",
    "a c",
    "a r",
    "r k",
    "c k",
  ]);
  same("an output of 20/min Iron Plate comes first", gets(first), [30, 10]);
}

// Mergers and splitters of the person share as they are built, with a lock and without one. The smelter makes 60/min.
{
  const parts = (places, links, ids, change = () => {}) =>
      [false, true].map((isLocked) => {
        const f = run({ m: [MINE], a: [SMELTER, { limit: 2, clock: 1 }], k: [STORAGE], ...places }, ["m a", ...links], (plan) => {
          change(plan);
          if (isLocked)
            lock(
              plan,
              sources,
              work(plan, sources),
              plan.places.find((p) => p.id === "a"),
            );
        });
        return [isLocked ? "locked" : "not locked", ids.map((id) => f.to(id))];
      }),
    all = (name, wanted, ...of) => {
      for (const [how, now] of parts(...of)) same(`${name}, ${how}`, now, wanted);
    },
    three = (q = {}, source = SPLITTER) => ({ s: [source], t: [source], x: [PLATES], y: [PLATES, q], z: [PLATES] }),
    row = ["a s", "s x", "s t", "t y", "t z"],
    ends = ["x", "y", "z"];
  all("one splitter", [20, 20, 20], { s: [SPLITTER], x: [PLATES], y: [PLATES], z: [PLATES] }, ["a s", "s x", "s y", "s z"], ends);
  all("two splitters in a row", [30, 15, 15], three(), row, ends);
  all("the second one is limited", [30, 7.5, 22.5], three({ limit: 1, clock: 0.25, signs: { limit: "<" } }), row, ends);
  all("an overflow", [60, 0], { s: [SMART], x: [PLATES], y: [PLATES] }, ["a s", "s x", "s y overflow"], ["x", "y"]);
  all("an overflow after one that is full", [30, 30], { s: [SMART], x: [PLATES, atMost(1)], y: [PLATES] }, ["a s", "s x", "s y overflow"], ["x", "y"]);
  // The third output goes back to the start: each of the two ends gets half, and with a limit the other one gets the rest.
  const back = ["a g", "g s", "s x", "s y", "s g"];
  for (const merger of [MERGER, PRIORITY]) {
    all("a belt back to the start", [30, 30], { g: [merger], s: [SPLITTER], x: [PLATES], y: [PLATES] }, back, ["x", "y"]);
    all("a belt back, with a limit", [45, 15], { g: [merger], s: [SPLITTER], x: [PLATES], y: [PLATES, { limit: 1, clock: 0.5, signs: { limit: "<" } }] }, back, ["x", "y"]);
  }
  // Two smelters of 60/min on one merger, and one of them also has an end of its own. The merger takes the same from both.
  const two = { b: [SMELTER, { limit: 2, clock: 1 }], g: [MERGER], x: [PLATES], y: [PLATES, atMost(2)] },
    joined = ["m b", "a x", "a g", "b g", "g y"];
  all("a merger takes the same from both", [30, 60], two, joined, ["x", "y"]);
  all("a Priority Merger takes first from the other one", [60, 60], { ...two, g: [PRIORITY] }, joined, ["x", "y"], (plan) => {
    const g = plan.places.find((p) => p.id === "g");
    setPriority(g, "left", 0);
    setPriority(g, "center", 2);
  });
}

// Random trees: smelters with a count, and below them ends and rod constructors with ends of their own. Each end has a count of at most some,
// or none. At each machine the belts share evenly what comes, and what those behind one belt can't take goes to the others.
const COUNT = +(process.env.COUNT ?? 150);
let bad = 0,
  shared = 0;
for (let n = 0; n < COUNT; n++) {
  const places = { m: [MINE], k: [STORAGE] },
    links = [],
    limit = () => pick([undefined, undefined, 1, 2, 3]),
    /** An end: what it takes at most, in the item before it. */
    end = (from, source) => {
      const id = `e${Object.keys(places).length}`,
        most = limit();
      places[id] = [source, most === undefined ? {} : atMost(most)];
      links.push(`${from} ${id}`, `${id} k`);
      return { id, wants: most === undefined ? Infinity : most * TAKES[source] };
    },
    /** Rod constructors with screws behind them. One rod is one ingot. */
    rods = (from) => {
      const id = `r${Object.keys(places).length}`;
      places[id] = [RODS, {}];
      links.push(`${from} ${id}`);
      const below = Array.from({ length: pick([1, 2, 2, 3]) }, () => end(id, SCREWS));
      return { id, below, wants: sum(below.map((q) => q.wants)) };
    },
    /** A splitter, or a Smart Splitter whose last output is for what the others leave. */
    splitter = (from, deep = 0) => {
      const id = `s${Object.keys(places).length}`,
        isSmart = random() < 0.4;
      places[id] = [isSmart ? SMART : SPLITTER, {}];
      links.push(`${from} ${id}`);
      const below = Array.from({ length: pick([2, 3]) }, () => (random() < 0.4 && deep < 2 ? splitter(id, deep + 1) : end(id, pick([PLATES, RODS])))),
        last = links.findIndex((l) => l === `${id} ${below.at(-1).id}`);
      // The rule of the last output is there before the other belts are.
      if (isSmart) links[last] += " overflow";
      return { id, below, wants: sum(below.map((q) => q.wants)), isSmart };
    };
  places.a = [SMELTER, { limit: pick([1, 2, 3, 4]), clock: pick([0.5, 2 / 3, 1]) }];
  links.push("m a");
  const rate = 30 * places.a[1].limit * places.a[1].clock,
    top = Array.from({ length: pick([2, 2, 3]) }, () => pick([() => rods("a"), () => splitter("a"), () => end("a", pick([PLATES, RODS]))])()),
    wanted = new Map(),
    give = (rate, some, isSmart) => {
      const first = isSmart ? some.slice(0, -1) : some,
        got = even(
          rate,
          first.map((q) => q.wants),
        );
      if (isSmart) got.push(Math.min(some.at(-1).wants, rate - sum(got)));
      got.forEach((v, i) => {
        wanted.set(some[i].id, v);
        if (some[i].below) give(v, some[i].below, some[i].isSmart);
      });
    };
  give(rate, top);
  let f;
  try {
    f = run(places, links);
  } catch (e) {
    check(false, `tree ${n}: ${e.message}`);
    continue;
  }
  if (sum(top.map((q) => q.wants)) > rate * 1.02) shared++;
  const ids = [...wanted.keys()],
    now = ids.map((id) => f.to(id)),
    fine = now.every((v, i) => near(v, wanted.get(ids[i])));
  if (!fine && !bad++) same(`tree ${n} with SEED=${process.env.SEED ?? 1}: ${JSON.stringify(places)} ${links} to ${ids}`, now, ids.map((id) => wanted.get(id))); // prettier-ignore
}
check(!bad, `${bad} of ${COUNT} trees share in another way`);
check(shared > COUNT / 3, `only ${shared} of ${COUNT} trees have ends that must share`);
finish("Ends without a number share as a splitter does: each belt the same, and what one can't take goes to the others");
