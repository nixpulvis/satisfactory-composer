// Finds the lines of the connections in the graph: around the cards, and apart from each other. They have the router of the belts.
import { findWay, meets, within, type Area, type Other, type Vec2 } from "./router.ts";

export interface Run {
  id: string;
  /** The output and the input that it joins. Two lines at the same one can share their way. */
  out: string;
  into: string;
  from: Vec2;
  to: Vec2;
  /** The width of its text, if it shows one. */
  wide?: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The first and the last part, straight out of a card, the distance to a card, and the distance between two lines. */
const STUB = 14,
  CLEAR = 9,
  ROOM = 9,
  /** How far beside another line a line turns. */
  BESIDE = 12,
  /** A bend starts this far before its corner. */
  CORNER = 12;
/** The height of a text, how far the square of an input or an output stands out of its card, and the least space around a text. */
const TEXT = 21,
  SQUARE = 9,
  AIR = 3,
  /** A text goes to another place only if that is better by this much. */
  STAY = 40;
/** About the width of a text in the graph. */
export const wideOf = (text: string) => 14 + 8 * text.length;

/** Where the lines and their texts were the last time. With it, they stay there for as long as they can. */
export interface Memory {
  /** For each line, the places of its parts between the two ends: along x, along y, along x, and so on. */
  turns: Map<string, { from: Vec2; to: Vec2; at: number[] }>;
  /** For each text, the part of the line that it is on, how far along that part, and how many parts the line had. */
  texts: Map<string, { part: number; along: number; parts: number }>;
}
export const memory = (): Memory => ({ turns: new Map(), texts: new Map() });
/** A line takes a new way only if that is shorter by this much. The price of a corner, and of a unit in a card or in another line. */
const GAIN = 60,
  TURN = 24,
  HIT = 40,
  /** A line that is there can be a little nearer to a card or to another line than a new one. Thus it does not go back and forth at the limit. */
  NEAR = 4;

const crosses = (p: Vec2, q: Vec2, o: Other, near = NEAR) => meets([p[0], 0, p[1]], [q[0], 0, q[1]], { ...o, room: ROOM - near });
const lay = (path: Vec2[]) => path.slice(1).map(([x, y], i): Other => ({ from: [path[i][0], 0, path[i][1]], to: [x, 0, y], room: ROOM, over: 1 }));
/** If two lines can't share their way. */
const strange = (a: Run, b: Run) => a !== b && a.out !== b.out && a.into !== b.into;

/** Without the points at which the line goes straight on. */
const cornersOnly = (path: Vec2[]) => {
  const l: Vec2[] = [];
  for (const p of path) {
    if (l.length && l.at(-1)![0] === p[0] && l.at(-1)![1] === p[1]) continue;
    const [a, b] = l.slice(-2);
    if (b && ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]))) l.pop();
    l.push(p);
  }
  return l;
};
/** The line with its parts at these places. */
const pathOf = (from: Vec2, to: Vec2, at: number[]) => {
  const path: Vec2[] = [from];
  at.forEach((v, i) => path.push(i % 2 ? [at[i - 1], v] : [v, i ? at[i - 1] : from[1]]));
  if (at.length) path.push([at.at(-1)!, to[1]]);
  path.push(to);
  return path;
};
/** The places of the parts of a line, which can then get other ends. A straight line has one, if its new ends are not at the same height. */
const turnsOf = (path: Vec2[], from: Vec2, to: Vec2) => {
  const at = cornersOnly(path)
    .slice(1, -1)
    .map((p, i) => p[i % 2]);
  if (at.length % 2 === 0) at.pop();
  return at.length || from[1] === to[1] ? at : [(from[0] + to[0]) / 2];
};

/** The way of each line. Those in kept stay where they are, and the others stay near the places in the memory, which this brings up to date. */
export function wiresOf(runs: Run[], boxes: Box[], kept = new Map<string, Vec2[]>(), last = memory()): Map<string, Vec2[]> {
  const areas = boxes.map(({ x, y, w, h }): Area => ({ min: [x, y], max: [x + w, y + h] })),
    /** The parts of each line that the others keep away from. */
    laid = new Map<string, Other[]>(),
    othersOf = (r: Run) => runs.filter((o) => strange(o, r)).flatMap((o) => laid.get(o.id)!),
    // Where lines share an output, each one has its text at its input, and the other way round. The line is straight there, as long as the text needs.
    ends = (r: Run): [Vec2, Vec2] => {
      const long = r.wide ? SQUARE + r.wide + 2 * AIR + CORNER : STUB,
        [splits, joins] = [runs.some((o) => o !== r && o.out === r.out), runs.some((o) => o !== r && o.into === r.into)],
        free = (x0: number, x1: number, y: number) => !boxes.some((b) => b.x < x1 + CLEAR && b.x + b.w > x0 - CLEAR && b.y < y + CLEAR && b.y + b.h > y - CLEAR),
        [[x0, y0], [x1, y1]] = [r.from, r.to];
      let [a, b] = [STUB, STUB];
      if (splits && x1 - x0 >= long + 2 * STUB && free(x1 - long, x1 - CLEAR - 1, y1)) b = long;
      if (joins && x1 - x0 >= b + long + STUB && free(x0 + CLEAR + 1, x0 + long, y0)) a = long;
      return [
        [x0 + a, y0],
        [x1 - b, y1],
      ];
    },
    far = (r: Run) => Math.abs(r.to[0] - r.from[0]) + Math.abs(r.to[1] - r.from[1]) + (r.to[0] < r.from[0] ? 1e5 : 0),
    all = new Map(kept),
    /** What a line costs as it is, and how much of that is because it is in a card or in another line. */
    priceOf = (r: Run, path: Vec2[], others: Other[], near = NEAR) => {
      const [a, b] = ends(r),
        // The first and the last part are always there, in the space of their own cards.
        inner = path.map(([x, y], i): Vec2 => (i ? (i === path.length - 1 ? [x - STUB, y] : [x, y]) : [x + STUB, y]));
      let [long, hits] = [0, 0];
      for (let i = 1; i < inner.length; i++) {
        const [p, q] = [inner[i - 1], inner[i]];
        long += Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + (i > 1 ? TURN : 0);
        for (const c of areas) hits += within(p, q, c.min, c.max, CLEAR - near);
        for (const o of others) hits += crosses(p, q, o, near);
      }
      // A text needs a long part at its end.
      const short = path.length > 2 ? Math.max(0, a[0] - path[1][0]) + Math.max(0, path.at(-2)![0] - b[0]) : 0;
      return { hits, price: long + 2 * short + HIT * hits };
    },
    /** No way is shorter than this. */
    least = (r: Run) => Math.abs(r.to[0] - r.from[0]) + Math.abs(r.to[1] - r.from[1]),
    tight = (r: Run) => r.to[0] > r.from[0] && r.to[0] - r.from[0] <= 2 * STUB,
    /** Takes each place for a turn that makes the line cheaper. */
    tryAll = (r: Run, start: number[], others: Other[], fits: (v: number, i: number) => number = (v) => v) => {
      let at = start;
      const look = (at: number[]) => {
          const path = cornersOnly(pathOf(r.from, r.to, at));
          return { path, at, ...priceOf(r, path, others) };
        },
        result = {
          best: look(at),
          attempt(i: number, places: number[]) {
            for (const v of places) {
              const now = look(at.with(i, fits(v, i)));
              if (now.price < result.best.price - 0.01) ((result.best = now), (at = now.at));
            }
          },
          /** Two bends need room for their curves. Without it, the step between two parts goes away, if there is enough space beside it. So does a larger one that makes the line much longer. */
          even() {
            const tryAt = (i: number, v: number, gain: number) => {
              if (v === at[i]) return;
              // The cheap test first: the length alone.
              const p = pathOf(r.from, r.to, at.with(i, fits(v, i)));
              if (p.slice(1).reduce((n, q, j) => n + Math.abs(q[0] - p[j][0]) + Math.abs(q[1] - p[j][1]), -2 * STUB) >= result.best.price - gain) return;
              const now = look(at.with(i, fits(v, i))),
                hits = (path: Vec2[]) => priceOf(r, path, others, 0).hits;
              if (now.price < result.best.price - gain && hits(now.path) <= hits(result.best.path)) ((result.best = now), (at = now.at));
            };
            for (let i = 0; i < at.length; i++)
              for (const v of [[r.from[1], ...at][i - 1], [...at, r.to[1]][i + 2]]) if (v !== undefined) tryAt(i, v, Math.abs(v - at[i]) < 2 * CORNER ? 0 : GAIN);
            // A line that makes a detour can turn earlier or later, beside any card or line. The router does not know all of these places, and it finds no way through a gap that is only just wide enough.
            for (let i = 0; i < at.length && result.best.price > least(r) + GAIN; i++) {
              const k = i % 2;
              const places = new Set([
                ...areas.flatMap(({ min, max }) => [min[k] - STUB, max[k] + STUB]),
                ...others.flatMap(({ from, to }) => [Math.min(from[2 * k], to[2 * k]) - BESIDE, Math.max(from[2 * k], to[2 * k]) + BESIDE]),
              ]);
              for (const v of places) tryAt(i, v, GAIN);
            }
          },
        };
      return result;
    },
    /** The line with the turns that it had. A turn stays, goes with one of the two cards, or goes just out of the way of a card. */
    hold = (r: Run, others: Other[]) => {
      const was = last.turns.get(r.id);
      // Between two cards that almost touch, there is only one place.
      if (tight(r)) return tryAll(r, [(r.from[0] + r.to[0]) / 2], others).best;
      if (!was?.at.length) return;
      const moves = [r.from, r.to].map((p, i) => [p[0] - [was.from, was.to][i][0], p[1] - [was.from, was.to][i][1]]),
        [low, high] = [r.from[0] + STUB, r.to[0] - STUB],
        n = was.at.length,
        // The first part goes out of the card, and the last one comes into the other card.
        fits = (v: number, i: number) => {
          if (i === 0) v = Math.max(v, low);
          return i === n - 1 ? Math.min(v, high) : v;
        };
      if (n === 1 && low > high) return;
      // When both cards move together, so does the line.
      const same = Math.abs(moves[0][0] - moves[1][0]) + Math.abs(moves[0][1] - moves[1][1]) < 0.01,
        line = tryAll(
          r,
          was.at.map((v, i) => fits(same ? v + moves[0][i % 2] : v, i)),
          others,
          fits,
        );
      for (let i = 0; i < n; i++)
        line.attempt(
          i,
          moves.map((m) => was.at[i] + m[i % 2]),
        );
      if (line.best.hits)
        for (let i = 0; i < n; i++)
          line.attempt(
            i,
            areas.flatMap(({ min, max }) => {
              const [k, v] = [i % 2, line.best.at[i]];
              return v > min[k] - CLEAR && v < max[k] + CLEAR ? [min[k] - CLEAR, max[k] + CLEAR] : [];
            }),
          );
      line.even();
      return line.best;
    };
  for (const r of runs) {
    const [a, b] = ends(r);
    laid.set(r.id, kept.has(r.id) ? lay(kept.get(r.id)!) : [...lay([r.from, a]), ...lay([b, r.to])]);
  }
  // The short ones first, because the long ones have more ways to go. What goes back comes last.
  const free = runs.filter((r) => !kept.has(r.id)).sort((a, b) => far(a) - far(b)),
    held = new Map<string, NonNullable<ReturnType<typeof hold>>>();
  // All lines that can stay do so, before any other one looks for a new way.
  for (const r of free) {
    const h = hold(r, []);
    if (h) laid.set(r.id, lay(h.path));
  }
  for (const r of free) {
    const h = hold(r, othersOf(r));
    if (!h) continue;
    held.set(r.id, h);
    laid.set(r.id, lay(h.path));
  }
  for (const r of free) {
    const others = othersOf(r),
      h = held.get(r.id),
      old = h && { ...h, ...priceOf(r, h.path, others) },
      set = (path: Vec2[], at: number[]) => {
        all.set(r.id, path);
        last.turns.set(r.id, { from: r.from, to: r.to, at });
      };
    if (old && (tight(r) || (!old.hits && old.price <= least(r) + GAIN))) {
      set(old.path, old.at);
      continue;
    }
    // The router takes two places that are almost the same as one, and then a line is not quite straight. Thus it works with whole numbers, and the line gets its exact ends after it.
    const [from, to] = ends(r).map(([x, y]): Vec2 => [Math.round(x), Math.round(y)]),
      way = findWay({
        ...{ from, to, before: [1, 0], after: [1, 0] },
        areas: areas.map(({ min, max }) => ({ min: [Math.floor(min[0]), Math.floor(min[1])], max: [Math.ceil(max[0]), Math.ceil(max[1])] })),
        price: () => HIT,
        clear: CLEAR,
        beside: [STUB, STUB + 12, STUB + 24, STUB + 36],
        corner: TURN,
        apart: HIT,
        others,
      }).map(([x, , y]): Vec2 => [x, y]),
      // The first and the last part belong to the line, thus a corner there is a corner of it.
      line = tryAll(r, turnsOf([[from[0] - STUB, from[1]], ...way, [to[0] + STUB, to[1]]], r.from, r.to), others);
    line.even();
    const now = line.best;
    // Where no way is clear, for example between two cards that almost touch, a new one must be much better.
    if (old && old.price <= now.price + (now.hits ? 10 * GAIN : GAIN)) {
      set(old.path, old.at);
      continue;
    }
    laid.set(r.id, lay(now.path));
    set(now.path, now.at);
  }
  return all;
}

/** The way of each line when no card moves any more. The lines stay, unless new ways for all of them have fewer crossings. */
export function settle(runs: Run[], boxes: Box[], last: Memory): Map<string, Vec2[]> {
  const crossings = (paths: Map<string, Vec2[]>) => {
      const parts = runs.map((r) => lay(paths.get(r.id)!));
      let n = 0;
      runs.forEach((r, i) => {
        const path = paths.get(r.id)!;
        // The ends of a line are in the space of their own cards.
        path.slice(1).forEach((q, k) => {
          const a: Vec2 = [path[k][0] + (k ? 0 : STUB), path[k][1]],
            b: Vec2 = [k === path.length - 2 ? q[0] - STUB : q[0], q[1]];
          for (const { x, y, w, h } of boxes) if (within(a, b, [x, y], [x + w, y + h], CLEAR - NEAR)) n++;
          for (let j = i + 1; j < runs.length; j++) if (strange(r, runs[j]) && parts[j].some((o) => crosses(path[k], q, o) > 0)) n++;
        });
      });
      return n;
    },
    stay = wiresOf(runs, boxes, undefined, last),
    n = crossings(stay);
  if (!n) return stay;
  const fresh = memory(),
    paths = wiresOf(runs, boxes, undefined, fresh);
  if (crossings(paths) >= n) return stay;
  last.turns = fresh.turns;
  return paths;
}

/** The middle of the text of each line: on the line, away from the cards, the other texts and the other lines. Near the middle of a long part, if that is free. */
export function labelsOf(paths: Map<string, Vec2[]>, wide: Map<string, number>, boxes: Box[], last = memory()): Map<string, Vec2> {
  const at = new Map<string, Vec2>(),
    parts = [...paths].flatMap(([id, path]) =>
      path.slice(1).map((q, i) => ({ id, x0: Math.min(path[i][0], q[0]), x1: Math.max(path[i][0], q[0]), y0: Math.min(path[i][1], q[1]), y1: Math.max(path[i][1], q[1]) })),
    );
  for (const [id, w] of wide) {
    const others = parts.filter((p) => p.id !== id);
    /** How much a text at this point covers. Nothing hides a text, thus two in one place are the worst. */
    const covers = ([x, y]: Vec2, space = AIR) => {
      const hits = (x0: number, y0: number, x1: number, y1: number, air = space) =>
        x0 < x + w / 2 + air && x1 > x - w / 2 - air && y0 < y + TEXT / 2 + air && y1 > y - TEXT / 2 - air;
      let v = 0;
      for (const [o, [ox, oy]] of at) if (hits(ox - wide.get(o)! / 2, oy - TEXT / 2, ox + wide.get(o)! / 2, oy + TEXT / 2)) v += 1e5;
      for (const b of boxes) if (hits(b.x - SQUARE, b.y, b.x + b.w + SQUARE, b.y + b.h)) v += 1e4;
      // On a part that another line shares, nobody can tell whose text it is.
      if (others.some((p) => x > p.x0 - 6 && x < p.x1 + 6 && y > p.y0 - 6 && y < p.y1 + 6)) v += 1e4;
      else if (others.some((p) => hits(p.x0, p.y0, p.x1, p.y1, 0))) v += 1e3;
      return v;
    };
    const path = paths.get(id)!,
      /** A point on a part, and its price: the middle of a long part is the best. */
      point = (part: number, along: number) => {
        const [[x0, y0], [x1, y1]] = [path[part], path[part + 1]],
          long = Math.abs(x1 - x0) + Math.abs(y1 - y0);
        return { long, q: [x0 + (x1 - x0) * along, y0 + (y1 - y0) * along] as Vec2, price: (Math.abs(along - 0.5) - 0.5) * long };
      };
    let best = Infinity,
      spot: Vec2 = [0, 0],
      place = { part: 0, along: 0.5, parts: path.length };
    // The place that it had is a little better than all others, and can be nearer to what is beside it. Thus the text does not go back and forth.
    const was = last.texts.get(id);
    if (was?.parts === path.length) {
      const { q, price } = point(was.part, was.along);
      [best, spot, place] = [price - STAY + covers(q, 0), q, was];
    }
    for (let part = 0; part < path.length - 1; part++) {
      const steps = Math.max(2, 2 * Math.ceil(point(part, 0).long / 8));
      for (let i = 0; i <= steps; i++) {
        const { q, price } = point(part, i / steps);
        // The cheap test first.
        if (price >= best) continue;
        const v = price + covers(q);
        if (v < best) [best, spot, place] = [v, q, { part, along: i / steps, parts: path.length }];
      }
    }
    last.texts.set(id, place);
    at.set(id, spot);
  }
  return at;
}
