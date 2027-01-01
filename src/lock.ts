// A lock says that machines are built: their count stays, and they keep making what they make. All that the person set stays as it is.
import { isOnStandby, isSink, SINK, takesParts } from "./sinks.ts";
import { signOf } from "./signs.ts";
import type { Outpost, Place, Plan, Result, Sources } from "./plan.ts";
import { placesIn } from "./outposts.ts";

/** The numbers that a lock sets. The output of the person is not one of them, and stays in the place. */
const LOCKED = ["limit", "clock", "signs"] as const;
/**
 * A lock: the count, the clock speed and the signs that the person had before it, which come back when the person unlocks it, and run, how much the place
 * did at the lock, in copies at 100%. It still does that while what it makes has a place to go.
 */
export type Lock = Pick<Place, (typeof LOCKED)[number]> & { run?: number };

/** Only what has machines can be locked. What comes to a sink or a storage follows from the machines before it. */
export const canLock = ({ source }: Pick<Place, "source">) => source !== SINK && !takesParts(source);
/**
 * What a lock sets, as if the person built it: exactly the count of now. The clock speed of the person stays, with its sign. Without one, the machines
 * have at most 100%, or the clock speed of now if that is more, as for a mine. At least is a clock speed that goes up when more is needed, and the one
 * of now is built. Nothing for what does not work now.
 */
function numbersNow(plan: Plan, sources: Sources, result: Now, p: Place): (Pick<Place, (typeof LOCKED)[number]> & { run: number }) | undefined {
  const s = sources.get(p.source);
  if (!canLock(p) || !s || s.missing || isSink(s) || isOnStandby(plan, p)) return;
  const { copies, speed } = result.copies[p.id],
    run = result.runs[p.id] ?? 0;
  if (!copies || run < 1e-6) return;
  const clock = p.clock === undefined ? Math.max(1, speed) : signOf(p, "clock") === ">" ? Math.max(p.clock, speed) : p.clock;
  return { limit: copies, clock, signs: { ...p.signs, limit: "=" }, run };
}
/** What the plan gives now. */
type Now = Pick<Result, "copies" | "runs">;
/** The places that a press on Lock is for: those that are locked, and those that work now. */
export const lockable = (plan: Plan, sources: Sources, result: Now, some: (Place | Outpost)[]): Place[] => [
  ...new Set(some.flatMap((q) => ("source" in q ? [q] : placesIn(plan, q.id))).filter((p) => p.lock || numbersNow(plan, sources, result, p))),
];
export function lock(plan: Plan, sources: Sources, result: Now, p: Place) {
  const now = p.lock ? undefined : numbersNow(plan, sources, result, p);
  if (!now) return;
  const { run, ...numbers } = now,
    own = Object.fromEntries(LOCKED.flatMap((key) => (p[key] === undefined ? [] : [[key, p[key]]])));
  Object.assign(p, numbers, { lock: { ...own, run } });
}
export function unlock(p: Place) {
  if (!p.lock) return;
  const own: Lock = p.lock;
  // A number that stays keeps its place in the file.
  for (const key of LOCKED)
    if (own[key] === undefined) delete p[key];
    else Object.assign(p, { [key]: own[key] });
  delete p.lock;
}
/** A place with only the numbers of the person. */
export function ownOf(p: Place): Place {
  const q = { ...p };
  unlock(q);
  return q;
}
