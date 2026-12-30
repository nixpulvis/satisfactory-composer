// The fuel of the generators in a blueprint. The game does not save it, thus the plan says what they burn. Each choice is a source of its own:
// its key is the one of the blueprint with the fuel after it. Without a fuel in the key, it is the first one of the generator, such as coal.
import type { Blueprint, Building } from "satisfactory-blueprint-viewer/blueprint";
import { RECIPES, burning, isGenerator } from "satisfactory-blueprint-viewer/plan";

/** No file of the game has this in its name. */
const MARK = "|";
/** The key of the blueprint itself, without the fuel. */
export const baseOf = (key: string) => key.split(MARK)[0];
export const fuelIn = (key: string): string | undefined => key.split(MARK)[1];
/** A generator whose file does not say what it burns. */
const isOpen = (b: Building) => isGenerator(b.type) && !b.recipeClass;
const burns = (generator: string) =>
  Object.keys(RECIPES)
    .filter((r) => RECIPES[r].machine === generator && r.startsWith("Burn "))
    .map((r) => RECIPES[r].in[0][0]);
/** The fuels that a person can choose for a blueprint, with the usual one first. It is empty if there is nothing to choose. */
export const fuelsOf = ({ buildings }: Blueprint) => [...new Set(buildings.filter(isOpen).flatMap((b) => burns(b.type)))];
export const fuelKey = (base: string, blueprint: Blueprint, fuel: string) => (fuel === fuelsOf(blueprint)[0] ? base : base + MARK + fuel);

/** The blueprint with a fuel in each generator that has none. One that can't burn this fuel gets its usual one. */
export function fuelled(blueprint: Blueprint, fuel?: string): Blueprint {
  if (!blueprint.buildings.some(isOpen)) return blueprint;
  return {
    ...blueprint,
    buildings: blueprint.buildings.map((b) => {
      if (!isOpen(b)) return b;
      const all = burns(b.type);
      return { ...b, recipeClass: burning(b.type, fuel && all.includes(fuel) ? fuel : all[0]) };
    }),
  };
}
