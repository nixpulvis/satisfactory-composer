// What a machine has left over goes in before the water of a pump. The junction for that has its place first, and a pipe with nothing in it is not
// there at all.
import { Item } from "satisfactory-engine/factory";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineSource } from "../src/mines.ts";
import { SPREAD } from "../src/outposts.ts";
import { connect, fill, giveWork, idle, leaveIdle, makeRoom, work } from "../src/plan.ts";
import { LEAST } from "../src/strands.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, ports, tidy } from "./looks.mjs";

const all = new Map(),
  get = (key) => {
    const s = all.get(key) ?? mineSource(key) ?? machineSource(key);
    if (s) all.set(key, s);
    return s;
  },
  choose = (i) => (RAW.includes(i) ? get(mineKey(i)) : usualMachine(i) && get(machineKey(usualMachine(i)))),
  /** The whole line for an item, with all that fill brings. */
  lineOf = (item, rate, spread = SPREAD.usual) => {
    const end = { id: "end", source: get(machineKey(usualMachine(item))).key, x: 0, y: 0, z: 0, turn: 0, output: { item, rate } },
      plan = { places: [end], links: [], spread };
    fill(plan, all, end, choose);
    giveWork(plan, all);
    return plan;
  },
  pumped = (plan) => plan.links.find((l) => l.to === "end" && l.item === Item.of("Desc_Water") && mineOf(plan.places.find((p) => p.id === l.from).source)),
  empty = (strands) => strands.filter((l) => Item.of(l.item).isFluid && !(l.flow > LEAST));
let pipes = 0;

for (const spread of [SPREAD.least, SPREAD.usual, SPREAD.most]) {
  // The aluminum of a Cooling System leaves all the water that its Blender needs.
  for (const rate of [6, 40]) {
    const name = `${rate} Cooling Systems, step ${spread}`,
      plan = lineOf(Item.of("Desc_CoolingSystem"), rate, spread),
      pump = pumped(plan);
    check(pump && idle(plan, all, work(plan, all)).has(pump.id), `${name}: the pump is needed`);
    // A person can still have such a pump in a plan.
    tidy(plan, all, work(plan, all));
    const r = work(plan, all),
      found = waysOf(plan, all, r);
    check(!found.ways.has(pump.id) && !empty(found.strands).length, `${name}: a pipe has nothing in it`);
    looks(plan, all, r, name, found);
    leaveIdle(plan, all, new Set(["end"]));
    check(!pumped(plan), `${name}: it brings a pump that nothing needs`);
    check(!work(plan, all).problems.length, `${name}: ${JSON.stringify(work(plan, all).problems)}`);
  }
  // Another machine takes a part of that water, and the pump gives the rest. The nitrogen goes in right above the junction.
  for (const rate of [20, 40]) {
    const name = `${rate} Cooling Systems with a pump, step ${spread}`,
      plan = lineOf(Item.of("Desc_CoolingSystem"), rate, spread),
      other = { id: "other", source: get("machine:Recipe_Alternate_WetConcrete").key, x: 0, y: 0, z: 0, turn: 0, limit: 0.2 };
    plan.places.push(other);
    connect(
      plan,
      all,
      plan.places.find((p) => !mineOf(p.source) && plan.links.some((l) => l.from === p.id && l.to === "end" && l.item === Item.of("Desc_Water"))),
      other,
      Item.of("Desc_Water"),
    );
    fill(plan, all, other, choose);
    giveWork(plan, all);
    leaveIdle(plan, all, new Set(["end", "other"]));
    tidy(plan, all, work(plan, all));
    const r = work(plan, all),
      found = waysOf(plan, all, r),
      pump = pumped(plan);
    check(r.flows[pump?.id] > 1, `${name}: the pump gives nothing`);
    check(
      found.joins.some((j) => j.pipe && j.rest.includes(pump?.id)),
      `${name}: no priority junction`,
    );
    looks(plan, all, r, name, found);
    pipes += found.strands.filter((l) => l.item.isFluid).length;
  }
}
// Silica that is left over goes in before new silica, wherever the person puts the blueprints.
{
  let seed = 5;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n,
    [SOLUTION, SCRAP, SILICA, INGOT] = [Item.of("Desc_AluminaSolution"), Item.of("Desc_AluminumScrap"), Item.of("Desc_Silica"), Item.of("Desc_AluminumIngot")];
  for (let n = 0; n < 400; n++) {
    const [solution, scrap, silica, ingot] = [SOLUTION, SCRAP, SILICA, INGOT].map((item) => ({
        id: item.key,
        source: get(machineKey(usualMachine(item))).key,
        x: random(20) * 8,
        y: 0,
        z: random(20) * 8,
        turn: random(4),
      })),
      plan = { places: [solution, scrap, silica, ingot], links: [], manual: true };
    ingot.output = { item: INGOT, rate: 240 };
    connect(plan, all, solution, scrap, SOLUTION);
    connect(plan, all, scrap, ingot, SCRAP);
    connect(plan, all, solution, ingot, SILICA);
    connect(plan, all, silica, ingot, SILICA);
    makeRoom(plan, all, work(plan, all).copies);
    const found = waysOf(plan, all, work(plan, all));
    check(found.joins.length === 1, `silica ${n}: ${found.joins.length} Priority Mergers`);
    ports(found, `silica ${n}`);
  }
}
// What starts a loop stays, with all that it needs: Dark Matter gets back all of its Dark Energy, but only once it runs.
{
  const plan = lineOf(Item.of("Desc_IonizedFuel"), 50),
    { length } = plan.places;
  leaveIdle(plan, all, new Set(["end"]));
  check(plan.places.length === length, "Ionized Fuel: a part that starts a loop is gone");
}
finish(`Priority junctions have room, and ${pipes} pipes have something in them.`);
