// The Space Elevator. It takes the Project Parts of one phase, as a container that is never full, and says how long the phase takes.
import type { Blueprint, Building } from "satisfactory-engine/blueprint";
import { SPACE_ELEVATOR_INPUTS } from "satisfactory-engine/model";
import { BELTS, PHASES, itemName, minutesFor, number, pieceOf, type Phase } from "satisfactory-engine/plan";
import type { Source } from "./plan.ts";

export const ELEVATOR_NAME = "Space Elevator";
/** The key of a Space Elevator says which phase it is for, from 1. */
export const elevatorKey = (phase: number) => `elevator ${phase}`;
const PHASE_OF = new Map(PHASES.map((_, i) => [elevatorKey(i + 1), i + 1]));
export const isElevator = (key?: string) => PHASE_OF.has(key ?? "");
/** The number of its phase. */
export const phaseNumber = (key: string) => PHASE_OF.get(key)!;
export const phaseOf = (key: string): Phase => PHASES[phaseNumber(key) - 1];
export const phaseName = (phase: number) => `Phase ${phase}: ${PHASES[phase - 1].name}`;
/** The first phase that needs an item. */
export const phaseFor = (item: string) => PHASES.findIndex((q) => q.needs.some(([i]) => i === item)) + 1 || undefined;
/** How many of an item a phase needs. */
export const neededOf = (key: string, item: string) => phaseOf(key).needs.find(([i]) => i === item)?.[1] ?? 0;
/** The Project Parts of its phase. */
export const itemsOf = (key: string) => phaseOf(key).needs.map(([item]) => item);

export const wholeMinutes = (minutes: number) => Math.max(1, Math.ceil(minutes - 1e-6));
/** How long something takes, in whole minutes. */
export function timeText(minutes: number): string {
  const all = wholeMinutes(minutes),
    hours = Math.floor(all / 60);
  return [...(hours ? [`${number(hours)} h`] : []), ...(all % 60 ? [`${all % 60} min`] : [])].join(" ");
}
/** How long the phase takes, or how many of its parts come in, if that is not all of them. */
export function phaseText(key: string, rates: Record<string, number>): string {
  const phase = phaseOf(key),
    minutes = minutesFor(phase, rates),
    come = phase.needs.filter(([item]) => rates[item] > 0).length;
  return minutes < Infinity ? timeText(minutes) : come ? `${come} of ${phase.needs.length} parts come in` : "Nothing comes in";
}

/** The size on the foundations, the place of the tower on them, and how high the library draws it. */
const SIZE = 56,
  MIDDLE = SIZE / 2,
  HEIGHT = 52;
/** A Space Elevator on its foundations. Three of its inputs are at the side where the items of a factory come from, and three at the other side. */
export function elevatorSource(key: string): Source {
  const buildings: Building[] = [],
    add = (type: string, position: Building["position"], more: Partial<Building> = {}) =>
      buildings.push({ id: String(buildings.length), type, position, rotation: [0, 0, 0, 1], scale: [1, 1, 1], ...more }),
    names = SPACE_ELEVATOR_INPUTS.map((_, i) => `Input${i + 1}`);
  // Its side with z below 0 looks to x = 0.
  add("SpaceElevator", [MIDDLE, 1, MIDDLE], {
    rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    ends: names.map((name, i) => ({ name, pipe: false, to: [String(i + 1), "ConveyorAny1"] })),
  });
  SPACE_ELEVATOR_INPUTS.forEach(([x, y, z], i) => {
    const edge = z < 0 ? 0 : SIZE;
    add("ConveyorBeltMk" + BELTS.length, [edge, y + 1, MIDDLE - x], {
      path: [
        [0, 0, 0],
        [MIDDLE + z - edge, 0, 0],
      ],
      ends: [
        { name: "ConveyorAny0", pipe: false },
        { name: "ConveyorAny1", pipe: false, to: ["0", names[i]] },
      ],
    });
  });
  for (let x = 4; x < SIZE; x += 8) for (let z = 4; z < SIZE; z += 8) add("Foundation_8x1_01", [x, 0.5, z]);
  const blueprint: Blueprint = { name: ELEVATOR_NAME, description: "", designer: [SIZE / 8, SIZE / 8, 7], cost: [], buildings, gameBuild: 0 },
    piece = pieceOf(blueprint),
    // The library does not know how high it is.
    raised = ([x, , z]: Source["piece"]["max"]): Source["piece"]["max"] => [x, 1 + HEIGHT, z];
  return {
    key,
    name: ELEVATOR_NAME,
    blueprint,
    piece: {
      ...piece,
      max: raised(piece.max),
      tight: { ...piece.tight, max: raised(piece.tight.max) },
      ports: piece.ports.map((q) => ({ ...q, sink: true, stores: true })),
    },
  };
}
/** Why it does not take an item. */
export const whyNotInPhase = (key: string, item: string) => `Phase ${phaseNumber(key)} of the ${ELEVATOR_NAME} doesn't need ${itemName(item)}.`;
