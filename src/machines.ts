// Single machines, to think a production line through before there is a blueprint for it. Each one stands on its own foundations. Its belts and
// pipes go along the row, thus the copies stand side by side and share them, as in a blueprint.
import { kindOf, type BuildingData } from "satisfactory-engine/blueprint";
import { Belt, Building, Factory, Generator, Lift, Machine, Merger, Pipe, PowerLine, Splitter, type BuildingPort } from "satisfactory-engine/factory";
import { Item, type GeneratorType, type MachineType } from "satisfactory-engine/plan";
import { facing, floorOf, openingAt } from "./blocks.ts";
import { RECIPES, burning, machineFor, pieceOf, type Port } from "./keyed.ts";
import { RAW, withoutLoneMergers } from "./mines.ts";
import type { Source } from "./plan";
import { purposeOf } from "./power.ts";

type Vec3 = BuildingData["position"];
const FIRST = ["SmelterMk1", "ConstructorMk1", "AssemblerMk1", "FoundryMk1", "OilRefinery", "Packager", "ManufacturerMk1", "Blender"],
  /** The generators are the last ones, from the first one of the game to the last. */
  LAST = ["GeneratorBiomass_Automated", "GeneratorCoal", "GeneratorFuel", "GeneratorNuclear"],
  rank = (machine: string) => (FIRST.includes(machine) ? FIRST.indexOf(machine) : FIRST.length + 1 + LAST.indexOf(machine)),
  isGenerator = (machine: string): machine is GeneratorType => Generator.types.includes(machine as GeneratorType),
  // What comes out of the ground.
  isOther = (recipe: string) => recipe.startsWith("Extract "),
  /** The game names them so. */
  ALTERNATE = "Alternate: ";
export const isAlternate = (recipe: string) => RECIPES[recipe].name.startsWith(ALTERNATE),
  /** The name of a recipe in a list that has only alternate ones, or none. */
  shortName = (recipe: string) => RECIPES[recipe].name.replace(ALTERNATE, "");
/** The recipes of each machine, without what comes out of the ground (mines.ts). The recipes of a generator are its fuels. The alternate recipes are last. */
export const MACHINES: { machine: Machine["type"]; name: string; recipes: string[] }[] = [
  ...new Set(
    Object.keys(RECIPES)
      .filter((r) => !isOther(r))
      .map((r) => RECIPES[r].machine),
  ),
]
  .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  .map((machine) => ({
    machine,
    name: kindOf(machine).name,
    recipes: isGenerator(machine) ? new Generator(machine).fuels.map((fuel) => burning(machine, fuel.key)) : new Machine(machine as MachineType).recipes.map((r) => r.key),
  }));

export const machineKey = (recipe: string) => "machine:" + recipe;
/** The recipe that the key of a source has, if it is a machine. */
export function recipeOf(key: string): string | undefined {
  const recipe = key.startsWith("machine:") ? key.slice(8) : "";
  return Object.hasOwn(RECIPES, recipe) && !isOther(recipe) ? recipe : undefined;
}
export const machineName = (recipe: string) => `${kindOf(RECIPES[recipe].machine).name}: ${RECIPES[recipe].name}`;

/** The recipes that make an item or need it. Those that are for this item come first, and the alternate ones are last. */
export function recipesFor(item: string, out: boolean): { recipe: string; alternate: boolean }[] {
  const side = out ? "out" : "in",
    // To unpack something, somebody has to pack it first. And a Converter makes what usually comes out of the ground.
    odd = ({ machine, name }: (typeof RECIPES)[string]) => +(machine === "Converter" || name.startsWith("Unpackage")),
    order = (r: string) => [+isAlternate(r), odd(RECIPES[r]), +(out && purposeOf(r) !== item), +(out && RECIPES[r].name !== Item.of(item).name)];
  return MACHINES.flatMap((m) => m.recipes)
    .filter((r) => RECIPES[r][side].some(([i]) => i === item))
    .map((recipe) => ({ recipe, by: order(recipe) }))
    .sort((a, b) => a.by.map((v, i) => v - b.by[i]).find((v) => v) ?? 0)
    .map(({ recipe }) => ({ recipe, alternate: isAlternate(recipe) }));
}
/** What a factory can make without a person who finds a part of it by hand, such as wood or a Power Slug. */
const automatic = (() => {
  const made = new Set(RAW),
    recipes = MACHINES.flatMap((m) => m.recipes).map((r) => RECIPES[r]);
  for (let old = 0; old < made.size;) {
    old = made.size;
    for (const { in: needs, out } of recipes) if (needs.every(([i]) => made.has(i))) for (const [i] of out) made.add(i);
  }
  return made;
})();
/**
 * The recipe that a person expects for an item: the one with its name, or the only one. If there are more, it is the only one that needs nothing found
 * by hand, or the person has to choose. An alternate one counts only if no other recipe is for the item, such as for Compacted Coal.
 */
export function usualRecipe(item: string): string | undefined {
  const all = recipesFor(item, true).filter(({ recipe: r }) => RECIPES[r].out[0]?.[0] === item && !RECIPES[r].name.startsWith("Unpackage")),
    base = all.filter((r) => !r.alternate),
    list = (base.length ? base : all).map(({ recipe }) => recipe),
    only = (l: string[]) => (l.length === 1 ? l[0] : undefined);
  return list.find((r) => RECIPES[r].name === Item.of(item).name) ?? only(list) ?? only(list.filter((r) => RECIPES[r].in.every(([i]) => automatic.has(i))));
}

/** An opening of the machine that its recipe uses, and the height of its line. */
interface Opening {
  item: string;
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
function openings({ size, ports }: Machine, items: string[], out: boolean): Opening[] {
  const { length: long } = size,
    known = ports.filter((p) => p.out === out),
    all = [true, false].flatMap((pipe) => {
      const mine = items.filter((i) => Item.of(i).isFluid === pipe),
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
  const recipe = recipeOf(key);
  if (!recipe) return;
  const { in: needs, out: makes } = RECIPES[recipe],
    machine = RECIPES[recipe].machine,
    // The items go through each machine from -z to +z.
    turns = machineFor(recipe).ports.some((p) => p.out === false && p.way[2] > 0) ? 2 : 0,
    /** The machine at the origin. */
    model = machineFor(recipe, { turns }),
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
    body = machineFor(recipe, { id: "machine", at: [x0, FLOOR, z0], turns }),
    // The pole is in the corner from which its line goes around the machine.
    pole = new Building("PowerPoleMk1", { id: "pole", at: [machine === "Blender" ? 0.5 : W - 0.5, FLOOR, machine === "OilRefinery" || isGenerator(machine) ? L - 0.5 : 0.5] }),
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
  const name = machineName(recipe),
    factory = new Factory({ name, designer: [W / 8, L / 8, 4], buildings }),
    piece = pieceOf(factory),
    // An item that goes in and comes out again: the machine only needs or makes the difference.
    used = ports.filter((p) => (p.out ? piece.net[p.items[0]] > 0 : piece.net[p.items[0]] < 0));
  return {
    key,
    name,
    factory,
    piece: {
      ...piece,
      ports: used,
      // What the machine makes and also needs is still something to know.
      notes: [...piece.notes.filter((n) => n.includes("also needs")), ...(model.ports.length ? [] : ["The openings of this machine are not at their exact places here."])],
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
