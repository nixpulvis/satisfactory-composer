// What a machine has left over goes in before the water of a pump. The junction for that has its place first, and a pipe with nothing in it is not
// there at all.
import { isFluid } from "satisfactory-blueprint-viewer/plan";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineSource } from "../src/mines.ts";
import { SPREAD } from "../src/outposts.ts";
import { connect, fill, giveWork, idle, leaveIdle, work } from "../src/plan.ts";
import { LEAST } from "../src/strands.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, tidy } from "./looks.mjs";

const all = new Map(),
  get = (key) => {
    const s = all.get(key) ?? mineSource(key) ?? machineSource(key);
    if (s) all.set(key, s);
    return s;
  },
  choose = (i) => (RAW.includes(i) ? get(mineKey(i)) : usualRecipe(i) && get(machineKey(usualRecipe(i)))),
  /** The whole line for an item, with all that fill brings. */
  lineOf = (item, rate, spread = SPREAD.usual) => {
    const end = { id: "end", source: get(machineKey(usualRecipe(item))).key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate } },
      plan = { places: [end], links: [], spread };
    fill(plan, all, end, choose);
    giveWork(plan, all);
    return plan;
  },
  pumped = (plan) => plan.links.find((l) => l.to === "end" && l.item === "Desc_Water" && mineOf(plan.places.find((p) => p.id === l.from).source)),
  empty = (strands) => strands.filter((l) => isFluid(l.item) && !(l.flow > LEAST));
let pipes = 0;

for (const spread of [SPREAD.least, SPREAD.usual, SPREAD.most]) {
  // The aluminum of a Cooling System leaves all the water that its Blender needs.
  for (const rate of [6, 40]) {
    const name = `${rate} Cooling Systems, step ${spread}`,
      plan = lineOf("Desc_CoolingSystem", rate, spread),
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
      plan = lineOf("Desc_CoolingSystem", rate, spread),
      other = { id: "other", source: get(machineKey("Recipe_Alternate_WetConcrete")).key, x: 0, y: 0, z: 0, turn: 0, limit: 0.2 };
    plan.places.push(other);
    connect(
      plan,
      all,
      plan.places.find((p) => !mineOf(p.source) && plan.links.some((l) => l.from === p.id && l.to === "end" && l.item === "Desc_Water")),
      other,
      "Desc_Water",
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
    pipes += found.strands.filter((l) => isFluid(l.item)).length;
  }
}
// What starts a loop stays, with all that it needs: Dark Matter gets back all of its Dark Energy, but only once it runs.
{
  const plan = lineOf("Desc_IonizedFuel", 50),
    { length } = plan.places;
  leaveIdle(plan, all, new Set(["end"]));
  check(plan.places.length === length, "Ionized Fuel: a part that starts a loop is gone");
}
finish(`Priority junctions have room, and ${pipes} pipes have something in them.`);
