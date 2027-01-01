// A lock keeps a node at the numbers that it has now, to see what the same machines give when something else in the plan changes.
import { isJunction, isOnStandby, isSink, sunkAt } from "./sinks.ts";
import { dropSigns, ownSign, type Key } from "./signs.ts";
import type { Outpost, Place, Plan, Result, Sources } from "./plan.ts";
import { placesIn } from "./outposts.ts";

/** The numbers that a lock takes the place of. What fills a container follows from what comes in, thus that stays as it is. */
const LOCKED = ["limit", "clock", "goal", "asks", "points", "minutes", "signs"] as const;
/** The numbers of the person while a node is locked. They come back when the person unlocks it. */
export type Own = Pick<Place, (typeof LOCKED)[number]>;

/** What a lock sets, each exactly: the count and the clock speed of machines, and the rates of a sink or a storage. Nothing for what does not work now. */
function numbersNow(plan: Plan, sources: Sources, result: Pick<Result, "copies" | "flows">, p: Place): Own | undefined {
  const s = sources.get(p.source);
  if (!s || s.missing || isJunction(p.source) || isOnStandby(plan, p)) return;
  if (isSink(s)) {
    // What goes on from a container is for the machines after it, and not a number of its own.
    const asks = Object.fromEntries(
      sunkAt(plan, p.id)
        .filter((item) => !plan.links.some((l) => l.from === p.id && l.item === item))
        .map((item) => [item, plan.links.reduce((sum, l) => sum + (l.to === p.id && l.item === item ? (result.flows[l.id] ?? 0) : 0), 0)] as const)
        .filter(([, rate]) => rate > 1e-3),
    );
    return Object.keys(asks).length ? { asks } : undefined;
  }
  const { copies, speed, efficiency = 1 } = result.copies[p.id],
    // An output of the person holds it back. Without that, the clock speed has to.
    byOutput = p.goal && !p.goal.auto && ownSign(p, "goal") !== ">" && result.copies[p.id].byOutput;
  return copies && speed > 1e-6 ? { limit: copies, clock: byOutput ? speed * efficiency : speed } : undefined;
}
/** The nodes that a press on Lock is for: those that are locked, and those that have numbers now. */
export const lockable = (plan: Plan, sources: Sources, result: Pick<Result, "copies" | "flows">, some: (Place | Outpost)[]): Place[] => [
  ...new Set(some.flatMap((q) => ("source" in q ? [q] : placesIn(plan, q.id))).filter((p) => p.lock || numbersNow(plan, sources, result, p))),
];
export function lock(plan: Plan, sources: Sources, result: Pick<Result, "copies" | "flows">, p: Place) {
  const now = p.lock ? undefined : numbersNow(plan, sources, result, p);
  if (!now) return;
  const own: Own = {};
  for (const key of LOCKED) {
    // The page chooses a goal of its own again when it is unlocked.
    if (p[key] !== undefined && !(key === "goal" && p.goal!.auto)) Object.assign(own, { [key]: p[key] });
    delete p[key];
  }
  const exactly = Object.keys(now).flatMap((key) => (key === "asks" ? Object.keys(now.asks!).map((i) => `asks ${i}`) : [key])) as Key[];
  Object.assign(p, now);
  // The other rates of a container stay as they are.
  if (own.asks) p.asks = { ...own.asks, ...now.asks };
  p.signs = { ...own.signs, ...Object.fromEntries(exactly.map((key) => [key, "="])) };
  p.lock = own;
  dropSigns(p);
}
export function unlock(p: Place) {
  if (!p.lock) return;
  const own = p.lock;
  for (const key of LOCKED) delete p[key];
  delete p.lock;
  Object.assign(p, own);
  // The fills could change while it was locked.
  dropSigns(p);
}
/** A place with only the numbers of the person. */
export function ownOf(p: Place): Place {
  if (!p.lock) return p;
  const q = { ...p };
  for (const key of LOCKED) delete q[key];
  return { ...q, ...p.lock };
}
