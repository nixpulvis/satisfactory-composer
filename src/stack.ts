// Where the copies of a blueprint stand: in a row, or in a stack of rows, columns and floors. From the outside a stack is like one large
// blueprint: each belt and each pipe has one opening, and the lines behind it go to all rows and floors.
import type { Port } from "satisfactory-blueprint-viewer/plan";
import { mineOf } from "./mines.ts";
import type { Vec2, Vec3 } from "./router.ts";
import type { Place, Source } from "./plan.ts";

export const sizeOf = ({ piece: { min, max } }: Source) => ({ w: max[0] - min[0], l: max[2] - min[2], h: max[1] - min[1] });
/** Where a copy stands. The columns are along x of the blueprint, and the rows along z. */
export type Spot = [column: number, row: number, floor: number];

/** The first line of a stack is this far from the blueprints, and the others are behind it, each one lower than the one before. */
const FIRST = 2,
  NEXT = 3.5,
  LOWER = 4,
  BESIDE = 2.5,
  /** A floor of a stack is on the height grid of the game. */
  FLOOR = 4;

const turned = (x: number, z: number, turn: number): Vec2 =>
  [
    [x, z],
    [z, -x],
    [-x, -z],
    [-z, x],
  ][((turn % 4) + 4) % 4] as Vec2;

/** The side of the blueprint where an opening is. */
function sideOf(p: Place, s: Source, port: Port) {
  const { min, max } = s.piece,
    [, , z] = port.at,
    x = p.back ? min[0] + max[0] - port.at[0] : port.at[0],
    // The nearest side of the blueprint. The sides at the ends of the row come first.
    sides: [number, Vec2][] = [
      [x - min[0], [-1, 0]],
      [max[0] - x, [1, 0]],
      [z - min[2] + 0.5, [0, -1]],
      [max[2] - z + 0.5, [0, 1]],
    ],
    [, out] = sides.reduce((a, b) => (b[0] < a[0] ? b : a));
  return { x, far: x > (min[0] + max[0]) / 2, out };
}
/** If the copies can stand in more than one row. Not if an opening is at the side where the next row is. */
export const canHaveRows = (s: Source) => s.piece.ports.every((q) => !sideOf({} as Place, s, q).out[1]);
/** A mine is a row of nodes, thus it has no stack. */
export const canStack = (s: Source) => !mineOf(s.key);

/** The stack of a place, with as many columns as its copies need. */
export function stackOf(p: Place, s: Source, copies: number) {
  const n = Math.max(1, copies),
    most = (v: number | undefined, max: number) => Math.max(1, Math.min(max, Math.round(v ?? 1))),
    ok = p.stack && canStack(s),
    rows = ok && canHaveRows(s) ? most(p.stack!.rows, n) : 1,
    floors = ok ? most(p.stack!.floors, Math.ceil(n / rows)) : 1,
    columns = Math.ceil(n / (rows * floors)),
    /** The rows of all floors together. The last one can be shorter. */
    lines = Math.ceil(n / columns);
  return {
    columns,
    rows: Math.min(rows, lines),
    floors: Math.ceil(lines / rows),
    lines,
    spot: (i: number): Spot => [i % columns, Math.floor(i / columns) % rows, Math.floor(i / columns / rows)],
    /** The last copy of a line. */
    end: (line: number) => Math.min(n, (line + 1) * columns) - 1,
  };
}
/** How much of an item goes through the fullest row. */
export const shares = (p: Place, s: Source, copies: number) => stackOf(p, s, copies).columns / Math.max(1, copies);

const floorHeight = (s: Source) => Math.ceil(sizeOf(s).h / FLOOR - 0.01) * FLOOR;
/** The place of a point of a blueprint in the plan. */
export function toWorld(p: Place, s: Source, [x, y, z]: Vec3, [column, row, floor]: Spot = [0, 0, 0]): Vec3 {
  const { min, max } = s.piece,
    { w, l } = sizeOf(s),
    [a, b] = turned(x - (min[0] + max[0]) / 2 + column * w, z - (min[2] + max[2]) / 2 + row * l, p.turn);
  return [p.x + a, p.y + y - min[1] + floor * floorHeight(s), p.z + b];
}

/**
 * The openings of a stack at each of its sides: how far away the line of each one is, how high, and how far to the side of the opening. Fluids
 * are at the bottom.
 */
function linesAt(p: Place, s: Source) {
  const sides = new Map<string, { port: Port; out: Vec2 }[]>();
  for (const port of s.piece.ports) {
    const { out } = sideOf(p, s, port),
      key = out.join();
    sides.set(key, [...(sides.get(key) ?? []), { port, out }]);
  }
  const lines = new Map<string, { away: number; y: number; aside: number }>();
  let room = 0;
  for (const all of sides.values()) {
    all.sort((a, b) => +b.port.pipe - +a.port.pipe || a.port.at[1] - b.port.at[1]);
    const k = all[0].out[0] ? 2 : 0,
      middle = (s.piece.min[k] + s.piece.max[k]) / 2,
      taken: number[] = [];
    let y = -Infinity;
    all.forEach(({ port }, i) => {
      y = Math.max(port.at[1], y + LOWER);
      // The lifts of two openings that are one above the other stand side by side, away from the next row.
      const at = port.at[k],
        way = at < middle ? 1 : -1,
        rest = all.slice(i + 1).map((o) => o.port.at[k]).filter((o) => Math.abs(o - at) > 0.1), // prettier-ignore
        aside = [0, 1, 2, 3, 4, 5].map((n) => n * BESIDE * way).find((d) => ![...taken, ...rest].some((o) => Math.abs(o - at - d) < BESIDE - 0.1)) ?? 0;
      taken.push(at + aside);
      lines.set(port.id, { away: FIRST + NEXT * (all.length - 1 - i), y, aside });
    });
    room = Math.max(room, FIRST + NEXT * (all.length - 1) + 2);
  }
  return { lines, room: Math.ceil(room / 8) * 8 };
}
/** The blueprints of a stack only, without its lines. */
export function solid(p: Place, s: Source, copies: number): { min: Vec3; max: Vec3 } {
  const { columns, rows, floors } = stackOf(p, s, copies);
  return between(toWorld(p, s, s.piece.min), toWorld(p, s, s.piece.max, [columns - 1, rows - 1, floors - 1]));
}
const between = (a: Vec3, b: Vec3) => ({ min: a.map((v, i) => Math.min(v, b[i])) as Vec3, max: a.map((v, i) => Math.max(v, b[i])) as Vec3 });
/** The space that all copies take, with the lines between them. */
export function space(p: Place, s: Source, copies: number): { min: Vec3; max: Vec3 } {
  const box = solid(p, s, copies);
  if (stackOf(p, s, copies).lines < 2) return box;
  const { room } = linesAt(p, s);
  for (const port of s.piece.ports) {
    const [dx, dz] = turned(...sideOf(p, s, port).out, p.turn),
      grow = (k: 0 | 2, d: number) => {
        if (d < 0) box.min[k] = Math.min(box.min[k], solid(p, s, copies).min[k] - room);
        if (d > 0) box.max[k] = Math.max(box.max[k], solid(p, s, copies).max[k] + room);
      };
    grow(0, dx);
    grow(2, dz);
  }
  return box;
}

/** The opening of one of the rows. A row takes its items at the end where the opening is. */
function openingAt(p: Place, s: Source, port: Port, copies: number, line = 0, aside = 0): { at: Vec3; out: Vec2 } {
  const { x, far, out } = sideOf(p, s, port),
    { columns, spot, end } = stackOf(p, s, copies);
  return { at: toWorld(p, s, [x + (out[0] ? 0 : aside), port.at[1], port.at[2] + (out[0] ? aside : 0)], spot(far ? end(line) : line * columns)), out: turned(...out, p.turn) };
}
/** The place of an opening. out is the direction away from the blueprint. The opening of a stack is at the edge of its space. */
export function portAt(p: Place, s: Source, port: Port, copies: number): { at: Vec3; out: Vec2 } {
  if (stackOf(p, s, copies).lines < 2) return openingAt(p, s, port, copies);
  const { min, max } = space(p, s, copies),
    line = linesAt(p, s).lines.get(port.id)!,
    { at, out } = openingAt(p, s, port, copies, 0, line.aside),
    y = p.y + line.y - s.piece.min[1];
  return { at: [out[0] ? (out[0] > 0 ? max[0] : min[0]) : at[0], y, out[1] ? (out[1] > 0 ? max[2] : min[2]) : at[2]], out };
}

/** The lines of one opening in a stack, in the direction in which the items go. */
export interface Feed {
  port: Port;
  /** share is how much of all goes through this part. */
  parts: { path: Vec3[]; share: number }[];
  /** Where a splitter, a merger or a junction is. */
  joints: Vec3[];
}
/** The lines from the openings of a stack to its rows and floors: along the rows, and up at the first row. */
export function feedsOf(p: Place, s: Source, copies: number): Feed[] {
  const { lines, rows, columns, end } = stackOf(p, s, copies),
    n = Math.max(1, copies);
  if (lines < 2) return [];
  const { lines: heights } = linesAt(p, s),
    box = solid(p, s, copies);
  return s.piece.ports.map((port) => {
    const { away, y, aside } = heights.get(port.id)!,
      up = y - port.at[1],
      parts: Feed["parts"] = [],
      joints: Vec3[] = [],
      /** The copies in a line, and in those that get their items from it. */
      count = (line: number) => end(line) - line * columns + 1,
      behind = (line: number): number => {
        const floor = Math.floor(line / rows);
        let sum = 0;
        for (let i = line; i < lines; i++) if (Math.floor(i / rows) === floor || line % rows === 0) sum += count(i);
        return sum / n;
      },
      // The point of the line in front of each row.
      points = Array.from({ length: lines }, (_, i): Vec3 => {
        const {
          at,
          out: [dx, dz],
        } = openingAt(p, s, port, copies, i, aside);
        return [dx ? (dx > 0 ? box.max[0] : box.min[0]) + dx * away : at[0], at[1] + up, dz ? (dz > 0 ? box.max[2] : box.min[2]) + dz * away : at[2]];
      }),
      add = (path: Vec3[], share: number) => parts.push({ path: port.out ? path.reverse() : path, share });
    add([portAt(p, s, port, copies).at, points[0]], 1);
    points.forEach((q, i) => {
      const { at } = openingAt(p, s, port, copies, i);
      // Down at the line, to the side, and then straight in.
      const { out } = openingAt(p, s, port, copies, i),
        front: Vec3 = out[0] ? [q[0], at[1], at[2]] : [at[0], at[1], q[2]];
      add([q, ...(up ? [[q[0], at[1], q[2]] as Vec3] : []), ...(aside ? [front] : []), at], count(i) / n);
      if (i) add([points[i % rows ? i - 1 : i - rows], q], behind(i));
      // Something goes on from here, to the next row or up.
      if ((i % rows < rows - 1 && i + 1 < lines) || (i % rows === 0 && i + rows < lines)) joints.push(q);
    });
    return { port, parts, joints };
  });
}
