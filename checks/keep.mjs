// What a person arranged by hand in an outpost stays. Random factories, with outposts in outposts: Here moves only what is on its level, with each
// outpost in it as one piece, and so does a blueprint that gets larger. For more of them: COUNT=300 SEED=5 node checks/keep.mjs
import { Item } from "satisfactory-engine/factory";
import { pieceOf } from "../src/piece.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { addOutpost, keepPlaces, outpostOf, outpostsIn, placesIn } from "../src/outposts.ts";
import { fill, giveWork, inSpots, makeRoom, makersOf, snap, spacesOf, withoutSpots, work } from "../src/plan.ts";
import { reflow } from "../src/reflow.ts";
import { filled } from "../src/stack.ts";
import { check, finish } from "./looks.mjs";
import { textOf } from "./maps.mjs";

const COUNT = +(process.env.COUNT ?? 25);
let seed = +(process.env.SEED ?? 1);
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  int = (n) => Math.floor(random() * n),
  one = (list) => list[int(list.length)];
const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]));
for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
const spots = (places, [x, y, z] = [0, 0, 0]) => JSON.stringify(places.map((p) => [p.id, p.at[0] - x, p.at[1] - y, p.at[2] - z, p.turns, p.stack])),
  /** What is in an outpost, measured from the first blueprint in it. */
  shape = (plan, id) => {
    const own = placesIn(plan, id);
    return own.length ? spots(own, own[0].at) : "";
  },
  /** The pairs that stand in each other. */
  pairs = (plan, copies) => {
    const boxes = plan.places.map((p) => [p.id, filled(p, all.get(p.source), copies[p.id].copies)]);
    return boxes.flatMap(([a, p], i) =>
      boxes.slice(i + 1).flatMap(([b, q]) => ([0, 1, 2].every((k) => p.min[k] < q.max[k] - 0.1 && q.min[k] < p.max[k] - 0.1) ? [a + " " + b] : [])),
    );
  };
let presses = 0,
  mixed = 0,
  moves = 0;
for (let n = 0; n < COUNT; n++) {
  const item = one([Item.of("Desc_Motor"), Item.of("Desc_Rotor"), Item.of("Desc_Stator")]),
    end = { id: "end", source: makersOf(item, all.values())[0].key, at: [0, 0, 0], turns: 0, output: { item, rate: 5 + int(20) } },
    plan = { places: [end], links: [], outposts: [], spread: int(5) },
    levels = () => [undefined, ...plan.outposts.map((o) => o.id)];
  fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
  giveWork(plan, all);
  for (let i = 0; i < 4; i++) addOutpost(plan, one(levels())).spread = int(5);
  for (const p of plan.places) {
    const level = one(levels());
    if (level) p.in = level;
  }
  const r = work(plan, all),
    run = () => {
      reflow({ key: "", plan, sources: all, result: r });
      keepPlaces(plan);
    };
  run();
  for (let press = 0; press < 4; press++) {
    for (let i = 0; i < 3; i++) {
      const p = one(plan.places);
      Object.assign(p, { at: [p.at[0] + 8 * (int(31) - 15), p.at[1], p.at[2] + 8 * (int(31) - 15)], turns: int(4) });
      if (int(3) === 0) p.stack = { rows: 1 + int(3), floors: 1 + int(2), ...(int(2) && { auto: true }) };
      snap(p, all.get(p.source));
    }
    const level = one(levels().filter((id) => placesIn(plan, id).length)),
      inner = outpostsIn(plan, level),
      others = level ? plan.places.filter((p) => !placesIn(plan, level).includes(p)) : [],
      was = [spots(others), ...inner.map((o) => shape(plan, o.id))],
      spread = int(5);
    Object.assign(outpostOf(plan, level) ?? plan, { spread, reflow: "level" });
    run();
    presses++;
    const direct = plan.places.filter((p) => p.in === level).map((p) => p.id),
      close = pairs(plan, r.copies).filter((q) => q.split(" ").some((id) => direct.includes(id)));
    check(!close.length, `factory ${n}, Here in ${level ?? "the factory"} at step ${spread}: these stand in each other: ${close}`);
    const now = [spots(others), ...inner.map((o) => shape(plan, o.id))];
    check(now[0] === was[0], `factory ${n}, Here in ${level} at step ${spread}: something outside moved`);
    check(now.slice(1).join() === was.slice(1).join(), `factory ${n}, Here in ${level ?? "the factory"} at step ${spread}: an outpost changed inside`);
  }
  // Where Reflow is off, what is directly there stays also with + Nested. What is in an outpost there gets an order, unless it is off in it too.
  for (let press = 0; press < 4; press++) {
    for (const o of [plan, ...plan.outposts]) o.fixed = int(2) === 0;
    for (let i = 0; i < 3; i++) {
      const p = one(plan.places);
      Object.assign(p, { at: [p.at[0] + 8 * (int(31) - 15), p.at[1], p.at[2] + 8 * (int(31) - 15)], turns: int(4) });
      snap(p, all.get(p.source));
    }
    const level = one(levels().filter((id) => placesIn(plan, id).length)),
      here = [level, ...outpostsIn(plan, level).map((o) => o.id)],
      direct = (id) => plan.places.filter((p) => p.in === id),
      still = here.filter((id) => (outpostOf(plan, id) ?? plan).fixed),
      // The plan has one place on the ground, but an outpost can move as one piece.
      look = () => still.map((id) => (id && direct(id).length ? spots(direct(id), ["x", "y", "z"].map((k) => direct(id)[0][k])) : spots(direct(id)))).join(), // prettier-ignore
      others = level ? plan.places.filter((p) => !placesIn(plan, level).includes(p)) : [],
      was = [spots(others), look(), spots(plan.places)],
      meant = pairs(plan, r.copies),
      name = `factory ${n}, + Nested in ${level ?? "the plan"} with Reflow off in ${still.map((id) => id ?? "the plan")}`;
    (outpostOf(plan, level) ?? plan).reflow = "all";
    const rates = withoutSpots(plan);
    run();
    check(withoutSpots(plan) === rates, `${name}: a new order changed more than the places`);
    check(textOf(inSpots(plan, all, r)) === textOf(work(plan, all)), `${name}: the result for the new places is another one`);
    check(spots(others) === was[0], `${name}: something outside moved`);
    check(look() === was[1], `${name}: something moved where Reflow is off`);
    if (still.length === here.length) check(spots(plan.places) === was[2], `${name}: it is off everywhere, and something moved`);
    else if (still.length && spots(plan.places) !== was[2]) mixed++;
    const left = pairs(plan, r.copies).filter((q) => !meant.includes(q));
    check(!left.length, `${name}: these stand in each other: ${left}`);
  }
  for (const o of [plan, ...plan.outposts]) delete o.fixed;
  // One blueprint gets larger. It can move what is on its way, but it takes no outpost apart.
  for (let i = 0; i < 4; i++) {
    const { id } = one(plan.places),
      before = spacesOf(plan, all, r.copies),
      copies = { ...r.copies, [id]: { ...r.copies[id], copies: r.copies[id].copies * 3 + 2 } },
      kept = plan.outposts.filter((o) => !placesIn(plan, o.id).some((p) => p.id === id)),
      was = kept.map((o) => shape(plan, o.id)),
      old = spots(plan.places),
      meant = pairs(plan, r.copies);
    makeRoom(plan, all, copies, before);
    if (spots(plan.places) !== old) moves++;
    check(kept.every((o, i) => shape(plan, o.id) === was[i]), `factory ${n}: ${id} gets larger, and an outpost without it changed inside`); // prettier-ignore
    const left = pairs(plan, copies).filter((q) => !meant.includes(q));
    check(!left.length, `factory ${n}: ${id} gets larger, and these stand in each other: ${left}`);
  }
}
check(mixed > COUNT / 4, `only ${mixed} times an outpost got an order while others stayed`);
check(moves > COUNT / 4, `only ${moves} blueprints that got larger moved something`);
finish(`Outposts keep what is in them: Here ${presses} times, and ${moves} times something made room.`);
