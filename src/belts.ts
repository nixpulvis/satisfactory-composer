// The fastest belt and the fastest pipe that the person has. The settings are for the whole plan, and nothing in it gets a faster one.
import { Belt, Pipe } from "satisfactory-engine/factory";
import type { Plan } from "./plan";
import { BELTS, PIPES, canUse } from "./unlocks.ts";

/** The marks of the fastest belt and the fastest pipe. */
export interface Fastest {
  belt: number;
  pipe: number;
}
const GAME: Fastest = { belt: Belt.speeds.length, pipe: Pipe.speeds.length };
/** The fastest ones of a plan: what is unlocked, and for belts no more than what the person set. Without a word of the person, they are those of the game. */
export function fastest(plan: Pick<Plan, "belt" | "unlocked">): Fastest {
  // Without a belt or a pipe, the page still needs one to draw: the first one.
  const last = (types: string[]) => Math.max(1, types.findLastIndex((type) => canUse(plan, type)) + 1),
    belt = last(BELTS);
  return { belt: Math.min(plan.belt ?? belt, belt), pipe: last(PIPES) };
}
/** The mark of the fastest belt in a plan. */
export const maxBelt = (plan: Pick<Plan, "belt" | "unlocked">) => fastest(plan).belt;
/** The most that one belt or one pipe carries in a minute. max has the marks of the fastest ones. */
export const mostOn = (pipe: boolean, max = GAME) => (pipe ? Pipe.speeds[max.pipe - 1] : Belt.speeds[max.belt - 1]);
/** If one belt or one pipe can carry a rate. */
export const isEnough = (rate: number, pipe: boolean, max = GAME) => rate <= mostOn(pipe, max) + 1e-6;
/** The mark that a rate needs. If none is fast enough, it is the fastest one that the person has. */
export const beltMark = (rate: number, pipe: boolean, max = GAME) => Math.min((pipe ? Pipe : Belt).markFor(rate) || Infinity, pipe ? max.pipe : max.belt);
/** Why no belt or no pipe is enough. */
export const tooSlow = (pipe: boolean, max: Fastest) =>
  (pipe ? max.pipe === GAME.pipe : max.belt === GAME.belt)
    ? `No ${pipe ? "pipe" : "belt"} is fast enough for that.`
    : `The max ${pipe ? "pipe" : "belt"} is Mk.${pipe ? max.pipe : max.belt}, which carries only ${mostOn(pipe, max)}${pipe ? " m³" : ""}/min.`;
