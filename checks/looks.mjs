// How the belts and the pipes look, for all checks. A check that fails is in the list of problems.
import { Item, clashes } from "satisfactory-engine/plan";
import { arrange } from "../src/arrange.ts";
import { work } from "../src/plan.ts";
import { meets } from "../src/router.ts";
import { space, stackOf } from "../src/stack.ts";
import { sameEnd, sameStart } from "../src/strands.ts";
import { DECK, chooseEnds, stretches, waysOf } from "../src/ways.ts";

const problems = [];
export const check = (ok, what) => ok || problems.push(what),
  near = (a, b) => Math.abs(a - b) < 0.02 * Math.max(1, Math.abs(b)) ** 0.5;
/** Put a plan in order as the page does: where the blueprints stand, and then the ends of their rows. */
export function tidy(plan, sources, r) {
  arrange(plan, sources, r);
  chooseEnds(plan, sources, work(plan, sources));
}
/** Print the problems, or the text if there are none. */
export function finish(text) {
  if (problems.length) {
    console.log(problems.join("\n"));
    console.log(problems.length + " problems");
    process.exit(1);
  }
  console.log(text);
}

/**
 * Each merger has one output and more than one input, and each splitter the other way round. What goes in first at a Priority Merger has an input of
 * its own.
 */
export function ports({ ways, splits, joins, overflows, strands }, name) {
  const belt = (l) => !Item.of(l.item).isFluid,
    nodes = [
      ...splits.filter(belt).map(({ at, merges }) => ({ at, merges })),
      ...overflows.filter(belt).map(({ at }) => ({ at, merges: false })),
      ...joins.filter((j) => !j.pipe).map(({ at, first }) => ({ at, first, merges: true })),
    ],
    lines = stretches(
      new Map(strands.flatMap((l) => (belt(l) && ways.has(l.id) ? [[l.id, ways.get(l.id)]] : []))),
      nodes.map((n) => n.at),
    );
  for (const { at, merges, first } of nodes) {
    const is = (p) => p.every((v, k) => Math.abs(v - at[k]) < 0.1),
      /** The sides with a belt. */
      sides = (all, next) => new Set(all.map(({ path }) => path.at(next).map((v, k) => Math.sign(Math.round(v - at[k]))).join())),
      into = lines.filter(({ path }) => is(path.at(-1))),
      // Where something stands right in front of an opening, the belt to it has no length, and the splitter or the merger is at the opening itself.
      opens = (n) => +[...ways.values()].some(({ path }) => is(path.at(n))),
      ins = sides(into, -2).size + opens(0),
      outs = sides(lines.filter(({ path }) => is(path[0])), 1).size + opens(-1); // prettier-ignore
    check(
      merges ? ins > 1 && ins < 4 && outs === 1 : ins === 1 && outs > 1 && outs < 4,
      `${name}: a ${merges ? "merger" : "splitter"} with ${ins} inputs and ${outs} outputs, at ${at}`,
    );
    if (first) check(!into.some(({ links }) => links.some((id) => first.includes(id)) && links.some((id) => !first.includes(id))), `${name}: a Priority Merger gets both on one belt, at ${at}`); // prettier-ignore
  }
}

/** A belt on the ground never turns back on itself, and it goes around the blueprints. Only its two ends can be in one. found is what waysOf says, if the check knows it already. */
export function looks(plan, sources, r, name, found = waysOf(plan, sources, r)) {
  const boxes = plan.places.map((p) => space(p, sources.get(p.source), r.copies[p.id].copies));
  const { ways, resourceLines, splits, joins, overflows, strands } = found,
    // All straight parts of a belt or a pipe, with its lifts.
    partsOf = (id) => ways.get(id).path.slice(1).map((q, i) => [ways.get(id).path[i], q]), // prettier-ignore
    room = (l) => (Item.of(l.item).isFluid ? 0.65 : 1);
  ports(found, name);
  // A deck of a resource line is one foundation wide, with three belts and pipes at the most.
  for (const u of resourceLines)
    for (let d = 0; d < u.decks; d++) {
      const [s, e] = u.path,
        across = s[0] === e[0] ? 0 : 1,
        starts = u.links.map((id) => ways.get(id).path.find((p) => p[1] === u.y + d * DECK.up + 1 && Math.abs(p[across * 2] - s[across]) < 40)),
        lanes = [...new Set(starts.filter(Boolean).map((p) => p[across * 2] - s[across]))].sort((a, b) => a - b);
      check(lanes.length > 0 && lanes.length <= 3 && lanes.every((v) => Math.abs(v) <= DECK.wide / 2 - 2), `${name}: the lanes of a deck are ${lanes}`);
    }
  // Two of them never share a place, except where they use the same opening.
  strands.forEach((a, i) =>
    strands.slice(i + 1).forEach((b) => {
      if (!ways.has(a.id) || !ways.has(b.id) || sameStart(a, b) || sameEnd(a, b)) return;
      for (const [p, q] of partsOf(a.id))
        for (const [s, t] of partsOf(b.id)) {
          const o = { from: s, to: t, room: room(a) + room(b), over: 1.5 },
            level = p[1] === q[1];
          const m = level ? meets(p, q, o) : s[1] === t[1] ? meets(s, t, { ...o, from: p, to: q }) : 0;
          check(m < 0.2, `${name}: ${Item.of(a.item).name} and ${Item.of(b.item).name} meet: ${JSON.stringify([p, q, s, t])}`);
        }
    }),
  );
  // What the page draws: no belt, lift, splitter or pipe stands in another one, also not in the lines of the stacks.
  const nodes = [...splits, ...joins, ...overflows].map(({ at, item, first, link }) => ({
      at,
      pipe: Item.of(item ?? strands.find((l) => l.id === (link ?? first[0])).item).isFluid,
    })),
    lines = stretches(
      ways,
      nodes.map((n) => n.at),
    ).map(({ path, links: [id] }) => ({ path, pipe: Item.of(strands.find((l) => l.id === id).item).isFluid })),
    feeds = plan.places.flatMap((p) => stackOf(p, sources.get(p.source), r.copies[p.id].copies).feeds),
    pathsOf = (pipe) => [...lines.filter((l) => l.pipe === pipe).map((l) => l.path), ...feeds.filter((f) => f.port.pipe === pipe).flatMap((f) => f.parts.map((q) => q.path))],
    nodesOf = (pipe) => [...nodes.filter((n) => n.pipe === pipe).map((n) => n.at), ...feeds.filter((f) => f.port.pipe === pipe).flatMap((f) => f.joints)];
  for (const c of clashes({ belts: pathsOf(false), pipes: pathsOf(true), splitters: nodesOf(false), junctions: nodesOf(true) }))
    check(false, `${name}: ${c.what} in one place, at ${c.at.map((v) => +v.toFixed(1))}`);
  // Two that use the same opening part on level ground, where a splitter or a merger fits. No lift of a resource line stands in or near the other one.
  for (const a of strands)
    for (const b of strands) {
      if (a === b || !(sameStart(a, b) || sameEnd(a, b)) || (a.of === b.of && sameStart(a, b)) || !ways.get(a.id)?.resourceLine || !ways.has(b.id)) continue;
      const deck = Math.min(...ways.get(a.id).main.map((q) => q[1]));
      // Where several come together in front of a deck, they are one belt with one lift.
      const known = new Set(partsOf(b.id).map((l) => JSON.stringify(l)));
      for (const [p, q] of partsOf(a.id).filter((l) => l[0][1] !== l[1][1] && Math.max(l[0][1], l[1][1]) === deck && !known.has(JSON.stringify(l))))
        for (const [s, t] of partsOf(b.id)) {
          // Two belts can lie side by side. Only near the opening that they share, below the deck, there must be room for a splitter.
          const shared = p[1] < q[1] ? sameStart(a, b) : sameEnd(a, b),
            room = shared && a.of !== b.of && !(s[1] === deck && t[1] === deck) ? 2.9 : Item.of(a.item).isFluid ? 1.2 : 1.9,
            close = [0, 2].every((k) => p[k] > Math.min(s[k], t[k]) - room && p[k] < Math.max(s[k], t[k]) + room),
            high = Math.max(s[1], t[1]) > Math.min(p[1], q[1]) - 1 && Math.min(s[1], t[1]) < Math.max(p[1], q[1]) + 1;
          check(!close || !high, `${name}: the lift of ${Item.of(a.item).name} is too near to the other belt of its opening: ${JSON.stringify([p, q, s, t])}`);
        }
    }
  for (const { at, links } of splits)
    for (const id of links)
      for (const [p, q] of partsOf(id))
        check(
          p[1] === q[1] || at[1] < Math.min(p[1], q[1]) - 1 || at[1] > Math.max(p[1], q[1]) + 1 || [0, 2].some((k) => Math.abs(at[k] - p[k]) > 2.9),
          `${name}: a splitter at a lift: ${JSON.stringify([at, p, q])}`,
        );
  for (const [id, w] of ways) {
    const all = w.resourceLine ? [] : w.flat;
    for (const l of all)
      for (let i = 1; i < l.length - 1; i++) {
        const [a, b] = [0, 2].map((k) => (l[i][k] - l[i - 1][k]) * (l[i + 1][k] - l[i][k]));
        check(a >= -1e-6 && b >= -1e-6, `${name}: the belt ${id} turns back: ${JSON.stringify(l)}`);
      }
    // It never comes back to a place where it was, as in a loop.
    if (!w.resourceLine)
      partsOf(id).forEach(([p, q], i, list) => {
        for (const [s, t] of list.slice(i + 2))
          if (p[1] === q[1] && s[1] === t[1]) check(meets(p, q, { from: s, to: t, room: 0.5, over: 0.5 }) < 0.2, `${name}: the belt ${id} makes a loop: ${JSON.stringify(w.path)}`);
      });
    const parts = all.flatMap((l) => l.slice(1).map((q, i) => [l[i], q])).slice(1, -1);
    for (const [p, q] of parts)
      check(
        !boxes.some((b) => [0, 1, 2].every((k) => Math.min(p[k], q[k]) < b.max[k] - 0.1 && Math.max(p[k], q[k]) > b.min[k] + 0.1)),
        `${name}: the belt ${id} goes through a blueprint: ${JSON.stringify([p, q])}`,
      );
  }
}
