// Outposts: a part of the factory with a name, such as a mine or a steel works. An outpost is like a folder: it holds blueprints and
// other outposts. The connections always join two blueprints, thus an outpost changes no number.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { isElevator } from "./elevator.ts";
import { PRIORITY, SINK, SMART, isAny, isSink, takesParts } from "./sinks.ts";
import { outputFor, portOf } from "./smart.ts";
import { copied } from "./saved.ts";
import { newId, type Belt, type Joint, type Outpost, type Place, type Plan, type Result, type Sources } from "./plan.ts";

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
    for (const way of WAYS)
      if (p[way])
        setWay(
          p,
          way,
          outermost(levelsOf(plan, p, way), () => true),
        );
  tidyInputs(plan);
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
 * The colors of the outposts in the factory: violet, green, magenta, yellow, teal and red, each one bright and then dark. They leave out blue,
 * which means an input or a blueprint, and orange, which means an output or what is chosen. After each hue there is room for the outposts in it.
 */
export const HUES = [0.62, 0.45].flatMap((light) => [290, 138, 330, 92, 184, 10].map((hue) => ({ light, hue })));
/** Each level turns the hue by one step more, and makes it clearly lighter. The steps go there and back, thus an outpost never has the color of the one around it. */
const STEPS = [0, 1, 2, 1],
  TURN = 10;
/** Each outpost in the factory keeps its color. A new one gets the first color that the fewest others have, and so does one with the color of another while a color is free. */
export function giveHues(plan: Plan) {
  const top = (plan.outposts ?? []).filter((o) => !o.in),
    used = HUES.map(() => 0),
    free = () => used.indexOf(Math.min(...used));
  for (const o of plan.outposts ?? []) if (o.in) delete o.hue;
  for (const o of top) if (o.hue !== undefined) used[o.hue]++;
  for (const [i, o] of top.entries()) {
    const taken = o.hue !== undefined && !used[free()] && top.slice(0, i).some((q) => q.hue === o.hue);
    if (o.hue !== undefined && !taken) continue;
    if (taken) used[o.hue!]--;
    o.hue = free();
    used[o.hue]++;
  }
}
/** The color of an outpost, such as #a67be8. It is the same one in the graph, in the 3D view and in the way back. */
export function colorOf(plan: Plan, id: string) {
  const path = pathTo(plan, id),
    step = STEPS[(path.length - 1) % STEPS.length],
    { light, hue } = HUES[path[0].hue ?? 0];
  return fromOklch(light + 0.1 * step, 0.16, hue + TURN * step);
}
/** In OKLCH, colors with the same lightness look equally bright. The 3D view can't read that notation. */
function fromOklch(light: number, chroma: number, hue: number) {
  const [a, b] = [Math.cos, Math.sin].map((f) => chroma * f((hue * Math.PI) / 180)),
    [l, m, s] = [0.3963377774 * a + 0.2158037573 * b, -0.1055613458 * a - 0.0638541728 * b, -0.0894841775 * a - 1.291485548 * b].map((v) => (light + v) ** 3),
    rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return "#" + rgb.map((v) => Math.min(1, Math.max(0, v))).map((v) => Math.round(255 * (v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v)).toString(16).padStart(2, "0")).join(""); // prettier-ignore
}

/** What the person sent to the output of an outpost, and what the person gets from its input. Both work the same way. */
const WAYS = ["sends", "gets"] as const;
type Way = (typeof WAYS)[number];
/** The outposts that an item goes through that way. The outer one is the first. */
function through(plan: Plan, p: Place, way: Way, item: Item): Outpost[] {
  const path = p[way]?.get(item) ? pathTo(plan, p.in) : [],
    first = path.findIndex((o) => o.id === p[way]!.get(item));
  return first < 0 ? [] : path.slice(first);
}
/** The outposts that an item comes into on its way to a place, because the person took it from their input. The outer one is the first. */
export const intoOf = (plan: Plan, p: Place, item: Item) => through(plan, p, "gets", item);
/** The outposts that an item of a place goes out of, because the person sent it to their output. The outer one is the first. */
export const outOf = (plan: Plan, p: Place, item: Item) => through(plan, p, "sends", item);
/** If an item goes out of an outpost, and nothing is connected to it there. Then all that is left of it goes that way. */
export function isOpen(plan: Plan, p: Place, item: Item) {
  const [outer] = outOf(plan, p, item);
  return !!outer && !plan.links.some((l) => l.from === p.id && l.item === item && !shownAs(plan, l.to, outer.id));
}
/** Send an item to the output of an outpost. It goes out of all outposts between the two. */
export function sendOut(plan: Plan, p: Place, item: Item, level: string) {
  if (!outOf(plan, p, item).some((o) => o.id === level)) p.sends = new ItemMap([...(p.sends ?? []), [item, level]]);
}
/** The item stays in this outpost, but still goes out of those in it. */
export function keepIn(plan: Plan, p: Place, item: Item, level: string) {
  const levels = outOf(plan, p, item),
    at = levels.findIndex((o) => o.id === level);
  if (at >= 0) setWay(p, "sends", new ItemMap([...(p.sends ?? []), [item, levels[at + 1]?.id]]));
}
/** Get an item from the input of an outpost. It comes into all outposts between the two. */
export function takeIn(plan: Plan, p: Place, item: Item, level: string) {
  if (!intoOf(plan, p, item).some((o) => o.id === level)) p.gets = new ItemMap([...(p.gets ?? []), [item, level]]);
}
/** The item does not come from the input of this outpost any more, but still from those of the outposts in it. */
export function leaveOut(plan: Plan, p: Place, item: Item, level: string) {
  const levels = intoOf(plan, p, item),
    at = levels.findIndex((o) => o.id === level);
  if (at >= 0) setWay(p, "gets", new ItemMap([...(p.gets ?? []), [item, levels[at + 1]?.id]]));
}
/** The inputs of an outpost that are for no item yet, each with the places that it goes to. */
export function anyInputs(plan: Plan, level: Level): ItemMap<Place[]> {
  const all = new ItemMap<Place[]>();
  for (const p of plan.places)
    for (const key of p.gets?.keys() ?? []) if (isAny(key) && intoOf(plan, p, key).some((o) => o.id === level)) all.set(key, [...(all.get(key) ?? []), p]);
  return all;
}
/** A name for one more input that is for no item yet. */
export function newAny(places: Place[], taken: Item[] = []): Item {
  let n = 1;
  const name = () => Item.of(`any ${n}`);
  while (taken.includes(name()) || places.some((p) => p.gets?.has(name()))) n++;
  return name();
}
/** An input that was for no item yet gets one, or comes together with another input. */
export function nameInput(p: Place, key: Item, item: Item) {
  const rest = new ItemMap(p.gets),
    level = rest.get(key);
  rest.delete(key);
  if (level) setWay(p, "gets", new ItemMap([[item, level], ...rest]));
}
/** Send an item to an outpost where nothing takes it yet. */
export function bringTo(p: Place, item: Item, outpost: string) {
  const now = p.brings?.get(item) ?? [];
  if (!now.includes(outpost)) p.brings = new ItemMap([...(p.brings ?? []), [item, [...now, outpost]]]);
}
function setBrings(p: Place, keep: (item: Item, outpost: string) => boolean) {
  const some = [...(p.brings ?? [])].flatMap(([item, ids]) => {
    const left = ids.filter((id) => keep(item, id));
    return left.length ? [[item, left] as const] : [];
  });
  if (some.length) p.brings = new ItemMap(some);
  else delete p.brings;
}
/** Take away what a place sends to an outpost where nothing takes it yet. to is the card of that outpost at a level, or the output there. */
export const takeBack = (plan: Plan, p: Place, item: Item, level: Level, to: string) => setBrings(p, (i, id) => i !== item || (shownAs(plan, id, level) ?? GATE.out) !== to);
/** The places that send an item to this outpost where nothing takes it yet. */
export const bringersTo = (plan: Plan, outpost: Level, item?: Item) =>
  plan.places.filter((p) => [...(p.brings ?? [])].some(([i, ids]) => (!item || i === item) && ids.includes(outpost!)));
/** Once something in an outpost takes what comes there, the connection says it all. What goes on to an outpost in it needs only that one. An input for any item gets the items that come on a belt. */
export function tidyInputs(plan: Plan) {
  for (const p of plan.places) {
    if (p.brings)
      setBrings(
        p,
        (item, id) =>
          !!outpostOf(plan, id) &&
          !p.brings!.get(item)!.some((q) => q !== id && shownAs(plan, q, id)) &&
          !shownAs(plan, p.id, id) &&
          !plan.links.some((l) => l.from === p.id && l.item === item && shownAs(plan, l.to, id)),
      );
    for (const key of [...(p.gets?.keys() ?? [])].filter(isAny)) {
      const level = p.gets!.get(key)!,
        belts = (plan.belts ?? []).filter((b) => b.to === p.id && !shownAs(plan, b.from, level)),
        items = plan.links.filter((l) => l.to === p.id && belts.some((b) => b.from === l.from)).map((l) => l.item);
      if (items.length) setWay(p, "gets", new ItemMap([...items.map((i): [Item, string] => [i, level]), ...(p.gets ?? []), [key, undefined]]));
    }
  }
}
function setWay(p: Place, way: Way, to: ItemMap<string | undefined>) {
  const some = [...to].flatMap(([item, id]): [Item, string][] => (id ? [[item, id]] : []));
  if (some.length) p[way] = new ItemMap(some);
  else delete p[way];
}
/** For each item that goes through outposts, the outermost one of those that has says yes to. */
const outermost = (levels: ItemMap<string[]>, has: (id: string) => boolean) => new ItemMap([...levels].map(([item, ids]) => [item, ids.find(has)]));
const levelsOf = (plan: Plan, p: Place, way: Way) => new ItemMap([...(p[way]?.keys() ?? [])].map((item) => [item, through(plan, p, way, item).map((o) => o.id)]));

/** The items that go in and out of an outpost, or of some blueprints by their ids, and how many in a minute. */
export function tradeOf(plan: Plan, sources: Sources, result: Result, some: Level | Set<string>) {
  const inside = some instanceof Set ? some : new Set(placesIn(plan, some).map((p) => p.id)),
    all = { in: new ItemMap(), out: new ItemMap() };
  for (const p of plan.places) {
    if (!inside.has(p.id)) continue;
    // What comes to a sink from another part of the factory, and what a container sends to one.
    if (isSink(sources.get(p.source))) {
      const add = (side: ItemMap, item: Item, rate = 0) => side.set(item, (side.get(item) ?? 0) + rate);
      for (const l of plan.links) {
        if (l.to === p.id && !inside.has(l.from)) add(all.in, l.item, result.flows[l.id]);
        if (l.from === p.id && !inside.has(l.to)) add(all.out, l.item, result.flows[l.id]);
      }
      // What the person puts in a container by hand.
      for (const [item, rate] of result.needs[p.id] ?? []) if (rate > 0) add(all.in, item, rate);
      for (const item of p.sends?.keys() ?? []) if (typeof some !== "string" || outOf(plan, p, item).some((o) => o.id === some)) add(all.out, item, result.spare[p.id]?.get(item));
    }
    // Nobody knows what a blueprint without its file makes, but its connections show.
    if (sources.get(p.source)!.missing)
      for (const l of plan.links) {
        if (l.to === p.id && !inside.has(l.from)) all.in.set(l.item, all.in.get(l.item) ?? 0);
        if (l.from === p.id && !inside.has(l.to)) all.out.set(l.item, all.out.get(l.item) ?? 0);
      }
    for (const [item, v] of sources.get(p.source)!.piece.net) {
      const out = v > 0,
        links = plan.links.filter((l) => l.item === item && (out ? l.from : l.to) === p.id),
        cross = links.filter((l) => !inside.has(out ? l.to : l.from)),
        rest = result[out ? "spare" : "needs"][p.id]?.get(item) ?? 0,
        side = out ? all.out : all.in;
      if (
        !links.length ||
        cross.length ||
        rest > 0 ||
        (out && typeof some === "string" && (outOf(plan, p, item).some((o) => o.id === some) || outpostOf(plan, some)?.rates?.out?.get(item)))
      )
        side.set(
          item,
          cross.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), rest + (side.get(item) ?? 0)),
        );
    }
  }
  // What an input is for shows before something comes, and so does what comes before something takes it.
  for (const p of plan.places) {
    const within = inside.has(p.id);
    if (within && typeof some === "string")
      for (const item of p.gets?.keys() ?? []) if (!isAny(item) && !all.in.has(item) && intoOf(plan, p, item).some((o) => o.id === some)) all.in.set(item, 0);
    for (const [item, ids] of p.brings ?? []) {
      const rest = result.spare[p.id]?.get(item) ?? 0,
        isIn = (id: string) => typeof some === "string" && (id === some || !!shownAs(plan, id, some));
      if (within && !all.out.has(item) && ids.some((id) => !isIn(id))) all.out.set(item, rest);
      if (!within && ids.some(isIn)) all.in.set(item, (all.in.get(item) ?? 0) + rest);
    }
  }
  return all;
}

/** The blueprints that an end of a connection means. An outpost can have more than one: those that wait for the item, or that the person sent out, come first. */
export function endsFor(plan: Plan, sources: Sources, result: Result, id: string, item: Item, out: boolean): Place[] {
  const p = plan.places.find((q) => q.id === id);
  if (p) return [p];
  // A container is only an end if the person sends the item out of it.
  const sends = (q: Place) => !!q.sends?.get(item) || plan.links.some((l) => l.from === q.id && l.item === item && !shownAs(plan, l.to, id)),
    comes = (q: Place) => !!q.gets?.get(item) || plan.links.some((l) => l.to === q.id && l.item === item && !shownAs(plan, l.from, id)),
    all = placesIn(plan, id).filter(
      (q) =>
        (out ? 1 : -1) * (sources.get(q.source)!.piece.net.get(item) ?? 0) > 0 ||
        (out ? takesParts(q.source) && sends(q) : isSink(sources.get(q.source)) && ((result.needs[q.id]?.get(item) ?? 0) > 0 || comes(q))),
    ),
    free = all.filter((q) => (out && outOf(plan, q, item).some((o) => o.id === id)) || !plan.links.some((l) => l.item === item && (out ? l.from : l.to) === q.id)),
    rest = all.filter((q) => (result[out ? "spare" : "needs"][q.id]?.get(item) ?? 0) > 0);
  if (free.length || rest.length) return free.length ? free : rest;
  // Then those that are connected outside already, and not those that only work for others in the outpost.
  const inside = new Set(placesIn(plan, id).map((q) => q.id)),
    joined = all.filter((q) => plan.links.some((l) => l.item === item && (out ? l.from === q.id && !inside.has(l.to) : l.to === q.id && !inside.has(l.from))));
  return joined.length || !out ? joined : all;
}

/** The ends of the connections that leave an outpost, as they show inside it. */
export const GATE = { in: "gate-in", out: "gate-out" };
export interface Bundle {
  id: string;
  from: string;
  to: string;
  item: Item;
  links: Joint[];
  /** The places that the person sent to the output here. They can have no connection outside yet. */
  sends: Place[];
  /** The places that get the item from the input here. Nothing may come there yet, and then the item can still be any (isAny in sinks.ts). */
  gets: Place[];
  /** The places that send the item to an outpost where nothing takes it yet. */
  brings: Place[];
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
    at = (from: string, to: string, item: Item, toPort?: string) => {
      const id = [from, to, item, ...(toPort ? [toPort] : [])].join(" ");
      if (!all.has(id)) all.set(id, { id, from, to, item, links: [], sends: [], gets: [], brings: [], ...(toPort && { toPort }) });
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
    for (const item of p.sends?.keys() ?? [])
      if (outOf(plan, p, item).some((o) => o.id === level)) {
        const one = at(shownAs(plan, p.id, level)!, GATE.out, item),
          side = smart(one.from) && outputFor(p, item);
        one.sends.push(p);
        if (side) one.port ??= portOf(side);
      }
  for (const p of plan.places) {
    for (const item of p.gets?.keys() ?? []) {
      if (!intoOf(plan, p, item).some((o) => o.id === level)) continue;
      const to = shownAs(plan, p.id, level)!,
        // With a connection, it is at the same input.
        now = [...all.values()].find((b) => b.from === GATE.in && b.item === item && b.links.some((l) => l.to === p.id));
      (now ?? at(GATE.in, to, item)).gets.push(p);
    }
    for (const [item, ids] of p.brings ?? [])
      for (const id of ids) {
        const [a, b] = [shownAs(plan, p.id, level), shownAs(plan, id, level)];
        if ((!a && !b) || a === b) continue;
        const one = at(a ?? GATE.in, b ?? GATE.out, item),
          side = smart(a) && outputFor(p, item);
        if (!one.brings.includes(p)) one.brings.push(p);
        if (side) one.port ??= portOf(side);
      }
  }
  return [...all.values()];
}

/**
 * How much a connection of the graph carries. What is left of an item also goes to the output of the outpost that the person sent it to, and what a
 * place still needs comes from the input that the person took it from. Thus an outpost has the same rates inside as on its card.
 */
export function bundleFlow({ links, sends, gets, brings, item }: Bundle, result: Result) {
  const rest = (of: Result["spare"], places: Place[]) => [...new Set(places)].reduce((sum, p) => sum + (of[p.id]?.get(item) ?? 0), 0);
  return links.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), 0) + rest(result.spare, [...sends, ...brings]) + rest(result.needs, gets);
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
    sent = WAYS.flatMap((way) => plan.places.filter((p) => p[way]).map((p) => ({ p, way, levels: levelsOf(plan, p, way) })));
  for (const id of ids) {
    const one = plan.places.find((p) => p.id === id) ?? outpostOf(plan, id);
    if (!one || inside.has(id) || one.in === level) continue;
    if (level) one.in = level;
    else delete one.in;
    delete one.node;
  }
  // What went to an output or came from an input still goes through the same outposts, if it is still in them.
  for (const { p, way, levels } of sent) {
    const path = pathTo(plan, p.in).map((o) => o.id);
    setWay(
      p,
      way,
      outermost(levels, (id) => path.includes(id)),
    );
  }
}
/** Take an outpost away, but keep what is in it. */
export function dissolve(plan: Plan, id: string) {
  const o = outpostOf(plan, id)!;
  moveInto(plan, [...plan.places, ...plan.outposts!].filter((q) => q.in === id).map((q) => q.id), o.in); // prettier-ignore
  // What came to it where nothing takes it yet comes to the one around it.
  for (const p of plan.places) if (o.in && p.brings) p.brings = new ItemMap([...p.brings].map(([item, ids]) => [item, [...new Set(ids.map((q) => (q === id ? o.in! : q)))]]));
  plan.outposts = plan.outposts!.filter((q) => q !== o);
  tidyInputs(plan);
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
    outposts = (plan.outposts ?? []).filter((o) => inside(o.id)),
    isCopied = (id: string) => outposts.some((o) => o.id === id);
  const clip: Clip = {
    places: places.map((p) => {
      // Nobody built the copy yet.
      const c: Place = { ...out(p), built: undefined };
      // An output or an input of an outpost that is not in the copy stays behind.
      for (const way of WAYS) if (p[way]) setWay(c, way, ids.includes(p.id) ? new ItemMap() : outermost(levelsOf(plan, p, way), isCopied));
      if (p.brings) setBrings(c, (_, id) => isCopied(id));
      return c;
    }),
    links: plan.links.filter((l) => has.has(l.from) && has.has(l.to)),
    ...(plan.belts && { belts: plan.belts.filter((l) => has.has(l.from) && has.has(l.to)) }),
    outposts: outposts.map(out),
  };
  keepInputs(plan, clip);
  return clip;
}
/**
 * An outpost in a copy keeps its inputs, also if what comes there is not in the copy. Where it only goes to storage, a sink, or a merger or splitter on
 * the way there, the input is for any item again. It keeps its item if a machine after it needs that, or if the person set something for it.
 */
function keepInputs(plan: Plan, clip: Clip) {
  const placeOf = (id: string) => clip.places.find((p) => p.id === id),
    linksTo = (id: string, item: Item) => clip.links.filter((l) => l.to === id && l.item === item),
    itemsOf = (id: string) => [...new Set(plan.links.filter((l) => l.to === id).map((l) => l.item))],
    /** The places that an item goes to, if all of them can take any other one too. */
    spread = (id: string, item: Item, seen: string[]): string[] | undefined => {
      if (seen.includes(id)) return seen;
      const p = placeOf(id)!,
        own = clip.links.filter((l) => l.from === id && l.item === item);
      if (!(takesParts(p.source) || p.source === SINK) || isElevator(p.source)) return;
      if (p.asks?.get(item) || p.fills?.get(item) || p.sends?.get(item) || p.mix?.get(item) || Object.values(p.rules ?? {}).includes(item)) return;
      // One belt brings on all that comes. Only a Smart Splitter sorts.
      if (p.source !== SMART && own.some((l) => !itemsOf(id).every((i) => plan.links.some((q) => q.from === id && q.to === l.to && q.item === i)))) return;
      let all: string[] | undefined = [...seen, id];
      for (const l of own) all = all && spread(l.to, item, all);
      return all;
    },
    /** What comes into each outermost outpost of the copy, by the item, and where it goes. */
    inputs = new Map<string, { item: Item; level: string; to: Set<string> }>();
  for (const l of plan.links) {
    const p = placeOf(l.to),
      outer = p && !placeOf(l.from) && pathTo(plan, plan.places.find((q) => q.id === l.to)!.in).find((o) => clip.outposts.some((q) => q.id === o.id));
    if (!outer || !p.in) continue;
    const key = `${outer.id} ${l.item}`;
    if (!inputs.has(key)) inputs.set(key, { item: l.item, level: outer.id, to: new Set() });
    inputs.get(key)!.to.add(l.to);
  }
  const loose: { item: Item; reached: string[] }[] = [];
  for (const { item, level, to } of inputs.values()) {
    let reached: string[] | undefined = [];
    for (const id of to) reached = reached && spread(id, item, reached);
    // What something in the copy makes too has its item from there.
    if (reached?.some((id) => linksTo(id, item).some((l) => !reached!.includes(l.from)))) reached = undefined;
    // A rate of an outpost is for its item too.
    if (clip.outposts.some((o) => o.rates?.in?.get(item) !== undefined && [...to].some((id) => shownAs(plan, id, o.id)))) reached = undefined;
    const name = reached ? newAny(clip.places) : item;
    for (const id of to) {
      const p = placeOf(id)!;
      setWay(p, "gets", new ItemMap([...(p.gets ?? []), [item, undefined], [name, level]]));
    }
    if (reached) loose.push({ item, reached });
  }
  for (const { item, reached } of loose)
    for (const l of clip.links.filter((l) => l.item === item && reached.includes(l.from))) {
      clip.links = clip.links.filter((q) => q !== l);
      const belts = (clip.belts ??= []),
        sorts = placeOf(l.from)!.source === SMART;
      if (belts.some((b) => b.from === l.from && b.to === l.to && (!sorts || b.fromPort === l.fromPort))) continue;
      const toPort = placeOf(l.to)!.source === PRIORITY && l.toPort;
      belts.push({ id: newId(belts), from: l.from, fromPort: l.fromPort, to: l.to, ...(toPort && { toPort }) });
    }
}
/** Put a copy in a plan, on a level of it. All in it gets new names. This gives what is new on that level. */
export function paste(plan: Plan, clip: Clip, level: Level, newId: (used: { id: string }[]) => string): (Place | Outpost)[] {
  const { places, links, belts = [], outposts } = copied(clip),
    names = new Map<string, string>(),
    top: (Place | Outpost)[] = [];
  for (const o of outposts) names.set(o.id, addOutpost(plan, level).id);
  /** An input that is for no item yet is another one than that of the original. */
  const anys = new Map<Item, Item>(),
    anyOf = (key: Item) => {
      if (!anys.has(key)) anys.set(key, newAny(plan.places, [...anys.values()]));
      return anys.get(key)!;
    };
  const where = (q: Place | Outpost) => (q.in && names.get(q.in)) || level;
  for (const o of outposts) {
    const c = outpostOf(plan, names.get(o.id))!;
    // It has its own settings, not those of the level that it comes to.
    delete c.fixed;
    Object.assign(c, o, { id: c.id, in: where(o) });
    // A copy is another outpost, thus it gets a hue of its own.
    delete c.hue;
    if (!o.in) top.push(c);
  }
  for (const p of places) {
    const c: Place = { ...p, id: newId(plan.places), in: where(p) };
    for (const way of WAYS) if (p[way]) setWay(c, way, new ItemMap([...p[way]].map(([item, to]) => [isAny(item) ? anyOf(item) : item, names.get(to)])));
    if (p.brings) c.brings = new ItemMap([...p.brings].map(([item, ids]) => [item, ids.flatMap((id) => names.get(id) ?? [])]));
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
    c.mix = new ItemMap([...mix].map(([item, shares]) => [item, Object.fromEntries(renamed(shares))]));
  }
  tidyInputs(plan);
  return top;
}
