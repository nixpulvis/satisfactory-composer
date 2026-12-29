// Large factories, where one belt or pipe is not enough for a connection.
import { isFluid, itemName, markFor, pieceOf } from "satisfactory-blueprint-viewer/plan";
import { EXAMPLES, exampleBlueprint } from "../src/example/index.ts";
import { SPREAD, arrange } from "../src/arrange.ts";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineSource } from "../src/mines.ts";
import { fill, makersOf, work } from "../src/plan.ts";
import { space } from "../src/stack.ts";
import { waysOf } from "../src/ways.ts";
import { check, finish, looks, near } from "./looks.mjs";

// More than one belt can carry: the copies stand in more rows or floors, and each part has a belt of its own to what it joins.
{
  const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }]));
  for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
  let more = 0;
  for (const [start, rate] of [
    ["Iron Rod", 3000],
    ["Screws", 6000],
    ["Reinforced Plate", 200],
    ["Rotor", 150],
    ["Plastic", 900],
    ["Aluminum Ingot", 1800],
  ]) {
    // For one part: node checks/belts.mjs Screws
    if (process.argv[2] && process.argv[2] !== start) continue;
    const s = [...all.values()].find((q) => q.name.startsWith(start)),
      item = Object.keys(s?.piece.net ?? {}).find((i) => s.piece.net[i] > 0),
      end = { id: "end", source: s?.key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate } },
      plan = { places: [end], links: [] };
    check(s, `${start}: not in the example`);
    fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
    for (const way of [undefined, "belt"])
      for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
        const name = `${rate} of ${start}, ${way ?? "with resource lines"}, step ${spread}`;
        plan.spread = spread;
        for (const l of plan.links) l.way = way;
        arrange(plan, all, work(plan, all));
        const r = work(plan, all),
          found = waysOf(plan, all, r),
          { strands } = found,
          used = new Map();
        // fill brings no pump where some of the water comes back, and the page says that. All other problems are about the belts.
        const wrong = r.problems.filter((q) => !q.text.includes("comes back to it"));
        check(!wrong.length, `${name}: ${JSON.stringify(wrong)}`);
        for (const l of plan.links) {
          const own = strands.filter((q) => q.of === l.id);
          check(
            near(
              own.reduce((sum, q) => sum + q.flow, 0),
              r.flows[l.id],
            ),
            `${name}: the belts of ${itemName(l.item)} do not carry everything`,
          );
          if (own.length > 1) more++;
          for (const q of own)
            for (const key of [`${q.from} ${q.fromPort} ${q.fromGate}`, `${q.to} ${q.toPort} ${q.toGate}`])
              used.set(key, { item: l.item, flow: (used.get(key)?.flow ?? 0) + q.flow });
        }
        for (const { item, flow } of used.values()) check(markFor(flow - 0.1, isFluid(item)), `${name}: ${flow} of ${itemName(item)} on one belt`);
        looks(plan, all, r, name, found);
      }
  }
  check(process.argv[2] || more > 50, `only ${more} connections have more than one belt`);
}

// The most compact layout stays compact if the connections have many belts: this one has more than 40.
if (!process.argv[2] || process.argv[2] === "machines") {
  const all = new Map(RAW.map((i) => [mineKey(i), mineSource(mineKey(i))])),
    machine = (item) => {
      const key = machineKey(usualRecipe(item));
      if (!all.has(key)) all.set(key, machineSource(key));
      return all.get(key);
    },
    item = "Desc_IronPlateReinforced",
    end = { id: "end", source: machine(item).key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate: 500 } },
    plan = { places: [end], links: [] };
  fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : machine(i)));
  const [least, usual] = [SPREAD.least, SPREAD.usual].map((spread) => {
    plan.spread = spread;
    arrange(plan, all, work(plan, all));
    const r = work(plan, all),
      boxes = plan.places.filter((p) => !mineOf(p.source)).map((p) => space(p, all.get(p.source), r.copies[p.id].copies)),
      [w, l] = [0, 2].map((k) => Math.max(...boxes.map((b) => b.max[k])) - Math.min(...boxes.map((b) => b.min[k])));
    if (spread === SPREAD.least) looks(plan, all, r, "500 of Reinforced Iron Plate, single machines");
    return w * l;
  });
  check(least < usual / 3, `single machines: the most compact layout has ${least} m², and the usual one ${usual} m²`);
}

finish("Each belt and each pipe of the large factories is fast enough");
