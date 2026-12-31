// Outposts: a part of the factory with a name, such as a mine or a steel works. An outpost is like a folder: it holds blueprints and
// other outposts. The connections always join two blueprints, thus an outpost changes no number.
import { PRIORITY, SMART, isSink, takesParts } from "./sinks.ts";
import { outputFor, portOf } from "./smart.ts";
import type { Belt, Joint, Outpost, Place, Plan, Result, Sources } from "./plan";

/** The outpost that is open. Without one, it is the whole factory. */
export type Level = string | undefined;

/** From the blueprints of an outpost to its edge, in metres. */
export const EDGE = 12;
/** The steps from the least area to the most space. */
export const SPREAD = { least: 0, usual: 2, most: 4 };

export const outpostOf = (plan: Plan, id: Level): Outpost | undefined => plan.outposts?.find((o) => o.id === id);
/** The step of an outpost, or of the factory. */
export const spreadOf = (plan: Plan, level?: Level) => Math.min(SPREAD.most, Math.max(SPREAD.least, Math.round((outpostOf(plan, level) ?? plan).spread ?? SPREAD.usual)));
/** If Reflow is off for what is directly in an outpost, or in the factory. */
export const isFixed = (plan: Plan, level?: Level) => !!(outpostOf(plan, level) ?? plan).fixed;
/** If it is off somewhere. Then the old places matter for each new order. */
export const someFixed = (plan: Plan) => !!plan.fixed || !!plan.outposts?.some((o) => o.fixed);
/** The outposts that wait for a new order, the inner ones first, because the order around them needs their size. */
export const waitingIn = (plan: Plan) =>
  (plan.outposts ?? []).filter((o) => o.reflow && !pathTo(plan, o.in).some((q) => q.reflow === "all")).sort((a, b) => pathTo(plan, b.id).length - pathTo(plan, a.id).length);
/** If all blueprints have their places. */
export const isPlaced = (plan: Plan) => !!plan.manual && !plan.reflow && !waitingIn(plan).length;
/** All blueprints stay where they are now. */
export function keepPlaces(plan: Plan) {
  plan.manual = true;
  delete plan.reflow;
  for (const o of plan.outposts ?? []) delete o.reflow;
}
const holder = (plan: Plan, id: string): Level => (plan.places.find((p) => p.id === id) ?? outpostOf(plan, id))?.in;

/** Take out what no plan of the page has, because the page follows the outposts up to the factory: one that is not there, or that is in itself. */
export function mendOutposts(plan: Plan) {
  const all = Array.isArray(plan.outposts) ? plan.outposts : [];
  for (const q of [...plan.places, ...all]) if (q.in && !all.some((o) => o.id === q.in)) delete q.in;
  for (const o of all) {
    const seen = new Set([o.id]);
    for (let at = o; at.in; at = all.find((q) => q.id === at.in)!) {
      if (seen.has(at.in)) {
        delete at.in;
        break;
      }
      seen.add(at.in);
    }
  }
  for (const p of plan.places)
    if (p.sends)
      setSends(
        p,
        outermost(levelsOf(plan, p), () => true),
      );
}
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

/**
 * The hues of the outposts in the factory: violet, green, pink and yellow. They leave out blue, which means a blueprint, and orange, which means
 * what is chosen. After each hue there is room for the outposts in it.
 */
export const HUES = [298, 138, 355, 95];
/** Each level turns the hue by one step more, and makes it clearly lighter. The steps go there and back, thus an outpost never has the color of the one around it. */
const STEPS = [0, 1, 2, 1],
  TURN = 14;
/** Each outpost in the factory keeps its hue. A new one gets the hue that the fewest others have. */
export function giveHues(plan: Plan) {
  const top = (plan.outposts ?? []).filter((o) => !o.in),
    used = (hue: number) => top.filter((o) => o.hue === hue).length;
  for (const o of plan.outposts ?? []) if (o.in) delete o.hue;
  for (const o of top) o.hue ??= HUES.map((_, i) => i).reduce((a, b) => (used(b) < used(a) ? b : a));
}
/** The color of an outpost, such as #a67be8. It is the same one in the graph, in the 3D view and in the way back. */
export function colorOf(plan: Plan, id: string) {
  const path = pathTo(plan, id),
    step = STEPS[(path.length - 1) % STEPS.length];
  return fromOklch(0.6 + 0.1 * step, 0.17, HUES[path[0].hue ?? 0] + TURN * step);
}
/** In OKLCH, colors with the same lightness look equally bright. The 3D view can't read that notation. */
function fromOklch(light: number, chroma: number, hue: number) {
  const [a, b] = [Math.cos, Math.sin].map((f) => chroma * f((hue * Math.PI) / 180)),
    [l, m, s] = [0.3963377774 * a + 0.2158037573 * b, -0.1055613458 * a - 0.0638541728 * b, -0.0894841775 * a - 1.291485548 * b].map((v) => (light + v) ** 3),
    rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return "#" + rgb.map((v) => Math.min(1, Math.max(0, v))).map((v) => Math.round(255 * (v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v)).toString(16).padStart(2, "0")).join(""); // prettier-ignore
}

/** The outposts that an item of a place goes out of, because the person sent it to their output. The outer one is the first. */
export function outOf(plan: Plan, p: Place, item: string): Outpost[] {
  const path = p.sends?.[item] ? pathTo(plan, p.in) : [],
    first = path.findIndex((o) => o.id === p.sends![item]);
  return first < 0 ? [] : path.slice(first);
}
/** If an item goes out of an outpost, and nothing is connected to it there. Then all that is left of it goes that way. */
export function isOpen(plan: Plan, p: Place, item: string) {
  const [outer] = outOf(plan, p, item);
  return !!outer && !plan.links.some((l) => l.from === p.id && l.item === item && !shownAs(plan, l.to, outer.id));
}
/** Send an item to the output of an outpost. It goes out of all outposts between the two. */
export function sendOut(plan: Plan, p: Place, item: string, level: string) {
  if (!outOf(plan, p, item).some((o) => o.id === level)) p.sends = { ...p.sends, [item]: level };
}
/** The item stays in this outpost, but still goes out of those in it. */
export function keepIn(plan: Plan, p: Place, item: string, level: string) {
  const levels = outOf(plan, p, item),
    at = levels.findIndex((o) => o.id === level);
  if (at >= 0) setSends(p, { ...p.sends, [item]: levels[at + 1]?.id });
}
function setSends(p: Place, sends: Record<string, string | undefined>) {
  const some = Object.entries(sends).filter(([, to]) => to);
  if (some.length) p.sends = Object.fromEntries(some) as Record<string, string>;
  else delete p.sends;
}
/** For each item that goes out of outposts, the outermost one of those that has says yes to. */
const outermost = (levels: Record<string, string[]>, has: (id: string) => boolean) => Object.fromEntries(Object.entries(levels).map(([item, ids]) => [item, ids.find(has)]));
const levelsOf = (plan: Plan, p: Place) => Object.fromEntries(Object.keys(p.sends ?? {}).map((item) => [item, outOf(plan, p, item).map((o) => o.id)]));

/** The items that go in and out of an outpost, or of some blueprints by their ids, and how many in a minute. */
export function tradeOf(plan: Plan, sources: Sources, result: Result, some: Level | Set<string>) {
  const inside = some instanceof Set ? some : new Set(placesIn(plan, some).map((p) => p.id)),
    all = { in: new Map<string, number>(), out: new Map<string, number>() };
  for (const p of plan.places) {
    if (!inside.has(p.id)) continue;
    // What comes to a sink from another part of the factory, and what a container sends to one.
    if (isSink(sources.get(p.source))) {
      const add = (side: Map<string, number>, item: string, rate = 0) => side.set(item, (side.get(item) ?? 0) + rate);
      for (const l of plan.links) {
        if (l.to === p.id && !inside.has(l.from)) add(all.in, l.item, result.flows[l.id]);
        if (l.from === p.id && !inside.has(l.to)) add(all.out, l.item, result.flows[l.id]);
      }
      // What the person puts in a container by hand.
      for (const [item, rate] of Object.entries(result.needs[p.id] ?? {})) if (rate > 0) add(all.in, item, rate);
      for (const item of Object.keys(p.sends ?? {}))
        if (typeof some !== "string" || outOf(plan, p, item).some((o) => o.id === some)) add(all.out, item, result.spare[p.id]?.[item]);
    }
    // Nobody knows what a blueprint without its file makes, but its connections show.
    if (sources.get(p.source)!.missing)
      for (const l of plan.links) {
        if (l.to === p.id && !inside.has(l.from)) all.in.set(l.item, all.in.get(l.item) ?? 0);
        if (l.from === p.id && !inside.has(l.to)) all.out.set(l.item, all.out.get(l.item) ?? 0);
      }
    for (const [item, v] of Object.entries(sources.get(p.source)!.piece.net)) {
      const out = v > 0,
        links = plan.links.filter((l) => l.item === item && (out ? l.from : l.to) === p.id),
        cross = links.filter((l) => !inside.has(out ? l.to : l.from)),
        rest = result[out ? "spare" : "needs"][p.id]?.[item] ?? 0,
        side = out ? all.out : all.in;
      if (
        !links.length ||
        cross.length ||
        rest > 0 ||
        (out && typeof some === "string" && (outOf(plan, p, item).some((o) => o.id === some) || outpostOf(plan, some)?.rates?.out?.[item]))
      )
        side.set(
          item,
          cross.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), rest + (side.get(item) ?? 0)),
        );
    }
  }
  return all;
}

/** The blueprints that an end of a connection means. An outpost can have more than one: those that wait for the item, or that the person sent out, come first. */
export function endsFor(plan: Plan, sources: Sources, result: Result, id: string, item: string, out: boolean): Place[] {
  const p = plan.places.find((q) => q.id === id);
  if (p) return [p];
  // A container is only an end if the person sends the item out of it.
  const sends = (q: Place) => !!q.sends?.[item] || plan.links.some((l) => l.from === q.id && l.item === item && !shownAs(plan, l.to, id)),
    all = placesIn(plan, id).filter(
      (q) => (out ? 1 : -1) * (sources.get(q.source)!.piece.net[item] ?? 0) > 0 || (takesParts(q.source) && (out ? sends(q) : (result.needs[q.id]?.[item] ?? 0) > 0)),
    ),
    free = all.filter((q) => (out && outOf(plan, q, item).some((o) => o.id === id)) || !plan.links.some((l) => l.item === item && (out ? l.from : l.to) === q.id)),
    rest = all.filter((q) => (result[out ? "spare" : "needs"][q.id]?.[item] ?? 0) > 0);
  if (free.length || rest.length) return free.length ? free : rest;
  // Then those that are connected outside already, and not those that only work for others in the outpost.
  const inside = new Set(placesIn(plan, id).map((q) => q.id)),
    joined = all.filter((q) => plan.links.some((l) => l.item === item && (out ? l.from === q.id && !inside.has(l.to) : l.to === q.id && !inside.has(l.from))));
  return joined.length ? joined : all;
}

/** The ends of the connections that leave an outpost, as they show inside it. */
export const GATE = { in: "gate-in", out: "gate-out" };
export interface Bundle {
  id: string;
  from: string;
  to: string;
  item: string;
  links: Joint[];
  /** The places that the person sent to the output here. They can have no connection outside yet. */
  sends: Place[];
  /** The output of a Smart Splitter where it starts. */
  port?: string;
  /** The input of a Priority Merger where it ends. */
  toPort?: string;
}
/** The connections between what shows at a level. Those with the same ends and the same item are one. */
export function bundlesAt(plan: Plan, level: Level): Bundle[] {
  const all = new Map<string, Bundle>(),
    is = (source: string, id?: string) => plan.places.some((p) => p.id === id && p.source === source),
    smart = (id?: string) => is(SMART, id),
    at = (from: string, to: string, item: string, toPort?: string) => {
      const id = [from, to, item, ...(toPort ? [toPort] : [])].join(" ");
      if (!all.has(id)) all.set(id, { id, from, to, item, links: [], sends: [], ...(toPort && { toPort }) });
      return all.get(id)!;
    };
  for (const l of plan.links) {
    const [a, b] = [shownAs(plan, l.from, level), shownAs(plan, l.to, level)];
    if ((!a && !b) || a === b) continue;
    const one = at(a ?? GATE.in, b ?? GATE.out, l.item, is(PRIORITY, b) ? l.toPort : undefined);
    one.links.push(l);
    if (smart(a)) one.port ??= l.fromPort;
  }
  for (const p of plan.places)
    for (const item of Object.keys(p.sends ?? {}))
      if (outOf(plan, p, item).some((o) => o.id === level)) {
        const one = at(shownAs(plan, p.id, level)!, GATE.out, item),
          side = smart(one.from) && outputFor(p, item);
        one.sends.push(p);
        if (side) one.port ??= portOf(side);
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
  const o: Outpost = {
    id: "o" + n,
    name: newName(plan),
    spread: spreadOf(plan, level),
    ...(isFixed(plan, level) && { fixed: true }),
    ...(level && { in: level }),
    ...(node && { node }),
  };
  (plan.outposts ??= []).push(o);
  return o;
}
/** Move blueprints and outposts to another level. An outpost can't go in itself. */
export function moveInto(plan: Plan, ids: string[], level: Level) {
  const inside = new Set(pathTo(plan, level).map((o) => o.id)),
    sent = plan.places.filter((p) => p.sends).map((p) => ({ p, levels: levelsOf(plan, p) }));
  for (const id of ids) {
    const one = plan.places.find((p) => p.id === id) ?? outpostOf(plan, id);
    if (!one || inside.has(id) || one.in === level) continue;
    if (level) one.in = level;
    else delete one.in;
    delete one.node;
  }
  // What went to an output still goes out of the same outposts, if it is still in them.
  for (const { p, levels } of sent) {
    const path = pathTo(plan, p.in).map((o) => o.id);
    setSends(
      p,
      outermost(levels, (id) => path.includes(id)),
    );
  }
}
/** Take an outpost away, but keep what is in it. */
export function dissolve(plan: Plan, id: string) {
  const o = outpostOf(plan, id)!;
  moveInto(plan, [...plan.places, ...plan.outposts!].filter((q) => q.in === id).map((q) => q.id), o.in); // prettier-ignore
  plan.outposts = plan.outposts!.filter((q) => q !== o);
}
/** Blueprints and outposts that the person copied, with the connections between them. */
export interface Clip {
  places: Place[];
  links: Joint[];
  belts?: Belt[];
  outposts: Outpost[];
}
/** Copy what the person chose. An outpost comes with all that is in it. */
export function copyOf(plan: Plan, ids: string[]): Clip {
  const inside = (id: string) => ids.some((q) => q === id || shownAs(plan, id, q)),
    places = plan.places.filter((p) => inside(p.id)),
    has = new Set(places.map((p) => p.id)),
    // What the person chose is in no outpost of the copy.
    out = <T extends Place | Outpost>(q: T): T => (ids.includes(q.id) ? { ...q, in: undefined } : q),
    outposts = (plan.outposts ?? []).filter((o) => inside(o.id));
  return {
    places: places.map((p) => {
      // Nobody built the copy yet.
      const c: Place = { ...out(p), built: undefined };
      // An output of an outpost that is not in the copy stays behind.
      if (p.sends) setSends(c, ids.includes(p.id) ? {} : outermost(levelsOf(plan, p), (id) => outposts.some((o) => o.id === id)));
      return c;
    }),
    links: plan.links.filter((l) => has.has(l.from) && has.has(l.to)),
    ...(plan.belts && { belts: plan.belts.filter((l) => has.has(l.from) && has.has(l.to)) }),
    outposts: outposts.map(out),
  };
}
/** Put a copy in a plan, on a level of it. All in it gets new names. This gives what is new on that level. */
export function paste(plan: Plan, clip: Clip, level: Level, newId: (used: { id: string }[]) => string): (Place | Outpost)[] {
  const { places, links, belts = [], outposts } = structuredClone(clip),
    names = new Map<string, string>(),
    taken = new Set((plan.outposts ?? []).map((o) => o.name)),
    top: (Place | Outpost)[] = [];
  for (const o of outposts) names.set(o.id, addOutpost(plan, level).id);
  const where = (q: Place | Outpost) => (q.in && names.get(q.in)) || level;
  for (const o of outposts) {
    const c = outpostOf(plan, names.get(o.id))!;
    // It has its own settings, not those of the level that it comes to.
    delete c.fixed;
    Object.assign(c, o, { id: c.id, in: where(o), name: !o.in && taken.has(o.name) ? `${o.name} copy` : o.name });
    // A copy is another outpost, thus it gets a hue of its own.
    delete c.hue;
    if (!o.in) top.push(c);
  }
  for (const p of places) {
    const c: Place = { ...p, id: newId(plan.places), in: where(p) };
    if (p.sends) setSends(c, Object.fromEntries(Object.entries(p.sends).map(([item, to]) => [item, names.get(to)])));
    names.set(p.id, c.id);
    plan.places.push(c);
    if (!p.in) top.push(c);
  }
  const joints = new Map<string, string>();
  for (const l of links) {
    if (!names.has(l.from) || !names.has(l.to)) continue;
    const id = newId(plan.links);
    joints.set(l.id, id);
    plan.links.push({ ...l, id, from: names.get(l.from)!, to: names.get(l.to)! });
  }
  for (const l of belts) if (names.has(l.from) && names.has(l.to)) (plan.belts ??= []).push({ ...l, id: newId(plan.belts), from: names.get(l.from)!, to: names.get(l.to)! });
  // The shares of a mix go with their connections.
  for (const { id, mix } of places) {
    if (!mix) continue;
    const c = plan.places.find((q) => q.id === names.get(id))!,
      renamed = (shares: Record<string, number>) => Object.entries(shares).flatMap(([l, v]): [string, number][] => (joints.has(l) ? [[joints.get(l)!, v]] : []));
    c.mix = Object.fromEntries(Object.entries(mix).map(([item, shares]) => [item, Object.fromEntries(renamed(shares))]));
  }
  return top;
}
