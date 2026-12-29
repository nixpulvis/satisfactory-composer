// The texts of the connections in the graph: none covers a card, an input, an output or another text, and it is clear whose text each one is.
import { CARD } from "../src/plan.ts";
import { labelsOf, memory, settle, wideOf, wiresOf } from "../src/wires.ts";
import { productionLines } from "./lines.mjs";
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

// Two lines go through a narrow gap above a card after a drag. The lower one turns up right beside the other one, and does not first go around the card.
{
  const boxes = [[370, 52, 168], [79, 257, 170], [458, 287, 140]].map(([x, y, h]) => ({ x, y, w: 274, h })), // prettier-ignore
    runs = [
      { id: "pipe", out: "c", into: "a1", from: [732, 347], to: [370, 112] },
      { id: "wire", out: "w", into: "a2", from: [700, 520], to: [370, 153], wide: 38 },
    ],
    last = memory();
  wiresOf(runs, boxes, undefined, last);
  last.turns.get("wire").at = [757, 243, 333];
  last.turns.get("pipe").at = [746, 250, 74];
  const left = Math.min(
    ...settle(runs, boxes, last)
      .get("pipe")
      .map(([x]) => x),
  );
  check(left > 300, `a line in a narrow gap goes out to ${left}`);
}

// Whole production lines, after Tidy up.
for (const { name, runs, boxes } of productionLines()) texts(name, runs, boxes);
check(count > 40, `only ${count} texts`);
finish(`The ${count} texts in the graph are clear.`);
