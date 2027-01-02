// A loop that feeds itself, such as canisters that come back to where they are filled: once it has some, it needs no more, and what makes more of them
// waits. What comes before that must then go somewhere else.
import { Item } from "satisfactory-engine/factory";
import { settle } from "../src/built.ts";
import { junctionSource } from "../src/junctions.ts";
import { lock } from "../src/lock.ts";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { PRIORITY, SINK, SMART, sinkSource } from "../src/sinks.ts";
import { inputOf, setPriority } from "../src/priority.ts";
import { sendOverflow } from "../src/smart.ts";
import { check, finish } from "./looks.mjs";

const item = (name) => Item.of(`Desc_${name}`),
  [OIL, WATER, FUEL, RESIN, PLASTIC, CANISTER, FULL] = ["LiquidOil", "Water", "LiquidFuel", "PolymerResin", "Plastic", "FluidCanister", "PackagedOil"].map(item),
  PLACES = {
    oil: mineKey(OIL),
    water: mineKey(WATER),
    fuel: "machine:Recipe_LiquidFuel",
    power: "machine:Burn GeneratorFuel Desc_LiquidFuel",
    plastic: "machine:Recipe_ResidualPlastic",
    canisters: "machine:Recipe_FluidCanister",
    fill: "machine:Recipe_PackagedCrudeOil",
    empty: "machine:Recipe_UnpackageOil",
  },
  LINKS = [
    ["oil", "fuel", OIL],
    ["oil", "fill", OIL],
    ["fuel", "power", FUEL],
    ["fuel", "plastic", RESIN],
    ["water", "plastic", WATER],
    ["plastic", "canisters", PLASTIC],
    ["canisters", "fill", CANISTER],
    ["fill", "empty", FULL],
    ["empty", "fill", CANISTER],
  ],
  sourceOf = (key) => (key === SINK ? sinkSource() : key === SMART || key === PRIORITY ? junctionSource(key) : key.startsWith("mine") ? mineSource(key) : machineSource(key)),
  sources = new Map([...Object.values(PLACES), SINK, SMART, PRIORITY].map((key) => [key, sourceOf(key)])),
  round = (v) => Math.round(v * 1000) / 1000;

/** What each connection carries, after a change of the plan. without has the connections that are not there, as "from to". */
function run(change = () => {}, without = []) {
  const plan = { places: [], links: [] },
    add = (id, source) => plan.places.push({ id, source, at: [plan.places.length * 200, 0, 0], turns: 0 }),
    at = (id) => plan.places.find((p) => p.id === id),
    join = (from, to, what, ports) => {
      const bad = connect(plan, sources, at(from), at(to), what, ports);
      if (bad) throw new Error(bad);
    };
  for (const [id, source] of Object.entries(PLACES)) add(id, source);
  for (const [from, to, what] of LINKS) if (!without.includes(`${from} ${to}`)) join(from, to, what);
  change({ plan, at, join, add });
  giveWork(plan, sources);
  const r = work(plan, sources);
  return {
    r,
    flow: (from, to) => round(plan.links.reduce((sum, l) => sum + (l.from === from && l.to === to ? (r.flows[l.id] ?? 0) : 0), 0)),
  };
}
const /** All problems, without where things stand: the page puts them in order later. */
  texts = (r) => r.problems.filter((p) => !p.tight).map((p) => p.text),
  same = (what, now, wanted) => check(JSON.stringify(now) === JSON.stringify(wanted), `${what}: ${JSON.stringify(now)}, not ${JSON.stringify(wanted)}`),
  loop = ({ flow }) => [flow("canisters", "fill"), flow("fill", "empty"), flow("empty", "fill"), flow("fuel", "power")];

// The loop runs by itself, and the plastic for it stays. That stops the fuel too, and the page says so, with a sink as the way out.
const alone = run();
same("the loop", loop(alone), [0, 60, 60, 0]);
same(
  "the plastic stays",
  [alone.r.problems[0]?.rate, alone.r.problems.length, alone.r.problems[0]?.sink].map((v) => (typeof v === "number" ? round(v) : v)),
  [5, 1, PLASTIC],
);
// Each output is as much as what comes in after it, and the machines that wait are still there.
for (const id of ["fuel", "plastic", "water"]) same(`${id} stops`, [round(alone.r.runs[id]), alone.r.copies[id].copies, round(alone.r.copies[id].efficiency)], [0, 1, 0]);
same("the plastic has no place to go", alone.r.copies.plastic.why, "5/min of Plastic has nowhere to go.");
// The constructor works only until the loop is full, but somebody must build it.
same("what fills the loop", [alone.r.copies.canisters.copies, alone.r.copies.canisters.fillsLoop], [1, true]);
check(/5\/min of Plastic left over.* Refinery: Fuel too, so sink the rest\./.test(texts(alone.r)[0]), `the plastic stays: ${texts(alone.r)}`);

// With a sink, all of it goes there, and the loop goes on. Behind a Smart Splitter with Overflow, as the button makes it, or at the output itself.
for (const [what, sink] of [
  ["an overflow", ({ plan, at }) => sendOverflow(plan, sources, at("plastic"), at("sink"), [PLASTIC])],
  ["a sink beside it", ({ join }) => join("plastic", "sink", PLASTIC)],
]) {
  const sunk = run((q) => (q.add("sink", SINK), sink(q)));
  same(`${what}: the loop`, loop(sunk), [0, 60, 60, 20]);
  same(`${what}: the plastic`, [round(sunk.r.runs.plastic * 20), round(sunk.r.spare.plastic.get(PLASTIC) ?? 0)], [5, 0]);
  same(`${what}: the problems`, texts(sunk.r), []);
}
// A Priority Merger of the person, where what comes back goes first, does the same.
const merged = run(
  ({ plan, add, join, at }) => {
    add("sink", SINK);
    add("merger", PRIORITY);
    join("plastic", "sink", PLASTIC);
    join("merger", "fill", CANISTER);
    join("canisters", "merger", CANISTER);
    join("empty", "merger", CANISTER);
    setPriority(at("merger"), inputOf(plan.links.find((l) => l.from === "empty" && l.to === "merger").toPort), 2);
  },
  ["canisters fill", "empty fill"],
);
same("a Priority Merger", [merged.flow("canisters", "merger"), merged.flow("empty", "merger"), merged.flow("fill", "empty")], [0, 60, 60]);
// Without the way back, all canisters are new.
const open = run(undefined, ["empty fill"]);
same("no loop", [open.flow("canisters", "fill"), open.flow("fill", "empty")], [60, 60]);
// Locked as built, it goes on too.
const built = run((q) => {
  q.add("sink", SINK);
  q.join("plastic", "sink", PLASTIC);
  giveWork(q.plan, sources);
  const r = work(q.plan, sources);
  for (const id of ["fill", "empty", "fuel", "plastic"]) lock(q.plan, sources, r, q.at(id));
});
same("locked: the loop", loop(built).slice(0, 3), [0, 60, 60]);
// Something else can need a part of the plastic. The sink still gets all that the resin gives beside that.
const PART = 2;
const part = run(
  (q) => {
    q.add("sink", SINK);
    sendOverflow(q.plan, sources, q.at("plastic"), q.at("sink"), [PLASTIC]);
    q.at("canisters").output = { item: CANISTER, rate: PART * 2 };
  },
  ["empty fill", "canisters fill"],
);
same("a part of the plastic", [round(part.r.runs.plastic * 20), round(part.r.runs.canisters * 30), texts(part.r)], [5, PART, []]);
// A connection with an item that its end does not take carries nothing.
const AT = { from: "a", to: "b", item: PLASTIC },
  odd = settle([{ id: "a", net: new Map([[PLASTIC, 10]]), most: 1 }, { id: "b", net: new Map([[RESIN, -10]]), most: 1 }], [{ id: "odd", ...AT }], []); // prettier-ignore
same("an item that nobody takes", odd.flows.odd, 0);
finish("A loop of canisters runs by itself, and a sink takes the plastic that it does not need");
