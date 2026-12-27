// The copies of a place, as a stack of the library. A place without rows and floors is one row on the ground.
import { Stack, canHaveRows as fitsRows, type Port, type Spot } from "satisfactory-blueprint-viewer/plan";
import { mineOf } from "./mines.ts";
import type { Vec3 } from "./router.ts";
import type { Place, Source } from "./plan.ts";

export const sizeOf = ({ piece: { min, max } }: Source) => ({ w: max[0] - min[0], l: max[2] - min[2], h: max[1] - min[1] });
export const canHaveRows = (s: Source) => fitsRows(s.piece);
/** A mine is a row of nodes, thus it has no stack. */
export const canStack = (s: Source) => !mineOf(s.key);

export const stackOf = (p: Place, s: Source, copies: number) => new Stack(s.piece, { copies, ...(canStack(s) && p.stack), at: [p.x, p.y, p.z], turns: p.turn, back: p.back });
/** How much of an item goes through the fullest row. */
export const shares = (p: Place, s: Source, copies: number) => stackOf(p, s, copies).columns / Math.max(1, copies);
/** The place of a point of a blueprint in the plan. */
export const toWorld = (p: Place, s: Source, point: Vec3, spot?: Spot) => stackOf(p, s, 1).toWorld(point, spot);
/** The space that all copies take, with the lines between them. */
export const space = (p: Place, s: Source, copies: number) => stackOf(p, s, copies).space;
/** The place of an opening. out is the direction away from the blueprint. The opening of a stack is at the edge of its space. */
export const portAt = (p: Place, s: Source, port: Port, copies: number) => stackOf(p, s, copies).gate(port);
