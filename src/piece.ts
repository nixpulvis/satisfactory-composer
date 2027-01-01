// What a plan needs to know about a blueprint, or about something else that it can have a place for.
import type { Analysis, Factory, NetworkSolution, Stackable, FactoryPort, Item } from "satisfactory-engine/factory";

/** An opening of a blueprint. */
export type Port = FactoryPort;
/** A stack of the library takes it too. */
export interface Piece extends Required<Stackable> {
  /** Items per minute: above 0 is what it makes, and below 0 is what it needs. */
  net: ReadonlyMap<Item, number>;
  machines: Analysis["machines"];
  /** The power that its generators make, in MW. */
  production: number;
  notes: string[];
}
export const pieceOf = ({ analysis, ports, space, built, floorBelow }: Factory): Piece => ({
  net: analysis.net,
  machines: analysis.machines,
  production: analysis.power.production,
  notes: analysis.problems.map(({ text }) => text),
  ports,
  space,
  built,
  floorBelow,
});
/** The piece with this height. The space of a factory counts only 1 m for a building that is not a box, such as an Industrial Storage Container. */
export const raisedTo = (top: number, piece: Piece): Piece => {
  const [space, built] = [piece.space, piece.built].map(({ min, max: [x, , z] }): Piece["space"] => ({ min, max: [x, top, z] }));
  return { ...piece, space, built };
};
/** What the solver finds. Composer solves in several steps, and changes it between them. */
export type Solution = { -readonly [K in "runs" | "flows" | "needs" | "spare" | "reached" | "most" | "grown"]: NetworkSolution[K] };
