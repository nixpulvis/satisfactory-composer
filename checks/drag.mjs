// The connections while a person drags a card: they stay in place, or go with the card. They jump to another place only if they must, and never back and forth.
import { labelsOf, memory, settle, wiresOf } from "../src/wires.ts";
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
  texts = 0,
  drops = 0,
  drags = 0;
// The zoom of the graph makes the steps of the pointer fractions.
const ZOOM = 0.87,
  /** More than this is a jump. */
  FAR = 12;
for (const { runs, boxes, places, links } of productionLines()) {
  const wide = new Map(runs.filter((r) => r.wide).map((r) => [r.id, r.wide]));
  places.forEach((id, n) => {
    // Out and back, with a hand that is not steady. Each card goes in one direction, because all of them take minutes. With the word all, it does all.
    const ways = [[1, 0], [0, 1], [-1, 0.6], [0.3, -1]]; // prettier-ignore
    for (const [dx, dy] of process.argv[2] === "all" ? ways : [ways[n % 4]]) {
      const last = memory(),
        own = runs.filter((_, i) => links[i].from === id || links[i].to === id),
        at = (t) => {
          const [mx, my] = [(Math.round(dx * t) + (t % 2)) / ZOOM, (Math.round(dy * t) - (t % 3)) / ZOOM],
            shift = ([x, y]) => [x + mx, y + my];
          return {
            boxes: boxes.map((b, i) => (i === n ? { ...b, x: b.x + mx, y: b.y + my } : b)),
            runs: runs.map((r, i) => ({ ...r, from: links[i].from === id ? shift(r.from) : r.from, to: links[i].to === id ? shift(r.to) : r.to })),
          };
        };
      let old = wiresOf(runs, boxes, undefined, last),
        spots = labelsOf(old, wide, boxes, last);
      const kept = new Map([...old].filter(([i]) => !own.some((r) => r.id === i))),
        been = new Map();
      for (let k = 1; k <= 160; k++) {
        const now = at(k < 80 ? k : 160 - k),
          paths = wiresOf(now.runs, now.boxes, kept, last),
          text = labelsOf(paths, wide, now.boxes, last);
        for (const { id: i } of own) {
          steps++;
          corners += sharp(paths.get(i));
          if (apart(old.get(i), paths.get(i)) > FAR) {
            jumps++;
            const was = been.get(i);
            if (was && k - was.k < 8 && apart(was.path, paths.get(i)) < FAR) back++;
            been.set(i, { k, path: old.get(i) });
          }
          if (wide.has(i) && Math.hypot(text.get(i)[0] - spots.get(i)[0], text.get(i)[1] - spots.get(i)[1]) > FAR) texts++;
        }
        [old, spots] = [paths, text];
        // The person lets go of the card.
        if (k === 80) {
          drags++;
          const { turns, texts } = last,
            end = settle(now.runs, now.boxes, { turns: new Map(turns), texts: new Map(texts) });
          if (runs.some((r) => apart(paths.get(r.id), end.get(r.id)) > FAR)) drops++;
        }
      }
    }
  });
}
check(steps > 5000, `only ${steps} steps`);
check(jumps < steps / 200, `the connections jump ${jumps} times in ${steps} steps`);
check(back <= steps / 10000, `the connections jump back and forth ${back} times in ${steps} steps`);
check(corners <= steps / 1000, `the connections have ${corners} sharp corners in ${steps} steps`);
check(texts < steps / 200, `the rates jump ${texts} times in ${steps} steps`);
check(drops < drags / 3, `the connections jump at the end of ${drops} of ${drags} drags`);
finish(
  `The connections stay in place: ${jumps} jumps in ${steps} steps of a drag, ${back} of them back. ${corners} sharp corners. ${texts} jumps of a rate. ${drops} of ${drags} drags end with new ways.`,
);
