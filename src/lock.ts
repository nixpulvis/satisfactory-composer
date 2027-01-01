// A lock keeps machines as they are now, to see what the same ones give when something else in the plan changes.
import { isOnStandby, isSink, SINK, takesParts } from "./sinks.ts";
import { ownSign, signOf, type Sign } from "./signs.ts";
import type { Outpost, Place, Plan, Result, Sources } from "./plan.ts";
import { placesIn } from "./outposts.ts";

/** The numbers that a lock takes the place of. */
const LOCKED = ["limit", "clock", "goal", "signs"] as const;
/** The numbers of the person while a place is locked. They come back when the person unlocks it. */
export type Own = Pick<Place, (typeof LOCKED)[number]>;

/** Only what has machines can be locked. What comes to a sink or a storage follows from the machines before it. */
export const canLock = ({ source }: Pick<Place, "source">) => source !== SINK && !takesParts(source);
/**
 * What a lock sets: exactly the count, and the clock speed as the most, because an output follows from these two. Machines that always had to make
 * something, because of an exact clock speed or output or one of at least, keep exactly the clock speed that they have now. Nothing for what does not work.
 */
function numbersNow(plan: Plan, sources: Sources, result: Pick<Result, "copies">, p: Place): Own | undefined {
  const s = sources.get(p.source);
  if (!canLock(p) || !s || s.missing || isSink(s) || isOnStandby(plan, p)) return;
  const { copies, speed, efficiency = 1, byOutput } = result.copies[p.id],
    mustWork = (sign?: Sign) => sign === "=" || sign === ">",
    always = (p.clock !== undefined && mustWork(signOf(p, "clock"))) || (!p.goal?.auto && mustWork(ownSign(p, "goal")));
  if (!copies || speed < 1e-6) return;
  // An output of the person can hold it back. Without that, the clock speed has to.
  return { limit: copies, clock: byOutput ? speed * efficiency : speed, signs: { limit: "=", clock: always ? "=" : "<" } };
}
/** The places that a press on Lock is for: those that are locked, and those that work now. */
export const lockable = (plan: Plan, sources: Sources, result: Pick<Result, "copies">, some: (Place | Outpost)[]): Place[] => [
  ...new Set(some.flatMap((q) => ("source" in q ? [q] : placesIn(plan, q.id))).filter((p) => p.lock || numbersNow(plan, sources, result, p))),
];
export function lock(plan: Plan, sources: Sources, result: Pick<Result, "copies">, p: Place) {
  const now = p.lock ? undefined : numbersNow(plan, sources, result, p);
  if (!now) return;
  // The page chooses a goal of its own again when it is unlocked.
  const own = Object.fromEntries(LOCKED.flatMap((key) => (p[key] === undefined || (key === "goal" && p.goal!.auto) ? [] : [[key, p[key]]])));
  delete p.goal;
  Object.assign(p, now, { lock: own });
}
export function unlock(p: Place) {
  if (!p.lock) return;
  const own = p.lock;
  for (const key of LOCKED) delete p[key];
  delete p.lock;
  Object.assign(p, own);
}
/** A place with only the numbers of the person. */
export function ownOf(p: Place): Place {
  const q = { ...p };
  unlock(q);
  return q;
}
