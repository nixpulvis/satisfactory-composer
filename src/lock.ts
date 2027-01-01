// A lock keeps machines as they are now, to see what the same ones give when something else in the plan changes.
import { isOnStandby, isSink, SINK, takesParts } from "./sinks.ts";
import { ownSign, signOf } from "./signs.ts";
import type { Outpost, Place, Plan, Result, Sources } from "./plan.ts";
import { placesIn } from "./outposts.ts";

/** The numbers that a lock takes the place of. */
const LOCKED = ["limit", "clock", "goal", "signs"] as const;
/** The numbers of the person while a place is locked. They come back when the person unlocks it. */
export type Own = Pick<Place, (typeof LOCKED)[number]> & {
  /** How much it did at the lock, in copies at 100%. It still does that for containers and sinks. What asks for more gets it, up to the available clock speed. */
  run?: number;
};

/** Only what has machines can be locked. What comes to a sink or a storage follows from the machines before it. */
export const canLock = ({ source }: Pick<Place, "source">) => source !== SINK && !takesParts(source);
/**
 * What a lock sets, as if the person built it: the count of now, and the clock speed that the machines can have. That is the one of the person, or the
 * one that makes the output of the person, as in the game, or 100%. What they make then follows from what comes in and what takes it. Machines that always
 * work, because of an exact clock speed or output or one of at least, still do. Nothing for what does not work.
 */
function numbersNow(plan: Plan, sources: Sources, result: Pick<Result, "copies">, p: Place): Own | undefined {
  const s = sources.get(p.source);
  if (!canLock(p) || !s || s.missing || isSink(s) || isOnStandby(plan, p)) return;
  const { copies, speed, efficiency = 1, byOutput } = result.copies[p.id],
    now = byOutput ? speed * efficiency : speed,
    sign = p.clock !== undefined ? signOf(p, "clock") : "<",
    output = p.goal?.auto ? undefined : p.goal && (ownSign(p, "goal") ?? "<"),
    always = sign !== "<" || (output !== undefined && output !== "<");
  if (!copies || speed < 1e-6) return;
  return { limit: copies, clock: always || (output && p.clock === undefined) ? now : (p.clock ?? Math.max(1, now)), signs: { limit: "=", clock: always ? "=" : "<" } };
}
/** The places that a press on Lock is for: those that are locked, and those that work now. */
export const lockable = (plan: Plan, sources: Sources, result: Pick<Result, "copies">, some: (Place | Outpost)[]): Place[] => [
  ...new Set(some.flatMap((q) => ("source" in q ? [q] : placesIn(plan, q.id))).filter((p) => p.lock || numbersNow(plan, sources, result, p))),
];
export function lock(plan: Plan, sources: Sources, result: Pick<Result, "copies">, p: Place) {
  const now = p.lock ? undefined : numbersNow(plan, sources, result, p);
  if (!now) return;
  // An end of a line keeps the goal of the page here too, because that says that the person set no output.
  const own = Object.fromEntries(LOCKED.flatMap((key) => (p[key] === undefined ? [] : [[key, p[key]]])));
  delete p.goal;
  const { copies, speed, efficiency = 1 } = result.copies[p.id];
  Object.assign(p, now, { lock: { ...own, run: copies * speed * efficiency } });
}
export function unlock(p: Place) {
  if (!p.lock) return;
  const { run: _, ...own } = p.lock;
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
