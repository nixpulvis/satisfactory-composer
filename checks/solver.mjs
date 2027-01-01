// Random factories with random outputs, counts and clock speeds. What the app works out must keep to the rules that a person sees:
// a number that is set is never passed, one of them is used in full, and each other one says why it is not.
import { Item } from "satisfactory-engine/plan";
import { RECIPES } from "../src/keyed.ts";
import { machineKey, machineSource, recipesFor, usualRecipe } from "../src/machines.ts";
import { comesAfter, connect, fill, giveWork, outputRun, work } from "../src/plan.ts";
import { STORAGE, sinksIt, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

let seed = 1;
/** The same numbers in each run, thus a problem comes back. */
const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646,
  one = (list) => list[Math.floor(random() * list.length)],
  source = (recipe) => machineSource(machineKey(recipe)),
  ENDS = ["Desc_Motor", "Desc_Computer", "Desc_ModularFrame", "Desc_SteelPlateReinforced", "Desc_IronPlateReinforced", "Desc_Plastic", "Desc_CircuitBoard", "Desc_AluminumPlate", "Desc_Cable", "Desc_Rotor"], // prettier-ignore
  FULL = 0.9995;

/** Some ends with all that they need, and often a second source for an item. */
function factory() {
  const sources = new Map(),
    plan = { places: [], links: [] },
    add = (recipe) => {
      const s = source(recipe);
      sources.set(s.key, s);
      const p = { id: "p" + (plan.places.length + 1), source: s.key, x: 0, y: 0, z: 0, turn: 0 };
      plan.places.push(p);
      return p;
    },
    choose = (item) => {
      const r = random() < 0.3 ? one(recipesFor(item)) : usualRecipe(item);
      if (!r) return;
      const s = source(r);
      if (!s) return;
      sources.set(s.key, s);
      return s;
    };
  for (let n = 1 + Math.floor(random() * 2); n; n--) {
    const item = one(ENDS);
    fill(plan, sources, add(usualRecipe(item)), choose);
  }
  if (random() < 0.5) {
    const l = one(plan.links),
      other = l && one(recipesFor(l.item));
    if (other && source(other)) {
      const p = add(other);
      connect(
        plan,
        sources,
        p,
        plan.places.find((q) => q.id === l.to),
        l.item,
      );
      if (random() < 0.5) fill(plan, sources, p, choose);
    }
  }
  return { plan, sources };
}
function limits({ plan, sources }) {
  const set = [];
  for (let n = Math.floor(random() * 4); n; n--) {
    const p = one(plan.places),
      { net } = sources.get(p.source).piece,
      what = one(["output", "count", "clock"]),
      item = Object.keys(net).find((i) => net[i] > 0);
    if (what === "output") p.output = { item, rate: Math.round(net[item] * (0.2 + random() * 8) * 10) / 10 };
    if (what === "count") p.limit = 1 + Math.floor(random() * 6);
    if (what === "clock") p.clock = one([0.5, 0.75, 1, 1.5, 2, 2.5]);
    set.push(p);
  }
  return [...new Set(set)];
}
const tell = ({ plan, sources }, r) =>
  plan.places
    .map(
      (p) =>
        `${p.id} ${sources.get(p.source).name}${p.output && !p.output.auto ? ` out=${p.output.rate}` : p.output ? " end" : ""}${p.limit ? ` n=${p.limit}` : ""}${p.clock ? ` c=${p.clock}` : ""} run=${+r.runs[p.id].toFixed(3)}`,
    )
    .join("; ") +
  " | " +
  plan.links.map((l) => `${l.from}>${l.to} ${l.item.slice(5)}=${+r.flows[l.id].toFixed(2)}`).join(", ");

/** All that a place is connected with, in any direction. */
function joined(plan, id) {
  const all = new Set([id]);
  for (const at of all)
    for (const l of plan.links) {
      if (l.from === at) all.add(l.to);
      if (l.to === at) all.add(l.from);
    }
  return all;
}
const seen = {};
/** The first of each kind is enough to repair it. */
const rule = (ok, name, f) => {
  if (!ok && (seen[name] = (seen[name] ?? 0) + 1) <= +(process.env.SHOW ?? 2)) check(false, `${name}: ${f()}`);
};
const COUNT = +(process.env.COUNT ?? 3000);
for (let k = 0; k < COUNT; k++) {
  const f = factory(),
    set = limits(f),
    { plan, sources } = f;
  giveWork(plan, sources);
  let r;
  try {
    r = work(plan, sources);
  } catch (e) {
    rule(false, "it stops with an error", () => `${k} ${e.message}`);
    continue;
  }
  const of = (p) => sources.get(p.source),
    say = () => `${k}: ${tell(f, r)}`,
    full = (p) => {
      const { copies, speed } = r.copies[p.id],
        out = outputRun(p, of(p));
      return r.runs[p.id] >= (out ?? Infinity) * FULL || (copies && ((p.limit && speed >= (p.clock ?? 1) * FULL) || (p.clock && p.limit === undefined && speed >= p.clock * FULL)));
    };
  for (const p of plan.places) {
    const { copies, speed } = r.copies[p.id],
      out = outputRun(p, of(p));
    rule(speed <= (p.clock ?? 1) * 1.0001, "a clock speed is passed", say);
    rule(p.limit === undefined || !copies || copies === p.limit, "a count is not what is built", say);
    rule(!out || r.runs[p.id] <= out * 1.0001, "an output is passed", say);
    // What goes in and out agrees.
    for (const [item, v] of Object.entries(of(p).piece.net)) {
      const moved = plan.links.filter((l) => (v > 0 ? l.from : l.to) === p.id && l.item === item),
        sum = moved.reduce((a, l) => a + r.flows[l.id], 0),
        all = Math.abs(v) * r.runs[p.id];
      rule(v > 0 ? sum <= all + 0.01 : !moved.length || sum <= all + 0.01, "the flows do not fit", say);
    }
  }
  const ends = plan.places.filter((p) => p.output?.most);
  if (!set.length) {
    rule(
      ends.every((p) => r.runs[p.id] > 0.999 || r.problems.some((q) => q.place === p.id)),
      "without a number, an end is not one copy",
      say,
    );
    continue;
  }
  // An open end after a number that is set: one of the numbers before it is used in full.
  for (const e of ends) {
    const before = set.filter((p) => comesAfter(plan, p.id, e.id));
    // What comes back, such as the Silica of aluminum, goes in first. Then a place can have nothing to do.
    if (before.some((p) => r.runs[p.id] > 1e-6)) rule(before.some(full), "no number is used in full", say);
  }
  // An output at the end of a line is made, or the page says what holds it back.
  for (const p of set)
    if (p.output && !p.output.most && !full(p) && !ends.some((e) => comesAfter(plan, p.id, e.id)) && !plan.links.some((l) => l.from === p.id && l.item === p.output.item))
      rule(
        r.short.some((q) => q.id === p.id),
        "an output is not made, and nothing says why",
        say,
      );
  // One clock speed changes the size to the nearest whole copies, and no more.
  if (set.length === 1 && set[0].clock && !set[0].limit && !(set[0].output && !set[0].output.most) && !set[0].output) {
    const [p] = set,
      { clock } = p;
    delete p.clock;
    const usual = work(plan, sources).runs[p.id];
    p.clock = clock;
    rule(r.runs[p.id] <= Math.max(clock, 1.5 * usual) * 1.001 && r.runs[p.id] >= usual * 0.499, "a clock speed changes the size too much", () => `${usual} ${say()}`);
  }
  // What stands in no connection with a number does not change.
  const apart = plan.places.filter((p) => !set.some((q) => joined(plan, p.id).has(q.id)));
  if (apart.length) {
    const old = set.map((p) => ({ ...p }));
    for (const p of set) for (const k of ["limit", "clock", "output"]) delete p[k];
    giveWork(plan, sources);
    const free = work(plan, sources);
    rule(
      apart.every((p) => Math.abs(free.runs[p.id] - r.runs[p.id]) < 1e-3 * (1 + r.runs[p.id])),
      "a number changes another factory",
      () => `${say()} FREE ${tell(f, free)}`,
    );
    set.forEach((p, i) => (delete p.output, Object.assign(p, old[i])));
  }
  // The order of the places and the lines changes nothing.
  const other = work({ ...plan, places: [...plan.places].reverse(), links: [...plan.links].reverse() }, sources);
  rule(
    plan.places.every((p) => Math.abs(other.runs[p.id] - r.runs[p.id]) < 1e-3 * (1 + r.runs[p.id])),
    "the order changes the result",
    () => `${say()} OTHER ${tell(f, other)}`,
  );
}
// Each output that is set and also goes to the storage is made in full, also if one is made from the other.
{
  const sources = new Map([[STORAGE, storageSource()]]),
    plan = { places: [{ id: "s", source: STORAGE, x: 0, y: 0, z: 0, turn: 0 }], links: [] },
    [store] = plan.places,
    add = (item, rate) => {
      const s = source(usualRecipe(item)),
        p = { id: item, source: s.key, x: 0, y: 0, z: 0, turn: 0, output: { item, rate } };
      sources.set(s.key, s);
      plan.places.push(p);
      connect(plan, sources, p, store, item);
      return p;
    },
    [pipe, wire, stator] = [add("Desc_SteelPipe", 40), add("Desc_Wire", 60), add("Desc_Stator", 5)];
  connect(plan, sources, pipe, stator, "Desc_SteelPipe");
  connect(plan, sources, wire, stator, "Desc_Wire");
  const { flows } = work(plan, sources),
    stored = Object.fromEntries(plan.links.filter((l) => l.to === "s").map((l) => [l.item, Math.round(flows[l.id] * 100) / 100]));
  check(JSON.stringify(stored) === JSON.stringify({ Desc_SteelPipe: 25, Desc_Wire: 20, Desc_Stator: 5 }), `what goes to the storage: ${JSON.stringify(stored)}`);
  // It takes parts that a sink refuses, but no fluids.
  {
    const maker = {
        ...storageSource(),
        key: "waste",
        piece: {
          ...storageSource().piece,
          net: { Desc_NuclearWaste: 50 },
          ports: [{ id: "o", out: true, pipe: false, at: [0, 1, 0], end: ["", ""], items: ["Desc_NuclearWaste"], most: 60 }],
        },
      },
      some = new Map([
        [STORAGE, storageSource()],
        ["waste", maker],
      ]),
      plan = {
        places: [
          { id: "w", source: "waste", x: 0, y: 0, z: 0, turn: 0, limit: 1 },
          { id: "s", source: STORAGE, x: 0, y: 0, z: 0, turn: 0 },
        ],
        links: [],
      };
    connect(plan, some, ...plan.places, "Desc_NuclearWaste");
    giveWork(plan, some);
    const { flows } = work(plan, some);
    check(plan.links.length === 1 && Math.abs(flows[plan.links[0].id] - 50) < 0.01, `waste that goes to the storage: ${JSON.stringify(flows)}`);
  }
  check(sinksIt(sources.get(STORAGE), "Desc_NuclearWaste") && !sinksIt(sources.get(STORAGE), "Desc_Water"), "the storage takes all parts, and no fluids");
}
console.log(COUNT, "random factories", JSON.stringify(seen));
finish("The random factories keep to the numbers");
