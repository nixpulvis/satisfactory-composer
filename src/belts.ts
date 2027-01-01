// The fastest belt that the person has unlocked. The setting is for the whole plan, and nothing in it gets a faster one.
import { Belt, Pipe } from "satisfactory-engine/factory";
import type { Plan } from "./plan";

/** The mark of the fastest belt in a plan. Without a word of the person, it is the fastest one of the game. */
export const maxBelt = ({ belt }: Pick<Plan, "belt">) => belt ?? Belt.speeds.length;
/** The most that one belt or one pipe carries in a minute. max is the mark of the fastest belt. */
export const mostOn = (pipe: boolean, max = Belt.speeds.length) => (pipe ? Pipe.speeds.at(-1)! : Belt.speeds[max - 1]);
/** If one belt or one pipe can carry a rate. */
export const isEnough = (rate: number, pipe: boolean, max = Belt.speeds.length) => rate <= mostOn(pipe, max) + 1e-6;
/** The mark that a rate needs. If none is fast enough, it is the fastest one that the person has. */
export const beltMark = (rate: number, pipe: boolean, max = Belt.speeds.length) => Math.min((pipe ? Pipe : Belt).markFor(rate) || Infinity, pipe ? Pipe.speeds.length : max);
