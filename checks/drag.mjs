// The connections while a person drags a card. Where they are depends only on where the cards are, thus a small move of a card must be a small move of its lines.
import { labelsOf, wiresOf } from "../src/wires.ts";
import { productionLines } from "./lines.mjs";
import { check, finish } from "./looks.mjs";

/** How far the points of one line are from the other line, at the most. */
function apart(a, b) {
  const off = (p, q) =>
    Math.max(
      ...p.slice(1).flatMap((e, i) =>
        [0, 0.25, 0.5, 0.75, 1].map((t) => {
          const [x, y] = [p[i][0] + (e[0] - p[i][0]) * t, p[i][1] + (e[1] - p[i][1]) * t];
          return Math.min(
            ...q.slice(1).map((f, k) => {
              const g = q[k];
              return Math.hypot(x - Math.max(Math.min(f[0], g[0]), Math.min(Math.max(f[0], g[0]), x)), y - Math.max(Math.min(f[1], g[1]), Math.min(Math.max(f[1], g[1]), y)));
            }),
          );
        }),
      ),
    );
  return Math.max(off(a, b), off(b, a));
}

/** The corners that have no room for their curve on one side. A step between two long parts is no problem, because it is one smooth curve. */
function sharp(path) {
  const parts = path.slice(1).map((q, i) => [q[0] - path[i][0], q[1] - path[i][1]]),
    long = parts.map(([x, y]) => Math.abs(x) + Math.abs(y));
  return parts.filter(([x, y], i) => {
    // Not straight along x or y.
    if (x && y) return true;
    if (!i || i === parts.length - 1 || long[i] > 23.9) return false;
    const [[a, b], [c, d]] = [parts[i - 1], parts[i + 1]];
    return a * c + b * d < 0 || (i > 1 && long[i - 1] < 23.9);
  }).length;
}

let steps = 0,
  corners = 0,
  jumps = 0,
  back = 0,
  texts = 0;
/** More than this is a jump. */
const FAR = 12;
for (const { runs, boxes, places, links } of productionLines()) {
  const wide = new Map(runs.filter((r) => r.wide).map((r) => [r.id, r.wide]));
  places.forEach((id, n) => {
    // Out and back, with a hand that is not steady. Each card goes in one of four directions.
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0.6], [0.3, -1]][n % 4]; // prettier-ignore
    let old, before, spots;
    for (let k = 0; k <= 100; k++) {
      const [mx, my] = [Math.round((dx * k + (k % 2)) / 0.87), Math.round((dy * k - (k % 3)) / 0.87)],
        shift = ([x, y]) => [x + mx, y + my],
        now = boxes.map((b, i) => (i === n ? { ...b, x: b.x + mx, y: b.y + my } : b)),
        paths = wiresOf(
          runs.map((r, i) => ({ ...r, from: links[i].from === id ? shift(r.from) : r.from, to: links[i].to === id ? shift(r.to) : r.to })),
          now,
        ),
        text = labelsOf(paths, wide, now);
      for (const { id: i } of runs) {
        steps++;
        corners += sharp(paths.get(i));
        if (!old) continue;
        if (apart(old.get(i), paths.get(i)) > FAR) {
          jumps++;
          if (before && apart(before.get(i), paths.get(i)) < FAR) back++;
        }
        if (wide.has(i) && Math.hypot(text.get(i)[0] - spots.get(i)[0], text.get(i)[1] - spots.get(i)[1]) > FAR) texts++;
      }
      [before, old, spots] = [old, paths, text];
    }
  });
}
check(steps > 50000, `only ${steps} steps`);
check(jumps < steps / 300, `the connections jump ${jumps} times in ${steps} steps`);
check(back < steps / 1000, `the connections jump back and forth ${back} times in ${steps} steps`);
check(corners < steps / 400, `the connections have ${corners} sharp corners in ${steps} steps`);
check(texts < steps / 100, `the rates jump ${texts} times in ${steps} steps`);
finish(`The connections move with the cards: ${jumps} jumps in ${steps} steps of a drag, ${back} of them back. ${corners} sharp corners. ${texts} jumps of a rate.`);
