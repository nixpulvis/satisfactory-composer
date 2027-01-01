// The texts of the connections in the graph: none covers a card, an input, an output or another text, and it is clear whose text each one is.
import { Item } from "satisfactory-engine/factory";
import { CARD } from "../src/plan.ts";
import { labelsOf, wideOf, wiresOf } from "../src/wires.ts";
import { computerPlan, productionLines } from "./lines.mjs";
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

// Two lines go to a card from the lower right, above two other cards. None of them first goes around the card on the left.
{
  const boxes = [[370, 52, 168], [79, 257, 170], [458, 287, 140]].map(([x, y, h]) => ({ x, y, w: 274, h })), // prettier-ignore
    runs = [
      { id: "pipe", out: "c", into: "a1", from: [732, 347], to: [370, 112] },
      { id: "wire", out: "w", into: "a2", from: [700, 520], to: [370, 153], wide: 38 },
    ],
    left = Math.min(...[...wiresOf(runs, boxes).values()].flat().map(([x]) => x));
  check(left > 300, `a line in a narrow gap goes out to ${left}`);
}

// The same two lines, while the card, or the one that makes the wire, is in many places. Without a crossing, only one of them can be the outer one, thus they never change places.
{
  let places = 0,
    crossings = 0;
  const parts = (path) => path.slice(1).map((q, i) => [0, 1].map((k) => [Math.min(q[k], path[i][k]), Math.max(q[k], path[i][k])])),
    meet = (a, b) => [0, 1].every((k) => a[k][0] <= b[k][1] && a[k][1] >= b[k][0]);
  for (const wire of [-60, 0, 25, 60])
    for (const lower of [0, 150])
      for (let x = 310; x <= 430; x += 20)
        for (let y = -60; y <= 60; y += 3) {
          const boxes = [[x, y, 168], [79, 257, 170], [458, 287, 140], [426 + wire, 460 + lower, 130]].map(([x, y, h]) => ({ x, y, w: 274, h })), // prettier-ignore
            [pipe, other] = [
              ...wiresOf(
                [
                  { id: "pipe", out: "c", into: "a1", from: [732, 347], to: [x, y + 60] },
                  { id: "wire", out: "w", into: "a2", from: [700 + wire, 520 + lower], to: [x, y + 101], wide: 38 },
                ],
                boxes,
              ).values(),
            ].map(parts);
          places++;
          if (pipe.some((p) => other.some((q) => meet(p, q)))) crossings++;
        }
  check(!crossings, `two lines side by side cross in ${crossings} of ${places} places`);
}

// A card lies on another one and covers a part of it. The line from its output goes straight down across the other card, not around it.
{
  const boxes = [[291, 0, 168], [193, 69, 170], [504, 378, 140]].map(([x, y, h]) => ({ x, y, w: 274, h })), // prettier-ignore
    [path] = wiresOf([{ id: "steel", out: "a", into: "b", from: [467, 130], to: [504, 439] }], boxes).values();
  check(path.length === 4, `the line off a card on another one has ${path.length - 2} corners`);
}

// After Arrange, also with loops and in very large lines, no line hides another one. Where they are straight out of a card, a short piece can be shared:
// at one input, that is the space for four lines side by side.
{
  let loops = 0;
  const parts = (path) => path.slice(1).map((q, i) => [0, 1].map((k) => [Math.min(q[k], path[i][k]), Math.max(q[k], path[i][k])])),
    // How long two parts lie on each other, if they go in the same direction.
    shared = (p, q) =>
      Math.max(
        ...[0, 1].map((k) =>
          p[k][0] === p[k][1] && q[k][0] === q[k][1] && Math.abs(p[k][0] - q[k][0]) < 5 ? Math.min(p[1 - k][1], q[1 - k][1]) - Math.max(p[1 - k][0], q[1 - k][0]) : 0,
        ),
      );
  for (const { name, runs, boxes } of [
    ...productionLines(),
    ...productionLines([Item.of("Desc_Battery"), Item.of("Desc_ModularFrameFused"), Item.of("Desc_MotorLightweight"), Item.of("Desc_PressureConversionCube")]),
    computerPlan(false),
    computerPlan(true),
  ]) {
    const paths = new Map([...wiresOf(runs, boxes)].map(([id, path]) => [id, parts(path)]));
    runs.forEach((r, i) => {
      if (r.to[0] < r.from[0]) loops++;
      for (const o of runs.slice(i + 1)) {
        // Two lines of one output can go together, but not if only one of them brings something: the dashes of the other would not show.
        const joined = r.out === o.out || r.into === o.into;
        if (joined && r.idle === o.idle) continue;
        const most = Math.max(...paths.get(r.id).flatMap((p) => paths.get(o.id).map((q) => shared(p, q))));
        check(most <= (joined ? 70 : 40), `${name}: ${r.id} and ${o.id} lie on each other for ${Math.round(most)}`);
      }
    });
  }
  check(loops > 5, `only ${loops} loops`);
}

// A plan as a person put it, and after Arrange. The loop goes around its two machines, and Arrange puts them in one column. The water does not go close past another card.
for (const tidy of [false, true]) {
  const { name, runs, boxes, places } = computerPlan(tidy),
    paths = wiresOf(runs, boxes),
    [plastic, rubber, residual] = ["plastic", "rubber", "residual"].map((id) => boxes[places.indexOf(id)]);
  if (tidy) {
    check(plastic.x === rubber.x && rubber.y - plastic.y - plastic.h < 30, `${name}: the loop is not in one column`);
    const left = Math.min(...boxes.map((b) => b.x)),
      first = places.filter((_, i) => boxes[i].x === left);
    check(first.sort().join() === "oil,ore,pump", `${name}: the first column has ${first}`);
  }
  check(
    paths.get("Rubber rubber to plastic").some(([, y]) => y < plastic.y) && paths.get("Plastic plastic to rubber").some(([, y]) => y > rubber.y + rubber.h),
    `${name}: the loop does not go around its machines`,
  );
  const water = paths.get("Water pump to fuel"),
    beside = paths.get("Water pump to residual").at(-1);
  // The two lines of the pump go up together. If this one passed below the other input, the two would draw a large box.
  check(
    !water.slice(1).some(([x], i) => x === water[i][0] && x > boxes[places.indexOf("pump")].x + 400 && Math.max(water[i][1], water[i + 1][1]) > beside[1] + 1),
    `${name}: the two lines of the pump draw a box`,
  );
  water.slice(1).forEach(([x, y], i) => {
    const [top, end] = [Math.min(y, water[i][1]), Math.max(y, water[i][1])],
      gap = Math.max(residual.x - x, x - residual.x - residual.w);
    if (x === water[i][0] && top < residual.y + residual.h && end > residual.y) check(gap > 22, `${name}: the water goes past a card at a distance of ${gap}`);
  });
  texts(name, runs, boxes);
}

// Whole production lines, after Arrange.
for (const { name, runs, boxes } of productionLines()) texts(name, runs, boxes);
check(count > 40, `only ${count} texts`);
finish(`The ${count} texts in the graph are clear.`);
