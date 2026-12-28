// The copies of a place, as a stack of the library. A place without rows and floors is one row on the ground.
import { markOf, withMark, type Blueprint, type Building } from "satisfactory-blueprint-viewer/blueprint";
import { BELTS, Stack, canHaveRows as fitsRows, flowsOf, lanesOf, markFor, type Lane, type Port, type Spot } from "satisfactory-blueprint-viewer/plan";
import { mineOf } from "./mines.ts";
import type { Vec3 } from "./router.ts";
import type { Place, Source } from "./plan.ts";

export const sizeOf = ({ piece: { min, max } }: Source) => ({ w: max[0] - min[0], l: max[2] - min[2], h: max[1] - min[1] });
export const canHaveRows = (s: Source) => fitsRows(s.piece);
/** The person can choose the rows and floors. A mine is a row of nodes, and has more rows only if one belt is not enough. */
export const canStack = (s: Source) => !mineOf(s.key);

/** The most copies that can stand in a row, because one belt or pipe takes everything to its end. */
export const longest = ({ most }: Place) => Math.max(1, Math.min(...Object.values(most ?? {})));
/** The copies with the rows and floors of the place, or with more of them if a row would be too long for its belts. */
export function stackOf(p: Place, s: Source, copies: number) {
  const { rows = 1, floors = 1 } = (canStack(s) && p.stack) || {},
    least = Math.ceil(copies / longest(p)),
    size = canHaveRows(s) ? { rows: Math.max(rows, Math.ceil(least / floors)), floors } : { rows: 1, floors: Math.max(floors, least) };
  return new Stack(s.piece, { copies, ...size, most: p.most, at: [p.x, p.y, p.z], turns: p.turn, back: p.back });
}
/** The place of a point of a blueprint in the plan. */
export const toWorld = (p: Place, s: Source, point: Vec3, spot?: Spot) => stackOf(p, s, 1).toWorld(point, spot);
/** The space that all copies take, with the lines between them. */
export const space = (p: Place, s: Source, copies: number) => stackOf(p, s, copies).space;
/** The place of an opening. out is the direction away from the blueprint. The opening of a stack is at the edge of its space. It is the first one, if there are more. */
export const portAt = (p: Place, s: Source, port: Port, copies: number) => stackOf(p, s, copies).gate(port);

/** The mark that a rate needs. If none is fast enough, it is the fastest one. */
export const beltMark = (rate: number, fluid: boolean) => markFor(rate, fluid) || (fluid ? 2 : BELTS.length);

const found = new WeakMap<Blueprint, Lane[]>();
/** The belts and the pipes that go through a blueprint, which the copies of a row share. */
export function lanesIn({ blueprint, piece }: Source): Lane[] {
  if (!found.has(blueprint)) found.set(blueprint, lanesOf(blueprint, piece.ports));
  return found.get(blueprint)!;
}
/** The mark of a belt, a lift or a pipe in the file that a person builds the blueprint from. */
export const builtMark = (s: Source, b: Building) => s.built ?? markOf(b);
/** The blueprint with exactly these marks, faster or slower than in its file. Where nothing tells the rate, it stays as it is. */
export const withMarks = (blueprint: Blueprint, marks: Map<string, number>): Blueprint => ({
  ...blueprint,
  buildings: blueprint.buildings.map((b) => (marks.has(b.id) ? { ...b, type: withMark(b.type, marks.get(b.id)!) } : b)),
});
/** The marks that the lanes need in one copy, by the id of the belt, lift or pipe. rate is what one copy takes or gives at an opening. */
export const marksIn = (s: Source, stack: Stack, copy: number, rate: (port: Port) => number) =>
  new Map(
    lanesIn(s).flatMap(({ port, lines }) => (rate(port) > 0 ? [...lines].map((id): [string, number] => [id, beltMark(rate(port) * stack.carries(port, copy), port.pipe)]) : [])),
  );
const inside = new WeakMap<Blueprint, Map<string, Map<string, number>>>();
/** The marks that the belts and the pipes between the lanes and the machines need. All copies have the same. */
export function innerMarks(s: Source, itemAt: (port: Port) => string | undefined, speed: number): Map<string, number> {
  const items = new Map(s.piece.ports.map((port) => [port.id, itemAt(port)])),
    key = [...items.values()].join(),
    known = inside.get(s.blueprint) ?? new Map<string, Map<string, number>>(),
    flows = known.get(key) ?? flowsOf(s.blueprint, (port) => items.get(port.id)),
    lanes = new Set(lanesIn(s).flatMap(({ lines }) => [...lines]));
  inside.set(s.blueprint, known.set(key, flows));
  return new Map(
    s.blueprint.buildings.flatMap((b) =>
      flows.get(b.id) && speed > 0 && !lanes.has(b.id) ? [[b.id, beltMark(Math.abs(flows.get(b.id)!) * speed, b.type.startsWith("Pipeline"))] as const] : [],
    ),
  );
}
/** Which mark some copies of a row need. down is if it is slower than the one in the file. */
export interface Change {
  mark: number;
  copies: number;
  down: boolean;
}
/**
 * Where the lane of an opening needs another belt or pipe than its file has: the marks from the opening on, up to the last copy of a full row
 * that is not as in the file. It is empty if all of them are right. If the lane has no belt of its own (new), these are the belts between the copies, and copies counts them.
 */
export function changesFor(s: Source, { port, lines }: Lane, columns: number, rate: number) {
  const isNew = !lines.size,
    own = isNew ? [1] : s.blueprint.buildings.filter((b) => lines.has(b.id)).map((b) => builtMark(s, b)),
    parts: (Change & { same: boolean })[] = [];
  for (let copies = isNew ? columns - 1 : columns; copies > 0 && rate > 0; copies--) {
    const mark = beltMark(rate * copies, port.pipe),
      last = parts.at(-1);
    if (last?.mark === mark) last.copies++;
    else parts.push({ mark, copies: 1, down: own.every((m) => m >= mark), same: own.every((m) => m === mark) });
  }
  while (parts.at(-1)?.same) parts.pop();
  return { parts, isNew };
}
