// Where an output goes to several places, its belt parts as at a Conveyor Splitter, whatever takes the item. So each random factory here must do the same
// with splitters of the person at all those outputs. For more of them: COUNT=3000 SEED=2 node checks/splits.mjs
import { Item } from "satisfactory-engine/factory";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { junctionSource } from "../src/junctions.ts";
import { DEPOT, SINK, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { check, finish } from "./looks.mjs";

const ORE = Item.of("Desc_OreIron"),
  INGOT = Item.of("Desc_IronIngot"),
  ROD = Item.of("Desc_IronRod"),
  MINE = mineKey(ORE),
  /** What each machine makes from the item of the one before it. */
  MACHINES = [
    [MINE, undefined, ORE],
    ["machine:Recipe_IngotIron", ORE, INGOT],
    ["machine:Recipe_IronPlate", INGOT, Item.of("Desc_IronPlate")],
    ["machine:Recipe_IronRod", INGOT, ROD],
    ["machine:Recipe_Screw", ROD, Item.of("Desc_IronScrew")],
  ],
  TAKERS = [STORAGE, STORAGE, DEPOT, SINK],
  sources = new Map([
    [MINE, mineSource(MINE)],
    ...MACHINES.slice(1).map(([k]) => [k, machineSource(k)]),
    ...[STORAGE, DEPOT].map((k) => [k, storageSource(k)]),
    [SPLITTER, junctionSource(SPLITTER)],
    [SINK, sinkSource()],
  ]);
let seed = +(process.env.SEED ?? 1);
const random = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647),
  maybe = (p) => random() < p,
  pick = (list) => list[Math.floor(random() * list.length)];

/** Who takes what from whom: [place, its source, its numbers, the place before it, the item]. Each output has at most three. */
function factory() {
  const limited = maybe(0.6),
    rows = [["m", MINE, limited ? { limit: pick([1, 1, 2]), clock: 1 } : {}]],
    grow = (from, item, depth) => {
      const n = pick([1, 2, 2, 3]);
      for (let i = 0; i < n; i++) {
        const next = MACHINES.filter(([, into]) => into === item),
          id = `p${rows.length}`;
        if (depth < 3 && next.length && maybe(0.6)) {
          const [source, , out] = pick(next),
            numbers = {
              ...(maybe(0.3) && { limit: pick([1, 2, 3]) }),
              ...(maybe(0.3) && { clock: pick([0.5, 1]) }),
              ...(maybe(0.15) && { output: { item: out, rate: pick([10, 30, 60]) } }),
            };
          rows.push([id, source, numbers, from, item]);
          grow(id, out, depth + 1);
        } else if (depth < 3 && maybe(0.25)) {
          // What comes to a container can go on from it.
          rows.push([id, STORAGE, maybe(0.2) ? { full: true } : {}, from, item]);
          grow(id, item, depth + 1);
        } else if (maybe(0.85)) rows.push([id, pick(TAKERS), maybe(0.15) ? { full: true } : {}, from, item]);
      }
    };
  grow("m", ORE, 0);
  return rows;
}
function plan(rows, isPlaced) {
  const p = { places: [], links: [] },
    put = (id, source, q = {}) => p.places.push({ id, source, at: [p.places.length * 100, 0, 0], turns: 0, ...q }),
    at = (id) => p.places.find((q) => q.id === id);
  for (const [id, source, { full, ...q }] of rows) put(id, source, { ...q, ...(full && source !== SINK && { full }) });
  for (const [id, , , from, item] of rows) {
    if (!from) continue;
    const beside = rows.filter((q) => q[3] === from),
      splitter = `s ${from}`;
    if (isPlaced && beside.length > 1) {
      if (!at(splitter)) {
        put(splitter, SPLITTER);
        connect(p, sources, at(from), at(splitter), item);
      }
      connect(p, sources, at(splitter), at(id), item);
    } else connect(p, sources, at(from), at(id), item);
  }
  giveWork(p, sources);
  return p;
}
const COUNT = +(process.env.COUNT ?? 400);
for (let n = 0; n < COUNT; n++) {
  const rows = factory(),
    [now, wanted] = [false, true].map((isPlaced) => {
      const p = plan(rows, isPlaced),
        r = work(p, sources);
      return rows.map(([id, , , from]) => (from ? p.links.filter((l) => l.to === id).reduce((sum, l) => sum + r.flows[l.id], 0) : (r.runs[id] ?? 0)));
    }),
    wrong = now.findIndex((v, i) => Math.abs(v - wanted[i]) > 0.01 + 1e-3 * Math.abs(v));
  check(
    wrong < 0,
    `random ${n}: ${rows[wrong]?.[0]} gets ${now[wrong]?.toFixed(2)}, and ${wanted[wrong]?.toFixed(2)} with splitters: ${rows.map(([id, source, q, from], i) => `${from ?? ""}>${id} ${source.replace(/.*Recipe_|mine:Desc_/, "").split(" ")[0]} ${JSON.stringify(q)} ${now[i].toFixed(1)}/${wanted[i].toFixed(1)}`).join("; ")}`,
  );
}
finish(`${COUNT} random factories do the same with splitters of the person`);
