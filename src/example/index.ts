// The blueprints of the example. tools/example.mjs makes them from the blueprint guide. The app treats them like files of the game.
import type { Blueprint, Building } from "satisfactory-blueprint-viewer/blueprint";
import raw from "./blueprints.json" with { type: "json" };

/** A building without what is the same for almost all of them. The place in the list is its id. */
type Small = Pick<Building, "type" | "position"> & Partial<Omit<Building, "ends">> & { ends?: { name: string; pipe?: boolean; to?: [number, string] }[] };
export interface Example {
  id: string;
  name: string;
  /** The largest size of its kind. */
  full?: boolean;
  /** It uses an alternate recipe. */
  alt?: boolean;
  designer: [number, number, number];
  buildings: Small[];
}
export const EXAMPLES = raw as unknown as Example[];

const read = new Map<string, Blueprint>();
export function exampleBlueprint(id: string): Blueprint | undefined {
  const e = EXAMPLES.find((q) => q.id === id);
  if (e && !read.has(id))
    read.set(id, {
      name: e.name,
      description: "",
      designer: e.designer,
      cost: [],
      gameBuild: 0,
      buildings: e.buildings.map((b, i) => ({
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
        ...b,
        id: String(i),
        ends: b.ends?.map(({ name, pipe = false, to }) => ({ name, pipe, ...(to && { to: [String(to[0]), to[1]] as [string, string] }) })),
      })),
    });
  return read.get(id);
}
