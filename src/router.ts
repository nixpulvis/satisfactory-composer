// Finds the way of a belt, a pipe or a deck between two points: along x and z, around the blueprints, and beside, over or under the other belts.
import { cornersOf } from "satisfactory-engine/model";
export type Vec2 = [x: number, z: number];
export type Vec3 = [x: number, y: number, z: number];
export interface Area {
  min: Vec2;
  max: Vec2;
  /** The heights at which it is in the way. Without them, it is at all heights. */
  low?: number;
  high?: number;
  /** Other distances at which the way goes along it. */
  beside?: number[];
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
  /** The two are one belt from where they come together, thus a metre on it costs almost nothing. */
  free?: boolean;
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
  /** The price of a metre on a belt that is there already. */
  SHARES = 0.1,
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
const corners = (o: Other): [Vec2, Vec2] => [
  [Math.min(o.from[0], o.to[0]), Math.min(o.from[2], o.to[2])],
  [Math.max(o.from[0], o.to[0]), Math.max(o.from[2], o.to[2])],
];
/** How many metres of a level part are too near to another belt. */
export const meets = (p: Vec3, q: Vec3, o: Other) => (near(p[1], q[1], o) ? within([p[0], p[2]], [q[0], q[2]], ...corners(o), o.room - 0.01) : 0);

/** Another belt with its limits as single numbers, because the search reads them all the time. */
interface Solid {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  low: number;
  high: number;
  room: number;
  over: number;
  /** It is a lift. */
  rises: boolean;
}
const solidOf = ({ from, to, room, over }: Other): Solid => ({
  x0: Math.min(from[0], to[0]),
  x1: Math.max(from[0], to[0]),
  z0: Math.min(from[2], to[2]),
  z1: Math.max(from[2], to[2]),
  low: Math.min(from[1], to[1]),
  high: Math.max(from[1], to[1]),
  room,
  over,
  rises: from[1] !== to[1],
});
/** The same as near, within and at, for single numbers. isOn: a point is on a level part of a belt. */
const nears = (low: number, high: number, o: Solid) => high > o.low - o.over && low < o.high + o.over;
export function span(px: number, pz: number, qx: number, qz: number, x0: number, z0: number, x1: number, z1: number, clear: number) {
  if (px === qx) return px <= x0 - clear || px >= x1 + clear ? 0 : Math.max(0, Math.min(Math.max(pz, qz), z1 + clear) - Math.max(Math.min(pz, qz), z0 - clear));
  return pz <= z0 - clear || pz >= z1 + clear ? 0 : Math.max(0, Math.min(Math.max(px, qx), x1 + clear) - Math.max(Math.min(px, qx), x0 - clear));
}
const isBy = (o: Solid, x: number, z: number, room: number) => x > o.x0 - room && x < o.x1 + room && z > o.z0 - room && z < o.z1 + room;
const isOn = (o: Solid, x: number, z: number, y: number) => Math.abs(y - o.low) < 0.01 && Math.abs(y - o.high) < 0.01 && isBy(o, x, z, 0.01);

interface Near {
  areas: Area[];
  others: Solid[];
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

/** The ways that the search found, by all that it knew. A layout tries many plans that are almost the same, and most belts have the same way in them. */
const searched = new Map<string, Vec3[]>(),
  /** Each way has a key of some kilobytes. */
  REMEMBERS = 3000;

function search(
  { from, to, before, after, price, clear, beside, corner, others = [], shared = [], nodes: every = [], apart = MEETS, levels = [0], grid = (v) => v }: Ask,
  areas: Area[],
): Vec3[] {
  // The way can end at the height where it starts. That is one level and not two, because a change between the two would hide a turn.
  const round = levels.length > 1 && levels.at(-1) === levels[0];
  if (round) levels = levels.slice(0, -1);
  const [xs, zs] = [0, 1].map((k) => {
      const l = [from[k], to[k], (from[k] + to[k]) / 2];
      for (const a of areas) for (const d of a.beside ?? beside) l.push(grid(a.min[k] - d, -1), grid(a.max[k] + d, 1));
      for (const o of shared) l.push(o.from[2 * k], o.to[2 * k]);
      if (others.length) for (const v of [from[k], to[k]]) for (const d of beside) l.push(grid(v - d, -1), grid(v + d, 1));
      // Beside the lifts that stand near one of the two ends.
      for (const o of others)
        if (o.from[1] !== o.to[1] && [from, to].some((p) => at(p, ...corners(o), AROUND))) l.push(grid(o.from[2 * k] - o.room, -1), grid(o.from[2 * k] + o.room, 1));
      return [...new Set(l)].sort((a, b) => a - b);
    }),
    [W, L] = [xs.length, levels.length],
    node = (p: Vec2) => xs.indexOf(p[0]) + zs.indexOf(p[1]) * W,
    [start, goal] = [node(from), node(to)],
    // What is left to the goal, along x and along z.
    [leftX, leftZ] = [xs.map((x) => Math.abs(x - to[0])), zs.map((z) => Math.abs(z - to[1]))],
    dirOf = (d?: Vec2) => (d ? DIRS.findIndex((e) => e[0] === d[0] && e[1] === d[1]) : -1),
    [first, last] = [dirOf(before), dirOf(after)],
    size = W * zs.length * L,
    lowest = Math.min(...levels),
    // This runs many thousand times for each layout, thus all that follows works with numbers, and makes no lists on the way.
    shared2 = shared.map(solidOf),
    // The way stays between the first and the last line of the grid. What is not near to that can't be in the way.
    near2 = others
      .map(solidOf)
      .filter(({ x0, x1, z0, z1, room }) => ((by) => x1 > xs[0] - by && x0 < xs.at(-1)! + by && z1 > zs[0] - by && z0 < zs.at(-1)! + by)(Math.max(room, BESIDE))),
    nodes = every.filter(({ at: [x, , z] }) => x > xs[0] - WIDE && x < xs.at(-1)! + WIDE && z > zs[0] - WIDE && z < zs.at(-1)! + WIDE),
    key = [
      [...from, ...to, first, last, clear, corner, apart, round],
      xs,
      zs,
      levels,
      areas.flatMap((a) => [...a.min, ...a.max, a.low, a.high, price(a)]),
      near2.flatMap((o) => [o.x0, o.x1, o.z0, o.z1, o.low, o.high, o.room, o.over]),
      shared.flatMap((o) => [...o.from, ...o.to, o.room, o.over, o.begins, o.free]),
      nodes.flatMap((n) => [...n.at, n.merges]),
    ].join("|"),
    old = searched.get(key);
  // Who gets a way can change it.
  const copy = (way: Vec3[]) => way.map((p): Vec3 => [...p]);
  if (old) return copy(old);
  const keep = (way: Vec3[]) => {
      if (searched.size >= REMEMBERS) searched.delete(searched.keys().next().value!);
      searched.set(key, way);
      return copy(way);
    },
    // Only the lifts among the others count where a splitter goes.
    risers = near2.filter((o) => o.rises),
    sharedAt = levels.map((y) => shared2.filter((o) => nears(y, y, o))),
    free = new Set(shared2.filter((_, i) => shared[i].free)),
    /** The least price of a metre, for what is left to the goal. */
    least = free.size ? SHARES : 1,
    risersAt = levels.map((y) => risers.filter((o) => nears(y, y, { ...o, over: 0.5 }))),
    // What is near to each line of the grid. A part of a way then looks only at that.
    lines: Near[][] = [[], []],
    lineOf = (k: 0 | 1, i: number) => {
      const v = (k ? zs : xs)[i],
        at = (min: number, max: number, room: number) => v > min - room && v < max + room;
      return (lines[k][i] ??= {
        areas: areas.filter((a) => at(a.min[k], a.max[k], clear)),
        others: near2.filter((o) => at(k ? o.z0 : o.x0, k ? o.z1 : o.x1, Math.max(o.room, BESIDE) - 0.01)),
      });
    },
    /** Those near to a line that come too near to a belt at one of the heights. */
    levelOf = [0, 1].map((k) => {
      const all: Solid[][] = [];
      return (i: number, h: number) => (all[i * L + h] ??= lineOf(k as 0 | 1, i).others.filter((o) => nears(levels[h], levels[h], o)));
    }),
    /** The splitters and the shared belts that are in the way of a lift at a point of the grid. */
    besides: { nodes: Node[]; shared: Solid[] }[] = [],
    besideOf = (n: number) => {
      const [x, z] = [xs[n % W], zs[Math.floor(n / W)]];
      return (besides[n] ??= {
        nodes: nodes.filter(({ at: q }) => Math.abs(q[0] - x) < BESIDE - 0.01 && Math.abs(q[2] - z) < BESIDE - 0.01),
        shared: shared2.filter((o) => isBy(o, x, z, o.room - 0.01)),
      });
    },
    /** Those that a lift at a point of the grid is in, or near to. */
    around: Solid[][] = [],
    aroundOf = (n: number) => (around[n] ??= lineOf(0, n % W).others.filter((o) => isBy(o, xs[n % W], zs[Math.floor(n / W)], Math.max(o.room, BESIDE)))),
    prices = new Float64Array(size * 2),
    /** The price of the part from a point of the grid to the next one along x or z. The first one has the smaller number. */
    step = (a: number, alongZ: boolean, h: number) => {
      const key = (a * 2 + (alongZ ? 1 : 0)) * L + h,
        known = prices[key];
      if (known) return known;
      const y = levels[h],
        [i, j] = [a % W, Math.floor(a / W)],
        [x0, z0] = [xs[i], zs[j]],
        [x1, z1] = alongZ ? [x0, zs[j + 1]] : [xs[i + 1], z0],
        line = alongZ ? lineOf(0, i) : lineOf(1, j);
      let v = (x1 - x0 + (z1 - z0)) * (1 + HIGH * (y - lowest));
      for (const o of line.areas) if (y > (o.low ?? -Infinity) && y < (o.high ?? Infinity)) v += price(o) * span(x0, z0, x1, z1, o.min[0], o.min[1], o.max[0], o.max[1], clear);
      for (const o of alongZ ? levelOf[0](i, h) : levelOf[1](j, h)) v += apart * span(x0, z0, x1, z1, o.x0, o.z0, o.x1, o.z1, o.room - 0.01);
      // The part where it leaves them is short.
      let most = 0,
        is = false;
      for (const o of sharedAt[h]) {
        if (isOn(o, x0, z0, y) && isOn(o, x1, z1, y)) {
          is = true;
          if (free.has(o)) v -= (1 - SHARES) * (x1 - x0 + (z1 - z0)) * (1 + HIGH * (y - lowest));
          break;
        }
        most = Math.max(most, span(x0, z0, x1, z1, o.x0, o.z0, o.x1, o.z1, 2 - 0.01));
      }
      if (!is) v += PARTS * most;
      prices[key] = v;
      return v;
    },
    // The points on the belts with the same beginning, and on those with the same end.
    [begins, ends] = [true, false].map((is) => {
      const l = shared2.filter((_, i) => shared[i].begins === is),
        // 0 is what nobody asked for yet.
        known = new Uint8Array(l.length ? size : 0);
      return (n: number, h: number) => {
        if (!l.length) return false;
        const key = n * L + h;
        if (!known[key]) {
          const [x, z, y] = [xs[n % W], zs[Math.floor(n / W)], levels[h]];
          known[key] = l.some((o) => isOn(o, x, z, y)) ? 2 : 1;
        }
        return known[key] === 2;
      };
    }),
    /** What a splitter costs where the way leaves a belt, or a merger where it comes to one. It needs room. */
    crowds: number[] = [],
    crowded = (n: number, h: number, merges: boolean) => (crowds[(n * L + h) * 2 + +merges] ??= crowdAt(n, h, merges)),
    crowdAt = (n: number, h: number, merges: boolean) => {
      const [x, z, y] = [xs[n % W], zs[Math.floor(n / W)], levels[h]];
      let v = 0;
      for (const { at: q, merges: is } of nodes) {
        const by = Math.max(Math.abs(q[0] - x), Math.abs(q[2] - z));
        if (Math.abs(q[1] - y) < 2 && by < WIDE - 0.01 && (by > 0.01 || is !== merges)) v += apart * 4;
      }
      for (const o of risersAt[h]) if (isBy(o, x, z, BESIDE - 0.01)) v += apart * 4;
      return v;
    },
    /** What it costs to leave a belt that it shares, or to come to one. It never comes back to a belt that it left, or leaves one that has the same end. */
    parts = (a: number, b: number, h: number) => {
      const [leaves, comes] = [begins(a, h), ends(b, h)],
        [on, off] = [begins(b, h), ends(a, h)];
      let v = (!leaves && on) || (off && !comes) ? apart * 4 : 0;
      if (leaves && !on) v += crowded(a, h, false);
      if (!off && comes) v += crowded(b, h, true);
      return v;
    },
    // NaN is what has no price yet.
    lifts = new Float64Array(size * L).fill(NaN),
    /** The price of a lift at a point, between two of the levels. It can't stand in another belt. */
    lift = (n: number, h: number, k: number) => {
      const key = (n * L + Math.min(h, k)) * L + Math.max(h, k),
        known = lifts[key];
      if (!Number.isNaN(known)) return known;
      const [i, x, z] = [n % W, xs[n % W], zs[Math.floor(n / W)]],
        [low, high] = [Math.min(levels[h], levels[k]), Math.max(levels[h], levels[k])],
        line = lineOf(0, i);
      let v = LIFT + (high - low),
        tight = false;
      const near = besideOf(n);
      for (const o of near.shared) if (nears(low, high, o)) v += apart * 4;
      for (const o of aroundOf(n)) {
        if (!nears(low, high, o)) continue;
        if (isBy(o, x, z, o.room)) v += apart * 4;
        // A splitter fits beside it too, if there is enough room.
        else if (isBy(o, x, z, BESIDE - 0.01)) tight = true;
      }
      if (tight) v += LIFT;
      for (const { at: q } of near.nodes) if (q[1] > low - 1 && q[1] < high + 1) v += apart * 4;
      for (const o of line.areas) if (high > (o.low ?? -Infinity) && low < (o.high ?? Infinity) && z > o.min[1] - clear && z < o.max[1] + clear) v += price(o) * 4;
      lifts[key] = v;
      return v;
    };
  // The shortest way first. A state is a crossing of two lines, a height, and the direction in which the way came there. 4 is no direction.
  const end = round ? 0 : L - 1,
    // 0 is what has no price yet. The start has the smallest one.
    best = new Float64Array(size * 5),
    came = new Int32Array(size * 5).fill(-1),
    done = new Uint8Array(size * 5),
    // A heap: the prices, and the states that have them.
    costs: number[] = [],
    states: number[] = [],
    push = (cost: number, s: number) => {
      let i = costs.push(cost) - 1;
      states.push(s);
      for (let up; i && costs[(up = (i - 1) >> 1)] > cost; i = up) ((costs[i] = costs[up]), (states[i] = states[up]));
      costs[i] = cost;
      states[i] = s;
    },
    pop = () => {
      const top = states[0],
        [cost, s] = [costs.pop()!, states.pop()!],
        length = costs.length;
      if (length) {
        let i = 0;
        for (let c; (c = 2 * i + 1) < length; i = c) {
          if (c + 1 < length && costs[c + 1] < costs[c]) c++;
          if (costs[c] >= cost) break;
          costs[i] = costs[c];
          states[i] = states[c];
        }
        costs[i] = cost;
        states[i] = s;
      }
      return top;
    },
    begin = start * L * 5 + (first < 0 ? 4 : first);
  best[begin] = Number.MIN_VALUE;
  push((leftX[start % W] + leftZ[Math.floor(start / W)]) * least, begin);
  while (costs.length) {
    const s = pop();
    if (done[s]) continue;
    done[s] = 1;
    const d = s % 5,
      h = Math.floor(s / 5) % L,
      n = Math.floor(s / 5 / L),
      i = n % W,
      j = Math.floor(n / W),
      reach = (t: number, price: number, x: number, z: number) => {
        const v = best[s] + price;
        if (best[t] && v >= best[t]) return;
        best[t] = v;
        came[t] = s;
        push(v + (leftX[x] + leftZ[z]) * least, t);
      };
    if (n === goal && h === end) {
      const way: Vec3[] = [];
      for (let t = s; t >= 0; t = came[t]) {
        const m = Math.floor(t / 5 / L);
        way.push([xs[m % W], levels[Math.floor(t / 5) % L], zs[Math.floor(m / W)]]);
      }
      return keep(cornersOf(way.reverse()));
    }
    // Two lifts at one point are never better than one.
    if (d < 4 || s === begin) for (let k = 0; k < L; k++) if (k !== h) reach((n * L + k) * 5 + 4, lift(n, h, k), i, j);
    for (let e = 0; e < 4; e++) {
      const [x, z] = [i + DIRS[e][0], j + DIRS[e][1]];
      if ((d < 4 && e === (d + 2) % 4) || x < 0 || z < 0 || x >= W || z >= zs.length) continue;
      const m = x + z * W,
        arrives = m === goal && h === end && last >= 0;
      if (arrives && e === (last + 2) % 4) continue;
      const t = (m * L + h) * 5 + e;
      let price = step(Math.min(n, m), e % 2 === 1, h);
      if (shared2.length) price += parts(n, m, h);
      reach(t, price + ((d < 4 && d !== e ? 1 : 0) + (arrives && e !== last ? 1 : 0)) * corner, x, z);
    }
  }
  // With no crossing to turn at, for example when the two points are the same.
  return [
    [from[0], levels[0], from[1]],
    [to[0], levels[end], to[1]],
  ];
}
