// What each belt between mergers and splitters carries. The solver knows only how much comes in at each start, and how much each end takes. Between
// them the items go as in the game: a splitter gives each output the same, until one can't take more, and a merger takes the same from each input.
import type { Joint } from "./plan.ts";

/** Who comes first at a node, for the belts at its one side: those with a lower number get or give all that they can before the others. */
export type Turn = (l: Joint) => number;
const LEAST = 1e-7;

/** Share a rate between belts, each with the most that it can carry: the same for all of one turn, until one has enough. */
function share(rate: number, belts: Joint[], most: (l: Joint) => number, turn: Turn): Map<string, number> {
  const got = new Map(belts.map((l) => [l.id, 0]));
  for (const now of [...new Set(belts.map(turn))].sort((a, b) => a - b)) {
    let left = belts.filter((l) => turn(l) === now).sort((a, b) => most(a) - most(b));
    while (left.length) {
      const part = Math.min(rate / left.length, most(left[0]));
      got.set(left[0].id, part);
      rate = Math.max(0, rate - part);
      left = left.slice(1);
    }
  }
  return got;
}
/**
 * The flows of one item through some nodes. starts are the belts that come from others, with what they bring, and ends the belts that leave, with the most
 * that they take. free has the ends that take what is left over, each with the most that it can: they need nothing. inside are the belts between the nodes. Nothing if this can't be: then an end does not get what comes in for it.
 */
export function settle(
  nodes: string[],
  { starts, ends, inside }: Record<"starts" | "ends" | "inside", Joint[]>,
  rates: Record<string, number>,
  takes: Turn,
  gives: Turn,
  free: Record<string, number> = {},
): Record<string, number> | undefined {
  const flow: Record<string, number> = { ...rates },
    /** What a belt between two nodes can carry. It gets less where the next node is full. */
    most = new Map([...inside.map((l) => [l.id, Infinity] as const), ...ends.map((l) => [l.id, free[l.id] ?? rates[l.id]] as const)]),
    limit = (l: Joint) => most.get(l.id)!,
    into = new Map(nodes.map((n) => [n, { fresh: starts.filter((l) => l.to === n), own: inside.filter((l) => l.to === n) }])),
    out = new Map(nodes.map((n) => [n, [...inside, ...ends].filter((l) => l.from === n)])),
    sum = (belts: Joint[], f: (l: Joint) => number) => belts.reduce((a, l) => a + f(l), 0),
    comes = (n: string) => sum([...into.get(n)!.fresh, ...into.get(n)!.own], (l) => flow[l.id]);
  for (const l of [...inside, ...ends]) flow[l.id] = 0;
  for (let round = 0; round < 60 * nodes.length; round++) {
    // Around a loop, each turn brings less than the one before.
    for (let turn = 0, moved = 1; moved > LEAST / 10; turn++) {
      if (turn > 2000) return;
      moved = 0;
      for (const n of nodes)
        for (const [id, rate] of share(comes(n), out.get(n)!, limit, gives)) {
          moved = Math.max(moved, Math.abs(flow[id] - rate));
          flow[id] = rate;
        }
    }
    const full = nodes.filter((n) => comes(n) > sum(out.get(n)!, (l) => flow[l.id]) + LEAST);
    if (!full.length) return ends.every((l) => l.id in free || flow[l.id] > rates[l.id] - 1e-3) ? flow : undefined;
    for (const n of full) {
      const { fresh, own } = into.get(n)!,
        room = sum(out.get(n)!, limit) - sum(fresh, (l) => flow[l.id]);
      if (!own.length || room < -LEAST) return;
      for (const [id, rate] of share(Math.max(0, room), own, (l) => flow[l.id], takes)) most.set(id, rate);
    }
  }
}
