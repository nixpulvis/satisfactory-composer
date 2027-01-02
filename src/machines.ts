// Single machines, to think a production line through before there is a blueprint for it. Each one stands on its own foundations. Its belts and
// pipes go along the row, thus the copies stand side by side and share them, as in a blueprint.
import {
  Belt,
  Building,
  Factory,
  Generator,
  Lift,
  Machine,
  Merger,
  Pipe,
  PowerLine,
  Splitter,
  type BuildingPort,
  type PlaceOptions,
  kindOf,
  type BuildingData,
  Item,
  Recipe,
  type MachineType,
} from "satisfactory-engine/factory";
import { facing, floorOf, openingAt } from "./blocks.ts";
import { pieceOf, type Port } from "./piece.ts";
import { RAW, withoutLoneMergers } from "./mines.ts";
import { compare, type Order } from "./offers.ts";
import type { Source } from "./plan";

type Vec3 = BuildingData["position"];
const FIRST = ["SmelterMk1", "ConstructorMk1", "AssemblerMk1", "FoundryMk1", "OilRefinery", "Packager", "ManufacturerMk1", "Blender"],
  /** The generators are the last ones, from the first one of the game to the last. */
  LAST = ["GeneratorBiomass_Automated", "GeneratorCoal", "GeneratorFuel", "GeneratorNuclear"],
  rank = (type: string) => (FIRST.includes(type) ? FIRST.indexOf(type) : FIRST.length + 1 + LAST.indexOf(type));
/** What a machine is set to: its recipe, or the fuel of a generator. */
export const recipeName = (m: Machine) => (m instanceof Generator ? m.fuel! : m.recipe!).name,
  /** The name of an alternate recipe in a list that has only those. */
  shortName = (m: Machine) => recipeName(m).replace("Alternate: ", ""),
  isAlternate = (m: Machine) => !!m.recipe?.isAlternate,
  /** What a machine is for: its first product, or the power. The waste of a power plant is not what it is for. */
  purposeOf = (m: Machine): Item | undefined => (m instanceof Generator ? Item.power : m.rates.out[0]?.[0]);
/** All that each machine can be set to, without what comes out of the ground (mines.ts). The alternate recipes are last. */
export const MACHINES: { type: Machine["type"]; name: string; choices: Machine[] }[] = [
  ...[...new Set(Recipe.all.map((r) => r.machine!))].map((type) => ({ type, choices: new Machine(type).recipes.map((recipe) => new Machine(type, { recipe })) })),
  ...Generator.types.map((type) => ({ type, choices: new Generator(type).fuels.map((fuel) => new Generator(type, { fuel })) })),
]
  .sort((a, b) => rank(a.type) - rank(b.type) || a.type.localeCompare(b.type))
  .map(({ type, choices }) => ({ type, name: kindOf(type).name, choices }));
const CHOICES = MACHINES.flatMap((m) => m.choices);

/** The key of its source in a plan. */
export const machineKey = (m: Machine) => "machine:" + (m instanceof Generator ? `Burn ${m.type} ${m.fuel}` : m.recipe);
const BY_KEY = new Map(CHOICES.map((m) => [machineKey(m), m]));
/** The machine that the key of a source means, if it is one. */
export const machineOf = (key: string): Machine | undefined => BY_KEY.get(key);
export const machineName = (m: Machine) => `${m.name}: ${recipeName(m)}`;

/** The machines that make an item or need it. Those that are for this item come first, and those with an alternate recipe are last. */
export function machinesFor(item: Item, out: boolean): Machine[] {
  const side = out ? "out" : "in";
  return CHOICES.filter((m) => m.rates[side].some(([i]) => i === item))
    .map((machine) => ({ machine, by: machineOrder(machine, item, out) }))
    .sort((a, b) => compare(a.by, b.by))
    .map(({ machine }) => machine);
}
/** The place of a machine between all that make an item, or that need it. */
export function machineOrder(m: Machine, item: Item, out: boolean): Order {
  // To unpack something, somebody has to pack it first. And a Converter makes what usually comes out of the ground.
  const isOdd = m.type === "Converter" || recipeName(m).startsWith("Unpackage");
  return [+isAlternate(m), +isOdd, +(out && purposeOf(m) !== item), +(out && recipeName(m) !== item.name)];
}
/** What a factory can make without a person who finds a part of it by hand, such as wood or a Power Slug. */
const automatic = (() => {
  const made = new Set(RAW),
    all = CHOICES.map((m) => m.rates);
  for (let old = 0; old < made.size;) {
    old = made.size;
    for (const { in: needs, out } of all) if (needs.every(([i]) => made.has(i))) for (const [i] of out) made.add(i);
  }
  return made;
})();
/**
 * The machine that a person expects for an item: the one whose recipe has its name, or the only one. If there are more, it is the only one that needs nothing
 * found by hand, or the person has to choose. canUse says which ones are unlocked. An alternate recipe counts only if no other one is for the item, such as for Dissolved Silica.
 */
export function usualMachine(item: Item, canUse: (m: Machine) => boolean = () => true): Machine | undefined {
  const all = machinesFor(item, true).filter((m) => m.rates.out[0]?.[0] === item && !recipeName(m).startsWith("Unpackage") && canUse(m)),
    base = all.filter((m) => !isAlternate(m)),
    list = base.length ? base : all,
    only = (l: Machine[]) => (l.length === 1 ? l[0] : undefined);
  return list.find((m) => recipeName(m) === item.name) ?? only(list) ?? only(list.filter((m) => m.rates.in.every(([i]) => automatic.has(i))));
}

/** An opening of the machine that its recipe uses, and the height of its line. */
interface Opening {
  item: Item;
  pipe: boolean;
  end: string;
  /** Its place on the foundations. */
  at: Vec3;
  line: number;
}
const FLOOR = 1,
  /** From the line along the row to the edge of the foundations: half of a splitter. */
  EDGE = 2,
  /** From an opening to its lift, and from the lift to the splitter. */
  LIFT = 2,
  BEFORE = 3;

/** The openings at one side, with their lines one above the other: fluids at the bottom, and then the belts, with lifts at the machine. */
function openings({ size, ports }: Machine, items: Item[], out: boolean): Opening[] {
  const { length: long } = size,
    known = ports.filter((p) => p.out === out),
    all = [true, false].flatMap((pipe) => {
      const mine = items.filter((i) => i.isFluid === pipe),
        // Without its openings in the data, they stand side by side at the edge of the machine.
        ends = known.length
          ? known.filter((c) => c.pipe === pipe).map((c) => ({ name: c.name, at: c.at }))
          : mine.map((item, i) => ({
              name: (pipe ? "Pipe" : "") + (out ? "Output" : "Input") + i,
              at: [(items.indexOf(item) - (items.length - 1) / 2) * 4, pipe ? 1.75 : 1, (long / 2 - 1) * (out ? 1 : -1)] as Vec3,
            }));
      ends.sort((a, b) => a.at[0] - b.at[0]);
      return mine.map((item, i): Opening => ({ item, pipe, end: ends[i].name, at: [ends[i].at[0], ends[i].at[1] + FLOOR, ends[i].at[2]], line: 0 }));
    });
  // Of two openings one above the other, the lower one stays at the bottom.
  if (all.some((a) => all.some((b) => a !== b && a.at[0] === b.at[0]))) all.sort((a, b) => a.at[1] - b.at[1]);
  all.forEach((o, i) => {
    const below = all[i - 1],
      least = below ? below.line + (o.pipe ? (below.pipe ? 3 : 2.5) : below.pipe ? 2.25 : 4) : 0;
    // A lift is 4 m or more, in whole meters.
    o.line = o.at[1] >= least ? o.at[1] : o.at[1] + Math.max(o.pipe ? 3 : 4, Math.ceil(least - o.at[1]));
  });
  return all;
}

export function machineSource(key: string): Source | undefined {
  const machine = machineOf(key);
  if (!machine) return;
  const { in: needs, out: makes } = machine.rates,
    { type } = machine,
    place = (options: PlaceOptions) =>
      machine instanceof Generator ? new Generator(machine.type, { ...options, fuel: machine.fuel }) : new Machine(type as MachineType, { ...options, recipe: machine.recipe }),
    // The items go through each machine from -z to +z.
    turns = machine.ports.some((p) => p.out === false && p.way[2] > 0) ? 2 : 0,
    /** The machine at the origin. */
    model = place({ turns }),
    { width: wide, length: long } = model.size,
    sides = [needs, makes].map((l, i) =>
      openings(
        model,
        l.map(([item]) => item),
        !!i,
      ),
    ),
    /** The space from the middle of the machine to the edge. */
    room = sides.map((l) => Math.max(long / 2, ...l.map((o) => Math.abs(o.at[2]) + EDGE + (o.line > o.at[1] ? LIFT + BEFORE : o.pipe ? 2 : 3)))),
    W = Math.ceil(wide / 8) * 8,
    L = Math.ceil((room[0] + room[1]) / 8) * 8,
    x0 = W / 2,
    z0 = Math.floor(room[0] + (L - room[0] - room[1]) / 2),
    body = place({ id: "machine", at: [x0, FLOOR, z0], turns }),
    // The pole is in the corner from which its line goes around the machine.
    pole = new Building("PowerPoleMk1", { id: "pole", at: [type === "Blender" ? 0.5 : W - 0.5, FLOOR, type === "OilRefinery" || machine instanceof Generator ? L - 0.5 : 0.5] }),
    buildings: Building[] = [...floorOf(W, L), body, pole, new PowerLine(pole, body, { id: "power" })],
    ports: Port[] = [];
  sides.forEach((list, k) => {
    const out = !!k,
      // To the machine, away from the line.
      way = out ? -1 : 1,
      z = out ? L - EDGE : EDGE;
    for (const { item, pipe, end, at, line: y } of list) {
      const id = `${out ? "out" : "in"} ${item}`,
        x = x0 + at[0],
        opening = z0 + at[2],
        lift = opening - way * LIFT,
        add = <B extends Building>(b: B) => (buildings.push(b), b),
        /** A belt or a pipe between two places, in the direction in which its items go. */
        run = (part: string, from: Vec3 | BuildingPort, to: Vec3 | BuildingPort) => add(new (pipe ? Pipe : Belt)([from, to], { id: `${id} ${part}` })),
        /** The same between the line and the machine. */
        across = (part: string, near: Vec3 | BuildingPort, far: Vec3 | BuildingPort) => (out ? run(part, far, near) : run(part, near, far)),
        place: Vec3 = [x, y, z],
        joint = add(
          pipe
            ? new Building("PipelineJunction_Cross", { id: `${id} joint`, at: place })
            : out
              ? new Merger({ id: `${id} joint`, at: place })
              : new Splitter({ id: `${id} joint`, at: place }),
        ),
        before = run("before", [0, y, z], facing(joint, [-1, 0, 0])),
        after = run("after", facing(joint, [1, 0, 0]), [W, y, z]),
        side = facing(joint, [0, 0, way]),
        // Without its openings in the data, the place is a guess.
        last = body.ports.find((p) => p.name === end) ?? openingAt(body, end, [x, at[1], opening], [0, 0, -way], pipe);
      if (y === at[1]) across("side", side, last);
      else if (pipe) {
        // Pipes turn with junctions. These stand upright, with their arms up, down and to both sides.
        const [upper, lower] = [y, at[1]].map((h, i) =>
          add(new Building("PipelineJunction_Cross", { id: `${id} ${i ? "lower" : "upper"}`, at: [x, h, lift], rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2] })),
        );
        across("side", side, facing(upper, [0, 0, -way]));
        across("drop", facing(upper, [0, -1, 0]), facing(lower, [0, 1, 0]));
        across("last", facing(lower, [0, 0, way]), last);
      } else {
        // The start of the lift looks to -z, and its end to +z. One of them looks to the machine.
        const up = y - at[1],
          joined = { name: out ? "ConveyorAny0" : "ConveyorAny1", pipe, to: [body.id, end] as [string, string] },
          open = { name: out ? "ConveyorAny1" : "ConveyorAny0", pipe },
          it = add(new Lift({ id: `${id} lift`, at: [x, out ? at[1] : y, lift], height: out ? up : -up, turns: 1, endTurns: 2, ends: out ? [joined, open] : [open, joined] }));
        across("side", side, it.ports[out ? 1 : 0]);
      }
      // The items come in at the start of the row, and go out at its end. The belts get the level that they need.
      ports.push({
        id,
        out,
        pipe,
        at: [out ? W : 0, y, z],
        end: [(out ? after : before).id, (pipe ? "PipelineConnection" : "ConveyorAny") + Number(out)],
        items: [item],
        most: (pipe ? Pipe : Belt).speeds.at(-1)!,
        ...(!out && !pipe && { turns: true }),
      });
    }
  });
  const name = machineName(machine),
    factory = new Factory({ name, designer: [W / 8, L / 8, 4], buildings }),
    piece = pieceOf(factory),
    // An item that goes in and comes out again: the machine only needs or makes the difference.
    used = ports.filter((p) => (p.out ? piece.net.get(p.items[0])! > 0 : piece.net.get(p.items[0])! < 0));
  return {
    key,
    name,
    factory,
    piece: {
      ...piece,
      ports: used,
      // What the machine makes and also needs is still something to know.
      notes: [
        ...factory.analysis.problems.filter(({ kind }) => kind === "not connected").map(({ text }) => text),
        ...(model.ports.length ? [] : ["The openings of this machine are not at their exact places here."]),
      ],
    },
  };
}

/**
 * The model of one machine of a row. marks has the belt or the pipe of each opening, and turned the inputs that come in at the other end. No
 * belt goes past the ends of the row, and the first machine needs no merger.
 */
export function machineShape(factory: Factory, marks: Record<string, number>, first: boolean, last: boolean, turned: string[] = []): Factory {
  const markOf = (b: BuildingData) => Object.entries(marks).find(([id]) => b.id.startsWith(id + " "))?.[1],
    isTurned = (b: BuildingData) => turned.some((id) => b.id.startsWith(id + " ")),
    /** The end of a line that leads nowhere. */
    isLoose = (b: BuildingData) => (first && /^out .* before$/.test(b.id)) || (isTurned(b) ? first && / before$/.test(b.id) : last && /^in .* after$/.test(b.id)),
    gone = new Set(factory.buildings.filter(isLoose).map((b) => b.id));
  return factory
    .with({
      buildings: withoutLoneMergers(
        factory.buildings
          .filter((b) => !gone.has(b.id))
          .map((b) => {
            return { ...b, ends: b.ends?.map((e) => (e.to && gone.has(e.to[0]) ? { name: e.name, pipe: e.pipe } : e)) };
          }),
      ),
    })
    .withMarks(markOf, { exact: true });
}
