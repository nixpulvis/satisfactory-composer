// The Space Elevator. It takes the Project Parts of one phase, as a container that is never full, and says how long the phase takes.
import { Belt, Building, Factory } from "satisfactory-engine/factory";
import { Item, Phase, number } from "satisfactory-engine/plan";
import { pieceOf } from "./keyed.ts";
import type { Source } from "./plan.ts";

export const ELEVATOR_NAME = "Space Elevator";
/** The key of a Space Elevator says which phase it is for, from 1. */
export const elevatorKey = (phase: number) => `elevator ${phase}`;
const PHASE_OF = new Map(Phase.all.map((q) => [elevatorKey(q.number), q.number]));
export const isElevator = (key?: string) => PHASE_OF.has(key ?? "");
/** The number of its phase. */
export const phaseNumber = (key: string) => PHASE_OF.get(key)!;
export const phaseOf = (key: string): Phase => Phase.all[phaseNumber(key) - 1];
export const phaseName = (phase: number) => `Phase ${phase}: ${Phase.all[phase - 1].name}`;
/** The first phase that needs an item. */
export const phaseFor = (item: string) => Phase.all.find((q) => q.needs.some(([i]) => i.key === item))?.number;
/** How many of an item a phase needs. */
export const neededOf = (key: string, item: string) => needsOf(key).find(([i]) => i === item)?.[1] ?? 0;
/** The Project Parts of its phase, and how many of each. */
export const needsOf = (key: string) => phaseOf(key).needs.map(([item, count]): [item: string, count: number] => [item.key, count]);
/** The Project Parts of its phase. */
export const itemsOf = (key: string) => phaseOf(key).needs.map(([item]) => item.key);

/** The hours, minutes and seconds of a time in minutes. A part of a second counts as a whole one. */
function partsOf(minutes: number) {
  const all = Math.max(1, Math.ceil(minutes * 60 - 1e-4));
  return [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
}
/** How long something takes, such as "8 h 20 min". */
export const timeText = (minutes: number) =>
  partsOf(minutes)
    .flatMap((n, i) => (n ? [`${number(n)} ${["h", "min", "s"][i]}`] : []))
    .join(" ");
/** The same as a person writes it in the field: 8:05, or 8:05:30 with seconds. */
export function timeInput(minutes: number): string {
  const [hours, ...rest] = partsOf(minutes),
    two = rest.map((n) => String(n).padStart(2, "0"));
  return [hours, two[0], ...(rest[1] ? [two[1]] : [])].join(":");
}
/** The minutes in a text that a person wrote: 8:30, 8:30:15 with seconds, or hours such as 8.5. It gives nothing if the text is none of these. */
export function minutesIn(text: string): number | undefined {
  const [, hours, minutes, seconds = 0] = text.match(/^(\d+):([0-5]\d)(?::([0-5]\d))?$/) ?? [];
  if (minutes) return +hours * 60 + +minutes + +seconds / 60;
  return /^(\d+\.?\d*|\.\d+)$/.test(text) ? Math.round(+text * 3600) / 60 : undefined;
}
/** The minutes that a phase takes, if its parts come at these rates. */
export const minutesOf = (key: string, rates: Record<string, number>) => phaseOf(key).minutesFor(new Map(itemsOf(key).map((item) => [Item.of(item), rates[item] ?? 0])));
/** How long the phase takes, or how many of its parts come in, if that is not all of them. */
export function phaseText(key: string, rates: Record<string, number>): string {
  const phase = phaseOf(key),
    minutes = minutesOf(key, rates),
    come = phase.needs.filter(([item]) => rates[item.key] > 0).length;
  return minutes < Infinity ? timeText(minutes) : come ? `${come} of ${phase.needs.length} parts come in` : "Nothing comes in";
}

/** The size on the foundations, the place of the tower on them, and how high the library draws it. */
const SIZE = 56,
  MIDDLE = SIZE / 2,
  HEIGHT = 52;
/** A Space Elevator on its foundations. Three of its inputs are at the side where the items of a factory come from, and three at the other side. */
export function elevatorSource(key: string): Source {
  // Its side with z below 0 looks to x = 0. A plan has the ids of its belts.
  const elevator = new Building("SpaceElevator", { id: "0", at: [MIDDLE, 1, MIDDLE], turns: 1 }),
    belts = elevator.inputs.map((input, i) => {
      const [x, y, z] = input.at;
      return new Belt([x < MIDDLE ? 0 : SIZE, y, Math.round(z)], input, { id: String(i + 1), mark: Belt.speeds.length });
    }),
    steps = Array.from({ length: SIZE / 8 }, (_, i) => 4 + 8 * i),
    floor = steps.flatMap((x) => steps.map((z) => new Building("Foundation_8x1_01", { id: `floor ${x} ${z}`, at: [x, 0.5, z] }))),
    factory = new Factory({ name: ELEVATOR_NAME, designer: [SIZE / 8, SIZE / 8, 7], buildings: [elevator, ...belts, ...floor] }),
    piece = pieceOf(factory),
    // The library does not know how high it is.
    raised = ({ min, max: [x, , z] }: Source["piece"]["space"]): Source["piece"]["space"] => ({ min, max: [x, 1 + HEIGHT, z] });
  return {
    key,
    name: ELEVATOR_NAME,
    factory,
    piece: {
      ...piece,
      space: raised(piece.space),
      built: raised(piece.built),
      ports: piece.ports.map((q) => ({ ...q, sink: true, stores: true })),
    },
  };
}
/** Why it does not take an item. */
export const whyNotInPhase = (key: string, item: string) => `Phase ${phaseNumber(key)} of the ${ELEVATOR_NAME} doesn't need ${Item.of(item).name}.`;
