// Finds the lines of the connections in the graph: around the cards, and apart from each other. They have the router of the belts.
import { findWay, type Area, type Other, type Vec2 } from "./router.ts";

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
  CLEAR = 10,
  ROOM = 10,
  /** Another line can cross this near to a corner, because the two parts can still change places. */
  TRIM = 30,
  /** The price of a corner, and of a place where two lines cross. */
  TURN = 24,
  CROSS = 800,
  /** How far two lines in one place can move apart, and how far the end of a line goes on into its card. The first is no whole number, thus two lines are never exactly in one place then. */
  NUDGE = 12.5,
  DEEP = 50,
  /** A bend starts this far before its corner. */
  CORNER = 12;
/** The height of a text, how far the square of an input or an output stands out of its card, and the least space around a text. */
const TEXT = 21,
  SQUARE = 9,
  AIR = 3;
/** About the width of a text in the graph. */
export const wideOf = (text: string) => 14 + 8 * text.length;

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
/** The parts that another line should not cross. Near a corner, the two can still move out of the way of each other. */
const lay = (path: Vec2[], [from, to]: [Vec2, Vec2], trim = TRIM) =>
  path.slice(1).flatMap((q, i): Other[] => {
    const p = path[i],
      last = i === path.length - 2,
      k = p[0] === q[0] ? 1 : 0,
      up = q[k] > p[k] ? 1 : -1;
    let [a, b] = [i ? p[k] + up * trim : p[k], last ? q[k] : q[k] - up * trim];
    // The first and the last part keep their least length.
    if (!i) b = Math.max(b, Math.min(q[0], from[0]));
    if (last) a = Math.min(a, Math.max(p[0], to[0]));
    if ((b - a) * up <= 0) return [];
    return [{ from: k ? [p[0], 0, a] : [a, 0, p[1]], to: k ? [p[0], 0, b] : [b, 0, p[1]], room: ROOM, over: 1 }];
  });

/** How often two lines cross. */
const crossed = (a: Vec2[], b: Vec2[]) => {
  const between = (v: number, p: number, q: number) => v > Math.min(p, q) && v < Math.max(p, q);
  let n = 0;
  for (let i = 1; i < a.length; i++)
    for (let j = 1; j < b.length; j++) {
      const [p, q, s, t] = [a[i - 1], a[i], b[j - 1], b[j]],
        k = p[0] === q[0] ? 0 : 1;
      if (s[k] !== t[k] && between(p[k], s[k], t[k]) && between(s[1 - k], p[1 - k], q[1 - k])) n++;
    }
  return n;
};
/** How often two lines must cross, wherever the first one goes when the lines in one place move apart. */
const mustCross = (a: Vec2[], [from, to]: [Vec2, Vec2], b: Vec2[]) => {
  let least = Infinity;
  for (const x of [0.5, -NUDGE, NUDGE])
    for (const y of a.length > 4 ? [0.5, -NUDGE, NUDGE] : [0]) {
      if (!least) return 0;
      // The ends of the line stay, and the first and the last part keep their least length.
      const n = a.length - 1,
        moved = a.map((p, i): Vec2 => {
          if (!i || i === n) return p;
          return [
            i === 1 ? Math.max(p[0] + x, Math.min(p[0], from[0])) : i === n - 1 ? Math.min(p[0] + x, Math.max(p[0], to[0])) : p[0] + x,
            i === 1 || i === n - 1 ? p[1] : p[1] + y,
          ];
        });
      least = Math.min(least, crossed(moved, b));
    }
  return least;
};
/** How far a part of a line can move to the side: up to the next cards, and to the ends of the line. */
function limits(path: Vec2[], i: number, areas: Area[], [from, to]: [Vec2, Vec2]) {
  const [p, q] = [path[i], path[i + 1]],
    k = p[0] === q[0] ? 0 : 1,
    [low, high] = [Math.min(p[1 - k], q[1 - k]), Math.max(p[1 - k], q[1 - k])];
  let [min, max] = [-Infinity, Infinity];
  for (const c of areas) {
    if (c.max[1 - k] + CLEAR <= low || c.min[1 - k] - CLEAR >= high) continue;
    if (c.max[k] <= p[k]) min = Math.max(min, Math.min(p[k], c.max[k] + CLEAR));
    else if (c.min[k] >= p[k]) max = Math.min(max, Math.max(p[k], c.min[k] - CLEAR));
  }
  if (!k && i === 1) min = Math.max(min, Math.min(p[k], from[0]));
  if (!k && i === path.length - 3) max = Math.min(max, Math.max(p[k], to[0]));
  return [min, max];
}

/**
 * The way of each line. It depends only on where the cards are now, and not on how they came there.
 * Thus a small move of a card must not change which way is the best one: no two ways have the same price, and the lines always come in the same order.
 */
export function wiresOf(runs: Run[], boxes: Box[]): Map<string, Vec2[]> {
  // With whole numbers, no rounding decides between two ways, and no two places are almost the same.
  const whole = ([x, y]: Vec2): Vec2 => [Math.round(x), Math.round(y)],
    areas = boxes.map(({ x, y, w, h }): Area => ({ min: whole([x, y]), max: whole([x + w, y + h]) })),
    laid = new Map<Run, Other[]>(),
    /** What no other line should cross. The ends go on into the cards, because no line can go around them there. */
    solid = new Map<Run, Vec2[][]>(),
    paths = new Map<Run, Vec2[]>(),
    lines = runs.map((r): Run => ({ ...r, from: whole(r.from), to: whole(r.to) })),
    // Where lines share an output, each one has its text at its input, and the other way round. The line is straight there, as long as the text needs.
    ends = (r: Run): [Vec2, Vec2] => {
      const long = r.wide ? SQUARE + r.wide + 2 * AIR + CORNER : STUB,
        [splits, joins] = [runs.some((o) => o.id !== r.id && o.out === r.out), runs.some((o) => o.id !== r.id && o.into === r.into)],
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
    strange = (r: Run) => lines.filter((o) => o !== r && o.out !== r.out && o.into !== r.into),
    route = (r: Run, others: Other[]) => {
      const [from, to] = ends(r),
        gap = r.to[0] - r.from[0];
      // Between two cards that almost touch, there is only one place.
      if (gap > 0 && gap <= 2 * STUB) {
        const x = Math.round((r.from[0] + r.to[0]) / 2);
        return [r.from, [x, r.from[1]], [x, r.to[1]], r.to] as Vec2[];
      }
      const center = whole([(r.from[0] + r.to[0]) / 2, (r.from[1] + r.to[1]) / 2]);
      return [
        r.from,
        ...findWay({
          ...{ from, to, before: [1, 0], after: [1, 0] },
          areas,
          price: () => 40,
          clear: CLEAR,
          beside: [STUB, STUB + ROOM, STUB + 2 * ROOM, STUB + 3 * ROOM],
          corner: TURN,
          apart: 40,
          others,
          center,
        }).map(([x, , y]): Vec2 => [x, y]),
        r.to,
      ];
    };
  for (const r of lines) {
    const [a, b] = ends(r);
    laid.set(r, [...lay([r.from, a], [a, b], 0), ...lay([b, r.to], [a, b], 0)]);
    solid.set(r, [
      [[r.from[0] - DEEP, r.from[1]], a],
      [b, [r.to[0] + DEEP, r.to[1]]],
    ]);
  }
  // The short ones first, because the long ones have more ways to go. What goes back comes last.
  for (const r of [...lines].sort((a, b) => far(a) - far(b))) {
    const others = strange(r),
      crossings = (p: Vec2[]) => others.reduce((n, o) => n + solid.get(o)!.reduce((m, q) => m + mustCross(p, ends(r), q), 0), 0),
      price = (p: Vec2[]) => p.slice(1).reduce((n, q, i) => n + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]) + TURN, CROSS * crossings(p));
    let path: Vec2[] = [],
      least = Infinity;
    // Near the corners of the others, all around them, and without a look at them.
    for (const o of [others.flatMap((o) => laid.get(o)!), others.flatMap((o) => (paths.has(o) ? lay(paths.get(o)!, ends(o), 0) : laid.get(o)!)), []]) {
      let p = cornersOnly(route(r, o)),
        v = price(p);
      // Each part goes as near to the middle as it can without a longer way or one more crossing. Thus the same way always has its parts in the same places.
      for (let i = 1; i < p.length - 2; i++) {
        const k = p[i][0] === p[i + 1][0] ? 0 : 1,
          [min, max] = limits(p, i, areas, ends(r)),
          middle = Math.max(min, Math.min(max, Math.round((r.from[k] + r.to[k]) / 2))),
          moved = p.map((q, j): Vec2 => (j === i || j === i + 1 ? (k ? [q[0], middle] : [middle, q[1]]) : q)),
          now = price(moved);
        if (now <= v + 0.01) [p, v] = [moved, now];
      }
      if (v < least - 0.01) [path, least] = [cornersOnly(p), v];
    }
    paths.set(r, path);
    laid.set(r, lay(path, ends(r)));
    solid.set(r, [path.map(([x, y], i) => [i ? (i === path.length - 1 ? x + DEEP : x) : x - DEEP, y])]);
  }
  return spread(
    lines.map((r) => ({ run: r, path: paths.get(r)!, ends: ends(r) })),
    areas,
  );
}

/** A part of a line that can move to the side. k is the axis on which it moves. */
interface Part {
  line: number;
  run: Run;
  /** Its number in the line. */
  i: number;
  /** Its place without the other lines, its place now, and the limits for it. */
  ideal: number;
  at: number;
  min: number;
  max: number;
  /** Where it begins and ends on the other axis, and if the parts next to it go to the larger side. */
  low: number;
  high: number;
  lowUp: boolean;
  highUp: boolean;
  fixed: boolean;
}
/**
 * Moves the parts of lines that are in one place away from each other, each one as little as possible. Where they are then changes only a little when a card moves a little.
 * Which one goes to which side depends on where they cross less.
 */
function spread(lines: { run: Run; path: Vec2[]; ends: [Vec2, Vec2] }[], areas: Area[]): Map<string, Vec2[]> {
  for (const k of [0, 1] as const) {
    const parts = lines.flatMap(({ run, path, ends }, line) =>
      path.slice(1).flatMap((q, i): Part[] => {
        const p = path[i];
        if (p[k] !== q[k]) return [];
        const last = path.length - 2,
          [a, b] = [p[1 - k], q[1 - k]],
          [before, after] = [i ? path[i - 1][k] : p[k], i < last ? path[i + 2][k] : q[k]],
          [low, high] = [Math.min(a, b), Math.max(a, b)],
          fixed = !i || i === last;
        const [min, max] = limits(path, i, areas, ends);
        return [{ ...{ line, run, i, ideal: p[k], at: p[k], min, max, low, high, fixed }, lowUp: (a < b ? before : after) > p[k], highUp: (a < b ? after : before) > p[k] }];
      }),
    );
    const pairs: { a: Part; b: Part; room: number }[] = [];
    parts.forEach((a, n) => {
      for (const b of parts.slice(n + 1)) {
        // The parts of one line keep their order, thus it never turns back.
        if (a.line === b.line && b.i - a.i === 2) {
          const [p, q] = a.ideal <= b.ideal ? [a, b] : [b, a];
          pairs.push({ a: p, b: q, room: Math.min(ROOM, q.ideal - p.ideal) });
        }
        if (a.run.out === b.run.out || a.run.into === b.run.into || (a.fixed && b.fixed)) continue;
        if (a.low >= b.high + ROOM || b.low >= a.high + ROOM || Math.abs(a.ideal - b.ideal) > 8 * ROOM) continue;
        /** How often they cross if the first one has the lower place. */
        const crossings = (p: Part, q: Part) => {
          const on = (v: number, o: Part) => (v > o.low - ROOM && v < o.high + ROOM ? 1 : 0);
          return (p.lowUp ? on(p.low, q) : 0) + (p.highUp ? on(p.high, q) : 0) + (q.lowUp ? 0 : on(q.low, p)) + (q.highUp ? 0 : on(q.high, p));
        };
        const d = Math.abs(a.ideal - b.ideal) < ROOM ? crossings(a, b) - crossings(b, a) : 0;
        pairs.push({ ...((d || a.ideal - b.ideal) <= 0 ? { a, b } : { a: b, b: a }), room: ROOM });
      }
    });
    for (let n = 0; n < 40; n++) {
      let most = 0;
      for (const { a, b, room } of pairs) {
        if (a.fixed && b.fixed) continue;
        const need = room - (b.at - a.at);
        if (need <= 0.01) continue;
        most = Math.max(most, need);
        const half = a.fixed ? 0 : b.fixed ? 1 : 0.5;
        a.at -= need * half;
        b.at += need * (1 - half);
      }
      for (const p of parts) if (!p.fixed) p.at = Math.max(p.min, Math.min(p.max, p.at));
      if (!most) break;
    }
    for (const p of parts) for (const q of [p.i, p.i + 1]) lines[p.line].path[q] = k ? [lines[p.line].path[q][0], p.at] : [p.at, lines[p.line].path[q][1]];
  }
  return new Map(lines.map(({ run, path }) => [run.id, cornersOnly(path)]));
}

/** The middle of the text of each line: on the line, away from the cards, the other texts and the other lines. Near the middle of a long part, if that is free. */
export function labelsOf(paths: Map<string, Vec2[]>, wide: Map<string, number>, boxes: Box[]): Map<string, Vec2> {
  const at = new Map<string, Vec2>(),
    parts = [...paths].flatMap(([id, path]) =>
      path.slice(1).map((q, i) => ({ id, x0: Math.min(path[i][0], q[0]), x1: Math.max(path[i][0], q[0]), y0: Math.min(path[i][1], q[1]), y1: Math.max(path[i][1], q[1]) })),
    );
  for (const [id, w] of wide) {
    const others = parts.filter((p) => p.id !== id);
    /** How much a text at this point covers. Nothing hides a text, thus two in one place are the worst. */
    const covers = ([x, y]: Vec2) => {
      const hits = (x0: number, y0: number, x1: number, y1: number, air = AIR) =>
        x0 < x + w / 2 + air && x1 > x - w / 2 - air && y0 < y + TEXT / 2 + air && y1 > y - TEXT / 2 - air;
      let v = 0;
      for (const [o, [ox, oy]] of at) if (hits(ox - wide.get(o)! / 2, oy - TEXT / 2, ox + wide.get(o)! / 2, oy + TEXT / 2)) v += 1e5;
      for (const b of boxes) if (hits(b.x - SQUARE, b.y, b.x + b.w + SQUARE, b.y + b.h)) v += 1e4;
      // On a part that another line shares, nobody can tell whose text it is.
      if (others.some((p) => x > p.x0 - 6 && x < p.x1 + 6 && y > p.y0 - 6 && y < p.y1 + 6)) v += 1e4;
      else if (others.some((p) => hits(p.x0, p.y0, p.x1, p.y1, 0))) v += 1e3;
      return v;
    };
    let best = Infinity,
      spot: Vec2 = [0, 0];
    for (const p of parts.filter((p) => p.id === id)) {
      const long = p.x1 - p.x0 + p.y1 - p.y0,
        steps = Math.max(2, 2 * Math.ceil(long / 8));
      for (let i = 0; i <= steps; i++) {
        const q: Vec2 = [p.x0 + ((p.x1 - p.x0) * i) / steps, p.y0 + ((p.y1 - p.y0) * i) / steps],
          price = Math.abs(i / steps - 0.5) * long - long / 2;
        // The cheap test first.
        if (price >= best) continue;
        const v = price + covers(q);
        if (v < best) [best, spot] = [v, q];
      }
    }
    at.set(id, spot);
  }
  return at;
}
