// Single machines, to think a production line through before there is a blueprint for it. Each one stands on its own foundations. Its belts and
// pipes go along the row, thus the copies stand side by side and share them, as in a blueprint.
import { connectorsOf, kindOf, withMark, type Blueprint, type Building } from "satisfactory-blueprint-viewer/blueprint";
import { BELTS, PIPES, RECIPES, isFluid, isGenerator, itemName, pieceOf, recipesOf, type Port } from "satisfactory-blueprint-viewer/plan";
import { RAW, withoutLoneMergers } from "./mines.ts";
import type { Source } from "./plan";
import { purposeOf } from "./power.ts";

type Vec3 = Building["position"];
const FIRST = ["SmelterMk1", "ConstructorMk1", "AssemblerMk1", "FoundryMk1", "OilRefinery", "Packager", "ManufacturerMk1", "Blender"],
  /** The generators are the last ones, from the first one of the game to the last. */
  LAST = ["GeneratorBiomass_Automated", "GeneratorCoal", "GeneratorFuel", "GeneratorNuclear"],
  rank = (machine: string) => (FIRST.includes(machine) ? FIRST.indexOf(machine) : FIRST.length + 1 + LAST.indexOf(machine)),
  // What comes out of the ground.
  isOther = (recipe: string) => recipe.startsWith("Extract "),
  /** The game names them so. */
  ALTERNATE = "Alternate: ";
export const isAlternate = (recipe: string) => RECIPES[recipe].name.startsWith(ALTERNATE),
  /** The name of a recipe in a list that has only alternate ones, or none. */
  shortName = (recipe: string) => RECIPES[recipe].name.replace(ALTERNATE, "");
/** The recipes of each machine, without what comes out of the ground (mines.ts). The recipes of a generator are its fuels. The alternate recipes are last. */
export const MACHINES: { machine: string; name: string; recipes: string[] }[] = [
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
    recipes: recipesOf(machine),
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
    order = (r: string) => [+isAlternate(r), odd(RECIPES[r]), +(out && purposeOf(r) !== item), +(out && RECIPES[r].name !== itemName(item))];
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
  return list.find((r) => RECIPES[r].name === itemName(item)) ?? only(list) ?? only(list.filter((r) => RECIPES[r].in.every(([i]) => automatic.has(i))));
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
/** The size of a generator with a model of its own, along x and z. The model does not say it. */
const SIZES: Record<string, { w: number; l: number }> = { GeneratorCoal: { w: 10, l: 27 }, GeneratorFuel: { w: 20, l: 20 } },
  sizeOf = (machine: string) => {
    const { shape } = kindOf(machine);
    return SIZES[machine] ?? { w: "w" in shape ? shape.w : 8, l: "l" in shape ? shape.l : 10 };
  };
const FLOOR = 1,
  /** From the line along the row to the edge of the foundations: half of a splitter. */
  EDGE = 2,
  /** From an opening to its lift, and from the lift to the splitter. */
  LIFT = 2,
  BEFORE = 3;

/** The openings at one side, with their lines one above the other: fluids at the bottom, and then the belts, with lifts at the machine. */
function openings(machine: string, items: string[], out: boolean, turned: boolean): Opening[] {
  const { l: long } = sizeOf(machine),
    known = connectorsOf(machine).filter((c) => /out/i.test(c.name) === out),
    all = [true, false].flatMap((pipe) => {
      const mine = items.filter((i) => isFluid(i) === pipe),
        // Without its openings in the data, they stand side by side at the edge of the machine.
        ends = known.length
          ? known.filter((c) => c.pipe === pipe).map((c) => ({ name: c.name, at: (turned ? [-c.at[0], c.at[1], -c.at[2]] : c.at) as Vec3 }))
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
  const { machine, in: needs, out: makes } = RECIPES[recipe],
    { w: wide, l: long } = sizeOf(machine),
    // The items go through each machine from -z to +z.
    turned = connectorsOf(machine).some((c) => /in/i.test(c.name) && !/out/i.test(c.name) && c.way[2] > 0),
    sides = [needs, makes].map((l, i) =>
      openings(
        machine,
        l.map(([item]) => item),
        !!i,
        turned,
      ),
    ),
    /** The space from the middle of the machine to the edge. */
    room = sides.map((l) => Math.max(long / 2, ...l.map((o) => Math.abs(o.at[2]) + EDGE + (o.line > o.at[1] ? LIFT + BEFORE : o.pipe ? 2 : 3)))),
    W = Math.ceil(wide / 8) * 8,
    L = Math.ceil((room[0] + room[1]) / 8) * 8,
    x0 = W / 2,
    z0 = Math.floor(room[0] + (L - room[0] - room[1]) / 2),
    buildings: Building[] = [],
    add = (id: string, type: string, position: Vec3, more: Partial<Building> = {}) => {
      const b: Building = { id, type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ends: [], ...more };
      buildings.push(b);
      return b;
    },
    join = (a: Building, end: string, b: Building, other: string, pipe: boolean) => {
      a.ends!.push({ name: end, pipe, to: [b.id, other] });
      b.ends!.push({ name: other, pipe, to: [a.id, end] });
    },
    ports: Port[] = [];
  for (let x = 4; x < W; x += 8) for (let z = 4; z < L; z += 8) add(`floor ${x} ${z}`, "Foundation_8x1_01", [x, 0.5, z]);
  const body = add("machine", machine, [x0, FLOOR, z0], { recipeClass: recipe, ...(turned && { rotation: [0, 1, 0, 0] }) });
  // The pole is in the corner from which its line goes around the machine.
  add("pole", "PowerPoleMk1", [machine === "Blender" ? 0.5 : W - 0.5, FLOOR, machine === "OilRefinery" || isGenerator(machine) ? L - 0.5 : 0.5]);
  add("power", "PowerLine", [0, 0, 0], { wire: ["pole", "machine"], ends: undefined });

  sides.forEach((list, k) => {
    const out = !!k,
      // To the machine, away from the line.
      way = out ? -1 : 1,
      z = out ? L - EDGE : EDGE;
    for (const { item, pipe, end, at, line: y } of list) {
      const id = `${out ? "out" : "in"} ${item}`,
        x = x0 + at[0],
        opening = z0 + at[2],
        [start, stop] = pipe ? ["PipelineConnection0", "PipelineConnection1"] : ["ConveyorAny0", "ConveyorAny1"],
        /** A belt or a pipe, in the direction in which its items go. */
        run = (part: string, a: Vec3, b: Vec3) => add(`${id} ${part}`, pipe ? "Pipeline" : "ConveyorBeltMk1", a, { path: [[0, 0, 0], b.map((v, i) => v - a[i]) as Vec3] }),
        joint = add(`${id} joint`, pipe ? "PipelineJunction_Cross" : out ? "ConveyorAttachmentMerger" : "ConveyorAttachmentSplitter", [x, y, z]),
        [left, right, side] = pipe ? ["Connection0", "Connection1", out ? "Connection3" : "Connection2"] : ["Input1", "Output1", out ? "Input3" : "Output2"],
        before = run("before", [0, y, z], [x - 1, y, z]),
        after = run("after", [x + 1, y, z], [W, y, z]);
      before.ends!.push({ name: start, pipe });
      join(before, stop, joint, left, pipe);
      join(joint, right, after, start, pipe);
      after.ends!.push({ name: stop, pipe });
      /** From the line to the machine: each part with the names of its ends there. */
      const parts: { b: Building; near: string; far: string }[] = [],
        level = (part: string, from: number, to: number, h: number) =>
          parts.push(out ? { b: run(part, [x, h, to], [x, h, from]), near: stop, far: start } : { b: run(part, [x, h, from], [x, h, to]), near: start, far: stop }),
        lift = opening - way * LIFT;
      if (y === at[1]) level("side", z + way, opening, y);
      else if (pipe) {
        // Pipes turn with junctions. These stand upright, with their arms up, down and to both sides.
        const upright: Building["rotation"] = [0, 0, Math.SQRT1_2, Math.SQRT1_2],
          [toLine, toMachine] = out ? ["Connection2", "Connection3"] : ["Connection3", "Connection2"];
        level("side", z + way, lift - way, y);
        parts.push({ b: add(`${id} upper`, "PipelineJunction_Cross", [x, y, lift], { rotation: upright }), near: toLine, far: "Connection0" });
        const [low, high]: Vec3[] = [
          [x, at[1] + 1, lift],
          [x, y - 1, lift],
        ];
        parts.push({ b: out ? run("drop", low, high) : run("drop", high, low), near: out ? stop : start, far: out ? start : stop });
        parts.push({ b: add(`${id} lower`, "PipelineJunction_Cross", [x, at[1], lift], { rotation: upright }), near: "Connection1", far: toMachine });
        level("last", lift + way, opening, at[1]);
      } else {
        level("side", z + way, lift, y);
        const up = y - at[1];
        // The start of the lift looks to -z, and its end to +z.
        parts.push({
          b: add(`${id} lift`, "ConveyorLiftMk1", [x, out ? at[1] : y, lift], {
            rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
            top: [0, out ? up : -up, 0],
            topTurn: [0, 1, 0, 0],
          }),
          near: out ? stop : start,
          far: out ? start : stop,
        });
      }
      parts.forEach(({ b, near }, i) => (i ? join(parts[i - 1].b, parts[i - 1].far, b, near, pipe) : join(joint, side, b, near, pipe)));
      const last = parts.at(-1)!;
      join(last.b, last.far, body, end, pipe);
      // The items come in at the start of the row, and go out at its end. The belts get the level that they need.
      ports.push({
        id,
        out,
        pipe,
        at: [out ? W : 0, y, z],
        end: [(out ? after : before).id, out ? stop : start],
        items: [item],
        most: (pipe ? PIPES : BELTS).at(-1)!,
        ...(!out && !pipe && { turns: true }),
      });
    }
  });
  const name = machineName(recipe),
    blueprint: Blueprint = { name, description: "", designer: [W / 8, L / 8, 4], cost: [], buildings, gameBuild: 0 },
    piece = pieceOf(blueprint),
    // An item that goes in and comes out again: the machine only needs or makes the difference.
    used = ports.filter((p) => (p.out ? piece.net[p.items[0]] > 0 : piece.net[p.items[0]] < 0));
  return {
    key,
    name,
    blueprint,
    piece: {
      ...piece,
      ports: used,
      // What the machine makes and also needs is still something to know.
      notes: [
        ...piece.notes.filter((n) => n.includes("also needs")),
        ...(connectorsOf(machine).length ? [] : ["The openings of this machine are not at their exact places here."]),
      ],
    },
  };
}

/**
 * The model of one machine of a row. marks has the belt or the pipe of each opening, and turned the inputs that come in at the other end. No
 * belt goes past the ends of the row, and the first machine needs no merger.
 */
export function machineShape(blueprint: Blueprint, marks: Record<string, number>, first: boolean, last: boolean, turned: string[] = []): Blueprint {
  const markOf = (b: Building) => Object.entries(marks).find(([id]) => b.id.startsWith(id + " "))?.[1],
    isTurned = (b: Building) => turned.some((id) => b.id.startsWith(id + " ")),
    /** The end of a line that leads nowhere. */
    isLoose = (b: Building) => (first && /^out .* before$/.test(b.id)) || (isTurned(b) ? first && / before$/.test(b.id) : last && /^in .* after$/.test(b.id)),
    gone = new Set(blueprint.buildings.filter(isLoose).map((b) => b.id));
  return {
    ...blueprint,
    buildings: withoutLoneMergers(
      blueprint.buildings
        .filter((b) => !gone.has(b.id))
        .map((b) => {
          const mark = markOf(b),
            type = mark ? withMark(b.type, mark) : b.type;
          return { ...b, type, ends: b.ends?.map((e) => (e.to && gone.has(e.to[0]) ? { name: e.name, pipe: e.pipe } : e)) };
        }),
    ),
  };
}
