// What the person has unlocked in the game. The setting is for the whole plan, as Max belt is. What is locked is in no list, and what is in the plan already stays.
import { Belt, Extractor, Machine, Unlock, Unlocks, type Unlockable } from "satisfactory-engine/factory";
import { MACHINES, machineOf } from "./machines.ts";
import { MINERS, mineOf } from "./mines.ts";
import type { Plan, Source } from "./plan";

type Setting = Pick<Plan, "unlocked">;

/** The types of the belts and the pipes, from Mk.1. */
export const BELTS = Belt.speeds.map((_, i) => `ConveyorBeltMk${i + 1}`),
  PIPES = ["Pipeline", "PipelineMK2"];
const /** What nobody can lock: Tier 0, so that a new plan has something to build and the first belt, and the foundations below the machines. */
  ALWAYS = [...[2, 3, 4, 5, 6].map((n) => `Tier 0 - HUB Upgrade ${n}`), "Tier 1 - Base Building"].map(Unlock.of),
  /** It brings the MAM. Without it, no research counts. */
  MAM = Unlock.of("Tier 1 - Field Research"),
  /** Composer does not use them yet. Each of them has an issue on GitHub. */
  LATER = [
    "Tier 3 - Vehicular Transport",
    "Tier 4 - Expanded Power Infrastructure",
    "Tier 6 - Monorail Train Technology",
    "Tier 6 - Railway Signalling",
    "Tier 8 - Aeronautical Engineering",
    "Alien Technology Research - Power Augmenter",
    "Caterium Research - Geothermal Generator",
    "Caterium Research - Power Poles Mk.2",
    "Caterium Research - Power Poles Mk.3",
    "Caterium Research - Power Switch",
    "Caterium Research - Priority Power Switch",
    "Caterium Research - Programmable Splitter",
    "Quartz Research - Radar Technology",
  ].map(Unlock.of);
export const isAlways = (u: Unlock) => ALWAYS.includes(u);
export const isLater = (u: Unlock) => LATER.includes(u);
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
let shown: Unlock[] | undefined;
/**
 * The unlocks that the page shows: those that change something here, such as a machine, a recipe, a belt or a pipe, those that others need, and those that
 * Composer will use later. The others bring only things that it does not plan, such as Jump Pads.
 */
export const allUnlocks = (): Unlock[] => {
  if (!shown) {
    const recipes = MACHINES.flatMap(({ choices }) => choices.flatMap((m) => m.recipe ?? [])),
      some = new Set([...[...usedTypes(), ...recipes, ...BELTS, ...PIPES].flatMap((what) => Unlock.waysTo(what).flat()), ...ALWAYS, ...LATER, MAM]);
    shown = Unlock.all.filter((u) => some.has(u));
  }
  return shown;
};
/** What is unlocked in a plan. Without a word of the person, it is all. */
export const unlockedIn = ({ unlocked }: Setting): Unlocks => unlocked ?? new Unlocks(allUnlocks());
/** If all of some parts are unlocked in a plan. */
export const canUse = ({ unlocked }: Setting, ...parts: Unlockable[]) => !unlocked || parts.every((part) => unlocked.canUse(part));
/** What is still to unlock in a plan for some parts. */
export const lockedFor = ({ unlocked }: Setting, parts: Unlockable[]): Unlock[] => (unlocked ? [...new Set(parts.flatMap((part) => unlocked.missingFor(part)))] : []);

const partsIn = new WeakMap<Source, Unlockable[]>();
/** What a person has to unlock for a source. Its belts and pipes do not count, because they get the marks that the plan permits. */
export function toUnlock(s: Source): Unlockable[] {
  let parts = partsIn.get(s);
  if (!parts) {
    const machine = machineOf(s.key),
      mine = mineOf(s.key),
      { buildings } = s.factory;
    if (machine) parts = [machine];
    else if (mine) parts = [...new Set([...buildings.filter((b) => b instanceof Extractor).map((b) => b.type), mine.machine])];
    else parts = [...new Set(buildings.filter((b) => usedTypes().has(b.type)).map((b) => (b instanceof Machine ? b : b.type)))];
    partsIn.set(s, parts);
  }
  return parts;
}
/** What an unlock is and where it comes from, such as "Oil Processing (Tier 5)". */
export const unlockText = ({ kind, name, group }: Unlock) => `${name} (${kind === "alternate" ? "alternate recipe" : group})`;
/** With what is always there, and without research if there is no MAM. */
function mended(some: Iterable<Unlock>): Unlocks {
  const all = new Unlocks([...ALWAYS, ...some]);
  return all.has(MAM) ? all : new Unlocks([...all].filter((u) => u.kind !== "research"));
}
/**
 * Unlock some more in a plan, or lock it. A milestone also unlocks all milestones of the phases before it, because the Space Elevator opens the tiers in order.
 * Research unlocks the MAM too, and without the MAM, all research is locked. If all is unlocked, the plan needs no list.
 */
export function setUnlocked(plan: Setting, some: Unlock[], on: boolean) {
  const set = new Set(unlockedIn(plan));
  for (const u of some) set[on ? "add" : "delete"](u);
  if (on) {
    if (some.some((u) => u.kind === "research")) set.add(MAM);
    const last = Math.max(0, ...some.map((u) => u.phase?.number ?? 0));
    for (const u of allUnlocks()) if (u.phase && u.phase.number < last) set.add(u);
  }
  const all = mended(allUnlocks().filter((u) => set.has(u)));
  if (all.size === allUnlocks().length) delete plan.unlocked;
  else plan.unlocked = all;
}
/** The list in a saved plan. What this version does not know goes away. */
export function readUnlocked(keys: string[]): Unlocks {
  const all = Unlocks.from(keys);
  return mended(allUnlocks().filter((u) => all.has(u)));
}
