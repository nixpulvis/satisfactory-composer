// Finds the way of a belt, a pipe or a deck between two points: along x and z, around the blueprints, and beside, over or under the other belts.
import { cornersOf } from "satisfactory-blueprint-viewer/model";
export type Vec2 = [x: number, z: number];
export type Vec3 = [x: number, y: number, z: number];
export interface Area {
  min: Vec2;
  max: Vec2;
  /** The heights at which it is in the way. Without them, it is at all heights. */
  low?: number;
  high?: number;
}
/** A straight part of another belt, or a lift, which has the same point two times. */
export interface Other {
  from: Vec3;
  to: Vec3;
  /** The least distance from its middle to the middle of the new way, on the ground and in height. */
  room: number;
  over: number;
}
/** A part of a belt that begins or ends at the same place as the new way. */
export interface Shared extends Other {
  /** They have the same beginning. The way can leave the belt then, but not come back to it. With the same end, it is the other way round. */
  begins: boolean;
}
/** A splitter, or a merger. */
export interface Node {
  at: Vec3;
  merges: boolean;
}
export interface Ask {
  from: Vec2;
  to: Vec2;
  /** The direction in which the way arrives at from, and the one in which it goes on from to. It never turns back there. */
  before?: Vec2;
  after?: Vec2;
  /** The heights at which it can go. It starts at the first one and ends at the last one. */
  levels?: number[];
  /** What to go around. A way can cross one if there is no other, for this price on each metre. */
  areas: Area[];
  price: (a: Area) => number;
  /** The least distance to an area, and the distances at which the way goes along it. */
  clear: number;
  beside: number[];
  /** The price of a corner, in metres. */
  corner: number;
  others?: Other[];
  /** The belts that it can share its way with. It goes exactly on them or away from them, but not across them or right beside them. No lift can stand next to them, because a splitter or a merger goes where they part. */
  shared?: Shared[];
  /** Where splitters and mergers are. The way starts or ends no shared part near another one, and has no lift there. */
  nodes?: Node[];
  /** The price of a metre in the space of another one. */
  apart?: number;
  /** Puts a line on the grid, away from the area. */
  grid?: (v: number, away: -1 | 1) => number;
}

/** The price of a metre in the space of another belt, or of one that the way can share, of a lift, and of a metre for each metre above the lowest height. */
const MEETS = 12,
  PARTS = 4,
  LIFT = 6,
  /** From the middle of a lift to the middle of a splitter that touches it. */
  BESIDE = 3,
  /** Lifts that are as near as this to an end of the way get lines beside them. */
  AROUND = 8,
  /** From the middle of a splitter to the middle of the next one. */
  WIDE = 4,
  HIGH = 0.02,
  DIRS: Vec2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // prettier-ignore

/** How much of a level part of a way is in a box, in metres. */
export function within(p: Vec2, q: Vec2, min: Vec2, max: Vec2, clear: number) {
  const k = p[0] === q[0] ? 1 : 0,
    side = p[1 - k];
  if (side <= min[1 - k] - clear || side >= max[1 - k] + clear) return 0;
  return Math.max(0, Math.min(Math.max(p[k], q[k]), max[k] + clear) - Math.max(Math.min(p[k], q[k]), min[k] - clear));
}
const inside = (p: Vec2, q: Vec2, y: number, a: Area, clear: number) => (y > (a.low ?? -Infinity) && y < (a.high ?? Infinity) ? within(p, q, a.min, a.max, clear) : 0);
/** If two heights, or what is between them, come too near to another belt. */
const near = (y0: number, y1: number, o: Other) => Math.max(y0, y1) > Math.min(o.from[1], o.to[1]) - o.over && Math.min(y0, y1) < Math.max(o.from[1], o.to[1]) + o.over;
/** If a point is in a box, or nearer to it than room. */
const at = (p: Vec2, min: Vec2, max: Vec2, room: number) => p[0] > min[0] - room && p[0] < max[0] + room && p[1] > min[1] - room && p[1] < max[1] + room;
/** If a level part is on a part of another belt. */
const on = (p: Vec2, q: Vec2, y: number, o: Other) => Math.abs(y - o.from[1]) < 0.01 && Math.abs(y - o.to[1]) < 0.01 && [p, q].every((v) => at(v, ...corners(o), 0.01));
const corners = (o: Other): [Vec2, Vec2] => [
  [Math.min(o.from[0], o.to[0]), Math.min(o.from[2], o.to[2])],
  [Math.max(o.from[0], o.to[0]), Math.max(o.from[2], o.to[2])],
];
/** How many metres of a level part are too near to another belt. */
export const meets = (p: Vec3, q: Vec3, o: Other) => (near(p[1], q[1], o) ? within([p[0], p[2]], [q[0], q[2]], ...corners(o), o.room - 0.01) : 0);

interface Near {
  areas: Area[];
  /** Their numbers in the list. */
  others: number[];
}
export function findWay(ask: Ask): Vec3[] {
  // Most areas are not in the way. Only those that the way hits take part.
  let known: Area[] = [];
  for (;;) {
    const way = search(ask, known),
      hit = ask.areas.filter((a) => !known.includes(a) && way.slice(1).some((q, i) => q[1] === way[i][1] && inside([way[i][0], way[i][2]], [q[0], q[2]], q[1], a, ask.clear) > 0));
    if (!hit.length) return way;
    known = [...known, ...hit];
  }
}

function search(
  { from, to, before, after, price, clear, beside, corner, others = [], shared = [], nodes = [], apart = MEETS, levels = [0], grid = (v) => v }: Ask,
  areas: Area[],
): Vec3[] {
  // The way can end at the height where it starts. That is one level and not two, because a change between the two would hide a turn.
  const round = levels.length > 1 && levels.at(-1) === levels[0];
  if (round) levels = levels.slice(0, -1);
  const [xs, zs] = [0, 1].map((k) => {
      const l = [from[k], to[k], (from[k] + to[k]) / 2];
      for (const a of areas) for (const d of beside) l.push(grid(a.min[k] - d, -1), grid(a.max[k] + d, 1));
      for (const o of shared) l.push(o.from[2 * k], o.to[2 * k]);
      if (others.length) for (const v of [from[k], to[k]]) for (const d of beside) l.push(grid(v - d, -1), grid(v + d, 1));
      // Beside the lifts that stand near one of the two ends.
      for (const o of others)
        if (o.from[1] !== o.to[1] && [from, to].some((p) => at(p, ...corners(o), AROUND))) l.push(grid(o.from[2 * k] - o.room, -1), grid(o.from[2 * k] + o.room, 1));
      return [...new Set(l)].sort((a, b) => a - b);
    }),
    point = (n: number): Vec2 => [xs[n % xs.length], zs[Math.floor(n / xs.length)]],
    node = (p: Vec2) => xs.indexOf(p[0]) + zs.indexOf(p[1]) * xs.length,
    [start, goal] = [node(from), node(to)],
    left = (n: number) => ((p) => Math.abs(p[0] - to[0]) + Math.abs(p[1] - to[1]))(point(n)),
    dirOf = (d?: Vec2) => (d ? DIRS.findIndex((e) => e[0] === d[0] && e[1] === d[1]) : -1),
    [first, last] = [dirOf(before), dirOf(after)],
    size = xs.length * zs.length * levels.length,
    prices = new Float64Array(size * 2),
    lowest = Math.min(...levels),
    corner2 = others.map(corners),
    cornerOf = new Map([...shared.map((o) => [o, corners(o)] as const), ...others.map((o, i) => [o, corner2[i]] as const)]),
    // Only the lifts among the others count where a splitter goes.
    risers = others.filter((o) => o.from[1] !== o.to[1]),
    // What is near to each line of the grid. A part of a way then looks only at that.
    lines = [new Map<number, Near>(), new Map<number, Near>()],
    lineOf = (p: Vec2, q: Vec2) => {
      const k = p[0] === q[0] ? 0 : 1,
        known = lines[k];
      let l = known.get(p[k]);
      if (!l) {
        const at = (min: Vec2, max: Vec2, room: number) => p[k] > min[k] - room && p[k] < max[k] + room;
        l = { areas: areas.filter((a) => at(a.min, a.max, clear)), others: others.flatMap((o, i) => (at(...corner2[i], Math.max(o.room, BESIDE) - 0.01) ? [i] : [])) };
        known.set(p[k], l);
      }
      return l;
    },
    step = (a: number, b: number, h: number) => {
      const y = levels[h],
        // Each part goes to the next point along x or along z.
        key = (Math.min(a, b) * 2 + (Math.abs(a - b) === 1 ? 0 : 1)) * levels.length + h;
      let v = prices[key];
      if (!v) {
        const [p, q] = [point(a), point(b)];
        v = (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])) * (1 + HIGH * (y - lowest));
        const line = lineOf(p, q);
        for (const o of line.areas) v += price(o) * inside(p, q, y, o, clear);
        line.others.forEach((i) => near(y, y, others[i]) && (v! += apart * within(p, q, ...corner2[i], others[i].room - 0.01)));
        // The part where it leaves them is short.
        const by = shared.filter((o) => near(y, y, o));
        if (!by.some((o) => on(p, q, y, o))) v += PARTS * Math.max(0, ...by.map((o) => within(p, q, ...cornerOf.get(o)!, 2 - 0.01)));
        prices[key] = v;
      }
      return v;
    },
    // The points on the belts with the same beginning, and on those with the same end.
    [begins, ends] = [true, false].map((is) => {
      const l = shared.filter((o) => o.begins === is),
        known = new Map<number, boolean>();
      return (n: number, h: number) => {
        const key = n * levels.length + h;
        if (!known.has(key))
          known.set(
            key,
            l.some((o) => on(point(n), point(n), levels[h], o)),
          );
        return known.get(key)!;
      };
    }),
    /** The way comes back to a belt that it left, or leaves one that has the same end. */
    strays = (a: number, b: number, h: number) => shared.length > 0 && ((!begins(a, h) && begins(b, h)) || (ends(a, h) && !ends(b, h))),
    /** What a splitter costs where the way leaves a belt, or a merger where it comes to one. It needs room. */
    crowded = (n: number, h: number, merges: boolean) => {
      const p = point(n),
        y = levels[h];
      let v = 0;
      for (const { at: q, merges: is } of nodes) {
        const by = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[2] - p[1]));
        if (Math.abs(q[1] - y) < 2 && by < WIDE - 0.01 && (by > 0.01 || is !== merges)) v += apart * 4;
      }
      for (const o of risers) if (at(p, ...cornerOf.get(o)!, BESIDE - 0.01) && near(y, y, { ...o, over: 0.5 })) v += apart * 4;
      return v;
    },
    parts = (a: number, b: number, h: number) =>
      shared.length ? (begins(a, h) && !begins(b, h) ? crowded(a, h, false) : 0) + (!ends(a, h) && ends(b, h) ? crowded(b, h, true) : 0) : 0,
    lifts = new Map<number, number>(),
    /** The price of a lift at a point, between two of the levels. It can't stand in another belt. */
    lift = (n: number, h: number, k: number) => {
      const key = (n * levels.length + Math.min(h, k)) * levels.length + Math.max(h, k);
      let v = lifts.get(key);
      if (v === undefined) {
        const p = point(n),
          [y0, y1] = [levels[h], levels[k]],
          line = lineOf(p, p);
        v = LIFT + Math.abs(y1 - y0);
        let tight = false;
        for (const o of shared) if (near(y0, y1, o) && at(p, ...cornerOf.get(o)!, o.room - 0.01)) v += apart * 4;
        for (const i of line.others) {
          const [min, max] = corner2[i],
            { room } = others[i];
          if (!at(p, min, max, Math.max(room, BESIDE)) || !near(y0, y1, others[i])) continue;
          if (at(p, min, max, room)) v += apart * 4;
          // A splitter fits beside it too, if there is enough room.
          else if (at(p, min, max, BESIDE - 0.01)) tight = true;
        }
        if (tight) v += LIFT;
        for (const q of nodes) if (q.at[1] > Math.min(y0, y1) - 1 && q.at[1] < Math.max(y0, y1) + 1 && at(p, [q.at[0], q.at[2]], [q.at[0], q.at[2]], BESIDE - 0.01)) v += apart * 4;
        for (const o of line.areas)
          if (Math.max(y0, y1) > (o.low ?? -Infinity) && Math.min(y0, y1) < (o.high ?? Infinity) && p[1] > o.min[1] - clear && p[1] < o.max[1] + clear) v += price(o) * 4;
        lifts.set(key, v);
      }
      return v;
    };
  // The shortest way first. A state is a crossing of two lines, a height, and the direction in which the way came there. 4 is no direction.
  const L = levels.length,
    end = round ? 0 : L - 1,
    // 0 is what has no price yet. The start has the smallest one.
    best = new Float64Array(size * 5),
    came = new Int32Array(size * 5).fill(-1),
    heap: [number, number][] = [],
    push = (v: [number, number]) => {
      let i = heap.push(v) - 1;
      for (let up; i && heap[(up = (i - 1) >> 1)][0] > v[0]; i = up) heap[i] = heap[up];
      heap[i] = v;
    },
    pop = () => {
      const top = heap[0],
        v = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (let c; (c = 2 * i + 1) < heap.length; i = c) {
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= v[0]) break;
          heap[i] = heap[c];
        }
        heap[i] = v;
      }
      return top;
    },
    done = new Uint8Array(size * 5),
    state = (n: number, h: number, d: number) => (n * L + h) * 5 + d,
    begin = state(start, 0, first < 0 ? 4 : first);
  best[begin] = Number.MIN_VALUE;
  push([left(start), begin]);
  while (heap.length) {
    const [, s] = pop();
    if (done[s]) continue;
    done[s] = 1;
    const d = s % 5,
      h = Math.floor(s / 5) % L,
      n = Math.floor(s / 5 / L),
      reach = (t: number, price: number, m: number) => {
        const v = best[s] + price;
        if (best[t] && v >= best[t]) return;
        best[t] = v;
        came[t] = s;
        push([v + left(m), t]);
      };
    if (n === goal && h === end) {
      const way: Vec3[] = [];
      for (let t = s; t >= 0; t = came[t]) {
        const [x, z] = point(Math.floor(t / 5 / L));
        way.unshift([x, levels[Math.floor(t / 5) % L], z]);
      }
      return cornersOf(way);
    }
    for (let k = 0; k < L; k++) if (k !== h) reach(state(n, k, 4), lift(n, h, k), n);
    const [i, j] = [n % xs.length, Math.floor(n / xs.length)];
    DIRS.forEach(([dx, dz], e) => {
      const [x, z] = [i + dx, j + dz];
      if ((d < 4 && e === (d + 2) % 4) || x < 0 || z < 0 || x >= xs.length || z >= zs.length) return;
      const m = x + z * xs.length,
        arrives = m === goal && h === end && last >= 0;
      if (arrives && e === (last + 2) % 4) return;
      reach(state(m, h, e), step(n, m, h) + (strays(n, m, h) ? apart * 4 : 0) + parts(n, m, h) + ((d < 4 && d !== e ? 1 : 0) + (arrives && e !== last ? 1 : 0)) * corner, m);
    });
  }
  // With no crossing to turn at, for example when the two points are the same.
  return [
    [from[0], levels[0], from[1]],
    [to[0], levels[end], to[1]],
  ];
}
