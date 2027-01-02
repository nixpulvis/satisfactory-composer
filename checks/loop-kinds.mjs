// Small loops of each kind, also some that can't work, with the numbers that the game would come to. A lock on all of it changes nothing.
import { Item } from "satisfactory-engine/factory";
import { lock, lockable } from "../src/lock.ts";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { junctionSource } from "../src/junctions.ts";
import { MERGER, SINK, sinkSource, SPLITTER, STORAGE, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const NAMES = {
    oil: "LiquidOil",
    water: "Water",
    fuel: "LiquidFuel",
    resin: "PolymerResin",
    plastic: "Plastic",
    rubber: "Rubber",
    can: "FluidCanister",
    packed: "PackagedWater",
    limestone: "Stone",
    sulfur: "Sulfur",
    acid: "SulfuricAcid",
    bauxite: "OreBauxite",
    alumina: "AluminaSolution",
    silica: "Silica",
    coal: "Coal",
    ore: "OreIron",
  },
  ITEMS = Object.fromEntries(Object.entries(NAMES).map(([name, key]) => [name, Item.of(`Desc_${key}`)])),
  sourceOf = (key) =>
    key === SINK
      ? sinkSource()
      : key === STORAGE
        ? storageSource(key)
        : [MERGER, SPLITTER].includes(key)
          ? junctionSource(key)
          : key.startsWith("mine")
            ? mineSource(key)
            : machineSource(key),
  /** The places are what comes out of the ground, by its item, a recipe, or what stores items. */
  keyOf = (name) => (ITEMS[name] ? mineKey(ITEMS[name]) : [SINK, STORAGE, MERGER, SPLITTER].includes(name) ? name : `machine:Recipe_${name}`),
  round = (v) => Math.round(v * 100) / 100;

/** places: by their ids, the source and the numbers. wanted: each connection as "from to item", and what it carries. text is the only problem. */
function gives(name, places, wanted, text) {
  const plan = { places: Object.entries(places).map(([id, [key, more]], i) => ({ id, source: keyOf(key), at: [i * 200, 0, 0], turns: 0, ...more })), links: [] },
    sources = new Map(plan.places.map((p) => [p.source, sourceOf(p.source)])),
    at = (id) => plan.places.find((p) => p.id === id);
  for (const l of Object.keys(wanted)) {
    const [from, to, item] = l.split(" "),
      wrong = connect(plan, sources, at(from), at(to), ITEMS[item]);
    if (wrong) throw new Error(`${name}, ${l}: ${wrong}`);
  }
  giveWork(plan, sources);
  const look = (what, r) => {
    const now = plan.links.map((l) => round(r.flows[l.id] ?? 0));
    check(JSON.stringify(now) === JSON.stringify(Object.values(wanted)), `${name}${what}: ${now}, not ${Object.values(wanted)}`);
  };
  const r = work(plan, sources),
    texts = r.problems.filter((q) => !q.tight).map((q) => q.text);
  look("", r);
  check(text ? texts.length === 1 && text.test(texts[0]) : !texts.length, `${name}: ${texts}`);
  for (const p of lockable(plan, sources, r, plan.places)) lock(plan, sources, r, p);
  look(", locked", work(plan, sources));
}
const WATER = { w: ["water"], p: ["PackagedWater"], u: ["UnpackageWater"], l: ["limestone"], c: ["Alternate_WetConcrete"] },
  RECYCLED = { o: ["oil"], f: ["LiquidFuel"], s: [SINK], a: ["Alternate_Plastic_1"], b: ["Alternate_RecycledRubber"] },
  PLASTIC = ITEMS.plastic,
  /** The page says what the person must put in first. */
  byHand = (item) => new RegExp(`can't start by itself, because its ${item} comes only from the loop that it is in\\. Fill the loop by hand`);

// Loops that run.
gives("canisters that the player put in", WATER, { "w p water": 100, "p u packed": 100, "u p can": 100, "u c water": 100, "l c limestone": 120 }, byHand("Empty Canister"));
gives(
  "a constructor fills the loop",
  { ...WATER, k: ["FluidCanister"] },
  { "w p water": 100, "k p can": 0, "p u packed": 100, "u p can": 100, "u c water": 100, "l c limestone": 120 },
);
gives(
  "aluminum",
  { w: ["water"], b: ["bauxite"], a: ["AluminaSolution"], q: [SINK], k: ["coal"], s: ["AluminumScrap"] },
  { "w a water": 240, "b a bauxite": 240, "a q silica": 100, "a s alumina": 240, "k s coal": 120, "s a water": 120 },
);
gives("batteries", { w: ["water"], s: ["sulfur"], a: ["SulfuricAcid"], b: ["Battery"] }, { "w a water": 20, "s a sulfur": 50, "a b acid": 50, "b a water": 30 });
// Two that feed each other make more than they use, and only what is over leaves.
for (const end of [SINK, STORAGE])
  gives(
    `recycled plastic to ${end}`,
    { ...RECYCLED, e: [end] },
    { "o f oil": 90, "f s resin": 45, "f a fuel": 40, "f b fuel": 20, "a b plastic": 20, "b a rubber": 40, "a e plastic": 60 },
    byHand("Rubber"),
  );
gives(
  "recycled plastic with an output",
  { ...RECYCLED, a: ["Alternate_Plastic_1", { output: { item: PLASTIC, rate: 60 } }] },
  { "o f oil": 67.5, "f s resin": 33.75, "f a fuel": 30, "f b fuel": 15, "a b plastic": 15, "b a rubber": 30 },
  byHand("Rubber"),
);
// A sink at the way back takes as much as the loop, and the constructor makes that again.
gives(
  "a sink at the way back",
  { ...WATER, k: ["FluidCanister"], z: [SINK] },
  { "w p water": 100, "k p can": 50, "p u packed": 100, "u p can": 50, "u z can": 50, "u c water": 100, "l c limestone": 120 },
);

// Loops that can't go on.
gives(
  "a sink empties the loop",
  { ...WATER, z: [SINK] },
  { "w p water": 100, "p u packed": 100, "u p can": 50, "u z can": 50, "u c water": 100, "l c limestone": 120 },
  /needs 100\/min of Empty Canister, but only 50\/min comes back to it/,
);
gives(
  "too little water comes back",
  { s: ["sulfur"], a: ["SulfuricAcid"], b: ["Battery"] },
  { "s a sulfur": 50, "a b acid": 50, "b a water": 30 },
  /needs 50 m³\/min of Water, but only 30 m³\/min comes back to it/,
);
for (const more of [{}, { output: { item: ITEMS.packed, rate: 60 } }])
  gives(
    "nothing comes in",
    { p: ["PackagedWater", more], u: ["UnpackageWater"] },
    { "p u packed": 0, "u p can": 0, "u p water": 0 },
    /uses all that it makes\. Connect another source of Water/,
  );
gives(
  "nothing goes out",
  RECYCLED,
  { "o f oil": 0, "f s resin": 0, "f a fuel": 0, "f b fuel": 0, "a b plastic": 0, "b a rubber": 0 },
  /Nothing goes out of the loop that it is in/,
);
// A ring of belts takes in only what goes out of it.
const RING = { i: ["ore"], m: [MERGER], t: [SPLITTER] };
gives("a ring of belts", { ...RING, s: ["IngotIron"] }, { "i m ore": 30, "m t ore": 60, "t m ore": 30, "t s ore": 30 });
gives("a closed ring of belts", RING, { "i m ore": 0, "m t ore": 0, "t m ore": 0 }, /Nothing goes out of the loop of belts at the Conveyor Merger/);
// Full containers bring their items around as fast as the belts are. Nobody knows if the others have any.
for (const [what, full, rate] of [
  ["empty", undefined, 0],
  ["full", true, 1200],
])
  gives(`a ring of containers, one ${what}`, { a: [STORAGE, { full }], b: [STORAGE] }, { "a b ore": rate, "b a ore": rate });
gives("a full container that feeds itself", { a: [STORAGE, { full: true }] }, { "a a ore": 1200 });
gives(
  "a ring of containers with a splitter",
  { a: [STORAGE, { full: true }], t: [SPLITTER], b: [STORAGE], c: [STORAGE], m: [MERGER] },
  { "a t ore": 1200, "t b ore": 600, "t c ore": 600, "b m ore": 600, "c m ore": 600, "m a ore": 1200 },
);
finish("Loops of each kind come to the numbers of the game");
