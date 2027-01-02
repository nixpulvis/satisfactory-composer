// Ends without a number share what the machines before them make as a splitter does: each belt gets the same, and what one can't take goes to the
// others. What has a number of its own gets its part first. The answers here are worked out without the page.
import { Item } from "satisfactory-engine/factory";
import { machineSource } from "../src/machines.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { connect, giveWork, work } from "../src/plan.ts";
import { STORAGE, storageSource } from "../src/sinks.ts";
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
  sources = new Map([[MINE, mineSource(MINE)], ...[SMELTER, PLATES, RODS, SCREWS].map((k) => [k, machineSource(k)]), [STORAGE, storageSource(STORAGE)]]);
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
/** places: by their ids, the source and the numbers. links: "from to". What comes to each place is the result. */
function run(places, links) {
  const plan = { places: Object.entries(places).map(([id, [source, q]], i) => ({ id, source, at: [i * 100, 0, 0], turns: 0, ...q })), links: [] },
    at = (id) => plan.places.find((p) => p.id === id),
    makes = { [MINE]: ORE, [SMELTER]: INGOT, [PLATES]: Item.of("Desc_IronPlate"), [RODS]: ROD, [SCREWS]: Item.of("Desc_IronScrew") };
  for (const l of links) {
    const [a, b] = l.split(" "),
      wrong = connect(plan, sources, at(a), at(b), makes[at(a).source]);
    if (wrong) throw new Error(`${l}: ${wrong}`);
  }
  giveWork(plan, sources);
  const r = work(plan, sources);
  return { plan, r, to: (id) => plan.links.reduce((n, l) => n + (l.to === id ? (r.flows[l.id] ?? 0) : 0), 0) };
}
const near = (a, b) => Math.abs(a - b) < 0.01 + 1e-4 * Math.abs(b),
  same = (what, now, wanted) =>
    check(now.length === wanted.length && now.every((v, i) => near(v, wanted[i])), `${what}: ${now.map((v) => +v.toFixed(2))}, not ${wanted.map((v) => +v.toFixed(2))}`);

// The plan of the person who asked for this: two smelters make 40/min. Plates and rods each get 20/min, with the screws behind the rods, without
// them, and with them on standby. A count behind the rods that takes less leaves the rest to the plates.
{
  const line = (screws, standby) =>
      run(
        {
          m: [MINE],
          a: [SMELTER, { limit: 2, clock: 2 / 3 }],
          c: [PLATES, atMost(4)],
          r: [RODS],
          ...(screws && { w: [SCREWS, { ...screws, ...(standby && { standby: true }) }] }),
          k: [STORAGE],
        },
        ["m a", "a c", "a r", ...(screws ? ["r w", "w k"] : []), "r k", "c k"],
      ),
    gets = (f) => [f.to("c"), f.to("r")];
  same("with the screws", gets(line(atMost(10))), [20, 20]);
  same("without the screws", gets(line()), [20, 20]);
  same("with the screws on standby", gets(line(atMost(10), true)), [20, 20]);
  same("one Screw constructor takes 10/min, and the plates get the rest", gets(line(atMost(1))), [30, 10]);
  same("and on standby it holds nothing back", gets(line(atMost(1), true)), [20, 20]);
  same("the screws make 80/min", [line(atMost(10)).to("k")], [13.333 + 80]);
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
    };
  places.a = [SMELTER, { limit: pick([1, 2, 3, 4]), clock: pick([0.5, 2 / 3, 1]) }];
  links.push("m a");
  const rate = 30 * places.a[1].limit * places.a[1].clock,
    top = Array.from({ length: pick([2, 2, 3]) }, () => (random() < 0.4 ? rods("a") : end("a", pick([PLATES, RODS])))),
    wanted = new Map(),
    give = (rate, some) =>
      even(
        rate,
        some.map((q) => q.wants),
      ).forEach((v, i) => {
        wanted.set(some[i].id, v);
        if (some[i].below) give(v, some[i].below);
      });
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
