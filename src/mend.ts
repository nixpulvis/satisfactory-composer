// Makes a plan from outside safe to use. A link or a file can be damaged, or somebody changed it by hand, and one bad number must not stop the page.
import { Belt as ConveyorBelt, Plan as SharedPlan, type PlanData, type PlanFile, Item } from "satisfactory-engine/factory";
import { jointFrom, outpostFrom, placeFrom } from "./saved.ts";
import { isElevator, neededOf } from "./elevator.ts";
import { DEPOT, STACK, STORAGE, UPLOADS, passesOn, sunkAt } from "./sinks.ts";
import { HUES, SPREAD } from "./outposts.ts";
import { canLock } from "./lock.ts";
import { isSign } from "./signs.ts";
import { readUnlocked } from "./unlocks.ts";
import { CARD, MOST_COUNT, newId, type Belt, type Joint, type Outpost, type Place, type Plan } from "./plan.ts";

/** Farther than this from the middle, nothing can be. The map of the game is about 7,500 m wide. */
const FAR = 100_000,
  isNumber = (v: unknown, min = -Infinity, max = Infinity): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max,
  isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v),
  isId = (v: unknown): v is string => typeof v === "string" && v !== "" && v !== "__proto__",
  /** What reads a plan makes an Item of the keys that it knows. */
  isItem = (v: unknown) => v instanceof Item || isId(v),
  listOf = (v: unknown) => (Array.isArray(v) ? v.filter(isRecord) : []),
  isPoint = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => isNumber(n, -1e6, 1e6)),
  distance = (v: unknown) => (isNumber(v, -FAR, FAR) ? v : 0),
  isWhole = (v: unknown) => isNumber(v, 1, 1000) && Number.isInteger(v),
  isOutput = (v: unknown) => isRecord(v) && isItem(v.item) && isNumber(v.rate, 0) && (v.input === undefined || isItem(v.input)),
  isStack = (v: unknown) => isRecord(v) && isWhole(v.rows) && isWhole(v.floors);

const isSigns = (v: unknown) => isRecord(v) && Object.values(v).every(isSign);
/** Leave out the values that are not good. The page then takes what it takes for a new blueprint. */
function mendPlace(p: Record<string, unknown>) {
  const good: Record<string, (v: unknown) => boolean> = {
    limit: (v) => isNumber(v, 0),
    standby: (v) => v === true,
    full: (v) => v === true,
    clock: (v) => isNumber(v) && v > 0,
    built: (v) => isNumber(v, 0),
    output: isOutput,
    stack: isStack,
    most: isRecord,
    node: isPoint,
    in: isId,
    asks: (v) => isRecord(v) && Object.values(v).every((n) => isNumber(n) && n > 0),
    rules: (v) => isRecord(v) && Object.entries(v).every(([k, r]) => ["left", "center", "right"].includes(k) && isId(r)),
    chosen: (v) => Array.isArray(v) && v.every((k) => ["left", "center", "right"].includes(k)),
    priorities: (v) => isRecord(v) && Object.entries(v).every(([k, n]) => ["left", "center", "right"].includes(k) && (n === 1 || n === 2)),
    fills: (v) => isRecord(v) && Object.values(v).every((n) => isNumber(n) && n > 0),
    mix: (v) => isRecord(v) && Object.values(v).every((s) => isRecord(s) && Object.values(s).every((n) => isNumber(n, 0, 1))),
    points: (v) => isNumber(v) && v > 0,
    minutes: (v) => isNumber(v) && v > 0,
    sends: (v) => isRecord(v) && Object.values(v).every(isId),
    signs: isSigns,
    gets: (v) => isRecord(v) && Object.values(v).every(isId),
    brings: (v) => isRecord(v) && Object.values(v).every((ids) => Array.isArray(ids) && ids.every(isId)),
  };
  // Plans from before have another name for the output.
  const signs = isRecord(p.signs) && "goal" in p.signs ? Object.fromEntries(Object.entries(p.signs).map(([k, v]) => [k === "goal" ? "output" : k, v])) : p.signs,
    // The numbers behind a lock are the same kind as those of a node.
    isOwn = ([k, v]: [string, unknown]) => ["limit", "clock", "signs"].includes(k) && good[k](v),
    kept = Object.entries({ ...p, ...("goal" in p && { output: p.output ?? p.goal, goal: undefined }), signs }).flatMap(([k, v]): [string, unknown][] =>
      v === undefined
        ? []
        : k === "lock"
          ? isRecord(v) && canLock({ source: p.source as string })
            ? [[k, Object.fromEntries(Object.entries(v).filter(isOwn))]]
            : []
          : !(k in good) || good[k](v)
            ? [[k, v]]
            : [],
    ),
    // Plans from before have the place as x, y and z, and the turns as turn.
    [x, y, z] = Array.isArray(p.at) ? p.at : [p.x, p.y, p.z],
    turns = p.turns ?? p.turn;
  return placeFrom({
    ...Object.fromEntries(kept.filter(([k]) => !["x", "y", "z", "turn"].includes(k))),
    ...(isNumber(p.limit, MOST_COUNT) && { limit: MOST_COUNT }),
    at: [distance(x), distance(y), distance(z)],
    turns: isNumber(turns) && Number.isInteger(turns) ? ((turns % 4) + 4) % 4 : 0,
  } as unknown as Place);
}
/** The rates that are more than nothing. */
function mendRates(rates: unknown): Outpost["rates"] {
  const sides = (["in", "out"] as const).flatMap((k) => {
    const some = isRecord(rates) && isRecord(rates[k]) ? Object.entries(rates[k]).filter(([, v]) => isNumber(v) && v > 0) : [];
    return some.length ? [[k, Object.fromEntries(some)]] : [];
  });
  return sides.length ? Object.fromEntries(sides) : undefined;
}
const mendOutpost = ({ node, in: up, drawn, standby, id, name, spread, fixed, reflow, hue, rates, signs }: Record<string, unknown>) =>
  outpostFrom({
    id: id as string,
    name: typeof name === "string" ? name : "Outpost",
    ...(isId(up) && { in: up }),
    ...(isPoint(node) && { node }),
    ...(drawn === true && { drawn }),
    ...(standby === true && { standby }),
    ...(isNumber(spread) && { spread }),
    ...(fixed === true && { fixed }),
    ...((reflow === "level" || reflow === "all") && { reflow }),
    ...(mendRates(rates) && { rates: mendRates(rates) }),
    ...(isSigns(signs) && { signs: signs as Outpost["signs"] }),
    ...(HUES[hue as number] !== undefined && { hue: hue as number }),
  }) as Outpost;

type Parts = Pick<Plan, "places" | "links" | "belts"> & { outposts: Outpost[]; files: PlanFile[] };
/** The parts of a plan, without what the page can't use. */
export function mendParts(data: Partial<Record<keyof Parts, unknown>>): Parts {
  const ids = new Set<unknown>(),
    joints = new Set<unknown>(),
    belts = new Set<unknown>(),
    isNew = ({ id }: Record<string, unknown>, seen = ids) => isId(id) && !seen.has(id) && !!seen.add(id),
    port = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    places: listOf(data.places)
      .filter((p) => typeof p.source === "string" && isNew(p))
      .map(mendPlace),
    links: listOf(data.links)
      .filter((l) => [l.from, l.to].every(isId) && isItem(l.item) && isNew(l, joints))
      .map(({ way, ...l }) => {
        // Older plans have other names for a resource line.
        const now = ["skyway", "utility"].includes(way as string) ? "resource" : way;
        return jointFrom({ ...l, fromPort: port(l.fromPort), toPort: port(l.toPort), ...((now === "belt" || now === "resource") && { way: now }) } as Joint);
      }),
    ...(Array.isArray(data.belts) && {
      belts: listOf(data.belts)
        .filter((l) => [l.from, l.to].every(isId) && listOf(data.places).some((p) => p.id === l.from && passesOn(p.source as string)) && isNew(l, belts))
        .map((l) => ({ id: l.id, from: l.from, fromPort: port(l.fromPort), to: l.to, ...(isId(l.toPort) && { toPort: l.toPort }) }) as Belt),
    }),
    outposts: listOf(data.outposts)
      .filter((o) => isNew(o))
      .map(mendOutpost),
    // Plans from before have other names for the two files.
    files: listOf(data.files)
      .map((f) => ({ name: f.name, sbp: f.sbp ?? f.main, sbpcfg: f.sbpcfg ?? f.config }))
      .filter((f) => typeof f.name === "string" && typeof f.sbp === "string" && ["string", "undefined"].includes(typeof f.sbpcfg))
      .map(({ name, sbp, sbpcfg }) => ({ name, sbp, ...(sbpcfg !== undefined && { sbpcfg }) }) as PlanFile),
  };
}

/** Older plans have a container and the depot on it as one place. Now they are two, with a connection for each item. */
function splitStacks({ places, links }: Parts) {
  for (const p of places.filter((p) => p.source === STACK)) {
    p.source = STORAGE;
    const items = sunkAt({ places, links }, p.id);
    if (!items.length) continue;
    const depot: Place = {
      id: newId(places),
      source: DEPOT,
      at: [...p.at],
      turns: p.turns,
      ...(p.in && { in: p.in }),
      ...(p.node && { node: [p.node[0] + CARD.w + CARD.gap, p.node[1]] }),
    };
    places.push(depot);
    for (const item of items) links.push({ id: newId(links), from: p.id, fromPort: "", to: depot.id, toPort: "", item });
  }
}

/** The plan in some text. It throws if the text is not a plan. */
export function readPlan(text: string): Plan & Parts {
  // Older plans have another name for the example.
  const { data } = SharedPlan.read<PlanData & Record<string, unknown>>(text.replaceAll('"guide:', '"example:'));
  const parts = mendParts(data);
  // A plan can be empty, but not all of it bad.
  if (data.places.length && !parts.places.length) throw new Error("not a plan");
  splitStacks(parts);
  // A Space Elevator has only what its phase needs.
  const elevators = new Map(parts.places.filter((p) => isElevator(p.source)).map((p) => [p.id, p.source]));
  parts.links = parts.links.filter((l) => !elevators.has(l.to) || neededOf(elevators.get(l.to)!, l.item) > 0);
  // Older plans have one step for all.
  for (const o of parts.outposts) o.spread ??= isNumber(data.spread) ? data.spread : SPREAD.usual;
  return {
    ...parts,
    manual: !!data.manual,
    ...((data.reflow === "level" || data.reflow === "all") && { reflow: data.reflow }),
    ...(data.fixed === true && { fixed: true }),
    drawn: !!data.drawn,
    ...(isNumber(data.spread) && { spread: data.spread }),
    ...(UPLOADS.includes(data.upload as number) && { upload: data.upload as number }),
    ...(ConveyorBelt.speeds[(data.belt as number) - 1] && { belt: data.belt as number }),
    ...(data.started === true && { started: true }),
    ...(Array.isArray(data.unlocked) && { unlocked: readUnlocked(data.unlocked as string[]) }),
  };
}
