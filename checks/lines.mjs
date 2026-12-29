// Whole production lines as cards and connections of the graph, from the blueprints of the example and from single machines, after Tidy up.
import { itemName, pieceOf } from "satisfactory-blueprint-viewer/plan";
import { EXAMPLES, exampleBlueprint } from "../src/example/index.ts";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { CARD, cardHeight, fill, layout, makersOf, work } from "../src/plan.ts";
import { wideOf } from "../src/wires.ts";

const blueprints = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }])),
  machines = new Map(),
  get = (key) => {
    if (!machines.has(key)) machines.set(key, mineSource(key) ?? machineSource(key));
    return machines.get(key);
  };
for (const i of RAW) blueprints.set(mineKey(i), mineSource(mineKey(i)));

export function productionLines(items = ["Desc_Motor", "Desc_Computer", "Desc_ModularFrameHeavy", "Desc_AluminumIngot"]) {
  const all = [];
  for (const item of items)
    for (const [kind, sources, choose] of [
      ["blueprints", blueprints, (i) => (RAW.includes(i) ? blueprints.get(mineKey(i)) : makersOf(i, blueprints.values())[0])],
      ["machines", machines, (i) => (RAW.includes(i) ? get(mineKey(i)) : usualRecipe(i) && get(machineKey(usualRecipe(i))))],
    ]) {
      const end = { id: "end", source: choose(item).key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate: 7 } },
        plan = { places: [end], links: [] };
      fill(plan, sources, end, choose);
      const r = work(plan, sources);
      layout(plan, sources, r, undefined);
      const boxes = plan.places.map((p) => ({ x: p.node[0], y: p.node[1], w: CARD.w, h: cardHeight(plan, sources, r, p.id) })),
        side = (id, i, out) => {
          const p = plan.places.findIndex((q) => q.id === id),
          { net } = sources.get(plan.places[p].source).piece,
          row = Object.keys(net).filter((k) => net[k] > 0 === out).indexOf(i); // prettier-ignore
          return [boxes[p].x + (out ? CARD.w : 0), boxes[p].y + CARD.head + CARD.row * (row + 0.5)];
        },
        runs = plan.links.map((l) => ({
          id: `${itemName(l.item)} ${l.from} to ${l.to}`,
          out: `${l.from} ${l.item}`,
          into: `${l.to} ${l.item}`,
          from: side(l.from, l.item, true),
          to: side(l.to, l.item, false),
          wide: plan.links.some((q) => q !== l && q.item === l.item && (q.from === l.from || q.to === l.to)) ? wideOf("112.5") : undefined,
        }));
      all.push({ name: `${itemName(item)} from ${kind}`, runs, boxes, places: plan.places.map((p) => p.id), links: plan.links });
    }
  return all;
}
