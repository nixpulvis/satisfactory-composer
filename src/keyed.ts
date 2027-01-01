// A plan is plain data, because the page saves it, puts it in links and sends it to its worker. Thus it has the keys of items and recipes, such as
// "Desc_IronPlate", where the library has objects. This file is the border between the two.
import { Network, type Cap as LibraryCap, type Factory, type Mix, type NodeOptions as LibraryOptions, type Stackable } from "satisfactory-engine/factory";
import { Item, Recipe as LibraryRecipe, type FactoryPort, type ItemList, type Lane as LibraryLane, type MachineType, type Purity } from "satisfactory-engine/plan";

type Vec3 = FactoryPort["at"];
type Rates = Record<string, number>;

/** An opening of a blueprint. */
export interface Port extends Omit<FactoryPort, "items"> {
  items: string[];
}
/** What a plan needs to know about a blueprint. */
export interface Piece {
  /** Items per minute: above 0 is what it makes, and below 0 is what it needs. */
  net: Rates;
  ports: Port[];
  machines: { recipe: string; count: number; clock: number }[];
  /** The power that its generators make, in MW. */
  production: number;
  /** The corners of its space, and those of its buildings alone. */
  min: Vec3;
  max: Vec3;
  tight: { min: Vec3; max: Vec3 };
  /** The thickness of the floor that a person builds below it. */
  slab: number;
  notes: string[];
}
const ratesOf = (rates: ReadonlyMap<Item, number>): Rates => Object.fromEntries([...rates].map(([item, rate]) => [item.key, rate]));
/** Only what a plan reads, thus the worker gets no more than that. */
export const pieceOf = ({ analysis, ports, space, built, floorBelow }: Factory): Piece => ({
  net: ratesOf(analysis.net),
  ports: ports.map((port) => ({ ...port, items: port.items.map((item) => item.key) })),
  machines: analysis.machines.map(({ recipe, count, clock }) => ({ recipe: recipe.key, count, clock })),
  production: analysis.power.production,
  ...space,
  tight: built,
  slab: floorBelow,
  notes: analysis.notes,
});
/** The piece as a stack of the library takes it. */
export const stackable = ({ ports, min, max, tight, slab }: Piece): Stackable<Port> => ({ ports, space: { min, max }, built: tight, floorBelow: slab });

/** The belts and the pipes that go through a blueprint. */
export interface Lane extends Omit<LibraryLane, "port"> {
  port: Port;
}
/** The lanes of openings with names of their own. */
export const lanesAt = ({ analysis }: Factory, ports: Port[]): Lane[] =>
  analysis.lanesAt(ports.map((port) => ({ ...port, items: port.items.map(Item.of) }))).map((lane) => ({ ...lane, port: ports.find(({ id }) => id === lane.port.id)! }));

export interface Recipe {
  name: string;
  machine: MachineType;
  /** The seconds for one round. */
  time: number;
  /** What one round takes and makes. */
  in: [item: string, count: number][];
  out: [item: string, count: number][];
}
const keysOf = (items: ItemList) => items.map(([item, count]): [string, number] => [item.key, count]);
/** All recipes by their keys. */
export const RECIPES: Readonly<Record<string, Recipe>> = Object.fromEntries(
  LibraryRecipe.all.map((recipe) => [recipe.key, { name: recipe.name, machine: recipe.machine!, time: recipe.time, in: keysOf(recipe.in), out: keysOf(recipe.out) }]),
);
/** The key of what a miner or a pump takes from a node, and of what a generator burns. */
export const extraction = (machine: string, item: string, purity?: Purity) => LibraryRecipe.extract(machine as MachineType, Item.of(item), purity).key;
export const burning = (generator: string, fuel: string) => LibraryRecipe.burn(generator as MachineType, Item.of(fuel)).key;

export type { Mix };
export interface Link {
  id: string;
  from: string;
  to: string;
  item: string;
  /** What it brings goes in before the rest, such as water that comes back. */
  first?: boolean;
}
export interface Goal {
  item: string;
  rate: number;
  /** As much as the limits of the plan permit, after all other goals. */
  most?: boolean;
}
export interface Cap extends Omit<LibraryCap, "rest"> {
  rest?: { node: string; item: string }[];
}
export interface NodeOptions extends Omit<LibraryOptions, "goal" | "open" | "stuck"> {
  goal?: Goal;
  open?: string[];
  stuck?: string[];
}
export interface Solution {
  runs: Rates;
  flows: Rates;
  needs: Record<string, Rates>;
  spare: Record<string, Rates>;
  reached: Rates;
  most: Rates;
  grown: Record<string, string>;
}
interface Asked {
  nodes: Record<string, NodeOptions>;
  caps: Cap[];
  mixes: Mix[];
  last: string[][];
}
const keyed = <T extends { item: string }>(o: T) => ({ ...o, item: Item.of(o.item) });
/** The network of a plan. */
export class PlanNetwork {
  private readonly network: Network;
  constructor(nodes: { id: string; net: Rates; ports?: Port[] }[], links: Link[]) {
    const portOf = (port: Port): FactoryPort => ({ ...port, items: port.items.map(Item.of) });
    this.network = new Network({
      nodes: nodes.map(({ id, net, ports }) => ({ id, net: new Map(Object.entries(net).map(([key, rate]) => [Item.of(key), rate])), ports: ports?.map(portOf) })),
      links: links.map(keyed),
    });
  }
  private options({ nodes, caps, ...rest }: Asked) {
    return {
      ...rest,
      nodes: Object.fromEntries(
        Object.entries(nodes).map(([id, { goal, open, stuck, limit, full }]): [string, LibraryOptions] => [
          id,
          { limit, full, goal: goal && keyed(goal), open: open?.map(Item.of), stuck: stuck?.map(Item.of) },
        ]),
      ),
      caps: caps.map((cap): LibraryCap => ({ ...cap, rest: cap.rest?.map(keyed) })),
    };
  }
  solve(asked: Asked): Solution {
    const { runs, flows, needs, spare, reached, most, grown } = this.network.solve(this.options(asked)),
      plain = (all: Record<string, Map<Item, number>>) => Object.fromEntries(Object.entries(all).map(([id, rates]) => [id, ratesOf(rates)]));
    return { runs, flows, needs: plain(needs), spare: plain(spare), reached, most, grown };
  }
  /** How much goes through a cap. */
  static throughCap({ links, rest = [] }: Cap, { flows, needs, spare }: Pick<Solution, "flows" | "needs" | "spare">) {
    return links.reduce((sum, id) => sum + (flows[id] ?? 0), 0) + rest.reduce((sum, { node, item }) => sum + (needs[node]?.[item] ?? spare[node]?.[item] ?? 0), 0);
  }
  shortfalls(asked: Asked, solution: Pick<Solution, "reached">) {
    return this.network.shortfalls(this.options(asked), solution);
  }
}
