// The power of generators. A plan counts it as one more output, thus a power plant has a size, a goal and a clock speed as each other blueprint has.
// No belt carries it, so it has no opening and no connection.
import { RECIPES, generatorPower, isGenerator, itemName as nameOf, number, rateText as rateOf, unit as unitOf, type Piece, type Recipe } from "satisfactory-engine/plan";

export const POWER = "power";
export const itemName = (item: string) => (item === POWER ? "Power" : nameOf(item));
export const unit = (item: string) => (item === POWER ? " MW" : unitOf(item));
export const rateText = (item: string, rate: number) => (item === POWER ? `${number(rate)} MW` : rateOf(item, rate));

/** What a blueprint needs and makes, with its power in MW. */
export const tradeIn = ({ net, production }: Pick<Piece, "net" | "production">): Record<string, number> => (production > 0 ? { [POWER]: production, ...net } : net);
/** The power that a machine with this recipe makes. */
export const madeBy = ({ machine }: Recipe) => generatorPower(machine);
/** What a recipe is for: its first product, or the power. The waste of a power plant is not what it is for. */
export const purposeOf = (recipe: string): string => (isGenerator(RECIPES[recipe].machine) ? POWER : (RECIPES[recipe].out[0]?.[0] ?? ""));
