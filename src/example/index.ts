// The blueprints of the example. tools/example.mjs makes them from the blueprint guide. The app treats them like files of the game.
import type { BuildingData } from "satisfactory-engine/blueprint";
import { Factory } from "satisfactory-engine/factory";
import raw from "./blueprints.json" with { type: "json" };

export interface Example {
  id: string;
  name: string;
  /** The largest size of its kind. */
  full?: boolean;
  /** It uses an alternate recipe. */
  alt?: boolean;
  /** The size of its designer, in foundations. */
  size: number;
  /** The numbers of its buildings in the list. Most of them are in many blueprints. */
  buildings: number[];
}
/** The buildings, without what is the same for almost all of them. */
const { buildings, examples } = raw as unknown as { buildings: (Pick<BuildingData, "id" | "type" | "position"> & Partial<BuildingData>)[]; examples: Example[] };
export const EXAMPLES = examples;
/** The files for the game have the slowest belts and pipes, because one file is for many recipes. The blueprints here have those of their recipe. */
export const BUILT = 1;

const read = new Map<string, Factory>();
export function exampleFactory(id: string): Factory | undefined {
  const e = EXAMPLES.find((q) => q.id === id);
  if (e && !read.has(id))
    read.set(
      id,
      new Factory({
        name: e.name,
        designer: [e.size, e.size, e.size],
        buildings: e.buildings.map((i) => ({ rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...buildings[i] })),
      }),
    );
  return read.get(id);
}
