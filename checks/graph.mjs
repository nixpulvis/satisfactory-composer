// The texts of the connections in the graph: none covers a card, an input, an output or another text, and it is clear whose text each one is.
import { itemName, pieceOf } from "satisfactory-blueprint-viewer/plan";
import { EXAMPLES, exampleBlueprint } from "../src/example/index.ts";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { CARD, cardHeight, fill, layout, makersOf, work } from "../src/plan.ts";
import { labelsOf, wideOf, wiresOf } from "../src/wires.ts";
import { check, finish } from "./looks.mjs";

let count = 0;
/** Look at the texts of these connections between cards. */
function texts(name, runs, boxes) {
  const paths = wiresOf(runs, boxes),
    wide = new Map(runs.filter((r) => r.wide).map((r) => [r.id, r.wide])),
    at = labelsOf(paths, wide, boxes),
    list = [...at].map(([id, [x, y]]) => ({ id, x0: x - wide.get(id) / 2, x1: x + wide.get(id) / 2, y0: y - 10.5, y1: y + 10.5 })),
    hits = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  count += list.length;
  list.forEach((t, i) => {
    for (const b of boxes) check(!hits(t, { x0: b.x - 9, x1: b.x + b.w + 9, y0: b.y, y1: b.y + b.h }), `${name}: the text of ${t.id} covers a card`);
    for (const o of list.slice(i + 1)) check(!hits(t, o), `${name}: the texts of ${t.id} and ${o.id} are in one place`);
    const [x, y] = at.get(t.id);
    for (const [o, path] of paths)
      if (o !== t.id)
        check(
          !path
            .slice(1)
            .some((q, k) =>
              hits(
                { x0: x, x1: x, y0: y, y1: y },
                { x0: Math.min(q[0], path[k][0]) - 5, x1: Math.max(q[0], path[k][0]) + 5, y0: Math.min(q[1], path[k][1]) - 5, y1: Math.max(q[1], path[k][1]) + 5 },
              ),
            ),
          `${name}: the text of ${t.id} is also on ${o}`,
        );
  });
}

// One output to two inputs. The card beside it is almost at the same height, thus the line to it has no other long part.
for (const gap of [CARD.gap, 110])
  for (const dy of [0, 8, 40]) {
    const boxes = [[0, 0], [CARD.w + gap, dy], [CARD.w + gap, dy - 200]].map(([x, y]) => ({ x, y, w: CARD.w, h: 130 })), // prettier-ignore
      run = (id, to) => ({ id, out: "a", into: id, from: [CARD.w, 61], to: [to.x, to.y + 61], wide: wideOf("120") });
    texts(`two inputs, ${dy} lower, ${gap} apart`, [run("near", boxes[1]), run("far", boxes[2])], boxes);
    // The same, from two outputs to one input.
    const turned = ({ from, to, id, wide }) => ({ id, wide, into: "a", out: id, from: [-to[0], to[1]], to: [-from[0], from[1]] });
    texts(`two outputs, ${dy} lower, ${gap} apart`, [turned(run("near", boxes[1])), turned(run("far", boxes[2]))], boxes.map((b) => ({ ...b, x: -b.x - b.w }))); // prettier-ignore
  }

// Whole production lines, from the blueprints of the example and from single machines, after Tidy up.
const blueprints = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }])),
  machines = new Map(),
  get = (key) => {
    if (!machines.has(key)) machines.set(key, mineSource(key) ?? machineSource(key));
    return machines.get(key);
  };
for (const i of RAW) blueprints.set(mineKey(i), mineSource(mineKey(i)));
for (const item of ["Desc_Motor", "Desc_Computer", "Desc_ModularFrameHeavy", "Desc_AluminumIngot"])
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
    texts(`${itemName(item)} from ${kind}`, runs, boxes);
  }
check(count > 40, `only ${count} texts`);
finish(`The ${count} texts in the graph are clear.`);
