// The power of generators. A plan counts it as one more output, thus a power plant has a size, an output and a clock speed as each other blueprint has.
// No belt carries it, so it has no opening and no connection.
import { Item } from "satisfactory-engine/factory";
import type { Piece } from "./piece.ts";

/** What a blueprint needs and makes, with its power in MW. */
export const tradeIn = ({ net, production }: Pick<Piece, "net" | "production">): ReadonlyMap<Item, number> => (production > 0 ? new Map([[Item.power, production], ...net]) : net);
