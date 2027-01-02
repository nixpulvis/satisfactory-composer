// Random factories with random outputs, counts and clock speeds. What the app works out must keep to the rules that a person sees:
// a number that is set is never passed, one of them is used in full, and each other one says why it is not.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { machineKey, machineSource, machinesFor, usualMachine } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { comesAfter, connect, fill, giveWork, outputRun, topSpeed, work } from "../src/plan.ts";
import { STORAGE, sinksIt, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

let seed = 1;
/** The same numbers in each run, thus a problem comes back. */
const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646,
  one = (list) => list[Math.floor(random() * list.length)],
  source = (machine) => machineSource(machineKey(machine)),
  ENDS = [Item.of("Desc_Motor"), Item.of("Desc_Computer"), Item.of("Desc_ModularFrame"), Item.of("Desc_SteelPlateReinforced"), Item.of("Desc_IronPlateReinforced"), Item.of("Desc_Plastic"), Item.of("Desc_CircuitBoard"), Item.of("Desc_AluminumPlate"), Item.of("Desc_Cable"), Item.of("Desc_Rotor")], // prettier-ignore
  FULL = 0.9995;

/** Some ends with what they need. */
function factory() {
  const sources = new Map(),
    plan = { places: [], links: [] },
    add = (recipe) => {
      const s = source(recipe);
      sources.set(s.key, s);
      const p = { id: "p" + (plan.places.length + 1), source: s.key, at: [0, 0, 0], turns: 0 };
      plan.places.push(p);
      return p;
    },
    choose = (item) => {
      // Sometimes nothing brings it, and sometimes it is an alternate recipe, or another one that a person seldom takes.
      const kind = random(),
        machine = kind < 0.1 ? undefined : kind < 0.4 ? one(machinesFor(item, true)) : usualMachine(item);
      if (!machine) return;
      const s = source(machine);
      sources.set(s.key, s);
      return s;
    };
  for (let n = 1 + Math.floor(random() * 2); n; n--) {
    const item = one(ENDS);
    fill(plan, sources, add(usualMachine(item)), choose);
  }
  // A second source for one of the connections, sometimes with all that it needs.
  if (random() < 0.5) {
    const l = one(plan.links),
      other = l && one(machinesFor(l.item, true));
    if (other) {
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
      item = [...net.keys()].find((i) => net.get(i) > 0);
    if (what === "output" && item) p.output = { item, rate: Math.round(net.get(item) * (0.2 + random() * 8) * 10) / 10 };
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
  plan.links.map((l) => `${l.from}>${l.to} ${l.item.key.slice(5)}=${+r.flows[l.id].toFixed(2)}`).join(", ");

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
/** If more of an end needs more of one of these places. A place that only gives it a byproduct can have nothing to do with its size. */
function needsMore({ plan, sources }, r, end, places) {
  const { output } = end,
    at = (by) => {
      end.output = { item: output.item, rate: output.rate * r.runs[end.id] * by };
      return work(plan, sources, { stops: false }).runs;
    },
    [usual, more] = [at(1), at(1.05)];
  end.output = output;
  return places.some((p) => more[p.id] > usual[p.id] * 1.001);
}
/** What the page says about a place. All of them stand in the same space here, and that is no answer. */
const says = (r, p) => r.problems.filter((q) => q.place === p.id && !q.tight).map((q) => q.text);
const seen = {};
/** The first of each kind is enough to repair it. */
const rule = (ok, name, f) => {
  if (!ok && (seen[name] = (seen[name] ?? 0) + 1) <= +(process.env.SHOW ?? 2)) check(false, `${name}: ${f()}`);
};
const COUNT = +(process.env.COUNT ?? 1200);
let stopped = 0;
for (let k = 0; k < COUNT; k++) {
  const f = factory(),
    set = limits(f),
    { plan, sources } = f;
  giveWork(plan, sources);
  let r;
  try {
    r = work(plan, sources, { stops: false });
  } catch (e) {
    rule(false, "it stops with an error", () => `${k} ${e.message}`);
    continue;
  }
  const of = (p) => sources.get(p.source),
    say = () => `${k}: ${tell(f, r)}`,
    full = (p) => {
      const { copies, speed } = r.copies[p.id],
        out = outputRun(p, of(p)),
        // Its belts can be too slow for the clock speed.
        clock = Math.min(p.clock ?? 1, topSpeed(of(p)));
      return r.runs[p.id] >= (out ?? Infinity) * FULL || (copies && ((p.limit && speed >= clock * FULL) || (p.clock && p.limit === undefined && speed >= clock * FULL)));
    };
  for (const p of plan.places) {
    const { copies, speed } = r.copies[p.id],
      out = outputRun(p, of(p));
    rule(speed <= (p.clock ?? 1) * 1.0001, "a clock speed is passed", say);
    rule(p.limit === undefined || !copies || copies === p.limit, "a count is not what is built", say);
    rule(!out || r.runs[p.id] <= out * 1.0001, "an output is passed", say);
    // What goes in and out agrees.
    for (const [item, v] of of(p).piece.net) {
      const moved = plan.links.filter((l) => (v > 0 ? l.from : l.to) === p.id && l.item === item),
        sum = moved.reduce((a, l) => a + r.flows[l.id], 0),
        all = Math.abs(v) * r.runs[p.id];
      rule(v > 0 ? sum <= all + 0.01 : !moved.length || sum <= all + 0.01, "the flows do not fit", say);
    }
  }
  const ends = plan.places.filter((p) => p.output?.most);
  if (!set.length) {
    rule(
      ends.every((p) => r.runs[p.id] > 0.999 || says(r, p).length),
      "without a number, an end is not one copy",
      say,
    );
    continue;
  }
  // An open end after a number that is set: one of the numbers before it is used in full.
  for (const e of ends) {
    const before = set.filter((p) => comesAfter(plan, p.id, e.id));
    // What comes back, such as the Silica of aluminum, goes in first. Then a place can have nothing to do.
    if (!before.some((p) => r.runs[p.id] > 1e-6) || before.some(full)) continue;
    rule(r.runs[e.id] > 1e-6 ? !needsMore(f, r, e, before) : says(r, e).length, "no number is used in full", say);
  }
  // An output at the end of a line is made, or the page says what holds it back.
  for (const p of set)
    if (p.output && !p.output.most && !full(p) && !ends.some((e) => comesAfter(plan, p.id, e.id)) && !plan.links.some((l) => l.from === p.id && l.item === p.output.item))
      rule(r.short.some((q) => q.id === p.id) || says(r, p).some((t) => t.includes("because")), "an output is not made, and nothing says why", say);
  // One clock speed changes the size to the nearest whole copies, and no more.
  if (set.length === 1 && set[0].clock && !set[0].limit && !(set[0].output && !set[0].output.most) && !set[0].output) {
    const [p] = set,
      { clock } = p;
    delete p.clock;
    const usual = work(plan, sources, { stops: false }).runs[p.id];
    p.clock = clock;
    if (usual > 1e-6)
      rule(r.runs[p.id] <= Math.max(clock, 1.5 * usual) * 1.001 && r.runs[p.id] >= usual * 0.499, "a clock speed changes the size too much", () => `${usual} ${say()}`);
  }
  // What stands in no connection with a number does not change.
  const apart = plan.places.filter((p) => !set.some((q) => joined(plan, p.id).has(q.id)));
  if (apart.length) {
    const old = set.map((p) => ({ ...p }));
    for (const p of set) for (const k of ["limit", "clock", "output"]) delete p[k];
    giveWork(plan, sources);
    const free = work(plan, sources, { stops: false });
    rule(
      apart.every((p) => Math.abs(free.runs[p.id] - r.runs[p.id]) < 1e-3 * (1 + r.runs[p.id])),
      "a number changes another factory",
      () => `${say()} FREE ${tell(f, free)}`,
    );
    set.forEach((p, i) => (delete p.output, Object.assign(p, old[i])));
  }
  // Machines stop because of what nothing takes. Then each connected output is as much as what comes in after it, and the sizes stay.
  if (r.problems.some((q) => q.stays)) {
    stopped++;
    const now = work(plan, sources);
    for (const p of plan.places) {
      if (r.runs[p.id] > 1e-3) rule(now.copies[p.id].copies === r.copies[p.id].copies, "a machine goes away because it stops", () => `${p.id} ${say()}`);
      for (const [item, rate] of of(p).piece.net) {
        const out = plan.links.filter((l) => l.from === p.id && l.item === item),
          made = rate * now.runs[p.id],
          taken = out.reduce((sum, l) => sum + (now.flows[l.id] ?? 0), 0);
        if (rate > 0 && out.length && item !== p.output?.item)
          rule(Math.abs(made - taken) < 0.02 + 1e-3 * made, "an output is more than what comes in", () => `${p.id} ${item}: ${made} and ${taken} ${say()} NOW ${tell(f, now)}`);
      }
    }
  }
  // The order of the places and the lines decides only which of two equal sources does the work.
  const other = work({ ...plan, places: [...plan.places].reverse(), links: [...plan.links].reverse() }, sources, { stops: false }),
    same = (some) => {
      const [a, b] = [r, other].map(({ runs }) => some.reduce((sum, p) => sum + runs[p.id], 0));
      return Math.abs(a - b) < 1e-3 * (1 + a);
    };
  rule(same(plan.places) && same(set) && plan.places.every((p) => !p.output || same([p])), "the order changes the result", () => `${say()} OTHER ${tell(f, other)}`);
}
// A loop that nothing starts stops what comes after it. The page names the place, and the item that is enough to start it.
{
  const sources = new Map(),
    plan = { places: [], links: [] },
    add = (id, s) => {
      const p = { id, source: s.key, at: [0, 0, 0], turns: 0 };
      sources.set(s.key, s);
      plan.places.push(p);
      return p;
    },
    oil = Item.of("Desc_LiquidOil"),
    [plastic, unpack, pack] = [
      add("plastic", source(usualMachine(Item.of("Desc_Plastic")))),
      add("unpack", source(machinesFor(oil, true)[0])),
      add("pack", source(machinesFor(Item.of("Desc_PackagedOil"), true)[0])),
    ],
    told = () => {
      giveWork(plan, sources);
      return says(work(plan, sources), plastic).filter((t) => t.includes("loop"));
    };
  connect(plan, sources, unpack, plastic, oil);
  connect(plan, sources, unpack, pack, oil);
  connect(plan, sources, pack, unpack, Item.of("Desc_PackagedOil"));
  const ask = "Packager: Packaged Oil is in a loop that uses all that it makes. Connect another source of Crude Oil to it.";
  check(told().join() === `Refinery: Plastic can't run, because ${ask}`, `an end after a loop: ${told()}`);
  plastic.output = { item: Item.of("Desc_Plastic"), rate: 40 };
  check(told().join() === `Refinery: Plastic makes only 0 of 40 Plastic/min, because ${ask}`, `an output after a loop: ${told()}`);
  connect(plan, sources, add("well", mineSource(mineKey(oil))), pack, oil);
  check(!told().length && work(plan, sources).reached.plastic > 0.999, `a loop with another source: ${told()}`);
}
// Each output that is set and also goes to the storage is made in full, also if one is made from the other. Half of the wire goes to the storage, as
// at a splitter, so there is enough for 3.75 of the 5 stators.
{
  const sources = new Map([[STORAGE, storageSource()]]),
    plan = { places: [{ id: "s", source: STORAGE, at: [0, 0, 0], turns: 0 }], links: [] },
    [store] = plan.places,
    add = (item, rate) => {
      const s = source(usualMachine(item)),
        p = { id: item.key, source: s.key, at: [0, 0, 0], turns: 0, output: { item, rate } };
      sources.set(s.key, s);
      plan.places.push(p);
      connect(plan, sources, p, store, item);
      return p;
    },
    [pipe, wire, stator] = [add(Item.of("Desc_SteelPipe"), 40), add(Item.of("Desc_Wire"), 60), add(Item.of("Desc_Stator"), 5)];
  connect(plan, sources, pipe, stator, Item.of("Desc_SteelPipe"));
  connect(plan, sources, wire, stator, Item.of("Desc_Wire"));
  const { flows } = work(plan, sources),
    stored = Object.fromEntries(plan.links.filter((l) => l.to === "s").map((l) => [l.item, Math.round(flows[l.id] * 100) / 100]));
  check(
    JSON.stringify(stored) ===
      JSON.stringify(
        new ItemMap([
          [Item.of("Desc_SteelPipe"), 28.75],
          [Item.of("Desc_Wire"), 30],
          [Item.of("Desc_Stator"), 3.75],
        ]),
      ),
    `what goes to the storage: ${JSON.stringify(stored)}`,
  );
  // It takes parts that a sink refuses, but no fluids.
  {
    const maker = {
        ...storageSource(),
        key: "waste",
        piece: {
          ...storageSource().piece,
          net: new ItemMap([[Item.of("Desc_NuclearWaste"), 50]]),
          ports: [{ id: "o", out: true, pipe: false, at: [0, 1, 0], end: ["", ""], items: [Item.of("Desc_NuclearWaste")], most: 60 }],
        },
      },
      some = new Map([
        [STORAGE, storageSource()],
        ["waste", maker],
      ]),
      plan = {
        places: [
          { id: "w", source: "waste", at: [0, 0, 0], turns: 0, limit: 1 },
          { id: "s", source: STORAGE, at: [0, 0, 0], turns: 0 },
        ],
        links: [],
      };
    connect(plan, some, ...plan.places, Item.of("Desc_NuclearWaste"));
    giveWork(plan, some);
    const { flows } = work(plan, some);
    check(plan.links.length === 1 && Math.abs(flows[plan.links[0].id] - 50) < 0.01, `waste that goes to the storage: ${JSON.stringify(flows)}`);
  }
  check(sinksIt(sources.get(STORAGE), Item.of("Desc_NuclearWaste")) && !sinksIt(sources.get(STORAGE), Item.of("Desc_Water")), "the storage takes all parts, and no fluids");
}
console.log(COUNT, "random factories", JSON.stringify(seen));
finish("The random factories keep to the numbers");
