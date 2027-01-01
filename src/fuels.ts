// The fuel of the generators in a blueprint. The game does not save it, thus the plan says what they burn. Each choice is a source of its own:
// its key is the one of the blueprint with the fuel after it. Without a fuel in the key, it is the first one of the generator, such as coal.
import { Generator, type Factory, type Machine } from "satisfactory-engine/factory";
import { Item } from "satisfactory-engine/plan";

/** No file of the game has this in its name. */
const MARK = "|";
/** The key of the blueprint itself, without the fuel. */
export const baseOf = (key: string) => key.split(MARK)[0];
export const fuelIn = (key: string): Item | undefined => {
  const fuel = key.split(MARK)[1];
  return fuel ? Item.of(fuel) : undefined;
};
/** A generator whose file does not say what it burns. */
const isOpen = (m: Machine): m is Generator => m instanceof Generator && !m.fuel;
/** The fuels that a person can choose for a blueprint, with the usual one first. It is empty if there is nothing to choose. */
export const fuelsOf = ({ machines }: Factory) => [...new Set(machines.filter(isOpen).flatMap((m) => m.fuels))];
export const fuelKey = (base: string, factory: Factory, fuel: Item) => (fuel === fuelsOf(factory)[0] ? base : base + MARK + fuel);

/** The blueprint with a fuel in each generator that has none. One that can't burn this fuel gets its usual one. */
export function fuelled(factory: Factory, fuel?: Item): Factory {
  if (!factory.machines.some(isOpen)) return factory;
  return factory.withSettings((m) => isOpen(m) && { fuel: fuel && m.fuels.includes(fuel) ? fuel : m.fuels[0] });
}
