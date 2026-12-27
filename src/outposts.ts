// Outposts: a part of the factory with a name, such as a mine or a steel works. An outpost is like a folder: it holds blueprints and
// other outposts. The connections always join two blueprints, thus an outpost changes no number.
import { isSink } from "./sinks.ts";
import type { Joint, Outpost, Place, Plan, Result, Sources } from "./plan";

/** The outpost that is open. Without one, it is the whole factory. */
export type Level = string | undefined;

export const outpostOf = (plan: Plan, id: Level): Outpost | undefined => plan.outposts?.find((o) => o.id === id);
const holder = (plan: Plan, id: string): Level => (plan.places.find((p) => p.id === id) ?? outpostOf(plan, id))?.in;

/** What stands for a blueprint or an outpost at a level: itself, the outpost that has it, or nothing if it is not in there. */
export function shownAs(plan: Plan, id: string, level: Level): string | undefined {
  for (let at = id; ;) {
    const up = holder(plan, at);
    if (up === level) return at;
    if (!up) return undefined;
    at = up;
  }
}
/** All blueprints in an outpost, and in the outposts in it. */
export const placesIn = (plan: Plan, level: Level) => (level ? plan.places.filter((p) => shownAs(plan, p.id, level)) : plan.places);
export const outpostsIn = (plan: Plan, level: Level) => (plan.outposts ?? []).filter((o) => o.id !== level && (!level || shownAs(plan, o.id, level)));
/** The names from the factory to an outpost. */
export function pathTo(plan: Plan, level: Level): Outpost[] {
  const o = outpostOf(plan, level);
  return o ? [...pathTo(plan, o.in), o] : [];
}

/** The items that go in and out of an outpost, and how many in a minute. */
export function tradeOf(plan: Plan, sources: Sources, result: Result, level: Level) {
  const inside = new Set(placesIn(plan, level).map((p) => p.id)),
    all = { in: new Map<string, number>(), out: new Map<string, number>() };
  for (const p of plan.places) {
    if (!inside.has(p.id)) continue;
    // What comes to a sink from another part of the factory.
    if (isSink(sources.get(p.source)))
      for (const l of plan.links) if (l.to === p.id && !inside.has(l.from)) all.in.set(l.item, (all.in.get(l.item) ?? 0) + (result.flows[l.id] ?? 0));
    for (const [item, v] of Object.entries(sources.get(p.source)!.piece.net)) {
      const out = v > 0,
        links = plan.links.filter((l) => l.item === item && (out ? l.from : l.to) === p.id),
        cross = links.filter((l) => !inside.has(out ? l.to : l.from)),
        rest = result[out ? "spare" : "needs"][p.id]?.[item] ?? 0,
        side = out ? all.out : all.in;
      if (!links.length || cross.length || rest > 0)
        side.set(
          item,
          cross.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), rest + (side.get(item) ?? 0)),
        );
    }
  }
  return all;
}

/** The blueprints that an end of a connection means. An outpost can have more than one: those that wait for the item come first. */
export function endsFor(plan: Plan, sources: Sources, result: Result, id: string, item: string, out: boolean): Place[] {
  const p = plan.places.find((q) => q.id === id);
  if (p) return [p];
  const all = placesIn(plan, id).filter((q) => (out ? 1 : -1) * (sources.get(q.source)!.piece.net[item] ?? 0) > 0),
    free = all.filter((q) => !plan.links.some((l) => l.item === item && (out ? l.from : l.to) === q.id)),
    rest = all.filter((q) => (result[out ? "spare" : "needs"][q.id]?.[item] ?? 0) > 0);
  return free.length ? free : rest.length ? rest : all;
}

/** The ends of the connections that leave an outpost, as they show inside it. */
export const GATE = { in: "gate-in", out: "gate-out" };
export interface Bundle {
  id: string;
  from: string;
  to: string;
  item: string;
  links: Joint[];
}
/** The connections between what shows at a level. Those with the same ends and the same item are one. */
export function bundlesAt(plan: Plan, level: Level): Bundle[] {
  const all = new Map<string, Bundle>();
  for (const l of plan.links) {
    const [a, b] = [shownAs(plan, l.from, level), shownAs(plan, l.to, level)];
    if ((!a && !b) || a === b) continue;
    const from = a ?? GATE.in,
      to = b ?? GATE.out,
      id = [from, to, l.item].join(" "),
      old = all.get(id);
    if (old) old.links.push(l);
    else all.set(id, { id, from, to, item: l.item, links: [l] });
  }
  return [...all.values()];
}

const newName = (plan: Plan) => {
  let n = 1;
  while (plan.outposts?.some((o) => o.name === `Outpost ${n}`)) n++;
  return `Outpost ${n}`;
};
export function addOutpost(plan: Plan, level: Level, node?: [number, number]): Outpost {
  let n = 1;
  while (outpostOf(plan, "o" + n)) n++;
  const o: Outpost = { id: "o" + n, name: newName(plan), ...(level && { in: level }), ...(node && { node }) };
  (plan.outposts ??= []).push(o);
  return o;
}
/** Move blueprints and outposts to another level. An outpost can't go in itself. */
export function moveInto(plan: Plan, ids: string[], level: Level) {
  const inside = new Set(pathTo(plan, level).map((o) => o.id));
  for (const id of ids) {
    const one = plan.places.find((p) => p.id === id) ?? outpostOf(plan, id);
    if (!one || inside.has(id) || one.in === level) continue;
    if (level) one.in = level;
    else delete one.in;
    delete one.node;
  }
}
/** Take an outpost away, but keep what is in it. */
export function dissolve(plan: Plan, id: string) {
  const o = outpostOf(plan, id)!;
  moveInto(plan, [...plan.places, ...plan.outposts!].filter((q) => q.in === id).map((q) => q.id), o.in); // prettier-ignore
  plan.outposts = plan.outposts!.filter((q) => q !== o);
}
/** Copy an outpost with all that is in it. What comes from other parts of the factory comes to the copy too. */
export function copyOutpost(plan: Plan, id: string, newId: (used: { id: string }[]) => string): Outpost {
  const names = new Map<string, string>(),
    places = placesIn(plan, id),
    old = outpostOf(plan, id)!,
    inner = outpostsIn(plan, id);
  const top = addOutpost(plan, old.in);
  top.name = `${old.name} copy`;
  if (old.drawn) top.drawn = true;
  names.set(id, top.id);
  for (const o of inner) names.set(o.id, addOutpost(plan, undefined).id);
  for (const o of inner) Object.assign(outpostOf(plan, names.get(o.id))!, structuredClone(o), { id: names.get(o.id), in: names.get(o.in!) });
  for (const p of places) {
    const c: Place = { ...structuredClone(p), id: newId(plan.places), in: names.get(p.in!) };
    names.set(p.id, c.id);
    plan.places.push(c);
  }
  for (const l of [...plan.links]) if (names.has(l.to)) plan.links.push({ ...l, id: newId(plan.links), from: names.get(l.from) ?? l.from, to: names.get(l.to)! });
  return top;
}
