// What joins two outposts goes around all others. On the ground it leaves its own outpost, and a resource line begins and ends at the edges. The
// outposts stand as the page puts them, at each step of the slider, and where a person could drag them.
import { pieceOf } from "../src/piece.ts";
import { Item } from "satisfactory-engine/factory";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { EDGE, addOutpost, keepPlaces, outpostOf, pathTo, placesIn } from "../src/outposts.ts";
import { fill, giveWork, makersOf, work } from "../src/plan.ts";
import { reflow } from "../src/reflow.ts";
import { within } from "../src/router.ts";
import { space } from "../src/stack.ts";
import { DECK } from "../src/ways.ts";
import { check, finish, looks } from "./looks.mjs";

const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]));
/** The numbers of this check are for a Miner Mk.2. */
const mine = (item) => mineKey(item, "normal", "MinerMk2");
for (const i of RAW) all.set(mine(i), mineSource(mine(i)));
let lines = 0,
  belts = 0,
  slowest = 0;

/** A factory with an outpost for each list of items, with what makes them. Names with a slash are in the outpost before it. */
function factory(item, rate, groups, miner = "MinerMk2") {
  const end = { id: "end", source: makersOf(item, all.values())[0].key, at: [0, 0, 0], turns: 0, output: { item, rate } },
    plan = { places: [end], links: [], outposts: [] },
    made = new Map();
  fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mine(i)) : makersOf(i, all.values())[0]));
  giveWork(plan, all);
  for (const [name, items] of Object.entries(groups)) {
    const o = addOutpost(plan, made.get(name.split("/").slice(0, -1).join("/"))?.id);
    o.name = name;
    made.set(name, o);
    for (const p of plan.places) if (items.some((i) => all.get(p.source).piece.net.get(i) > 0)) p.in = o.id;
  }
  for (const p of plan.places) p.source = p.source.replace("MinerMk2", miner);
  return { plan, r: work(plan, all) };
}
/** The edges of an outpost. */
function edges({ plan, r }, id) {
  const b = placesIn(plan, id).map((p) => space(p, all.get(p.source), r.copies[p.id].copies));
  return { min: [0, 2].map((k) => Math.min(...b.map((q) => q.min[k])) - EDGE), max: [0, 2].map((k) => Math.max(...b.map((q) => q.max[k])) + EDGE) };
}
function lay(f, name) {
  const { plan, r } = f,
    start = performance.now(),
    found = reflow({ key: "", plan, sources: all, result: r }),
    place = new Map(plan.places.map((p) => [p.id, p])),
    holds = (o, id) => pathTo(plan, place.get(id).in).includes(o),
    outposts = plan.outposts.filter((o) => placesIn(plan, o.id).length).map((o) => ({ o, ...edges(f, o.id) }));
  slowest = Math.max(slowest, performance.now() - start);
  for (const l of found.strands) {
    const { path, resourceLine } = found.ways.get(l.id);
    if (pathTo(plan, place.get(l.from).in).at(-1) !== pathTo(plan, place.get(l.to).in).at(-1)) belts++;
    for (const { o, min, max } of outposts) {
      const [a, b] = [l.from, l.to].map((id) => holds(o, id));
      if (a && b) continue;
      const long = (y) => path.slice(1).reduce((sum, q, i) => sum + (path[i][1] === q[1] && y(q[1]) ? within([path[i][0], path[i][2]], [q[0], q[2]], min, max, -0.1) : 0), 0),
        through = a || b ? 0 : long(() => true);
      check(through < 0.1, `${name}: ${l.item.name} from ${l.from} to ${l.to} goes ${Math.round(through)} m through ${o.name}`);
    }
  }
  for (const u of found.resourceLines) {
    lines++;
    const link = found.strands.find((l) => l.id === u.links[0]);
    for (const { o, min, max } of outposts) {
      if (holds(o, link.from) && holds(o, link.to)) continue;
      // The deck itself is wider than its middle, except at the edge where it ends.
      u.path.slice(1).forEach((q, i, rest) => {
        const ends = (i === 0 && holds(o, link.from)) || (i === rest.length - 1 && holds(o, link.to)),
          over = within(u.path[i], q, min, max, ends ? -0.1 : DECK.wide / 2 - 0.1);
        check(
          over < 0.1,
          `${name}: the resource line from ${outpostOf(plan, u.from)?.name ?? u.from} to ${outpostOf(plan, u.to)?.name ?? u.to} is ${Math.round(over)} m over ${o.name}${process.env.DEBUG ? JSON.stringify([u.path, min, max, i]) : ""}`,
        );
      });
    }
    for (const [id, [x, z]] of [
      [u.from, u.path[0]],
      [u.to, u.path.at(-1)],
    ]) {
      // prettier-ignore
      const at = outposts.find(({ o }) => o.id === id);
      if (at) check([0, 1].some((k) => [at.min[k], at.max[k]].some((v) => Math.abs(v - [x, z][k]) < 0.1)), `${name}: a resource line does not end at the edge of ${at.o.name}, but at ${[x, z]}`); // prettier-ignore
    }
  }
  looks(plan, all, r, name, found);
}

const motor = {
    Iron: [Item.of("Desc_IronIngot"), Item.of("Desc_OreIron")],
    Steel: [Item.of("Desc_SteelIngot"), Item.of("Desc_Coal"), Item.of("Desc_SteelPipe")],
    Copper: [Item.of("Desc_CopperIngot"), Item.of("Desc_OreCopper"), Item.of("Desc_Wire")],
    Rotors: [Item.of("Desc_Rotor"), Item.of("Desc_IronScrew"), Item.of("Desc_IronRod")],
  },
  // The same, with one in another one.
  nested = { ...motor, "Steel/Pipes": [Item.of("Desc_SteelPipe")], "Rotors/Screws": [Item.of("Desc_IronScrew")] };
for (const [kind, groups] of Object.entries({ motor, nested }))
  for (const rate of [10, 40])
    for (let spread = 0; spread < 5; spread++) {
      const f = factory(Item.of("Desc_Motor"), rate, groups);
      for (const o of [f.plan, ...f.plan.outposts]) o.spread = spread;
      lay(f, `${kind} with ${rate}/min, step ${spread}`);
      if (spread !== 2) continue;
      // Each outpost in the way of the others: in the middle of all, and the rest around it.
      keepPlaces(f.plan);
      const top = f.plan.outposts.filter((o) => !o.in);
      top.forEach((middle, n) => {
        const spots = [[0, 0], [-560, 0], [560, 0], [0, 560]]; // prettier-ignore
        [middle, ...top.filter((o) => o !== middle)].forEach((o, i) => {
          const { min } = edges(f, o.id),
            by = [0, 1].map((k) => Math.round((spots[i][k] - min[k]) / 8) * 8);
          for (const p of placesIn(f.plan, o.id)) p.at = [p.at[0] + by[0], p.at[1], p.at[2] + by[1]];
        });
        for (const p of f.plan.places.filter((p) => !p.in)) p.at = [0, p.at[1], -400 - 200 * f.plan.places.filter((q) => !q.in).indexOf(p)];
        const boxes = top.map((o) => edges(f, o.id));
        check(boxes.every((a, i) => boxes.slice(i + 1).every((b) => [0, 1].some((k) => a.max[k] <= b.min[k] || b.max[k] <= a.min[k]))), `${kind} with ${rate}/min, ${middle.name} in the middle: the outposts of this check overlap`); // prettier-ignore
        lay(f, `${kind} with ${rate}/min, ${middle.name} in the middle`);
      });
    }
// A Miner Mk.1 needs more nodes, thus the outposts have other sizes.
const SLOW = "MinerMk1";
for (const i of RAW) all.set(mineKey(i, "normal", SLOW), mineSource(mineKey(i, "normal", SLOW)));
// The tightest step: the edge of an outpost leaves room for a deck to what is next to it.
for (const [kind, groups] of Object.entries({ motor, nested }))
  for (const [miner, rates] of Object.entries({ [SLOW]: [20, 30, 40, 70], MinerMk2: [15, 30, 80] }))
    for (const rate of rates) {
      const f = factory(Item.of("Desc_Motor"), rate, groups, miner);
      for (const o of [f.plan, ...f.plan.outposts]) o.spread = 0;
      lay(f, `${kind} with ${rate}/min and ${miner}, step 0`);
    }
check(lines > 50, `only ${lines} resource lines`);
finish(`${lines} resource lines and ${belts} belts between outposts go around the others. The slowest factory took ${(slowest / 1000).toFixed(1)} s.`);
