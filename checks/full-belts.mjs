// The belt into a container, a depot or a sink is the most that it takes in, as in the game. What it can't bring goes to the others, or the machines
// before it make less. For more random factories: COUNT=3000 SEED=2 node checks/full-belts.mjs
import { Item, ItemMap } from "satisfactory-engine/factory";
import { mostOn } from "../src/belts.ts";
import { elevatorKey, elevatorSource, needsOf } from "../src/elevator.ts";
import { neededBeside, putBeside } from "../src/full-belts.ts";
import { junctionSource } from "../src/junctions.ts";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { DEPOT, INDUSTRIAL, SINK, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const [ORE, INGOT, PLATE, ROD, SCREW] = ["OreIron", "IronIngot", "IronPlate", "IronRod", "IronScrew"].map((i) => Item.of("Desc_" + i)),
  MINE = mineKey(ORE),
  [SMELTER, PLATES, RODS, SCREWS] = ["IngotIron", "IronPlate", "IronRod", "Screw"].map((i) => "machine:Recipe_" + i),
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...[SMELTER, PLATES, RODS, SCREWS].map((k) => [k, machineSource(k)]),
    ...[STORAGE, INDUSTRIAL, DEPOT].map((k) => [k, storageSource(k)]),
    [SINK, sinkSource()],
    [SPLITTER, junctionSource(SPLITTER)],
  ]),
  near = (a, b) => Math.abs(a - b) < 0.01 + 1e-4 * Math.abs(b);
/** Where they stand is not of interest here. */
const solve = (p) => {
  const r = work(p, sources);
  return { ...r, problems: r.problems.filter((q) => !q.tight) };
};
/** A plan from [id, its source, its numbers], with lines such as "a > b" and their item. Mk.2 belts carry 120/min. */
function plan(places, lines, more) {
  const p = { places: places.map(([id, source, q], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...q })), links: [], belt: 2, ...more },
    at = (id) => p.places.find((q) => q.id === id);
  for (const [line, item] of lines) {
    const [a, b] = line.split(" > "),
      bad = connect(p, sources, at(a), at(b), item);
    if (bad) throw new Error(bad);
  }
  giveWork(p, sources);
  return p;
}
/** Look at what the lines carry, in their order, which belts are full, and what the page says. */
function gives(name, p, want, full, ...texts) {
  const r = solve(p),
    now = p.links.map((l) => r.flows[l.id] ?? 0),
    belts = r.fullBelts.map((b) => b.place).join(" ");
  check(now.length === want.length && now.every((v, i) => near(v, want[i])), `${name}: ${now.map((v) => +v.toFixed(2))} and not ${want}`);
  check(belts === full, `${name}: the full belts are at "${belts}" and not at "${full}"`);
  check(r.problems.length === texts.length && texts.every((t, i) => t.test(r.problems[i].text)), `${name}: ${JSON.stringify(r.problems.map((q) => q.text))}`);
  return r;
}

// Three nodes, as a person had them: 90 rods, of which a container gets what the screws can't take.
const factory = (end = ["box", STORAGE], screws = {}, mines = { limit: 3 }) =>
    [["mine", MINE, mines], ["smelt", SMELTER], ["plates", PLATES], ["rods", RODS], ["screws", SCREWS, screws], ["p", STORAGE], ["r", STORAGE], end], // prettier-ignore
  lines = (id = "box") => [["mine > smelt", ORE], ["smelt > plates", INGOT], ["smelt > rods", INGOT], ["rods > screws", ROD], ["plates > p", PLATE], ["rods > r", ROD], [`screws > ${id}`, SCREW]], // prettier-ignore
  asks = (rate, sign) => ({ asks: new ItemMap([[SCREW, rate]]), ...(sign && { signs: { [`asks ${SCREW}`]: sign } }) }),
  held = [180, 90, 90, 30, 60, 60, 120];
gives("screws to a container", plan(factory(), lines()), held, "box");
gives("with fast belts", plan(factory(), lines(), { belt: 3 }), [180, 90, 90, 45, 60, 45, 180], "");
for (const source of [INDUSTRIAL, SINK]) gives(`screws to ${source}`, plan(factory(["box", source]), lines()), held, "box");
gives("screws to a depot", plan(factory(["box", DEPOT]), lines(), { upload: 240 }), held, "box");
gives("as the person would set it", plan(factory(["box", STORAGE, asks(120, "<")]), lines()), held, "");
check(near(gives("five machines", plan(factory(undefined, { limit: 5 }), lines()), held, "box").copies.screws.speed, 0.6), "five machines make less");
// With nothing beside it, all before it make less.
gives(
  "one line",
  plan(
    [
      ["mine", MINE, { limit: 3 }],
      ["box", STORAGE],
    ],
    [["mine > box", ORE]],
  ),
  [120],
  "box",
);
gives("two containers", plan([["mine", MINE, { limit: 5 }], ["a", STORAGE], ["b", STORAGE]], [["mine > a", ORE], ["mine > b", ORE]]), [120, 120], "a b"); // prettier-ignore
gives("a line of containers", plan([["mine", MINE, { limit: 5 }], ["a", STORAGE], ["b", STORAGE]], [["mine > a", ORE], ["a > b", ORE]]), [120, 120], "a b"); // prettier-ignore
gives("a machine after it", plan([["mine", MINE, { limit: 5 }], ["a", STORAGE], ["smelt", SMELTER]], [["mine > a", ORE], ["a > smelt", ORE]]), [120, 120], "a"); // prettier-ignore

// What the person set stays the number that they want, and the page says why it is not possible.
const iron = (rate) => ({ output: { item: INGOT, rate } }),
  left = /^Smelter: Iron Ingot has 180\/min of Iron Ingot left over, because the belt into the .* carries only 120\/min\.$/,
  smelted = (source) => plan([["mine", MINE], ["smelt", SMELTER, iron(300)], ["box", source]], [["mine > smelt", ORE], ["smelt > box", INGOT]]); // prettier-ignore
for (const source of [STORAGE, SINK]) gives(`a set output to ${source}`, smelted(source), [300, 120], "box", left);
gives("a set output after a container", plan([["mine", MINE], ["a", STORAGE], ["smelt", SMELTER, iron(300)]], [["mine > a", ORE], ["a > smelt", ORE]]), [120, 120], "a", /makes only 120 of 300 .*because Storage Container takes in only 120\/min of Iron Ore/); // prettier-ignore
gives("a rate of its own", plan([["mine", MINE], ["a", STORAGE, { asks: new ItemMap([[ORE, 200]]) }]], [["mine > a", ORE]]), [200], "", /200\/min of Iron Ore go into one Storage Container\. The max belt is Mk\.2/); // prettier-ignore
gives("at least", plan([["mine", MINE, { limit: 3, clock: 1 }], ["a", STORAGE, { asks: new ItemMap([[ORE, 50]]), signs: { [`asks ${ORE}`]: ">" } }]], [["mine > a", ORE]]), [120], "a"); // prettier-ignore

// Two items on one belt share it, and what one does not need is for the other.
const mixed = (rods) =>
  plan([["mine", MINE], ["a", PLATES, { limit: 6 }], ["b", RODS, { limit: rods }], ["box", STORAGE]], [["a > box", PLATE], ["b > box", ROD]]); // prettier-ignore
gives("two items", mixed(6), [60, 60], "box");
gives("two items, one of them less", mixed(2), [90, 30], "box");
// Each part of a Space Elevator has a belt of its own.
{
  const key = elevatorKey(1),
    [part] = needsOf(key)[0],
    maker = "machine:Recipe_SpaceElevatorPart_1";
  sources.set(key, elevatorSource(key)).set(maker, machineSource(maker));
  gives("a Space Elevator", plan([["parts", maker, { limit: 100 }], ["lift", key]], [["parts > lift", part]]), [120], "lift"); // prettier-ignore
}

// More containers, until no belt is full.
function beside(name, p, id, count) {
  const own = p.places.find((q) => q.id === id),
    n = neededBeside(p, sources, own),
    some = putBeside(p, sources, own, n);
  giveWork(p, sources);
  const r = solve(p);
  check(n === count && Array.isArray(some) && some.length === n - 1, `${name}: ${n} of them, and not ${count}`);
  return r;
}
{
  const p = plan(factory(), lines()),
    r = beside("more containers", p, "box", 2);
  check(!r.fullBelts.length && !r.problems.length && near(r.runs.screws, 4.5), `more containers: all goes in: ${r.runs.screws} ${JSON.stringify(r.problems)}`);
  const q = smelted(STORAGE);
  check(!beside("for a set output", q, "box", 3).problems.length, `for a set output, nothing is wrong then: ${JSON.stringify(solve(q).problems)}`);
  const o = plan(
    [
      ["mine", MINE],
      ["a", STORAGE, { asks: new ItemMap([[ORE, 200]]) }],
    ],
    [["mine > a", ORE]],
  );
  check(!beside("for a rate of its own", o, "a", 2).problems.length && o.places.every((u) => !u.asks || u.asks.get(ORE) === 100), "they share the rate");
}

// Random factories: no belt has too much, and if something makes less than with faster belts, a belt is full.
let seed = +(process.env.SEED ?? 1);
const random = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647),
  pick = (list) => list[Math.floor(random() * list.length)],
  NEXT = { [ORE]: [[SMELTER, INGOT]], [INGOT]: [[PLATES, PLATE], [RODS, ROD]], [ROD]: [[SCREWS, SCREW]] }, // prettier-ignore
  COUNT = +(process.env.COUNT ?? 200);
let full = 0;
for (let n = 0; n < COUNT; n++) {
  const places = [["m", MINE, { limit: pick([1, 2, 4, 8]) }]],
    links = [],
    grow = (from, item, depth) => {
      for (let i = pick([1, 2, 3]); i > 0; i--) {
        const id = `p${places.length}`,
          [source, out] = (depth < 3 && random() < 0.6 && pick(NEXT[item] ?? [[]])) || [];
        places.push([id, source ?? pick([STORAGE, STORAGE, INDUSTRIAL, DEPOT, SINK]), source && random() < 0.3 ? { limit: pick([2, 5]) } : {}]);
        links.push([`${from} > ${id}`, item]);
        if (source) grow(id, out, depth + 1);
      }
    };
  grow("m", ORE, 0);
  const belt = pick([1, 2, 3]),
    p = plan(places, links, { belt, upload: 240 }),
    r = work(p, sources),
    usual = work({ ...p, belt: undefined }, sources),
    most = mostOn(false, belt),
    ends = p.places.filter((q) => !sources.get(q.source).piece.net.size),
    comes = (id) => p.links.reduce((sum, l) => sum + (l.to === id ? (r.flows[l.id] ?? 0) : 0), 0),
    over = ends.find((q) => comes(q.id) > most + 0.01),
    text = () => `belt ${most}, ${JSON.stringify(places)}: ${p.links.map((l) => `${l.from} > ${l.to} ${(r.flows[l.id] ?? 0).toFixed(1)}`)}`;
  full += r.fullBelts.length;
  check(!over, `random ${n}: ${over?.id} gets too much: ${text()}`);
  check(!r.problems.some((q) => /into one/.test(q.text)), `random ${n}: ${r.problems.map((q) => q.text)}: ${text()}`);
  check(
    r.fullBelts.every((b) => near(comes(b.place), most)),
    `random ${n}: a belt that is not full: ${text()}`,
  );
  check(r.fullBelts.length || r.runs.m > usual.runs.m - 0.001, `random ${n}: the mine makes less, and no belt is full: ${text()}`);
  // What goes to a container beside a full one is no less than before.
  for (const l of p.links) {
    const beside = p.links.filter((q) => q.from === l.from);
    if (!ends.some((q) => q.id === l.to) || r.runs[l.from] < usual.runs[l.from] - 0.001 || !beside.some((q) => r.fullBelts.some((b) => b.place === q.to))) continue;
    check(r.flows[l.id] > Math.min(most, usual.flows[l.id]) - 0.05, `random ${n}: ${l.from} > ${l.to} gets less: ${text()}`);
  }
}
check(full > COUNT / 10, `only ${full} belts are full in the random factories`);
finish(`${full} full belts in ${COUNT} random factories hold back what comes before them`);
