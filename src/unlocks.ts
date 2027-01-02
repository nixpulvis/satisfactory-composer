// What the person has unlocked in the game. The setting is for the whole plan, as Max belt is. What is locked is in no list, and what is in the plan already stays.
import { Belt, Extractor, Machine, Pipe, Unlock, type Recipe } from "satisfactory-engine/factory";
import { MACHINES, machineOf } from "./machines.ts";
import { MINERS, mineOf } from "./mines.ts";
import type { Plan, Source } from "./plan";

/** A recipe, or the type of a building. */
export type Unlockable = Recipe | string;
/** The marks of the fastest belt and the fastest pipe. */
export interface Fastest {
  belt: number;
  pipe: number;
}
type Setting = Pick<Plan, "unlocked">;

const PIPES = ["Pipeline", "PipelineMK2"],
  ALL: Fastest = { belt: Belt.speeds.length, pipe: Pipe.speeds.length },
  known = new WeakMap<string[], { set: ReadonlySet<Unlock>; fastest: Fastest }>();

/** The belt of a mark, as a part to unlock. */
export const beltOf = (mark: number): Unlockable => `ConveyorBeltMk${mark}`;
let shown: Unlock[] | undefined;
/** The unlocks that change something here: a machine, a recipe, a belt or a pipe. The others bring only things that Composer does not have, such as Jump Pads. */
export const allUnlocks = (): Unlock[] => {
  if (!shown) {
    const parts: Unlockable[] = [
        ...usedTypes(),
        ...MACHINES.flatMap(({ choices }) => choices.flatMap(ofMachine)),
        ...Belt.speeds.slice(1).map((_, i) => beltOf(i + 2)),
        ...PIPES.slice(1),
      ],
      some = new Set(parts.flatMap((p) => Unlock.waysTo(p).flat()));
    shown = Unlock.all.filter((u) => some.has(u));
  }
  return shown;
};
let used: Set<string> | undefined;
/** The types of the buildings that a person can add here. In a blueprint, only these count, and not its walls or its power poles. */
const usedTypes = () =>
  (used ??= new Set([
    ...MACHINES.map(({ type }) => type),
    ...MINERS,
    "OilPump",
    "WaterPump",
    "FrackingSmasher",
    "FrackingExtractor",
    "StorageContainerMk1",
    "StorageContainerMk2",
    "CentralStorage",
    "ResourceSink",
    "SpaceElevator",
    "ConveyorAttachmentMerger",
    "ConveyorAttachmentMergerPriority",
    "ConveyorAttachmentSplitter",
    "ConveyorAttachmentSplitterSmart",
  ]));
function read(keys: string[]) {
  let own = known.get(keys);
  if (!own) {
    const set = new Set(keys.flatMap((key) => Unlock.of(key) ?? [])),
      // Without a belt or a pipe, the page still needs one to draw: the first one.
      last = (types: Unlockable[]) => Math.max(1, types.findLastIndex((t) => Unlock.has(set, t)) + 1);
    known.set(keys, (own = { set, fastest: { belt: last(Belt.speeds.map((_, i) => beltOf(i + 1))), pipe: last(PIPES) } }));
  }
  return own;
}
/** What is unlocked in a plan. Without a word of the person, it is all. */
export const unlockedIn = ({ unlocked }: Setting): ReadonlySet<Unlock> => (unlocked ? read(unlocked).set : new Set(allUnlocks()));
/** The fastest belt and the fastest pipe that are unlocked. */
export const fastestIn = ({ unlocked }: Setting): Fastest => (unlocked ? read(unlocked).fastest : ALL);
/** If all of some parts are unlocked. */
export const canUse = ({ unlocked }: Setting, ...parts: Unlockable[]) => !unlocked || parts.every((p) => Unlock.has(read(unlocked).set, p));

const partsIn = new WeakMap<Source, Unlockable[]>();
/** What a machine needs: itself, and its recipe if it has one. */
export const ofMachine = ({ type, recipe }: Machine): Unlockable[] => [type, ...(recipe ? [recipe] : [])];
/** What a person has to unlock for a source. Its belts and pipes do not count, because they get the marks that the plan permits. */
export function toUnlock(s: Source): Unlockable[] {
  let parts = partsIn.get(s);
  if (!parts) {
    const machine = machineOf(s.key),
      mine = mineOf(s.key);
    parts = machine
      ? ofMachine(machine)
      : mine
        ? [...new Set(s.factory.buildings.filter((b) => b instanceof Extractor).map((b) => b.type)), mine.machine]
        : [...new Set(s.factory.buildings.filter((b) => usedTypes().has(b.type)).flatMap((b): Unlockable[] => (b instanceof Machine ? ofMachine(b) : [b.type])))];
    partsIn.set(s, parts);
  }
  return parts;
}
/** What is still to unlock for some parts. Of several ways to unlock a part, it is the one that needs the least. */
export function lockedFor(plan: Setting, parts: Unlockable[]): Unlock[] {
  if (canUse(plan, ...parts)) return [];
  const { set } = read(plan.unlocked!),
    missing = parts.flatMap((p) => {
      const ways = Unlock.waysTo(p).map((way) => way.filter((u) => !set.has(u)));
      return ways.sort((a, b) => a.length - b.length)[0] ?? [];
    });
  return [...new Set(missing)];
}
/** What an unlock is and where it comes from, such as "Oil Processing (Tier 5)". */
export const unlockText = ({ kind, name, group }: Unlock) => `${name} (${kind === "alternate" ? "alternate recipe" : group})`;
/** Unlock some more in a plan, or lock it. If all is unlocked, the plan needs no list. */
export function setUnlocked(plan: Setting, some: Iterable<Unlock>, on: boolean) {
  const set = new Set(unlockedIn(plan));
  for (const u of some) set[on ? "add" : "delete"](u);
  if (set.size === allUnlocks().length) delete plan.unlocked;
  // A new list each time: what the page knows about the old one stays right.
  else
    plan.unlocked = allUnlocks()
      .filter((u) => set.has(u))
      .map((u) => u.key);
}
/** The list in a saved plan, if it is one. What this version does not know goes away. */
export const readUnlocked = (data: unknown): string[] | undefined =>
  Array.isArray(data)
    ? allUnlocks()
        .filter((u) => data.includes(u.key))
        .map((u) => u.key)
    : undefined;
