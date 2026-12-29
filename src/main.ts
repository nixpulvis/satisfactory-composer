// The page: the list of blueprints, the factory in 3D, and the numbers.
import * as THREE from "three";
import "satisfactory-blueprint-viewer/viewer.css";
import {
  BlueprintError,
  LAYERS,
  chainPower,
  drawBlueprint,
  fromDrop,
  fromInput,
  kindOf,
  markOf,
  readBlueprint,
  type Added,
  type Blueprint,
} from "satisfactory-blueprint-viewer/blueprint";
import {
  MAT,
  Model,
  beltLine,
  beltMaterial,
  cssColor,
  box,
  branches,
  createViewer,
  frame,
  hypertube,
  merge,
  repeat,
  pipelineJunction,
  portsAt,
  powerPole,
  splitter,
  turned,
  wire as powerLine,
  type PortLine,
  type Vec3,
} from "satisfactory-blueprint-viewer/model";
import {
  BELTS,
  MOST_CLOCK,
  RECIPES,
  isFluid,
  itemName,
  pieceOf,
  rateText,
  ratesOf,
  pieceShards,
  SINK_POWER,
  perMinute,
  piecePower,
  powerAt,
  powerOf,
  sinkPoints,
  type Port,
} from "satisfactory-blueprint-viewer/plan";
import { createBackground } from "./background";
import { openChooser, type Choice, type Facts } from "./chooser";
import { $, el, follow, pullLine, type Child } from "./dom";
import { createGraph, type Card, type End, type Side, type Wire } from "./graph";
import {
  GATE,
  addOutpost,
  bundlesAt,
  copyOf,
  dissolve,
  endsFor,
  moveInto,
  outpostOf,
  outpostsIn,
  paste,
  pathTo,
  placesIn,
  shownAs,
  tradeOf,
  type Bundle,
  type Clip,
} from "./outposts";
import { INSIDE, insideOf, type Inside } from "./inside";
import { MINERS, RAW, mineKey, mineName, mineOf, mineShape, mineSource, purities, type Mine } from "./mines";
import { MACHINES, isAlternate, machineKey, shortName, machineShape, machineSource, recipeOf, recipesFor, usualRecipe } from "./machines";
import { SINK, SINK_NAME, isSink, sinkSource, sinkWithRoom, sunkAt } from "./sinks";
import { SPREAD, spreadOf, stackFor } from "./arrange";
import { askOf, keyOf, reflow, type Answer } from "./reflow";
import { beltMark, canHaveRows, canStack, changesFor, innerMarks, lanesIn, longest, marksIn, sizeOf, space, stackOf, toWorld, withMarks } from "./stack";
import { ABOVE, DECK, stretches, type Join, type Overflow, type ResourceLine, type Split, type Way } from "./ways";
import type { Vec2 } from "./router";
import { sameStart, type Strand } from "./strands";
import { createTabs } from "./tabs";
import {
  CARD,
  beside,
  heightsOf,
  makeRoom,
  makeRoomForCards,
  spacesOf,
  cardHeight,
  cardsAt,
  goesAround,
  common,
  comesAfter,
  limitText,
  outputRun,
  connect,
  fill,
  giveWork,
  itemAt,
  layout,
  mainItem,
  mendLinks,
  makersOf,
  newId,
  number,
  copyWord,
  feedsOthers,
  onlyFor,
  topSpeed,
  putCard,
  rateAt,
  remove,
  rowsHeight,
  rowsOf,
  snap,
  takes,
  putCards,
  toFree,
  toSink,
  unit,
  work,
  type Outpost,
  type Place,
  type Plan,
  type Result,
  type Source,
} from "./plan";

/** A field with its unit in it. */
const withUnit = (input: HTMLElement, unit: string) => el("span", { className: "unit" }, input, el("span", { ariaHidden: "true" }, unit));
const field = (label: Child, input: HTMLElement, all = false) => el("label", { className: all ? "all" : "" }, el("span", {}, label), input);
const pair = (a: Child, b: string) => el("div", { className: "pair" }, el("span", {}, a), el("span", {}, b));
const rates = (o: Record<string, number>) => Object.entries(o).map(([i, v]): [string, string] => [itemName(i), rateText(i, v)]);

// ---- The blueprints ----
const sources = new Map<string, Source>(),
  /** The last layouts by their key, for Undo and for changes that move nothing. */
  answers = new Map<string, Answer>(),
  /** The files that a person added, to save them with the plan. */
  files = new Map<string, OwnFile>();
interface OwnFile {
  name: string;
  main: string;
  config?: string;
}
/** Another file with the same name came in. What the page knows about the old one does not count for it. */
let edition = 0;
function addSource(key: string, name: string, blueprint: Blueprint, built?: number) {
  const s = { key, name, blueprint, piece: pieceOf(blueprint), built };
  if (sources.has(key)) edition++;
  sources.set(key, s);
  forgetShapes(key);
  return s;
}
const toText = (b: ArrayBuffer) => {
    let s = "";
    for (const c of new Uint8Array(b)) s += String.fromCharCode(c);
    return btoa(s);
  },
  toBuffer = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

/** Add a blueprint from a plan. Another plan can have another file with the same name. */
function addFile(f: OwnFile) {
  const key = "file:" + f.name,
    old = files.get(key);
  if (old?.main === f.main && old.config === f.config) return;
  addSource(key, f.name, readBlueprint(f.name, toBuffer(f.main), f.config ? toBuffer(f.config) : undefined));
  files.set(key, f);
}

// The page gets the example only when it needs it.
let example: typeof import("./example") | undefined;
async function loadExample() {
  example ??= await import("./example");
}
function fromExample(id: string) {
  const key = "example:" + id;
  if (!sources.has(key)) {
    const e = example!.EXAMPLES.find((g) => g.id === id),
      b = example!.exampleBlueprint(id);
    if (e && b) addSource(key, e.name, b, example!.BUILT);
  }
  return sources.get(key);
}

/** A mine for an item. The key has the node and the miner. */
function mine(key: string) {
  if (!sources.has(key)) {
    const s = mineSource(key);
    if (s) {
      sources.set(key, s);
      forgetShapes(key);
    }
  }
  return sources.get(key);
}

/** A machine with a recipe. All that have the same recipe share it. */
function machine(key: string) {
  if (!sources.has(key)) {
    const s = machineSource(key);
    if (s) sources.set(key, s);
  }
  return sources.get(key);
}

/** The sink of the app. All sinks in the plan share it. */
function sink() {
  if (!sources.has(SINK)) sources.set(SINK, sinkSource());
  return sources.get(SINK)!;
}

async function addFiles(added: Added[]) {
  const problems: string[] = [],
    stem = (p: string) => p.replace(/\.sbp(cfg)?$/i, ""),
    configs = new Map(added.filter((a) => /\.sbpcfg$/i.test(a.path)).map((a) => [stem(a.path), a.file]));
  let n = 0;
  for (const { path, file } of added.filter((a) => /\.sbp$/i.test(a.path))) {
    const name = stem(path).split("/").at(-1)!,
      main = await file.arrayBuffer(),
      config = await configs.get(stem(path))?.arrayBuffer();
    try {
      addSource("file:" + name, name, readBlueprint(name, main, config));
      files.set("file:" + name, { name, main: toText(main), ...(config && { config: toText(config) }) });
      n++;
    } catch (e) {
      if (!(e instanceof BlueprintError)) throw e;
      problems.push(`${name}: ${e.message}`);
    }
  }
  if (!n && !problems.length) problems.push("Choose files that end in .sbp. The game makes one for each blueprint.");
  fail(problems.join(" "));
  if (!n) return;
  change(() => {}, false);
  addTab = BLUEPRINTS;
  addFromList();
}
function fail(message = "") {
  $("error").textContent = message;
  $("error").hidden = !message;
}

const points = (item: string, n = 1) => `${number(sinkPoints(item) * n)} points`;
const makes = (s: Source) =>
  Object.entries(s.piece.net)
    .filter(([, v]) => v > 0)
    .map(([i, v]) => `${number(v)} ${itemName(i)}${unit(i)}`)
    .join(", ");
/** What a row says about something that makes items: what goes in and what comes out, each with its rate, and its main product first. */
function factsOf(net: Record<string, number>, main: string | undefined, power: number): Facts {
  const text = (items: string[]) => items.map((i) => `${rateText(i, Math.abs(net[i]))} ${itemName(i)}`).join(" + "),
    items = Object.keys(net);
  return {
    needs: text(items.filter((i) => net[i] < 0)),
    makes: text(items.filter((i) => net[i] > 0).sort((a, b) => +(b === main) - +(a === main))),
    power: power > 0 ? `${number(power)} MW` : undefined,
  };
}
const sourceFacts = (s: Source): Facts => {
    const m = mineOf(s.key),
      { net, makes: watts, notes } = s.piece,
      facts = factsOf(net, mainItem(s), piecePower(s.piece));
    if (watts) facts.makes = [`${number(watts)} MW`, facts.makes].filter(Boolean).join(" + ");
    // Without a recipe on its machines, a blueprint has no items. The notes say so.
    if (!facts.needs && !facts.makes) facts.needs = notes.join(" ") || "Makes nothing";
    if (m) return { ...facts, needs: kindOf(m.machine).name + (m.item === "Desc_Water" ? "" : `, ${m.purity} node`) };
    return facts;
  },
  recipeFacts = (recipe: string): Facts => {
    const { in: needs, out } = ratesOf(RECIPES[recipe]);
    return factsOf(Object.fromEntries([...needs.map(([i, v]) => [i, -v]), ...out]), out[0][0], powerOf(RECIPES[recipe]));
  },
  sinkFacts = (needs: string, makes: string): Facts => ({ needs, makes, power: `${SINK_POWER} MW` });
interface Entries {
  part: string;
  title: string;
  list: { name: string; facts: () => Facts; source: () => Source }[];
}
const BLUEPRINTS = "Blueprints",
  MACHINERY = "Machines",
  ALTERNATES = "Machines, with alternate recipes",
  MINES = "Mines and pumps",
  SINKS = "Sinks",
  OWN = "Your blueprints",
  EXAMPLE = "Example: the blueprint guide";
/** What a person can add, with a text in its name or its products: blueprints, and single machines. */
function entries(q: string): Entries[] {
  return (
    [
      [
        BLUEPRINTS,
        OWN,
        [...sources.values()]
          .filter((s) => s.key.startsWith("file:") && (s.name + makes(s)).toLowerCase().includes(q))
          .map((s) => ({ name: s.name, facts: () => sourceFacts(s), source: () => s })),
      ],
      [
        BLUEPRINTS,
        EXAMPLE,
        (example?.EXAMPLES ?? [])
          .filter((g) => (q ? g.name.toLowerCase().includes(q) : g.full && !g.alt))
          .sort((a, b) => +!!b.full - +!!a.full)
          .map((g) => ({ name: g.name, facts: () => sourceFacts(fromExample(g.id)!), source: () => fromExample(g.id)! })),
      ],
      // A factory starts with these.
      [
        MACHINERY,
        MINES,
        RAW.map((i) => ({ name: mineName(i), facts: () => sourceFacts(mine(mineKey(i))!), source: () => mine(mineKey(i))! })).filter((c) => c.name.toLowerCase().includes(q)),
      ],
      ...[false, true].flatMap((alternate) =>
        MACHINES.map(({ name, recipes }) => [
          alternate ? ALTERNATES : MACHINERY,
          name,
          recipes
            .filter((r) => isAlternate(r) === alternate && [name, RECIPES[r].name, ...RECIPES[r].out.map(([i]) => itemName(i))].join("\n").toLowerCase().includes(q))
            .map((r) => ({ name: shortName(r), facts: () => recipeFacts(r), source: () => machine(machineKey(r))! })),
        ]),
      ),
      [
        MACHINERY,
        SINKS,
        [{ name: SINK_NAME, facts: () => sinkFacts(`Up to ${perMinute(BELTS.at(-1)!, false)} leftover parts`, "points for coupons"), source: sink }].filter((c) =>
          c.name.toLowerCase().includes(q),
        ),
      ],
    ] as [string, string, Entries["list"]][]
  ).map(([part, title, list]) => ({ part, title, list }));
}
/** The settings of the app are not in a plan. Without storage, they only last for this visit. */
function setting(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keepSetting(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The person did not permit storage.
  }
}
// ---- The plan ----
const LIVE = "satisfactory-composer",
  /** The preview of a pull request has its own plan, because the browser gives it the same storage as the live app. */
  KEY = LIVE + (/\/pr-preview\/pr-\d+\//.exec(location.pathname)?.[0] ?? "");
let plan: Plan = { places: [], links: [] },
  result: Result,
  strands: Strand[] = [],
  ways = new Map<string, Way>(),
  resourceLines: ResourceLine[] = [],
  joins: Join[] = [],
  overflows: Overflow[] = [],
  splits: Split[] = [],
  /** A blueprint or an outpost. */
  chosen: string | undefined,
  /** Two or more of them, or none. */
  many: string[] = [],
  /** The outpost that is open. Without one, the views show the whole factory. */
  open: string | undefined,
  /** A blueprint that is open: the views show what is in one copy of it, and nobody can change that here. */
  inside: string | undefined,
  /** The machine in it that the person pressed. */
  part: string | undefined,
  /** A connection that the person pressed in the graph. */
  wire: string | undefined,
  /** The numbers of the whole factory show. */
  summary = false,
  /** The opening that waits for its other end. */
  joining: { place: string; port: Port } | undefined;
const past: string[] = [],
  /** What Undo took back. */
  next: string[] = [];
const byId = (id: string) => plan.places.find((p) => p.id === id)!,
  sourceOf = (p: Place) => sources.get(p.source)!;

/** Do something to the plan, and show the result. */
function change(f: () => void, undo = true) {
  const before = JSON.stringify(plan),
    old = plan,
    [sizes, heights] = undo && result ? [spacesOf(plan, sources, result.copies), heightsOf(plan, sources, result)] : [];
  f();
  giveWork(plan, sources);
  if (undo && JSON.stringify(plan) !== before) {
    past.push(before);
    next.length = 0;
    tabs.edited();
  }
  const there = (id?: string) => !!id && (!!byId(id) || !!outpostOf(plan, id));
  if (!there(open)) open = undefined;
  if (inside && !byId(inside)) inside = part = undefined;
  if (!there(chosen)) chosen = undefined;
  if (!many.every(there)) many = [];
  result = work(plan, sources);
  if (plan === old && plan.manual && sizes && result.problems.some((q) => q.tight)) {
    // A blueprint that needs more copies takes more space. The others make room, and only what the person put in the same space stays there.
    makeRoom(plan, sources, result.copies, sizes);
    result = work(plan, sources);
  }
  for (const o of [undefined, ...(plan.outposts ?? [])]) {
    const cards = cardsAt(plan, o?.id);
    if (!(o ?? plan).drawn || !cards.some((c) => c.node)) layout(plan, sources, result, o?.id);
    else {
      if (plan === old && heights) makeRoomForCards(plan, sources, result, o?.id, heights);
      for (const c of cards) if (!c.node) newCard(c);
    }
    // From now on, the cards stay where they are.
    if (cards.length) (o ?? plan).drawn = true;
  }
  // The belts, and the places of a plan that has none yet, can take long. Thus the 3D view follows later.
  const ask = askOf(plan, sources, result, edition),
    known = plan.places.length ? answers.get(ask.key) : reflow(ask);
  waiting = known ? undefined : ask.key;
  if (known) use(known);
  else {
    // Where it still has to put them, it does not matter if two stand in the same space.
    if (!plan.manual) result.problems = result.problems.filter((q) => !q.tight);
    inBackground(ask);
  }
  tabs.save();
  show();
  if (known) runLater();
}
/** The key of the layout that the 3D view waits for. */
let waiting: string | undefined;
const later: (() => void)[] = [],
  inBackground = createBackground(
    (answer) => {
      remember(answer.key, answer);
      // The plan is another one by now, and the page knew the layout for it.
      if (answer.key !== waiting) return;
      waiting = undefined;
      use(answer);
      tabs.save();
      showModel();
      refreshDetails();
      runLater();
    },
    () => ($("working").hidden = false),
  );
/** Put everything where the layout has it. */
function use(answer: Answer) {
  for (const { id, ...spot } of answer.spots) Object.assign(byId(id), structuredClone(spot));
  ({ strands, ways, resourceLines, joins, overflows, splits } = answer);
  result = work(plan, sources);
  if (plan.manual) return;
  // From now on, all stay where they are, and the belts for that are known.
  plan.manual = true;
  remember(keyOf(plan, result, edition), answer);
}
function remember(key: string, answer: Answer) {
  answers.set(key, answer);
  if (answers.size > 20) answers.delete(answers.keys().next().value!);
}
/** Do something that needs the places of the blueprints: now, or when the layout is there. */
function whenPlaced(f: () => void) {
  later.push(f);
  if (!waiting) runLater();
}
function runLater() {
  while (!waiting && later.length) later.shift()!();
}
/** What a sink gets in a minute: of one item, or of all. */
const sunk = (id: string, item?: string) => plan.links.reduce((sum, l) => sum + (l.to === id && (!item || l.item === item) ? (result.flows[l.id] ?? 0) : 0), 0),
  pointsAt = (id: string) => sunkAt(plan, id).reduce((sum, item) => sum + sunk(id, item) * sinkPoints(item), 0),
  sinkText = (id: string) => (sunk(id) > 0.001 ? `${number(pointsAt(id))} points/min` : "Nothing to sink");
/** Send what is left of an item to a sink near its blueprint: one that has room, or a new one. */
function sinkRest(p: Place, item: string, rate = result.spare[p.id]?.[item] ?? 0) {
  let bad: string | undefined;
  change(() => {
    const old = idsNow();
    let to = sinkWithRoom(plan, sources, result.flows, p.in, rate);
    if (!to) {
      to = { id: newId(plan.places), source: sink().key, x: p.x, y: 0, z: p.z, turn: 0, ...(p.in && { in: p.in }) };
      plan.places.push(to);
    }
    bad = connect(plan, sources, p, to, item);
    giveWork(plan, sources);
    settle(old, p, 1);
  });
  fail(bad);
}
/** Put a new card beside one that it joins, or in the middle of the view. */
function newCard(c: Place | Outpost) {
  const node = (id: string) => (byId(id) ?? outpostOf(plan, id))?.node,
    l = bundlesAt(plan, c.in).find((q) => (q.from === c.id && node(q.to)) || (q.to === c.id && node(q.from))),
    put = (x: number, y: number) => putCard(plan, sources, result, c, x, y);
  if (l) {
    const before = l.from === c.id,
      [x, y] = node(before ? l.to : l.from)!;
    return put(x + (before ? -1 : 1) * (CARD.w + CARD.gap), y);
  }
  const [x, y] = c.in === open ? graph.middle() : (cardsAt(plan, c.in).find((q) => q.node)?.node ?? [0, 0]);
  put(x - CARD.w / 2, y - 65);
}
/** The person put a card of the open level somewhere. Then the page does not put the cards there in order. */
const drawn = () => ((outpostOf(plan, open) ?? plan).drawn = true);
/** The files of the person that some places need. */
const filesFor = (places: Place[]) => {
  const used = new Set(places.map((p) => p.source));
  return [...files].filter(([k]) => used.has(k)).map(([, f]) => f);
};
const toFile = () => JSON.stringify({ planner: 1, ...plan, files: filesFor(plan.places) });
/** Get the blueprints, the machines and the mines that some places need. This gives the places that have theirs. */
async function withSources(places: Place[], own: OwnFile[] = []) {
  await loadExample();
  own.forEach(addFile);
  for (const p of places)
    if (p.source.startsWith("example:")) fromExample(p.source.slice(8));
    else if (p.source === SINK) sink();
    else mine(p.source) ?? machine(p.source);
  return places.filter((p) => sources.has(p.source));
}
async function fromFile(text: string) {
  // Older plans have another name for the example.
  const data = JSON.parse(text.replaceAll('"guide:', '"example:')) as Plan & { planner: number; files?: OwnFile[] };
  if (data.planner !== 1 || !Array.isArray(data.places) || !Array.isArray(data.links)) throw new Error("not a plan");
  const places = await withSources(data.places, data.files),
    has = new Set(places.map((p) => p.id));
  change(() => {
    plan = {
      places,
      // Older plans have other names for a resource line.
      links: data.links.filter((l) => has.has(l.from) && has.has(l.to)).map((l) => (["skyway", "utility"].includes(l.way as string) ? { ...l, way: "resource" as const } : l)),
      manual: !!data.manual,
      ...(Number.isFinite(data.spread) && { spread: data.spread }),
      drawn: !!data.drawn || places.some((p) => p.node),
      outposts: Array.isArray(data.outposts) ? data.outposts : [],
    };
    mendLinks(plan, sources);
    if (plan.manual || places.length < 2) return;
    // Older files do not say that the blueprints have their places. If they stand free, they stay there.
    giveWork(plan, sources);
    plan.manual = !work(plan, sources).problems.some((q) => q.tight);
  });
}

/** All that belongs to one plan while another one shows. */
interface Visit {
  plan: Plan;
  files: [string, OwnFile][];
  past: string[];
  next: string[];
  open?: string;
  chosen?: string;
  later: (() => void)[];
  look: () => void;
}
const isEmpty = () => !plan.places.length && !plan.outposts?.length,
  tabs = createTabs<Visit>($("plans"), KEY, LIVE, {
    text: () => toFile(),
    empty: () => isEmpty(),
    fail: (message) => fail(message),
    undoes: () => showUndo(),
    leave() {
      const all = [JSON.stringify(plan), ...past, ...next];
      return {
        plan,
        files: [...files].filter(([k]) => all.some((t) => t.includes(JSON.stringify(k)))),
        past: past.splice(0),
        next: next.splice(0),
        open,
        chosen,
        later: later.splice(0),
        look: graph.look(),
      };
    },
    async enter(visit, text) {
      pick();
      summary = false;
      open = inside = undefined;
      if (visit) {
        visit.files.forEach(([, f]) => addFile(f));
        ({ open, chosen } = visit);
        later.push(...visit.later);
        change(() => (plan = visit.plan), false);
        past.push(...visit.past);
        next.push(...visit.next);
        show();
        visit.look();
        return;
      }
      if (text) await fromFile(text);
      else change(() => (plan = { places: [], links: [] }), false);
      past.length = next.length = 0;
      show();
      graph.fit();
    },
  });

// ---- Copy and paste ----
/** What is in the clipboard, as text. Thus it also goes to another plan, and to another window. */
interface Copied extends Clip {
  composer: 1;
  files: OwnFile[];
  /** The plan and the outpost that it is from. */
  from: string;
}
const levelNow = () => `${tabs.id()} ${open ?? ""}`;
/** The last copy of this page, for screens without keys. */
let copied: string | undefined;
const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform),
  COPY = MAC ? "⌘C" : "Ctrl+C",
  PASTE = MAC ? "⌘V" : "Ctrl+V";
function copyChosen() {
  const ids = chosen ? [chosen] : many;
  if (!ids.length) return;
  const clip = copyOf(plan, ids),
    text: Copied = { composer: 1, from: levelNow(), ...clip, files: filesFor(clip.places) };
  say(matchMedia("(hover: none)").matches ? "Copied. Press Add to paste it." : `Copied. ${PASTE} pastes it, also in another plan.`);
  return (copied = JSON.stringify(text));
}
/** Tell something for a moment. */
let told = 0;
function say(text: string) {
  $("hint").textContent = text;
  $("hint").hidden = false;
  clearTimeout(told);
  told = window.setTimeout(() => {
    told = 0;
    $("hint").hidden = !joining;
  }, 4000);
}
/** node is the middle of the new cards, if the person chose a place for them. */
async function pasteText(text: string, node?: [number, number]) {
  let data: Copied;
  try {
    data = JSON.parse(text);
  } catch {
    return;
  }
  // Nobody can add something to a blueprint.
  if (inside) return;
  // The clipboard has something else.
  if (data?.composer !== 1 || ![data.places, data.links, data.outposts].every(Array.isArray)) return;
  const places = await withSources(data.places, data.files);
  if (!places.length && !data.outposts.length) return;
  whenPlaced(() =>
    change(() => {
      const old = idsNow(),
        top = paste(plan, { ...data, places }, open, newId),
        some = plan.places.filter((p) => !old.has(p.id));
      mendLinks(plan, sources);
      giveWork(plan, sources);
      toFree(plan, sources, work(plan, sources).copies, ...some);
      if (top.every((c) => c.node)) {
        if (node || data.from !== levelNow()) {
          const [x, y] = node ?? graph.middle(),
            middle = (k: 0 | 1, size: number) => (Math.min(...top.map((c) => c.node![k])) + Math.max(...top.map((c) => c.node![k])) + size) / 2,
            [a, b] = [x - middle(0, CARD.w), y - middle(1, 130)];
          for (const c of top) c.node = [c.node![0] + a, c.node![1] + b];
        }
        putCards(plan, sources, result, top);
        drawn();
      } else for (const c of top) delete c.node;
      pick(...top.map((c) => c.id));
    }),
  );
}
/** If the person writes in a field or marked a text, the browser copies and pastes that. */
const FIELDS = "input:not([type=checkbox], [type=range]), select",
  isText = (e: Event) => !!(e.target as Element).closest?.(`${FIELDS}, .chooser`) || !!getSelection()?.toString();
addEventListener("copy", (e) => {
  const text = isText(e) ? undefined : copyChosen();
  if (!text) return;
  e.clipboardData!.setData("text/plain", text);
  e.preventDefault();
});
addEventListener("paste", (e) => {
  if (!isText(e)) pasteText(e.clipboardData!.getData("text/plain"));
});
/** The button does the same as the keys. */
const copyButton = () =>
  keyed(
    "Copy",
    COPY,
    () => {
      getSelection()?.removeAllRanges();
      copied = undefined;
      document.execCommand("copy");
      // A browser that copies nothing without a marked text.
      const text = copied ? undefined : copyChosen();
      if (text) navigator.clipboard?.writeText(text).catch(() => {});
    },
    { id: "copy" },
  );

/** Put a blueprint beside all others. node is the place of its card, if the person chose one. */
function place(s: Source, node?: [number, number]) {
  change(() => {
    const boxes = plan.places.map((p) => space(p, sourceOf(p), result.copies[p.id].copies)),
      { w, l } = sizeOf(s),
      p: Place = {
        id: newId(plan.places),
        source: s.key,
        x: boxes.length ? Math.min(...boxes.map((b) => b.min[0])) + w / 2 : w / 2,
        y: 0,
        z: boxes.length ? Math.max(...boxes.map((b) => b.max[2])) + 8 + l / 2 : l / 2,
        turn: 0,
        ...(open && { in: open }),
      };
    plan.places.push(snap(p, s));
    if (node) {
      putCard(plan, sources, result, p, ...node);
      drawn();
    }
    pick(p.id);
  });
}
/** Put new places near one that was there. If the plan has no order yet, the page does this for all of them. */
function settle(old: Set<string>, near: Place, side: -1 | 1) {
  if (!plan.manual) return;
  const { copies } = work(plan, sources);
  for (const p of plan.places) {
    if (old.has(p.id)) continue;
    const next = plan.links.find((l) => l.from === p.id);
    beside(plan, sources, copies, p, side < 0 && next ? byId(next.to) : near, side);
  }
}
const idsNow = () => new Set(plan.places.map((p) => p.id));
/** Where a person let go of a connection. */
interface Drop {
  /** On the graph, or on the ground of the 3D view. */
  node?: [number, number];
  ground?: [number, number];
  /** The opening in the 3D view where the connection started. */
  port?: Port;
}
/** The blueprints that an end in the graph means. */
function meant({ id, item, out }: End): Place[] {
  if (id !== GATE.in && id !== GATE.out) return endsFor(plan, sources, result, id, item, out);
  const links = bundlesAt(plan, open)
    .filter((b) => b.item === item && (id === GATE.in ? b.from : b.to) === id)
    .flatMap((b) => b.links);
  return [...new Set(links.map((l) => byId(id === GATE.in ? l.from : l.to)))];
}
/** Add a blueprint at the end of a connection that the person pulled. */
function addAt(s: Source, end: End, drop: Drop) {
  const { item, out } = end;
  let bad: string | undefined;
  change(() => {
    const old = idsNow(),
      ends = meant(end),
      p = ends[0],
      level = drop.port ? p.in : open,
      q: Place = { id: newId(plan.places), source: s.key, x: p.x, y: p.y, z: p.z, turn: 0, ...(level && { in: level }) };
    plan.places.push(q);
    for (const e of ends) bad = out ? connect(plan, sources, e, q, item, { from: drop.port }) : connect(plan, sources, q, e, item, { to: drop.port });
    if (drop.node) {
      // The input or the output of the new card comes to the pointer.
      const [x, y] = drop.node,
        i = Object.keys(s.piece.net)
          .filter((k) => s.piece.net[k] > 0 !== out)
          .indexOf(item);
      putCard(plan, sources, result, q, out ? x : x - CARD.w, y - CARD.head - CARD.row * (i + 0.5));
      drawn();
    }
    giveWork(plan, sources);
    // While the page works out the first order, it knows a better place there.
    if (drop.ground && plan.manual) snap(Object.assign(q, { x: drop.ground[0], z: drop.ground[1] }), s);
    else settle(old, p, out ? 1 : -1);
    pick(q.id);
  });
  fail(bad);
}
/** Join two cards. If they are joined already, this takes the connection away. */
function joinCards(end: End, other: string) {
  const { id, item, out } = end,
    [from, to] = out ? [id, other] : [other, id],
    old = bundlesAt(plan, open).find((b) => b.from === from && b.to === to && b.item === item);
  let bad: string | undefined;
  if (old) return cut(old.id);
  change(() => {
    const [a, b] = [meant({ id: from, item, out: true }), meant({ id: to, item, out: false })];
    for (const p of a) for (const q of b) bad ??= connect(plan, sources, p, q, item);
  });
  fail(bad);
}
/** Take a connection of the graph away. It can stand for more than one between two outposts. */
function cut(id: string) {
  const links = bundlesAt(plan, open).find((b) => b.id === id)?.links ?? [];
  wire = undefined;
  change(() => (plan.links = plan.links.filter((l) => !links.includes(l))));
}
/** Choose blueprints and outposts. If the one does not show, this opens the outpost that has it. */
function pick(...ids: string[]) {
  chosen = ids.length === 1 ? ids[0] : undefined;
  many = ids.length > 1 ? ids : [];
  wire = joining = part = undefined;
}
/** The person pressed something in a view. A press on nothing closes the details. */
function pressOn(ids: string[], way?: string) {
  summary = false;
  pick(...ids);
  wire = way;
  show();
}
function goTo(id: string) {
  pick(id);
  if (inside || !shownAs(plan, id, open)) enter((byId(id) ?? outpostOf(plan, id))?.in);
  else show();
}
/** Open an outpost, a blueprint, or the whole factory. */
function enter(id: string | undefined) {
  const p = id ? byId(id) : undefined;
  inside = p?.id;
  if (p) {
    pick();
    summary = false;
  }
  open = p ? p.in : id;
  if (chosen && !shownAs(plan, chosen, open)) chosen = undefined;
  many = [];
  wire = joining = undefined;
  show();
  graph.fit();
}
function removeAll(ids: string[]) {
  change(() => {
    const outposts = ids.filter((id) => outpostOf(plan, id));
    remove(plan, [...ids, ...outposts.flatMap((id) => placesIn(plan, id).map((p) => p.id))]);
    const gone = new Set(outposts.flatMap((id) => [id, ...outpostsIn(plan, id).map((o) => o.id)]));
    if (plan.outposts) plan.outposts = plan.outposts.filter((o) => !gone.has(o.id));
  });
}
/** Put things of the open level in an outpost, or in a new one. */
function moveTo(ids: string[], where: string, choose = true) {
  change(() => {
    let to: string | undefined = where || undefined;
    if (where === "new") {
      const nodes = ids.map((id) => (byId(id) ?? outpostOf(plan, id))!.node!),
        mean = (k: 0 | 1) => Math.round(nodes.reduce((a, n) => a + n[k], 0) / nodes.length),
        at: [number, number] = [mean(0), mean(1)],
        level = (byId(ids[0]) ?? outpostOf(plan, ids[0]))!.in;
      to = addOutpost(plan, level, at).id;
    }
    moveInto(plan, ids, to);
    if (where && choose) pick(to!);
  });
  if (where === "new") nameOutpost();
}
/** The person gives a new outpost its name. The field for it is in Plan. */
function nameOutpost() {
  tab = "Plan";
  showDetails();
  $("outpost-name").focus();
}
const groupsOf = (l: [string, Choice[]][]) => l.map(([title, choices]) => ({ title, choices }));
/** Ask which blueprint or machine goes at the end of a connection. */
function askFor(ends: End[], at: [number, number], drop: Drop, closed?: () => void) {
  const { out } = ends[0],
    many = ends.length > 1,
    names = ends.map((e) => itemName(e.item)).join(" or ");
  openChooser(
    out ? `Send ${names} to` : `Get ${names} from`,
    ...at,
    (text) => {
      const own: Choice[] = [],
        ground: Choice[] = [],
        samples: Choice[] = [],
        other: Choice[] = [],
        machines: Choice[] = [],
        alternates: Choice[] = [],
        here: Choice[] = [],
        rest: Choice[] = [];
      for (const e of ends) {
        const last = out && sinkPoints(e.item) && { name: SINK_NAME, facts: () => sinkFacts("Leftover parts", `${points(e.item)} each`) };
        const fit = (c: Choice) => (c.name + (c.words ?? "")).toLowerCase().includes(text) && c;
        for (const s of out ? users(e.item, true) : candidates(e.item)) {
          const c = fit({ name: s.name, facts: () => sourceFacts(s), words: Object.keys(s.piece.net).map(itemName).join(), run: () => addAt(s, e, drop) }),
            alt = example?.EXAMPLES.find((g) => "example:" + g.id === s.key)?.alt;
          if (c) (s.key.startsWith("file:") ? own : mineOf(s.key) ? ground : alt ? other : samples).push(c);
        }
        for (const { recipe, alternate } of recipesFor(e.item, !out)) {
          const s = machine(machineKey(recipe))!,
            net = s.piece.net[e.item] ?? 0,
            c =
              (out ? net < 0 : net > 0) &&
              fit({
                // The heading says that it is an alternate one.
                name: s.name.replace(RECIPES[recipe].name, shortName(recipe)),
                facts: () => sourceFacts(s),
                words: [s.name, ...Object.keys(s.piece.net).map(itemName)].join(),
                run: () => addAt(s, e, drop),
              });
          if (c) (alternate ? alternates : machines).push(c);
        }
        const awesome = last && fit({ ...last, run: () => addAt(sink(), e, drop) });
        if (awesome) rest.push(awesome);
        const self = shownAs(plan, e.id, open) ?? e.id;
        for (const card of cards) {
          if (card.id === self || !((out ? card.inputs : card.outputs).some((q) => q.item === e.item) || (out && card.accepts?.(e.item)))) continue;
          if (bundles.some((l) => l.item === e.item && l[out ? "from" : "to"] === self && l[out ? "to" : "from"] === card.id)) continue;
          const c = fit({ name: card.title, facts: () => ({ needs: many ? itemName(e.item) : undefined }), run: () => joinCards(e, card.id) });
          if (c) here.push(c);
        }
      }
      // The same order as in Add, below the cards that are there already.
      return groupsOf([
        ["Connect to", here],
        [MINES, ground],
        [MACHINERY, machines],
        [SINKS, rest],
        [ALTERNATES, alternates],
        [OWN, own],
        [EXAMPLE, samples],
        [EXAMPLE + ", with alternate recipes", other],
      ]);
    },
    closed,
  );
}
/** The names of what the person copied. */
const copiedText = (text: string) => {
  const { places, outposts } = JSON.parse(text) as Copied;
  return [...outposts, ...places].filter((q) => !q.in).map((q) => ("name" in q ? q.name : (sources.get(q.source)?.name ?? ""))).filter(Boolean).join(", "); // prettier-ignore
};
/** The tab of the list that was open last. The browser remembers it. */
const ADD_TAB = LIVE + " add";
let addTab = [MACHINERY, ALTERNATES, BLUEPRINTS].find((t) => t === setting(ADD_TAB)) ?? MACHINERY;
/** Ask what to add where the person pressed, or with no place for its card. */
function askAny(at: [number, number], node?: [number, number]) {
  // Nobody can add something to a blueprint.
  if (inside) enter(open);
  openChooser(
    "Add to the factory",
    ...at,
    (text) => {
      const corner = (dy: number): [number, number] | undefined => node && [Math.round(node[0] - CARD.w / 2), Math.round(node[1] - dy)];
      return [
        ...(copied && "paste".includes(text)
          ? [{ part: "Copied", title: "", choices: [{ name: "Paste", facts: () => ({ needs: copiedText(copied!) }), run: () => void pasteText(copied!, node) }] }]
          : []),
        ...entries(text).map(({ part, title, list }) => ({
          part,
          title,
          choices: list.map(({ name, facts, source }) => ({ name, facts, run: () => place(source(), corner(65)) })),
        })),
        {
          part: "Outposts",
          title: "",
          choices: "new outpost".includes(text)
            ? [
                {
                  name: "New outpost",
                  facts: () => ({ needs: "A group with a name, for a part of the factory" }),
                  run() {
                    change(() => {
                      pick(addOutpost(plan, open, corner(CARD.head / 2)).id);
                      if (node) drawn();
                    });
                    nameOutpost();
                  },
                },
              ]
            : [],
        },
      ];
    },
    undefined,
    {
      list: [
        {
          title: MACHINERY,
          parts: [
            { part: MACHINERY, name: "Base" },
            { part: ALTERNATES, name: "Alternate" },
          ],
        },
        { title: BLUEPRINTS, parts: [{ part: BLUEPRINTS, name: BLUEPRINTS }] },
      ],
      open: addTab,
      opened: (part) => keepSetting(ADD_TAB, (addTab = part)),
      head: { part: BLUEPRINTS, element: $("load") },
    },
  );
}
function addFromList() {
  const { left, top } = $("add").getBoundingClientRect();
  // The list stands above the button, thus a double-click on the button adds nothing.
  askAny([left, top - 548]);
}
function removePlace(id: string, feeders: boolean) {
  change(() => remove(plan, [id, ...(feeders ? onlyFor(plan, sources, id).map((p) => p.id) : [])]));
}
/** All blueprints that the plan can add for an item. */
function candidates(item: string): Source[] {
  // On a normal node. The details can change that.
  const ground = RAW.includes(item) ? [mine(mineKey(item))!] : [];
  const own = makersOf(
    item,
    [...sources.values()].filter((s) => s.key.startsWith("file:")),
  );
  const examples = (example?.EXAMPLES ?? []).filter((g) => g.full).map((g) => ({ g, s: fromExample(g.id)! }));
  return [
    ...own,
    ...ground,
    ...makersOf(
      item,
      examples.filter(({ g }) => !g.alt).map(({ s }) => s),
    ),
    ...makersOf(
      item,
      examples.filter(({ g }) => g.alt).map(({ s }) => s),
    ),
  ];
}
/** The blueprints that need an item: those of the person, and then the example. */
function users(item: string, alternates = false) {
  const needs = (l: Source[]) => l.filter((s) => s.piece.net[item] < 0).sort((a, b) => a.name.localeCompare(b.name));
  return [
    ...needs([...sources.values()].filter((s) => s.key.startsWith("file:"))),
    ...needs((example?.EXAMPLES ?? []).filter((g) => g.full && (alternates || !g.alt)).map((g) => fromExample(g.id)!)),
  ];
}
/** The best one that is not an alternate, because a person has to find those first. */
const standardBlueprint = (item: string) => {
  const s = candidates(item)[0];
  return s && example?.EXAMPLES.find((g) => "example:" + g.id === s.key)?.alt ? undefined : s;
};
const standardMachine = (item: string) => {
  const recipe = usualRecipe(item);
  return RAW.includes(item) ? mine(mineKey(item)) : recipe ? machine(machineKey(recipe)) : undefined;
};
/** What to add for all that a place needs: machines for a machine, and blueprints for a blueprint. */
const standardFor = (p: Place) => (recipeOf(p.source) ? standardMachine : standardBlueprint);

// ---- The 3D view ----
/** What to build, by its name: how many of each building, and how many metres of each belt and each pipe, such as "Belt Mk.2". */
type Parts = Map<string, number>;
const lineKey = (pipe: boolean, mark: number) => `${pipe ? "Pipe" : "Belt"} Mk.${mark}`,
  addPart = (to: Parts, key: string, n: number) => to.set(key, (to.get(key) ?? 0) + n),
  layers = Object.keys(LAYERS),
  /** The place of each part in the lists: the machines first, and the floors and the walls last. */
  ranks = new Map<string, number>([
    ["Power Shard", 0.5],
    ["Hypertube", 2.5],
  ]),
  rankOf = (key: string) => ranks.get(key) ?? (key.startsWith("Pipe Mk") ? 2 : 1),
  addBuilding = (to: Parts, type: string, n = 1) => {
    const { name, layer } = kindOf(type);
    ranks.set(name, layers.indexOf(layer));
    addPart(to, name, n);
  },
  lengthOf = (path: Vec3[]) => path.slice(1).reduce((sum, q, i) => sum + Math.hypot(...q.map((v, k) => v - path[i][k])), 0);
const shapes = new Map<string, THREE.Object3D>(),
  /** The belts in each shape, for the items on them. */
  belts = new Map<string, Vec3[][]>(),
  /** The parts of a shape. */
  partsOf = new Map<string, Parts>();
/** The models of a blueprint, with each set of marks, are made again when its file changes. */
const forgetShapes = (source: string) => [...shapes.keys()].filter((k) => k === source || k.startsWith(source + " ")).forEach((k) => shapes.delete(k));
/** The model of a blueprint, for all copies with the same belts. A mine has the belt that its row needs, and nothing comes from before its first node. */
const shapeOf = (s: Source, { belt, open, marks = new Map() }: { belt?: number; open?: "left" | "right"; marks?: Map<string, number> } = {}) =>
  belt ? shapeAs([s.key, belt, open].join(" "), () => mineShape(s.blueprint, belt, open)) : shapeAs([s.key, ...marks].join(" "), () => withMarks(s.blueprint, marks));
/** Each opening of a machine has the belt or the pipe that its row needs. */
const machineShapeOf = (s: Source, marks: Record<string, number>, first: boolean, last: boolean) =>
  shapeAs([s.key, ...Object.values(marks), first, last].join(" "), () => machineShape(s.blueprint, marks, first, last));
/** Power goes from machine to machine, and not over poles. It is a setting of the app, and not of a plan. The person's own blueprints stay as they are. */
const POWER = LIVE + " power";
let chained = setting(POWER) === "chained";
function shapeAs(key: string, blueprint: () => Blueprint) {
  let g = shapes.get(key)!;
  if (!g) {
    const m = new Model(document.createElement("div"));
    const file = chained && !key.startsWith("file:") ? chainPower(blueprint()) : blueprint(),
      own: Parts = new Map();
    drawBlueprint(m, file);
    for (const b of file.buildings) {
      const path = b.path ?? (b.top && [[0, 0, 0] as Vec3, b.top]);
      if (path && /^(Conveyor|Pipeline)/.test(b.type)) addPart(own, lineKey(b.type.startsWith("Pipeline"), markOf(b)), lengthOf(path));
      else if (kindOf(b.type).shape.is !== "wire") addBuilding(own, b.type);
    }
    partsOf.set(key, own);
    // The items of all copies are one part, thus they are not in the shape of one.
    m.items.forEach((i) => i.o.removeFromParent());
    belts.set(
      key,
      m.items.flatMap((i) => i.paths),
    );
    g = m.root;
    shapes.set(key, g);
  }
  return { g, belts: belts.get(key)!, parts: partsOf.get(key)! };
}
/** The model of each copy of a place. Its belts are as fast as its place in the row needs. */
function shapesOf(p: Place) {
  const s = sourceOf(p),
    { copies, speed } = result.copies[p.id],
    n = Math.max(1, copies),
    stack = stackOf(p, s, copies),
    mine = mineOf(s.key),
    belt = mine
      ? beltMark(stack.columns * speed * Math.max(0, ...Object.values(s.piece.net)), isFluid(mine.item))
      : s.key === SINK
        ? beltMark((sunk(p.id) / n) * stack.columns, false)
        : undefined,
    rate = new Map(s.piece.ports.map((port) => [port, rateAt(plan, p, s, port, result) / n])),
    machine = !!recipeOf(s.key),
    inner = belt || machine ? undefined : innerMarks(s, (port) => itemAt(plan, p, s, port), speed),
    /** If nothing comes to a node from another one of its row. */
    isFirst = (i: number) => (p.back ? i === n - 1 || i % stack.columns === stack.columns - 1 : i % stack.columns === 0);
  return (i: number) => {
    if (belt) return shapeOf(s, { belt, open: mine && isFirst(i) ? (p.back ? "right" : "left") : undefined });
    if (!machine) return shapeOf(s, { marks: new Map([...inner!, ...marksIn(s, stack, i, (port) => rate.get(port)!)]) });
    const column = i % stack.columns,
      marks = Object.fromEntries(s.piece.ports.map((q) => [q.id, beltMark(rate.get(q)! * stack.carries(q, i), q.pipe)]));
    return machineShapeOf(s, marks, !column, column === stack.columns - 1 || i === n - 1);
  };
}
/** What to build: everything, what the blueprints bring, and what a person adds to them by hand. */
interface PartList {
  all: Parts;
  inside: Parts;
  added: Parts;
}
/** The parts of some places, and of the connections and the resource lines between them. */
function partsFor(places: Place[], own: Strand[] = []): PartList {
  const inside: Parts = new Map(),
    added: Parts = new Map(),
    split = (pipe: boolean, type: string, n = 1) => addBuilding(added, pipe ? "PipelineJunction_Cross" : type, n);
  for (const p of places) {
    const { copies, speed } = result.copies[p.id];
    if (!copies) continue;
    const s = sourceOf(p),
      stack = stackOf(p, s, copies),
      shapeAt = shapesOf(p),
      rate = (port: Port) => rateAt(plan, p, s, port, result),
      shards = pieceShards(s.piece, speed) * copies,
      { w, l } = sizeOf(s),
      tiles = (m: number) => Math.ceil(m / 8 - 1e-6);
    // A single machine is in no blueprint.
    for (let i = 0; i < copies; i++) for (const [key, n] of shapeAt(i).parts) addPart(isSingle(p) ? added : inside, key, n);
    for (const { port, path, copies: behind } of stack.joins(lanesIn(s))) addPart(added, lineKey(port.pipe, beltMark((rate(port) / copies) * behind, port.pipe)), lengthOf(path));
    for (const { port, parts, joints, holes } of stack.feeds) {
      for (const { path, share } of parts) addPart(added, lineKey(port.pipe, beltMark(rate(port) * share, port.pipe)), lengthOf(path));
      if (joints.length) split(port.pipe, port.out ? "ConveyorAttachmentMerger" : "ConveyorAttachmentSplitter", joints.length);
      if (holes.length) addBuilding(added, "FoundationPassthrough_Pipe", holes.length);
    }
    if (shards) addPart(added, "Power Shard", shards);
    // The floor of a blueprint without one, and the part in front of its rows, where the lines between the rows are.
    const front = new Set(stack.feeds.filter((f) => f.line).map((f) => f.port.at[2] > (s.piece.min[2] + s.piece.max[2]) / 2)).size,
      floor = tiles(w * stack.columns) * (front + (s.piece.slab ? tiles(l * stack.rows) : 0)) * stack.floors;
    if (floor) addBuilding(added, "Foundation_8x1_01", floor);
  }
  const ids = new Set(own.map((l) => l.id)),
    ours = (links: string[]) => links.some((id) => ids.has(id));
  for (const { path, pipe, rate } of linesBetween(own)) addPart(added, lineKey(pipe, beltMark(rate, pipe)), lengthOf(path));
  for (const q of splits) if (ours(q.links)) split(isFluid(q.item), q.merges ? "ConveyorAttachmentMerger" : "ConveyorAttachmentSplitter");
  for (const q of joins) if (ours([...q.first, ...q.rest])) split(q.pipe, "ConveyorAttachmentMergerPriority");
  for (const q of overflows) if (ours([q.link])) addBuilding(added, "ConveyorAttachmentSplitterSmart");
  for (const s of resourceLines) {
    if (!ours(s.links)) continue;
    addBuilding(added, "Foundation_8x1_01", foundationsOf(s));
    addPart(added, "Hypertube", s.length);
    addBuilding(added, "PowerPoleMk1", pointsAlong(s.path, POLE).length);
  }
  const all = new Map(inside);
  for (const [key, n] of added) addPart(all, key, n);
  return { all, inside, added };
}
/** A part of a belt or a pipe between the places. */
interface Stretch {
  path: Vec3[];
  /** The strands that use it. */
  links: string[];
  pipe: boolean;
  /** What all of them carry together. */
  rate: number;
}
let stretched: { ways: typeof ways; list: Stretch[] } | undefined;
/** The parts that some strands use, with what the others carry on them too: the model and the lists need the belt that carries it all. */
function linesBetween(own: Iterable<Strand>): Stretch[] {
  if (stretched?.ways !== ways) {
    const known = new Map(strands.map((l) => [l.id, l]));
    stretched = {
      ways,
      list: stretches(
        ways,
        [...splits, ...joins, ...overflows].map((n) => n.at),
      ).map(({ path, links }) => ({
        path,
        links,
        pipe: isFluid(known.get(links[0])!.item),
        rate: links.reduce((sum, id) => sum + known.get(id)!.flow, 0),
      })),
    };
  }
  const ids = new Set([...own].map((l) => l.id));
  return stretched.list.filter(({ links }) => links.some((id) => ids.has(id)));
}
/** The name of a part. A belt or a pipe has its color in the 3D view. */
const partName = (key: string): Child => {
  if (!isLine(key)) return key;
  const mark = +key.slice(-1),
    swatch = el("i", { className: "swatch" });
  swatch.style.background = cssColor((key.startsWith("Pipe") ? MAT.pipe : beltMaterial(mark)).color.getHex());
  return el("span", {}, swatch, key);
};
const isLine = (key: string) => /^(Belt|Pipe) Mk\.\d$/.test(key);
function partRows(id: string, parts: Parts, hidden = false): Node {
  const rows = [...parts].filter(([, n]) => n > 0.5).sort(([a], [b]) => rankOf(a) - rankOf(b) || a.localeCompare(b));
  return el(
    "div",
    { id, className: "lines", hidden },
    rows.length ? ul(rows.map(([key, n]) => [partName(key), number(Math.round(n)) + (isLine(key) || key === "Hypertube" ? " m" : "")])) : el("p", { className: "soft" }, "None."),
  );
}
/** Which buildings the list has. The choice stays for the next blueprint too. */
const GROUPS = ["All", "Blueprints", "Other"] as const;
let group: (typeof GROUPS)[number] = "All";
/** All buildings, those in the blueprints, and the others. Without a blueprint, a person builds all of them by hand. */
function partLists(places: Place[], own?: Strand[]): Node[] {
  const { all, inside, added } = partsFor(places, own);
  if (!all.size) return [];
  const title = el("h3", {}, "Buildings");
  if (!places.some((p) => !isSingle(p) && result.copies[p.id].copies)) return [title, partRows("all-buildings", all)];
  return [
    title,
    el(
      "div",
      { className: "halves small", role: "group", ariaLabel: "Which buildings" },
      ...GROUPS.map((name, i) => button(name, () => ((group = name), showDetails()), { id: `group-${i}`, ariaPressed: String(group === name) })),
    ),
    partRows("all-buildings", all, group !== "All"),
    partRows("in-blueprints", inside, group !== "Blueprints"),
    partRows("other-buildings", added, group !== "Other"),
  ];
}
const GROUND = new THREE.LineBasicMaterial({ color: 0x3a3c45 }),
  PICKED = new THREE.LineBasicMaterial({ color: 0xfa9549 }),
  mark = (color: number) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }),
  MARK = { in: mark(0x6fb1ff), out: mark(0xfa9549), fits: mark(0xffffff) },
  BALL = new THREE.SphereGeometry(1, 16, 12);
let balls: { place: string; port: Port; at: THREE.Vector3; r: number }[] = [],
  groups = new Map<string, THREE.Object3D>(),
  areas: { id: string; box: THREE.Box3; parts: THREE.Object3D[] }[] = [];
const FLOOR = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  EDGE = new THREE.LineBasicMaterial({ color: 0x8d919e }),
  AREA = {
    off: new THREE.MeshBasicMaterial({ color: 0x2b2e37 }),
    on: new THREE.MeshBasicMaterial({ color: 0x3d3327 }),
  };

function ground(root: THREE.Object3D, x0: number, x1: number, z0: number, z1: number) {
  const p: number[] = [],
    step = Math.max(x1 - x0, z1 - z0) > 800 ? 32 : 8;
  for (let x = x0; x <= x1; x += step) p.push(x, 0, z0, x, 0, z1);
  for (let z = z0; z <= z1; z += step) p.push(x0, 0, z, x1, 0, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  root.add(new THREE.LineSegments(g, GROUND));
}
/** The space of blueprints in the 3D view. */
const all = (places = placesIn(plan, open)) => {
  const b = new THREE.Box3();
  for (const p of places) {
    const s = space(p, sourceOf(p), result.copies[p.id].copies);
    b.expandByPoint(new THREE.Vector3(...s.min)).expandByPoint(new THREE.Vector3(...s.max));
  }
  return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-32, 0, -32), new THREE.Vector3(32, 16, 32)) : b;
};
/** The other opening can join the one that waits. */
function fits(p: Place, port: Port) {
  if (!joining || joining.place === p.id || joining.port.out === port.out) return [];
  const o = byId(joining.place);
  return joining.port.out ? common(sourceOf(o), joining.port, sourceOf(p), port) : common(sourceOf(p), port, sourceOf(o), joining.port);
}

/** A machine in a blueprint can be faster than 100%. */
const clockText = (v: number) => `${+(v * 100).toFixed(1)}%`;
/** The machines of the open blueprint, to find the one below the pointer. */
let partBoxes: { id: string; box: THREE.Box3 }[] = [];
const openBlueprint = (): (Inside & { p: Place; s: Source; speed: number }) | undefined => {
  const p = inside && byId(inside);
  if (!p) return;
  const s = sourceOf(p),
    { copies, speed } = result.copies[p.id];
  // One that the plan does not use shows how it works at its full speed.
  return { ...insideOf(s), p, s, speed: copies ? speed : 1 };
};
/** One copy of the open blueprint, as it stands in the factory: the first one of its row. */
function buildInside(model: Model, { p, s, parts, speed }: NonNullable<ReturnType<typeof openBlueprint>>) {
  const { min, max, slab } = s.piece,
    { g, belts } = shapesOf(p)(0),
    up = slab - min[1],
    raised = ([x, y, z]: Vec3): Vec3 => [x, y + up, z],
    edge = (v: number) => Math.sign(v) * (Math.ceil(Math.abs(v) / 8) * 8 + 16);
  ground(model.root, edge(min[0]), edge(max[0]), edge(min[2]), edge(max[2]));
  repeat(model.root, g, [[0, up, 0]]);
  if (result.copies[p.id].copies) model.flow(model.root, belts.map((path) => path.map(raised))); // prettier-ignore
  if (slab) box(model.root, { size: [max[0] - min[0], slab, max[2] - min[2]], at: [(min[0] + max[0]) / 2, slab / 2, (min[2] + max[2]) / 2], material: MAT.slab });
  for (const [id, { building, name, speed: own }] of parts) {
    const { shape } = kindOf(building.type),
      [w, h, l] = "h" in shape && "w" in shape && "l" in shape ? [shape.w, shape.h, shape.l] : [8, 8, 8],
      space = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -l / 2), new THREE.Vector3(w / 2, h, l / 2)).applyMatrix4(
        new THREE.Matrix4().compose(new THREE.Vector3(...raised(building.position)), new THREE.Quaternion(...building.rotation), new THREE.Vector3(1, 1, 1)),
      ),
      [size, middle] = [space.getSize(new THREE.Vector3()), space.getCenter(new THREE.Vector3())],
      on = id === part;
    partBoxes.push({ id, box: space });
    if (on) frame(model.root, { size: [size.x, size.y, size.z], at: [middle.x, middle.y, middle.z] }).material = PICKED;
    model.label(name, [middle.x, space.max.y, middle.z], { sub: own === undefined ? "" : `at ${clockText(own * speed)}`, color: on ? "#fa9549" : undefined });
  }
}

function build(model: Model) {
  const one = openBlueprint();
  if (one) {
    balls = [];
    groups = new Map();
    areas = [];
    partBoxes = [];
    return buildInside(model, one);
  }
  const b = all(),
    edge = (v: number, up: boolean) => (up ? Math.ceil(v / 32) : Math.floor(v / 32)) * 32 + (up ? 32 : -32);
  ground(model.root, edge(b.min.x, false), edge(b.max.x, true), edge(b.min.z, false), edge(b.max.z, true));
  balls = [];
  groups = new Map();
  areas = [];
  for (const o of outpostsIn(plan, open)) {
    const places = placesIn(plan, o.id);
    if (!places.length) continue;
    const { min, max } = all(places).expandByScalar(12),
      [w, l] = [max.x - min.x, max.z - min.z],
      on = o.id === chosen,
      floor = new THREE.Mesh(FLOOR, on ? AREA.on : AREA.off),
      points = [
        [min.x, min.z],
        [max.x, min.z],
        [max.x, max.z],
        [min.x, max.z],
      ].map(([x, z]) => new THREE.Vector3(x, 0.1, z)),
      line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), on ? PICKED : EDGE);
    floor.scale.set(w, 1, l);
    // The floor of an inner outpost is above the one of the outer outpost.
    floor.position.set(min.x + w / 2, 0.02 * pathTo(plan, o.id).length, min.z + l / 2);
    model.root.add(floor, line);
    areas.push({ id: o.id, box: new THREE.Box3(new THREE.Vector3(min.x, -1, min.z), new THREE.Vector3(max.x, 0, max.z)), parts: [floor, line] });
    model.label(o.name, [min.x + w / 2, 0, max.z], { sub: "Outpost", color: on ? "#fa9549" : undefined });
  }
  for (const p of placesIn(plan, open)) {
    const s = sourceOf(p),
      { min, max } = s.piece,
      { w, l } = sizeOf(s),
      { copies, speed } = result.copies[p.id],
      n = Math.max(1, copies),
      stack = stackOf(p, s, copies),
      far: [number, number, number] = [stack.columns - 1, stack.rows - 1, stack.floors - 1],
      g = turned(model.root, { at: [p.x, p.y, p.z], turns: p.turn }),
      rate = new Map(s.piece.ports.map((port) => [port, rateAt(plan, p, s, port, result) / n])),
      shapeAt = shapesOf(p);
    groups.set(p.id, g);
    const items: Vec3[][] = [],
      /** Where each shape stands. Many copies have the same one. */
      spots = new Map<THREE.Object3D, Vec3[]>();
    for (let i = 0; i < n; i++) {
      const shape = shapeAt(i),
        [cx, cy, cz] = toWorld({ ...p, x: 0, y: 0, z: 0, turn: 0 }, s, [0, 0, 0], stack.spot(i));
      spots.set(shape.g, [...(spots.get(shape.g) ?? []), [cx, cy, cz]]);
      if (!copies) continue;
      for (const path of shape.belts) {
        const l = path.map(([x, y, z]): Vec3 => [x + cx, y + cy, z + cz]);
        // A mine that uses its other end moves the items along the row the other way.
        items.push(p.back && l[0][2] === l.at(-1)![2] ? l.reverse() : l);
      }
    }
    for (const [shape, at] of spots) repeat(g, shape, at);
    model.flow(g, items);
    // From each copy to the next one in its row.
    const between: Vec3[][] = [];
    for (const { port, path, copies: behind } of stack.joins(lanesIn(s))) {
      const v = rate.get(port)! * behind;
      if (port.pipe) model.pipe(model.root, path);
      else model.belt(model.root, path, { mark: beltMark(v, false) });
      if (!port.pipe && v > 0.001) between.push(path);
    }
    model.flow(model.root, between);
    const { min: low, max: high } = stackOf({ ...p, x: 0, y: 0, z: 0, turn: 0 }, s, copies).solid,
      f = frame(g, { size: [w * stack.columns, high[1], l * stack.rows], at: [(low[0] + high[0]) / 2, high[1] / 2, (low[2] + high[2]) / 2] });
    model.addFrame(f);
    // The floor below each level, if the blueprint has none.
    const { slab } = s.piece;
    if (slab)
      for (let i = 0; i < stack.floors; i++)
        box(g, {
          size: [w * stack.columns, slab, l * stack.rows],
          at: [(low[0] + high[0]) / 2, low[1] + i * stack.floorHeight + slab / 2, (low[2] + high[2]) / 2],
          material: MAT.slab,
        });
    if (p.id === chosen || many.includes(p.id)) f.material = PICKED;
    const top = toWorld(p, s, [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2], [far[0] / 2, far[1] / 2, far[2]]);
    model.label(s.name, top, { sub: isSink(s) ? sinkText(p.id) : copies ? `${copies} × at ${percent(speed)}` : "", color: p.id === chosen ? "#fa9549" : undefined });
    for (const port of s.piece.ports) {
      const used = plan.links.some((q) => (port.out ? q.from === p.id && q.fromPort === port.id : q.to === p.id && q.toPort === port.id)),
        wait = joining?.place === p.id && joining.port.id === port.id,
        fit = wait || fits(p, port).length > 0;
      if (joining && !fit) continue;
      const r = fit ? 2.4 : used ? 0.8 : 1.5;
      for (const { at } of stack.gates(port)) {
        const o = new THREE.Mesh(BALL, fit ? MARK.fits : port.out ? MARK.out : MARK.in);
        o.position.set(...at);
        o.scale.setScalar(r);
        o.renderOrder = 10;
        model.root.add(o);
        balls.push({ place: p.id, port, at: o.position.clone(), r });
      }
    }
  }
  // The lines in the stacks.
  for (const p of placesIn(plan, open)) {
    const s = sourceOf(p);
    for (const { port, ...feed } of stackOf(p, s, result.copies[p.id].copies).feeds) {
      const rate = rateAt(plan, p, s, port, result);
      branches(model, model.root, { ...feed, pipe: port.pipe, style: (share) => ({ mark: beltMark(rate * share, false), moving: rate * share > 0.001 }) });
    }
  }
  // The belts and the pipes between the blueprints. What two connections share is one belt that carries both.
  const shown = new Map(strands.flatMap((l) => (groups.has(l.from) && groups.has(l.to) && ways.has(l.id) ? [[l.id, l] as const] : []))),
    between = linesBetween(shown.values());
  for (const { path, pipe, rate } of between) drawLine(model, path, pipe, rate);
  /** A splitter or a merger where belts meet. set gives the setting for the belt that has these connections. */
  const drawSplitter = (at: Vec3, links: string[], set?: (links: string[]) => Pick<PortLine, "rules" | "priority">) => {
    const lines = between.filter((l) => !l.pipe && l.links.some((id) => links.includes(id)));
    splitter(model.root, { at: [at[0], at[1] - 1, at[2]], ports: portsAt(at, lines.map((l) => ({ path: l.path, ...set?.(l.links) }))) }); // prettier-ignore
  };
  for (const { at, item, links } of splits) {
    if (links.filter((id) => shown.has(id)).length < 2) continue;
    if (isFluid(item)) pipelineJunction(model.root, { at });
    else drawSplitter(at, links);
  }
  for (const l of shown.values()) {
    const way = ways.get(l.id)!,
      { flow } = l,
      pipe = isFluid(l.item);
    // The label is at the middle of the longest part.
    const long = way.main,
      [p, q] = [long[Math.floor((long.length - 1) / 2)], long[Math.ceil((long.length - 1) / 2)]],
      at = new THREE.Vector3(...p).lerp(new THREE.Vector3(...q), 0.5),
      // The belt there can carry other connections too.
      carried = between.find(({ path, links }) => links.includes(l.id) && isOn(path, at))?.rate ?? flow;
    model.label(itemName(l.item), [at.x, p[1] + 1, at.z], {
      sub: rateText(l.item, flow) + (pipe ? "" : `, Mk.${beltMark(carried, false)}`) + `, ${Math.round(way.length)} m`,
      lane: true,
    });
  }
  for (const j of joins) {
    const to = strands.find((l) => l.id === j.first[0])!;
    if (!groups.has(to.to)) continue;
    if (j.pipe) pipelineJunction(model.root, { at: j.at });
    else drawSplitter(j.at, [...j.first, ...j.rest], (links) => ({ priority: links.some((id) => j.first.includes(id)) ? 2 : 0 }));
    model.label(j.pipe ? "Priority junction" : "Priority Merger", [j.at[0], j.at[1] + 2, j.at[2]], { sub: `${itemName(to.item)} from ${sourceOf(byId(to.from)).name} goes first` });
  }
  for (const { at, item, link } of overflows) {
    const l = strands.find((q) => q.id === link)!;
    if (!groups.has(l.from) || !groups.has(l.to)) continue;
    const same = strands.filter((q) => sameStart(l, q)).map((q) => q.id);
    drawSplitter(at, same, (links) => ({ rules: [links.every((id) => id === link) ? "overflow" : "any"] }));
    model.label("Smart Splitter", [at[0], at[1] + 2, at[2]], { sub: `Overflow of ${itemName(item)} to the ${sourceOf(byId(l.to)).name}` });
  }
  const chosenLinks = new Set(
    bundlesAt(plan, open)
      .find((b) => b.id === wire)
      ?.links.map((l) => l.id),
  );
  drawnLines = new Map(
    resourceLines.flatMap((s) => {
      const own = s.links.map((id) => strands.find((l) => l.id === id)!);
      if (!own.every((l) => groups.has(l.from) && groups.has(l.to))) return [];
      return [
        drawResourceLine(
          model.root,
          s,
          own.some((l) => chosenLinks.has(l.of)),
        ),
      ];
    }),
  );
}
/** If a point is on a belt or a pipe. */
const isOn = (path: Vec3[], at: THREE.Vector3) =>
  path.slice(1).some((q, i) => new THREE.Line3(new THREE.Vector3(...path[i]), new THREE.Vector3(...q)).closestPointToPoint(at, true, new THREE.Vector3()).distanceTo(at) < 0.05);
/** A belt with its lifts, or a pipe. */
function drawLine(model: Model, path: Vec3[], pipe: boolean, rate: number) {
  if (pipe) model.pipe(model.root, path);
  else beltLine(model, model.root, path, { mark: beltMark(rate, false), moving: rate > 0.001 });
}
/** The resource lines of the last model. Most changes leave them as they are. */
let drawnLines = new Map<string, THREE.Object3D>();
function drawResourceLine(root: THREE.Object3D, s: ResourceLine, on: boolean) {
  const { path, decks, y, legs } = s,
    key = JSON.stringify([path, decks, y, legs, on]),
    g = drawnLines.get(key) ?? resourceLineShape(s, on);
  root.add(g);
  return [key, g] as const;
}
function resourceLineShape(s: ResourceLine, on: boolean) {
  const g = new THREE.Group(),
    top = s.y + (s.decks - 1) * DECK.up,
    half = DECK.wide / 2;
  s.path.slice(1).forEach(([x1, z1], i) => {
    const [x0, z0] = s.path[i],
      along = z0 === z1,
      // A corner belongs to the first part, and the second one starts behind it.
      sign = Math.sign(along ? x1 - x0 : z1 - z0),
      from = (along ? x0 : z0) + (i ? sign * half : -sign * 2),
      to = (along ? x1 : z1) + (i === s.path.length - 2 ? sign * 2 : sign * half),
      [mid, long] = [(from + to) / 2, Math.abs(to - from)],
      part = (h: number, y: number, side: number, w: number, m: THREE.Material) =>
        along
          ? box(g, { size: [long, h, w], at: [mid, y, z0 + side], material: m, edges: true })
          : box(g, { size: [w, h, long], at: [x0 + side, y, mid], material: m, edges: true });
    for (let d = 0; d < s.decks; d++) {
      part(1, s.y + d * DECK.up, 0, DECK.wide, MAT.slab);
      for (const side of [0.5 - half, half - 0.5]) part(0.6, s.y + d * DECK.up + 1.2, side, 0.6, on ? MAT.light : MAT.orange);
    }
  });
  for (const {
    at: [x, z],
    along,
  } of s.legs) {
    for (const side of [1 - half, half - 1])
      box(g, { size: [1, top, 1], at: [x + (along === "z" ? side : 0), top / 2, z + (along === "x" ? side : 0)], material: MAT.slate, edges: true });
    box(g, { size: [along === "z" ? DECK.wide : 1.2, 0.8, along === "x" ? DECK.wide : 1.2], at: [x, s.y - 0.9, z], material: MAT.slate, edges: true });
  }
  // The hypertube in the middle of the top deck, with its supports, and the power line at one side.
  const y = top + DECK.tube,
    posts = pointsAlong(s.path, SUPPORT),
    poles = pointsAlong(s.path, POLE).map(({ at: [x, z], along }): Vec3 => [x + (along === "z" ? half - 0.5 : 0), top + 1.5, z + (along === "x" ? half - 0.5 : 0)]);
  for (const {
    at: [x, z],
    along,
  } of posts) {
    const beam = (size: Vec3, [side, height]: [number, number]) =>
      box(g, {
        size: along === "x" ? size : [size[2], size[1], size[0]],
        at: [x + (along === "z" ? side : 0), height, z + (along === "x" ? side : 0)],
        material: MAT.slate,
        edges: true,
      });
    for (const side of [0.5 - half, half - 0.5]) beam([0.6, DECK.tube - 1.7, 0.6], [side, top + 0.5 + (DECK.tube - 1.7) / 2]);
    beam([0.6, 0.4, DECK.wide], [0, y - 1.2]);
  }
  for (const at of poles) powerPole(g, { at, height: 6 });
  hypertube(g, { points: [], path: tubeAlong(s.path, y) });
  poles.slice(1).forEach(([x, h, z], i) => powerLine(g, { from: [poles[i][0], poles[i][1] + 6, poles[i][2]], to: [x, h + 6, z] }));
  // Also the many rings of the tube are one part then, because each part that three.js draws takes time.
  merge(g);
  return g;
}
/** The space between two supports of a hypertube, and between two power poles. */
const SUPPORT = 24,
  POLE = 32;
/** Points on the straight parts of a way, near its ends and at most this far apart. */
function pointsAlong(path: Vec2[], apart: number): ResourceLine["legs"] {
  return path.slice(1).flatMap((e, i) => {
    const s = path[i],
      along = e[1] === s[1] ? "x" : "z",
      size = Math.abs(e[0] - s[0]) + Math.abs(e[1] - s[1]),
      // Away from the corners, where the tube bends.
      edge = Math.min(6, size / 2),
      n = Math.max(1, Math.ceil((size - 2 * edge) / apart));
    return Array.from({ length: size > 2 * edge ? n + 1 : 1 }, (_, k) => {
      const t = (edge + ((size - 2 * edge) * k) / n) / size;
      return { at: [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t] as Vec2, along } as const;
    });
  });
}
/** The middle of the hypertube, with round corners. */
function tubeAlong(path: Vec2[], y: number): THREE.CurvePath<THREE.Vector3> {
  const curve = new THREE.CurvePath<THREE.Vector3>(),
    points = path.map(([x, z]) => new THREE.Vector3(x, y, z));
  let last = points[0];
  points.slice(1).forEach((p, i) => {
    const next = points[i + 2],
      bend = next ? Math.min(4, p.distanceTo(points[i]) / 2, p.distanceTo(next) / 2) : 0,
      end = p.clone().lerp(points[i], bend / p.distanceTo(points[i]));
    curve.add(new THREE.LineCurve3(last, end));
    last = end;
    if (next) {
      last = p.clone().lerp(next, bend / p.distanceTo(next));
      curve.add(new THREE.QuadraticBezierCurve3(end, p, last));
    }
  });
  return curve;
}
const percent = (v: number) => (Math.abs(v - 1) < 5e-4 ? "100%" : `${+(v * 100).toFixed(1)}%`);

const viewer = createViewer($("view"), { controls: $("controls"), onPress: press, wheel: "always" });
// The graph beside the model has the names. In a small view, they would cover the model.
$("view").classList.add("bare");
$("controls").querySelector("[data-a=labels]")!.textContent = "Show labels";

const resetView = () => $("controls").querySelector<HTMLButtonElement>("[data-a=reset]")!.click();
/** What the 3D view shows now. */
let shown = "",
  /** The plan that it is from. */
  shownTab: string | undefined,
  /** Shows the sign after a moment. For a short wait, it would only be a flash. */
  sign = 0;
/** Make the 3D model again, if something in it changed. While its layout is not there, the old model stays, with a sign that the page works on it. */
function showModel() {
  $("model").ariaBusy = String(!!waiting);
  // The old model can stay, but not the one of another plan.
  $("view").style.visibility = waiting && shownTab !== tabs.id() ? "hidden" : "";
  if (waiting) return void (sign ||= window.setTimeout(() => ($("working").hidden = false), 200));
  clearTimeout(sign);
  sign = 0;
  $("working").hidden = true;
  const now = JSON.stringify([
    plan.places.map((p) => ({ ...p, node: 0, limit: 0, goal: 0 })),
    plan.links,
    plan.outposts?.map((o) => ({ ...o, node: 0 })),
    result.copies,
    result.flows,
    [open, inside, part, chosen, many, wire, joining?.place, joining?.port.id, chained, edition],
  ]);
  if (now === shown && shownTab === tabs.id()) return;
  shown = now;
  shownTab = tabs.id();
  viewer.show({
    key: `plan ${tabs.id()} ${open ?? ""} ${inside ?? ""}`,
    label: inside ? `3D model of ${sourceOf(byId(inside)).name}` : `3D model of ${outpostOf(plan, open)?.name ?? "the factory"}, ${countText(placesIn(plan, open))}`,
    build,
    camera() {
      const piece = inside && sourceOf(byId(inside)).piece,
        b = piece ? new THREE.Box3(new THREE.Vector3(...piece.min), new THREE.Vector3(...piece.max)) : all(),
        size = b.getSize(new THREE.Vector3());
      return { az: -2.85, el: 0.8, dist: Math.max(piece ? 45 : 70, Math.hypot(size.x, size.z) * 1.5), cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2 };
    },
    height: () => 6,
  });
}
const showUndo = () => ($("undo").hidden = !past.length && !tabs.canUnclose());
function show() {
  showModel();
  showGraph();
  $("empty").hidden = !isEmpty();
  $("way").hidden = !open && !inside;
  $("way").replaceChildren(
    ...[undefined, ...pathTo(plan, open)].map((o) =>
      el("button", { type: "button", ariaCurrent: !inside && o?.id === open ? "true" : null, onclick: () => enter(o?.id) }, o?.name ?? "Factory"),
    ),
    ...(inside ? [el("button", { type: "button", ariaCurrent: "true", onclick: () => enter(inside) }, sourceOf(byId(inside)).name)] : []),
  );
  showUndo();
  $("redo").hidden = !next.length;
  $("arrange").hidden = $("spread-field").hidden = !!inside || plan.places.length < 2;
  $<HTMLButtonElement>("add").disabled = !!inside;
  $<HTMLInputElement>("spread").value = String(spreadOf(plan));
  $("tidy").hidden = cards.length < 2;
  $("hint").hidden = !joining && !told;
  if (joining) $("hint").textContent = `A white opening connects to ${sourceOf(byId(joining.place)).name}. Drag to an empty place to add something there.`;
  showDetails();
}
/** The details of what the person chose, or the numbers of the factory if they opened those. Without both, nothing covers the views. */
function showDetails() {
  typed = false;
  const { activeElement: at } = document,
    focus = at?.id,
    parts = details(),
    empty = isEmpty();
  // One takes the place of the other: the numbers do not come back when the person closes the details.
  if (empty || parts.length) summary = false;
  $("chosen").replaceChildren(...parts);
  $("total").replaceChildren(...(summary ? total() : []));
  $("details").hidden = !parts.length && !summary;
  // They are about the factory, and on a phone they would cover the way back.
  $("summary").hidden = empty || !!inside || summary;
  $("summary").replaceChildren(...summaryText());
  if (focus && !at!.isConnected) document.getElementById(focus)?.focus();
}

/** The person typed something that the plan does not have yet. */
let typed = false;
$("details").addEventListener("input", () => (typed = true));
/** The layout is there. The details show the rows, the belts and what to build, thus they can be different now. */
function refreshDetails() {
  // A number that is not possible is not in the plan. It stays until the person changes something.
  if ($("chosen").querySelector("[data-wrong]")) return;
  const now = (["chosen", "total"] as const).flatMap((id) => [...$(id).children]),
    fields = (l: Element[]) => l.flatMap((e) => [...e.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")]),
    values = (l: Element[]) => fields(l).map((e) => e.value).join("\n"), // prettier-ignore
    parts = details(),
    next = (parts.length || !summary ? parts : total()) as Element[];
  if (next.length === now.length && next.every((e, i) => e.isEqualNode(now[i])) && values(next) === values(now)) return;
  // What the person types now stays. The rest shows after that.
  const at = document.activeElement;
  if (typed && at instanceof HTMLInputElement && fields(now).includes(at)) return void at.addEventListener("focusout", () => setTimeout(showDetails), { once: true });
  showDetails();
}

/** How many blueprints there are, and how many machines that are in none. */
function countText(places: Place[]) {
  const sum = (single: boolean) => places.reduce((a, p) => a + (isSingle(p) === single ? result.copies[p.id].copies : 0), 0),
    [blueprints, machines] = [sum(false), sum(true)];
  return [...(blueprints || !machines ? [counted(blueprints, "blueprint")] : []), ...(machines ? [counted(machines, "machine")] : [])].join(", ");
}
const counted = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`,
  /** One that is not in a blueprint: a machine, a miner, a pump or a sink. */
  isSingle = (p: Place) => !!recipeOf(p.source) || !!mineOf(p.source) || p.source === SINK;

// ---- The graph ----
const graph = createGraph($("graph"), {
  choose(ids) {
    if (inside) pressPart(ids[0]);
    else pressOn(ids);
  },
  chooseWire(id) {
    if (inside) return;
    pick();
    wire = id;
    show();
  },
  cut: (id) => inside || cut(id),
  // Only a click opens the details, thus a drag chooses nothing.
  move(moved) {
    const one = openBlueprint();
    if (one) {
      for (const { id, x, y } of moved) one.plan.places.find((p) => p.id === id)!.node = [x, y];
      return show();
    }
    change(() => {
      for (const { id, x, y } of moved) (byId(id) ?? outpostOf(plan, id))!.node = [x, y];
      drawn();
    });
  },
  into: (ids, outpost) => inside || moveTo(ids, outpost, false),
  open: enter,
  join: (end, id) => inside || joinCards(end, id),
  pull: (end, { at, to }) => inside || askFor([end], at, { node: to }),
  add: ({ at, to }) => inside || askAny(at, to),
});
/** What the graph shows now. */
let cards: Card[] = [],
  bundles: Bundle[] = [];
/** The machines in the open blueprint, and the connections between them. */
function showInside({ plan: own, parts, speed, s }: NonNullable<ReturnType<typeof openBlueprint>>) {
  bundles = bundlesAt(own, INSIDE);
  const side = (id: string, out: boolean, net: Record<string, number>): Side[] =>
      rowsOf(own, bundles, id, out, Object.keys(net).filter((i) => (out ? net[i] > 0 : net[i] <= 0))) // prettier-ignore
        .map((item) => ({
          item,
          name: itemName(item),
          rate: rateText(item, Math.abs(net[item]) * speed),
          fluid: isFluid(item),
          joined: bundles.some((l) => l.item === item && l[out ? "from" : "to"] === id),
        })),
    /** The power in short, if there is some. */
    power = (needs: number, makes: number) => (makes ? [`makes ${number(makes * speed)} MW`] : needs ? [`${number(needs)} MW`] : []);
  cards = cardsAt(own, INSIDE).map((c): Card => {
    const { net, name, speed: at, needs, makes } = parts.get(c.id)!,
      [inputs, outputs] = [side(c.id, false, net), side(c.id, true, net)];
    return {
      id: c.id,
      x: c.node![0],
      y: c.node![1],
      kind: "part",
      fixed: true,
      title: name,
      h: rowsHeight(inputs.length, outputs.length),
      count: [...(at === undefined ? [] : [clockText(at * speed)]), ...power(at === undefined ? needs : powerAt(needs, speed), makes)].join(", ") || "No recipe",
      inputs,
      outputs,
    };
  });
  const xs = cards.map((c) => c.x),
    y = Math.min(...cards.map((c) => c.y)),
    { net } = s.piece;
  for (const [id, title, out] of [
    [GATE.in, "Comes in", true],
    [GATE.out, "Goes out", false],
  ] as const) {
    // What comes in is on the right side of its card, thus it is an output there.
    const items = Object.fromEntries(
        Object.entries(net).flatMap(([i, v]) => (v < 0 === out && bundles.some((b) => b.item === i && b[out ? "from" : "to"] === id) ? [[i, -v]] : [])),
      ),
      l = side(id, out, items);
    if (l.length)
      cards.push({
        id,
        kind: "gate",
        fixed: true,
        title,
        x: out ? Math.min(...xs) - CARD.w - CARD.gap : Math.max(...xs) + CARD.w + CARD.gap,
        y,
        h: rowsHeight(l.length, 0) - CARD.foot,
        count: "",
        inputs: out ? [] : l,
        outputs: out ? l : [],
      });
  }
  // The cards have all rates. How the machines share a belt is not known for each pair of them.
  graph.show(cards, bundles.map((b): Wire => ({ id: b.id, from: b.from, to: b.to, item: b.item, text: "", idle: !speed })), part ? [part] : []); // prettier-ignore
  $("bare-outpost").hidden = cards.length > 0;
  $("bare-outpost").textContent = "This blueprint has no machines.";
}
function pressPart(id?: string) {
  part = id;
  show();
}
function showGraph() {
  const one = openBlueprint();
  if (one) return showInside(one);
  bundles = bundlesAt(plan, open);
  const side = (id: string, out: boolean, all: Iterable<[item: string, rate: number]>): Side[] => {
      const rates = new Map(all);
      return rowsOf(plan, bundles, id, out, [...rates.keys()]).map((item) => ({
        item,
        name: itemName(item),
        rate: rateText(item, rates.get(item)!),
        fluid: isFluid(item),
        joined: bundles.some((l) => l.item === item && l[out ? "from" : "to"] === id),
      }));
    },
    problems = (ids: string[]) =>
      result.problems
        .filter((q) => q.place && ids.includes(q.place))
        .map((q) => q.text)
        .join("\n"),
    /** What a limit is too low for. */
    heldText = (id: string, output: boolean) =>
      result.short
        .flatMap((q) => q.by.filter((b) => b.id === id && (b.rate !== undefined) === output).map((b) => `${sourceOf(byId(q.id)).name} needs ${number(b.rate ?? b.copies)}.`))
        .join(" "),
    flow = (b: Bundle) => b.links.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), 0);
  cards = cardsAt(plan, open).map((c): Card => {
    const at = { id: c.id, x: c.node![0], y: c.node![1] };
    if (!("source" in c)) {
      const t = tradeOf(plan, sources, result, c.id),
        places = placesIn(plan, c.id);
      return {
        ...at,
        kind: "outpost",
        title: c.name,
        h: rowsHeight(t.in.size, t.out.size),
        count: places.length ? countText(places) : "Empty",
        warn: problems(places.map((p) => p.id)),
        inputs: side(c.id, false, t.in),
        outputs: side(c.id, true, t.out),
      };
    }
    const s = sourceOf(c),
      { copies, speed } = result.copies[c.id],
      net = (out: boolean) =>
        side(
          c.id,
          out,
          Object.entries(s.piece.net)
            .filter(([, v]) => v > 0 === out)
            .map(([item, v]) => [item, Math.abs(v) * (result.runs[c.id] ?? 0)]),
        );
    if (isSink(s))
      return {
        ...at,
        kind: "sink",
        title: s.name,
        h: cardHeight(plan, sources, result, c.id),
        count: sinkText(c.id),
        warn: problems([c.id]),
        inputs: side(
          c.id,
          false,
          sunkAt(plan, c.id).map((item) => [item, sunk(c.id, item)]),
        ),
        outputs: [],
        accepts: (item) => sinkPoints(item) > 0,
      };
    return {
      ...at,
      kind: recipeOf(c.source) || mineOf(c.source) ? "machine" : "blueprint",
      title: s.name,
      h: cardHeight(plan, sources, result, c.id),
      count: copies ? `${number(copies)} ×` : "Not used",
      speed: copies ? `at ${percent(speed)}` : undefined,
      // A clock speed is only the highest one. If less is enough, the card shows both.
      built: !copies || !c.built ? undefined : isBuilt(c) ? "✓" : `${number(c.built)} built`,
      set: { count: c.limit !== undefined, speed: c.clock !== undefined && (speed > c.clock * 0.9995 || percent(c.clock)) },
      held: heldText(c.id, false),
      warn: problems([c.id]),
      inputs: net(false),
      outputs: net(true).map((o) => {
        const all = outputRun(c, s);
        if (!all || o.item !== c.goal!.item) return o;
        // The output is the most that it makes, thus the card shows both numbers if it makes less.
        const run = result.runs[c.id] ?? 0,
          full = run > all * 0.9995;
        return { ...o, held: heldText(c.id, true), set: full || rateText(o.item, c.goal!.rate), ...(!full && { rate: number(run * s.piece.net[o.item]) }) };
      }),
    };
  });
  // Inside an outpost: what comes from the rest of the factory, and what goes there.
  const xs = cards.map((c) => c.x),
    top = Math.min(...cards.map((c) => c.y));
  for (const [id, title, out] of [
    [GATE.in, "Comes in", true],
    [GATE.out, "Goes out", false],
  ] as const) {
    const rates = new Map<string, number>();
    for (const b of bundles) if ((out ? b.from : b.to) === id) rates.set(b.item, (rates.get(b.item) ?? 0) + flow(b));
    if (!rates.size) continue;
    cards.push({
      id,
      kind: "gate",
      title,
      x: out ? Math.min(...xs) - CARD.w - CARD.gap : Math.max(...xs) + CARD.w + CARD.gap,
      y: top,
      h: rowsHeight(rates.size, 0) - CARD.foot,
      count: "",
      inputs: out ? [] : side(id, false, rates),
      outputs: out ? side(id, true, rates) : [],
    });
  }
  const around = goesAround(plan, sources);
  const wires = bundles.map((b): Wire => {
    const v = flow(b),
      // The cards say the rate, unless more than one connection shares it.
      shared = bundles.some((q) => q !== b && q.item === b.item && (q.from === b.from || q.to === b.to));
    return { id: b.id, from: b.from, to: b.to, item: b.item, text: shared || b.links.some((l) => around.has(l.id)) ? number(v) : "", idle: v < 0.001 };
  });
  // A blueprint can be in an outpost that does not show its content here.
  const on = [chosen, ...many].flatMap((id) => (id && shownAs(plan, id, open)) || []);
  graph.show(cards, wires, on, wire);
  $("bare-outpost").hidden = !open || cards.length > 0;
  $("bare-outpost").textContent = "This outpost is empty. Double-click to add something.";
}
for (const type of ["dblclick", "contextmenu"] as const)
  $("empty").addEventListener(type, (e) => {
    e.preventDefault();
    askAny([e.clientX, e.clientY], graph.middle());
  });
$("tidy").onclick = () => {
  const one = openBlueprint();
  if (one) {
    layout(one.plan, one.sources, one.result, INSIDE);
    show();
    return graph.fit();
  }
  change(() => delete (outpostOf(plan, open) ?? plan).drawn);
  graph.fit();
};
$("fit").onclick = graph.fit;

/** With both views, they stand side by side, or the graph above the 3D model. The window decides, until the person chooses. That is a setting of the app, and not of a plan. */
const SIDE = LIVE + " both",
  // A square window is not landscape.
  landscape = matchMedia("(orientation: landscape)");
let sideChosen = setting(SIDE),
  side = sideChosen ? sideChosen === "side" : landscape.matches;
landscape.onchange = () => {
  if (sideChosen) return;
  side = landscape.matches;
  views($("stage").dataset.views!);
};
/** Which views show: the graph, the 3D model, or both. */
function views(what: string) {
  $("stage").dataset.views = what;
  $("stage").dataset.side = String(side);
  $("divide").ariaOrientation = side ? "vertical" : "horizontal";
  for (const b of $("views").querySelectorAll("button")) {
    b.ariaPressed = String(b.value === what);
    if (b.value === "both") b.title = what !== "both" ? "" : side ? "Press again to put one view above the other" : "Press again to put the views side by side";
  }
}
$("views").onclick = (e) => {
  const b = (e.target as Element).closest("button");
  if (!b) return;
  // Both, when it already shows, turns the views.
  if (b.value === "both" && b.ariaPressed === "true") {
    side = !side;
    keepSetting(SIDE, (sideChosen = side ? "side" : "above"));
  }
  views(b.value);
};
views(innerWidth > 1050 && innerHeight > 650 ? "both" : "graph");

// The line between the two views gives one more space, and the other less.
{
  const SHARE = LIVE + " share",
    USUAL = 0.575,
    LEAST = 160,
    line = $("divide"),
    panes = line.parentElement!;
  let share = USUAL;
  const set = (to: number) => {
      const size = side ? panes.clientWidth : panes.clientHeight,
        least = size ? Math.min(0.5, LEAST / size) : 0;
      share = Math.max(least, Math.min(1 - least, to));
      panes.style.setProperty("--share", String(share));
      line.ariaValueNow = String(Math.round(share * 100));
    },
    keep = () => keepSetting(SHARE, String(share));
  set(+(setting(SHARE) ?? "") || USUAL);
  line.onpointerdown = (e) => {
    if (e.button) return;
    line.setPointerCapture(e.pointerId);
  };
  line.onpointermove = (e) => {
    if (!line.hasPointerCapture(e.pointerId)) return;
    const q = panes.getBoundingClientRect();
    set(side ? (e.clientX - q.left) / q.width : (e.clientY - q.top) / q.height);
  };
  line.onlostpointercapture = keep;
  line.ondblclick = () => {
    set(USUAL);
    keep();
  };
  line.onkeydown = (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    set(share + step * 0.05);
    keep();
  };
}

/** What is below the pointer: an opening, or a blueprint and the point on it. */
function below(ray: THREE.Ray) {
  const hit = new THREE.Vector3(),
    ball = balls.filter((b) => ray.distanceToPoint(b.at) < Math.max(b.r, 1.5) * 1.3).sort((a, b) => a.at.distanceTo(ray.origin) - b.at.distanceTo(ray.origin))[0];
  if (ball) return { ball };
  let best: { place: Place; at: THREE.Vector3 } | undefined;
  for (const p of placesIn(plan, open)) {
    const s = space(p, sourceOf(p), result.copies[p.id].copies),
      at = ray.intersectBox(new THREE.Box3(new THREE.Vector3(...s.min), new THREE.Vector3(...s.max)), hit);
    if (at && (!best || at.distanceTo(ray.origin) < best.at.distanceTo(ray.origin))) best = { place: p, at: at.clone() };
  }
  return best;
}
/** The belts and the pipes of a line of the graph. */
const strandsIn = (b: Bundle) => strands.filter((l) => b.links.some((q) => q.id === l.of));
/** The connection below the pointer, if the graph shows it too. */
function wayBelow(ray: THREE.Ray) {
  let best: { id: string; far: number } | undefined;
  const [a, b, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const bundle of bundles)
    for (const l of strandsIn(bundle)) {
      if (!groups.has(l.from) || !groups.has(l.to)) continue;
      for (const part of ways.get(l.id)?.flat ?? [])
        part.slice(1).forEach((q, i) => {
          const room = ray.distanceSqToSegment(a.set(...part[i]), b.set(...q), hit),
            far = hit.distanceTo(ray.origin);
          // From far away, a belt is thin.
          if (room < Math.max(1.5, far * 0.01) ** 2 && (!best || far < best.far)) best = { id: bundle.id, far };
        });
    }
  return best?.id;
}
function press(e: PointerEvent, ray: THREE.Ray): boolean {
  // The old model can still turn, but what it shows is not the plan.
  if (waiting) return false;
  if (inside) {
    const far = (b: THREE.Box3) => ray.intersectBox(b, new THREE.Vector3())?.distanceTo(ray.origin) ?? Infinity,
      [near] = partBoxes.filter(({ box }) => far(box) < Infinity).sort((a, b) => far(a.box) - far(b.box));
    follow(e, () => {}, (_, moved) => moved || pressPart(near?.id)); // prettier-ignore
    return false;
  }
  const it = below(ray);
  if (it && "ball" in it) {
    const { place: id, port } = it.ball!;
    let line: ReturnType<typeof pullLine> | undefined;
    follow(
      e,
      (q) => {
        if (!line) {
          // The openings that fit become white.
          joining = { place: id, port };
          show();
          line = pullLine(e.clientX, e.clientY, port.out);
        }
        line.to(q.clientX, q.clientY);
      },
      (q, moved, stopped) => {
        line?.end();
        if (!moved) pressPort(id, port);
        else if (stopped) stopJoining();
        else dropPort(id, port, q);
      },
    );
    return true;
  }
  const p = it?.place,
    line = p ? undefined : wayBelow(ray),
    ground = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()),
    // The innermost outpost on this point of the ground.
    area = p || line || !ground ? undefined : areas.findLast((a) => a.box.containsPoint(ground.clone().setY(-0.5)));
  // The first press chooses an outpost, and the next one can move it.
  if (area && area.id === chosen) {
    let [dx, dz] = [0, 0];
    const inside = new Set([...outpostsIn(plan, area.id).map((o) => o.id), area.id]),
      all = placesIn(plan, area.id),
      parts = [...areas.filter((a) => inside.has(a.id)).flatMap((a) => a.parts), ...all.map((q) => groups.get(q.id)!)],
      from = parts.map((o) => o.position.clone()),
      to = new THREE.Vector3();
    follow(
      e,
      (q) => {
        if (!viewer.ray(q.clientX, q.clientY).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), to)) return;
        [dx, dz] = [to.x - ground!.x, to.z - ground!.z].map((v) => Math.round(v / 8) * 8);
        parts.forEach((o, i) => o.position.set(from[i].x + dx, from[i].y, from[i].z + dz));
        viewer.refresh();
      },
      (_, moved) => {
        if (!moved || !(dx || dz)) return;
        change(() => {
          for (const q of all) ((q.x += dx), (q.z += dz));
          plan.manual = true;
        });
      },
    );
    return true;
  }
  // A finger first chooses a blueprint, and then moves it. Thus a finger can always turn the view. The mouse moves it at once.
  if (!p || (e.pointerType === "touch" && p.id !== chosen)) {
    follow(
      e,
      () => {},
      (_, moved) => {
        if (moved) return;
        const id = p?.id ?? area?.id;
        pressOn(id ? [id] : [], line);
      },
    );
    return false;
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -it!.at!.y),
    to = new THREE.Vector3(),
    was = { x: p.x, z: p.z },
    next = { ...p };
  follow(
    e,
    (q) => {
      if (!viewer.ray(q.clientX, q.clientY).intersectPlane(plane, to)) return;
      Object.assign(next, { x: was.x + to.x - it!.at!.x, z: was.z + to.z - it!.at!.z });
      snap(next, sourceOf(p));
      groups.get(p.id)!.position.set(next.x, p.y, next.z);
      viewer.refresh();
    },
    (_, moved) => {
      if (!moved) return pressOn([p.id]);
      change(() => {
        Object.assign(p, { x: next.x, z: next.z });
        plan.manual = true;
      });
    },
  );
  return true;
}
function stopJoining() {
  joining = undefined;
  show();
}
/** The person pulled a connection from an opening of the 3D view, and let go. */
function dropPort(id: string, port: Port, q: PointerEvent) {
  const box = $("view").getBoundingClientRect();
  if (q.clientX < box.left || q.clientX > box.right || q.clientY < box.top || q.clientY > box.bottom) return stopJoining();
  const ray = viewer.ray(q.clientX, q.clientY),
    it = below(ray),
    p = byId(id),
    net = sourceOf(p).piece.net,
    items = Object.keys(net).filter((i) => net[i] > 0 === port.out && port.pipe === isFluid(i) && (!port.items.length || port.items.includes(i)));
  if (it && "ball" in it && it.ball!.place !== id) return fits(byId(it.ball!.place), it.ball!.port).length ? pressPort(it.ball!.place, it.ball!.port) : stopJoining();
  const other = it && "place" in it && it.place !== p ? it.place : undefined;
  if (other) {
    const s = sourceOf(other),
      has = s.piece.net,
      // A sink takes what the other one makes.
      fit = port.out ? items.filter((i) => takes(s, i)) : Object.keys(has).filter((i) => has[i] > 0 && takes(sourceOf(p), i)),
      item = fit.find((i) => !plan.links.some((l) => l.to === (port.out ? other.id : id) && l.item === i)) ?? fit[0];
    joining = undefined;
    if (!item) return show();
    return change(() => void (port.out ? connect(plan, sources, p, other, item, { from: port }) : connect(plan, sources, other, p, item, { to: port })));
  }
  if (it || !items.length) return stopJoining();
  const at = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.y), new THREE.Vector3());
  askFor(
    items.map((item) => ({ id, item, out: port.out })),
    [q.clientX, q.clientY],
    { port, ground: at ? [at.x, at.z] : undefined },
    stopJoining,
  );
}
function pressPort(id: string, port: Port) {
  const p = byId(id);
  if (joining && (joining.place !== id || joining.port !== port)) {
    const items = fits(p, port),
      o = byId(joining.place),
      other = joining.port;
    joining = undefined;
    if (items.length) {
      // An item without a connection comes first, because a belt can take each part of a machine.
      const [from, to] = other.out ? [o, p] : [p, o],
        item = items.find((i) => !plan.links.some((l) => l.to === to.id && l.item === i)) ?? items[0];
      return change(() => void connect(plan, sources, from, to, item, other.out ? { from: other, to: port } : { from: port, to: other }));
    }
  } else joining = joining ? undefined : { place: id, port };
  const wait = joining;
  pick(id);
  joining = wait;
  show();
}

// ---- The numbers ----
/** Say at a field why its number is not possible. The number stays, so that the person can change it. */
function showError(input: HTMLElement, ...text: Child[]) {
  const label = input.closest("label")!,
    id = input.id + "-error",
    error = el("p", { id, className: "error all", role: "alert" }, ...text);
  for (const old of [id, input.id + "-note"]) label.parentElement!.querySelector("#" + old)?.remove();
  input.ariaInvalid = "true";
  input.setAttribute("aria-describedby", id);
  if (label.classList.contains("all")) label.after(error);
  else label.parentElement!.append(error);
}
interface NumberOptions {
  min?: number;
  max?: number;
  whole?: boolean;
  /** Why a number is not possible, if the limits do not say it. */
  check?: (v: number) => string | undefined;
  /** What to add if the number is above max. */
  why?: string;
  props?: Record<string, unknown>;
  run?: (f: () => void) => void;
}
/** What is wrong with a number, or nothing. */
const wrongNumber = (v: number, { min = 0, max, whole }: NumberOptions) =>
  Number.isNaN(v)
    ? "This must be a number."
    : v < min || v > (max ?? Infinity)
      ? max === undefined
        ? `This must be ${number(min)} or more.`
        : min === max
          ? `This can only be ${number(min)}.`
          : `This must be from ${number(min)} to ${number(max)}.`
      : whole && v % 1
        ? "This must be a whole number."
        : undefined;
/** A number that is not possible changes nothing: the field keeps it and says what is wrong. */
function numberInput(id: string, value: number | undefined, set: (v: number | undefined) => void, options: NumberOptions = {}) {
  const { min = 0, max, whole, check, why, props, run = (f) => change(f) } = options,
    input = el("input", {
      id,
      type: "number",
      min: String(min),
      ...(max !== undefined && { max: String(max) }),
      step: whole ? "1" : "any",
      inputMode: "decimal",
      value: value === undefined ? "" : String(value),
      ...props,
      onchange() {
        const text = input.value.trim(),
          v = input.validity.badInput ? NaN : +text,
          wrong = text || input.validity.badInput ? (check?.(v) ?? wrongNumber(v, options)) : undefined;
        if (wrong) input.dataset.wrong = "";
        if (wrong) return showError(input, wrong, ...(why && v > max! ? [" " + why] : []));
        run(() => set(text ? v : undefined));
      },
    });
  return input;
}
/** Where something is: in the factory, or in an outpost. */
function whereSelect(ids: string[], now: string | undefined) {
  const own = new Set(ids.flatMap((id) => (outpostOf(plan, id) ? [id, ...outpostsIn(plan, id).map((o) => o.id)] : []))),
    select = el(
      "select",
      { id: "where", onchange: () => moveTo(ids, select.value) },
      el("option", { value: "", selected: !now }, "None"),
      ...(plan.outposts ?? [])
        .filter((o) => !own.has(o.id))
        .map((o) =>
          el(
            "option",
            { value: o.id, selected: o.id === now },
            pathTo(plan, o.id)
              .map((q) => q.name)
              .join(" / "),
          ),
        ),
      el("option", { value: "new" }, "New outpost"),
    );
  return field("Outpost", select, true);
}
/** A connection: what it carries, how it goes, and what to build. */
function wayDetails(): Node[] {
  const b = bundles.find((q) => q.id === wire);
  if (!b) return [];
  const flow = b.links.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), 0),
    pipe = isFluid(b.item),
    now = b.links[0].way ?? "",
    title = (id: string) => cards.find((c) => c.id === id)?.title ?? "",
    select = el(
      "select",
      {
        id: "way-type",
        onchange: () =>
          change(() => {
            for (const l of b.links)
              if (select.value) l.way = select.value as "belt" | "resource";
              else delete l.way;
          }),
      },
      el("option", { value: "", selected: !now }, "Automatic: a resource line if it is far"),
      el("option", { value: "belt", selected: now === "belt" }, pipe ? "Pipe on the ground" : "Belt on the ground"),
      el("option", { value: "resource", selected: now === "resource" }, "Resource line"),
    ),
    own = strandsIn(b),
    all = own.flatMap((l) => ways.get(l.id) ?? []),
    linesUsed = [...new Set(all.flatMap((w) => w.resourceLine ?? []))],
    parts: Node[] = [
      el("h2", {}, itemName(b.item)),
      el("p", { className: "big" }, rateText(b.item, flow)),
      el("p", { className: "soft" }, `${title(b.from)} to ${title(b.to)}`),
      el("div", { className: "fields" }, field("Goes on", select, true)),
      ...partLists([], own),
    ];
  const meet = joins.find((j) => own.some((l) => j.first.includes(l.id) || j.rest.includes(l.id)));
  if (meet) {
    const first = own.some((l) => meet.first.includes(l.id));
    parts.push(
      el("h3", {}, first ? "Goes in first" : "Fills up the rest"),
      el(
        "p",
        { className: "soft" },
        meet.pipe
          ? `Join the pipes with Pipeline Junctions. The ${itemName(b.item)} that goes first comes in at the bottom, and the other pipe comes in from ${ABOVE} m above. The game fills from the lowest pipe first. The upper pipe needs enough head lift for that height.`
          : `Join the belts with a Priority Merger. Set the input of the ${itemName(b.item)} that goes first to high, and the others to low.`,
      ),
    );
  }
  if (overflows.some((o) => own.some((l) => l.id === o.link)))
    parts.push(
      el("h3", {}, "Only what is left over"),
      el("p", { className: "soft" }, "Put a Smart Splitter where the two belts part. Set its output to the sink to Overflow, and the other one to Any."),
    );
  for (const s of linesUsed) parts.push(fold("Resource line parts", ul(resourceLineParts(s))));
  if (now === "resource" && all.some((w) => !w.resourceLine))
    parts.push(el("p", { className: "warn" }, "The two are too near for a resource line. Drag one of them away in the 3D view."));
  parts.push(
    el(
      "div",
      { className: "files" },
      keyed("Disconnect", "Del", () => cut(b.id)),
    ),
  );
  return parts;
}
const foundationsOf = (s: ResourceLine) => Math.ceil(s.length / 8) * s.decks;
const resourceLineParts = (s: ResourceLine): [Child, string][] => [
  ["Length", `${Math.round(s.length)} m`],
  ["Belts and pipes on it", String(s.lines)],
  ...(s.decks > 1 ? [["Decks, one above the other", String(s.decks)] as [Child, string]] : []),
  ["Foundations", String(foundationsOf(s))],
  ["Pairs of legs", String(s.legs.length)],
  ["Hypertube", `${Math.round(s.length)} m`],
  ["Power poles", String(pointsAlong(s.path, POLE).length)],
];
/** What the person opened. It stays open for the next blueprint too. */
const unfolded = new Set<string>();
/** Details that show only when a person wants them. */
function fold(title: string, ...parts: Node[]) {
  const e = el(
    "details",
    { className: "fold", open: unfolded.has(title), ontoggle: () => void (e.open ? unfolded.add(title) : unfolded.delete(title)) },
    el("summary", {}, title),
    ...parts,
  );
  return e;
}
/** The two halves of the details: what the person decides, and what they build in the game. The choice stays for the next blueprint too. */
let tab: "Plan" | "Build" = "Plan";
function tabbed(plan: Node[], build: Node[], nothing = "Nothing to build yet."): Node[] {
  const parts = { Plan: plan, Build: build.length ? build : [el("p", { className: "soft" }, nothing)] };
  return [
    el(
      "div",
      { className: "halves", role: "group", ariaLabel: "Details for" },
      ...(["Plan", "Build"] as const).map((name) =>
        keyed(
          name,
          name[0],
          () => {
            tab = name;
            $("details").scrollTop = 0;
            showDetails();
          },
          { id: `half-${name}`, ariaPressed: String(tab === name) },
        ),
      ),
    ),
    ...(["Plan", "Build"] as const).map((name) => el("div", { hidden: tab !== name }, ...parts[name])),
  ];
}
/** A button that a key presses too. It shows the key. */
function keyed(text: string, key: string, onclick: () => void, props: Record<string, unknown> = {}) {
  const b = button(text, onclick, { ariaKeyShortcuts: KEYS[key] ?? key, ...props });
  b.dataset.key = key.toLowerCase();
  b.append(el("kbd", { ariaHidden: "true" }, key));
  return b;
}
/** The names of the keys that are not a letter. */
const KEYS: Record<string, string> = { Del: "Delete Backspace", "⌘C": "Meta+C", "Ctrl+C": "Control+C" };
const warnings = (l: Result["problems"]) =>
  l.map(({ place, text, sink: item, tight }) => {
    const w = el("p", { className: "warn" }, text);
    if (place && item)
      w.append(
        " ",
        button("Sink the rest", () => sinkRest(byId(place), item)),
      );
    if (tight)
      w.append(
        " ",
        button("Make room", () => change(() => makeRoom(plan, sources, result.copies))),
      );
    return w;
  });
/** The node and the miner of a mine. */
function mineFields(p: Place, m: Mine): Node[] {
  const pickOne = (id: string, list: [value: string, text: string][], now: string, set: (v: string) => string) => {
      const select = el(
        "select",
        { id, onchange: () => change(() => remake(p, set(select.value))) },
        ...list.map(([value, text]) => el("option", { value, selected: value === now }, text)),
      );
      return select;
    },
    out: Node[] = [];
  if (purities(m.item).length > 1)
    out.push(
      field(
        "Node",
        pickOne("node", purities(m.item).map((q) => [q, q[0].toUpperCase() + q.slice(1)]), m.purity, (v) => mineKey(m.item, v as Mine["purity"], m.machine)), // prettier-ignore
      ),
    );
  if (MINERS.includes(m.machine))
    out.push(
      field(
        "Miner",
        pickOne("miner", MINERS.map((q) => [q, `Mk.${q.at(-1)}`]), m.machine, (v) => mineKey(m.item, m.purity, v)), // prettier-ignore
      ),
    );
  return out;
}
/** The recipe of a machine. The connections stay for the items that the new recipe has too. */
function recipeField(p: Place, recipe: string) {
  const { recipes } = MACHINES.find((m) => m.machine === RECIPES[recipe].machine)!,
    select = el(
      "select",
      {
        id: "recipe",
        onchange: () =>
          change(() => {
            const s = machine(machineKey(select.value))!,
              has = (id: string) => s.piece.ports.some((q) => q.id === id);
            p.source = s.key;
            plan.links = plan.links.filter((l) => (l.from !== p.id || has(l.fromPort)) && (l.to !== p.id || has(l.toPort)));
            if (p.goal && !(s.piece.net[p.goal.item] > 0)) delete p.goal;
          }),
      },
      ...recipes.map((r) => el("option", { value: r, selected: r === recipe }, RECIPES[r].name)),
    );
  return field("Recipe", select, true);
}
/** If a place makes all of the output that the person set. */
const makesAll = (p: Place) => (result.runs[p.id] ?? 0) > (outputRun(p, sourceOf(p)) ?? Infinity) * 0.9995;
/** The part of a set output that a place could make, but nothing takes it. A sink can take it. */
function notMade(p: Place, item: string): number {
  const why = sizedBy(p),
    { speed } = result.copies[p.id];
  if (p.goal?.item !== item || !outputRun(p, sourceOf(p)) || makesAll(p) || (p.limit !== undefined && speed > (p.clock ?? 1) * 0.9995)) return 0;
  // What comes before it can hold it back too.
  return why && comesAfter(plan, why.id, p.id) ? 0 : p.goal.rate - sourceOf(p).piece.net[item] * (result.runs[p.id] ?? 0);
}
/** The other place that says how large the factory after this one is: with its output or its count, or without them with its clock speed. */
function sizedBy(p: Place): Place | undefined {
  const ends = plan.places.filter((q) => q.goal?.most && comesAfter(plan, p.id, q.id)),
    grown = ends.map((q) => result.grown[q.id]).find((id) => id && id !== p.id);
  if (grown) return byId(grown);
  const held = plan.places.find((q) => {
    const at = result.copies[q.id];
    return q !== p && (makesAll(q) || (q.limit && at?.speed > (q.clock ?? 1) * 0.9995)) && ends.some((e) => e.id in result.most && comesAfter(plan, q.id, e.id));
  });
  // If no end is open, an output at the end of the line decides.
  return held ?? plan.places.find((q) => q !== p && makesAll(q) && comesAfter(plan, p.id, q.id));
}
/** Change what a mine is. All of them have the same opening, thus the connections stay. */
function remake(p: Place, key: string) {
  if (mine(key)) p.source = key;
}
const button = (text: string, onclick: () => void, props: Record<string, unknown> = {}) => el("button", { type: "button", onclick, ...props }, text);
/** Take away the numbers that the person set. */
function free(p: Place) {
  delete p.limit;
  delete p.clock;
  if (p.goal && !p.goal.auto) p.goal = { item: p.goal.item, rate: sourceOf(p).piece.net[p.goal.item], auto: true, most: true };
}
/** The outputs, the counts and the clock speeds that the person set. */
function constraints(places: Place[]): Node[] {
  const some = places.flatMap((p) => {
    const texts = [
      ...(p.goal && !p.goal.auto ? [rateText(p.goal.item, p.goal.rate)] : []),
      ...(p.limit !== undefined ? [`${number(p.limit)} ${copyWord(p, p.limit)}`] : []),
      ...(p.clock !== undefined ? [percent(p.clock)] : []),
    ];
    return texts.length ? [{ p, text: texts.join(", ") }] : [];
  });
  if (!some.length) return [];
  const { short } = result;
  return [
    el("h3", {}, "Constraints"),
    el(
      "ul",
      { id: "constraints" },
      ...some.map(({ p, text }) => {
        const { name } = sourceOf(p);
        return el(
          "li",
          { className: "pair" },
          button(name, () => goTo(p.id)),
          el(
            "span",
            { className: short.some((q) => q.id === p.id || q.by.some((b) => b.id === p.id)) ? "held" : "set" },
            text,
            button("×", () => change(() => free(p)), { className: "off", ariaLabel: `Clear ${name}`, title: "Clear" }),
          ),
        );
      }),
    ),
    ...(some.length > 1 ? [button("Clear all", () => change(() => some.forEach((q) => free(q.p))), { id: "clear-all", className: "quiet" })] : []),
  ];
}
/** One clock speed for all that the person chose. */
function sharedClock(places: Place[]): Node[] {
  const some = places.filter((p) => Object.values(sourceOf(p).piece.net).some((v) => v > 0));
  if (!some.length) return [];
  const top = Math.min(...some.map((p) => topSpeed(sourceOf(p)))),
    same = <T>(f: (p: Place) => T) => (some.every((p) => f(p) === f(some[0])) ? f(some[0]) : undefined),
    now = same((p) => p.clock),
    speed = same((p) => percent(result.copies[p.id].speed));
  return [
    el(
      "div",
      { className: "fields" },
      field(
        "Clock",
        withUnit(
          numberInput(
            "clock",
            now && +(now * 100).toFixed(4),
            (v) =>
              some.forEach((p) => {
                if (v) p.clock = v / 100;
                else delete p.clock;
              }),
            {
              min: 1,
              max: +(top * 100).toFixed(2),
              why: top < MOST_CLOCK ? "Faster than that, one of the machines, belts or pipes can't keep up." : undefined,
              props: {
                placeholder: some.some((p) => p.clock !== undefined) || !speed ? "Different" : speed.replace("%", ""),
                title: "The highest clock speed of all that you chose. Leave it empty to take what is needed, up to 100%.",
              },
            },
          ),
          "%",
        ),
        true,
      ),
    ),
  ];
}
function severalDetails(): Node[] {
  const places = [...new Set(many.flatMap((id) => (byId(id) ? [byId(id)] : placesIn(plan, id))))];
  return [
    el("h2", {}, `${many.length} chosen`),
    ...(places.length ? [sizeText(places)] : []),
    ...tabbed(
      [
        ...sharedClock(places),
        ...tradeLists(tradeOf(plan, sources, result, new Set(places.map((p) => p.id))), "Needs"),
        ...constraints(places),
        el(
          "div",
          { className: "files" },
          keyed("Make an outpost", "G", () => moveTo(many, "new"), { className: "primary", id: "group" }),
        ),
        el(
          "div",
          { className: "actions" },
          copyButton(),
          keyed("Remove", "Del", () => removeAll(many)),
        ),
      ],
      buildFor(places),
    ),
  ];
}
/** What to build for some places: the blueprints and the machines, all buildings, and what to change in the blueprints. */
function buildFor(places: Place[]): Node[] {
  const has = new Set(places.map((p) => p.id)),
    changed = places.flatMap((p): [Child, string][] => {
      const { marks } = changesOf(p, sourceOf(p), result.copies[p.id].copies);
      return marks.length ? [[button(sourceOf(p).name, () => goTo(p.id)), marks.join(", ")]] : [];
    });
  return [
    ...toBuild(places),
    ...partLists(
      places,
      strands.filter((l) => has.has(l.from) && has.has(l.to)),
    ),
    ...(changed.length
      ? [
          changesTitle(["Each row is a blueprint, and the Mk. that some of its belts or pipes need in place of the one in the file. Press a name to see which."]),
          el("div", { id: "to-change" }, ul(changed)),
        ]
      : []),
  ];
}
function outpostDetails(o: Outpost): Node[] {
  const name = el("input", {
    id: "outpost-name",
    value: o.name,
    autocomplete: "off",
    onchange: () => change(() => (o.name = name.value.trim() || o.name)),
    onfocus: () => name.select(),
    onkeydown(e: KeyboardEvent) {
      if (e.key === "Enter") name.blur();
    },
  });
  const places = placesIn(plan, o.id);
  return [
    el("h2", {}, o.name),
    places.length ? sizeText(places) : el("p", { className: "soft" }, "It is empty. Drag cards onto it, or open it and add some."),
    ...tabbed(
      [
        el("div", { className: "fields" }, field("Name", name, true)),
        ...tradeLists(tradeOf(plan, sources, result, o.id), "Needs"),
        ...constraints(places),
        el(
          "div",
          { className: "actions" },
          ...(o.id === open ? [] : [keyed("Open", "O", () => enter(o.id), { className: "primary" })]),
          copyButton(),
          keyed("Remove", "Del", () => removeAll([o.id]), { title: "This removes the blueprints in it too." }),
        ),
        el("div", { className: "fields" }, whereSelect([o.id], o.in)),
        button("Take apart", () => change(() => dissolve(plan, o.id)), { className: "quiet", title: "Remove the outpost, but keep the blueprints" }),
      ],
      buildFor(places),
    ),
  ];
}
/** The details of what the person chose, or nothing. */
function details(): Node[] {
  const o = outpostOf(plan, chosen);
  if (o) return outpostDetails(o);
  if (chosen) return (isSink(sourceOf(byId(chosen))) ? sinkDetails : placeDetails)(byId(chosen));
  return wire ? wayDetails() : many.length ? severalDetails() : [];
}
/** An item of a blueprint, with the blueprints at the other end. One connection is on the line of the item, and more of them are below it. */
function itemRow(p: Place, i: string, out: boolean, rate: number, more?: string) {
  const links = plan.links.filter((l) => (out ? l.from : l.to) === p.id && l.item === i),
    one = (l: Plan["links"][number]) => {
      const name = sourceOf(byId(out ? l.to : l.from)).name;
      return el(
        "span",
        { className: "joint" },
        el("span", { ariaHidden: "true" }, out ? "→" : "←"),
        button(name, () => goTo(out ? l.to : l.from), { ariaLabel: `${out ? "to" : "from"} ${name}` }),
        button("×", () => change(() => (plan.links = plan.links.filter((q) => q !== l))), { ariaLabel: `Disconnect ${name}`, title: "Disconnect", className: "off" }),
      );
    },
    row = (left: Child[], right: string) => el("div", { className: "pair" }, el("span", { className: "goes" }, ...left), el("span", {}, right)),
    connect = button(
      "Connect",
      () => {
        const { left, top } = connect.getBoundingClientRect();
        askFor([{ id: p.id, item: i, out }], [left, top], {});
      },
      { id: `connect-${i}`, ariaLabel: `Connect ${itemName(i)}`, className: "quiet" },
    ),
    // Something is left, and it is not what the blueprint is for.
    left = out ? (result.spare[p.id]?.[i] ?? 0) || notMade(p, i) : 0,
    rest =
      left > 0.01 &&
      sinkPoints(i) &&
      (links.length || i !== mainItem(sourceOf(p))) &&
      button(`Sink the ${links.length ? `other ${number(left)}${unit(i)}` : "rest"}`, () => sinkRest(p, i, left), { className: "quiet" });
  return el(
    "li",
    {},
    row([el("span", {}, itemName(i)), ...(links.length === 1 ? links.map(one) : links.length ? [] : [connect])], rateText(i, rate) + (more ? `, ${more}` : "")),
    ...(links.length > 1 ? links.map((l) => row([one(l)], rateText(i, result.flows[l.id] ?? 0))) : []),
    ...(rest ? [rest] : []),
  );
}
/** The person puts a place somewhere. All others stay where they are, thus they need their places first. */
const byHand = (p: Place, f: (p: Place) => void) =>
  whenPlaced(() => {
    if (byId(p.id)) change(() => f(byId(p.id)));
  });
const placeButtons = (p: Place) =>
  el(
    "div",
    { className: "actions" },
    ...(isSingle(p) ? [] : [keyed("Open", "O", () => enter(p.id), { title: "See the machines in it" })]),
    keyed("Rotate", "R", () => byHand(p, (q) => ((q.turn = (q.turn + 1) % 4), snap(q, sourceOf(q))))),
    copyButton(),
    keyed("Remove", "Del", () => removePlace(p.id, false), { id: "remove" }),
  );
/** How high it stands. */
const heightField = (p: Place) =>
  field(
    "Height above ground (m)",
    numberInput("height", p.y, (v) => (p.y = v ?? 0), { props: { step: "4" }, run: (f) => byHand(p, f) }),
    true,
  );
/** How the copies stand, and where. This changes no rate. */
const layoutPart = (p: Place, rows: Node[] = []) =>
  el("div", { id: "layout" }, el("h3", {}, "Layout"), ...rows, el("div", { className: "fields" }, heightField(p), whereSelect([p.id], p.in)));
/** What a sink takes, and from where. */
function sinkDetails(p: Place): Node[] {
  const s = sourceOf(p),
    items = sunkAt(plan, p.id),
    working = result.copies[p.id].copies > 0;
  return [
    el("h2", {}, s.name),
    el("p", { className: "big" }, sinkText(p.id)),
    el(
      "p",
      { className: "soft" },
      items.length ? `${number(sunk(p.id))}/min, ${number(result.load[p.id].power)} MW` : "Drag an output here. The sink takes only what the other connections leave over.",
    ),
    ...warnings(result.problems.filter((q) => q.place === p.id)),
    ...(items.length
      ? [el("h3", {}, "Takes"), el("ul", { className: "items" }, ...items.map((i) => itemRow(p, i, false, sunk(p.id, i), working ? points(i, sunk(p.id, i)) : undefined)))]
      : []),
    layoutPart(p),
    placeButtons(p),
  ];
}
/** A sign that tells more while the pointer or the focus is on it. */
const info = (id: string, lines: string[], label = "What this needs") =>
  el("span", { className: "info" }, el("button", { type: "button", ariaLabel: label }, "i"), el("span", { id, role: "tooltip" }, ...lines.map((t) => el("span", {}, t + " "))));
/** The rows, the columns and the floors of the copies. The number of copies is known, thus the columns follow from the other two, or the rows from the columns. */
function stackFields(p: Place, s: Source, copies: number): Node[] {
  const { rows, columns, floors } = stackOf(p, s, copies),
    // What the person chooses stays, also if it is one row.
    put = (stack: { rows: number; floors: number }) => (p.stack = stack),
    // An empty field: Reflow chooses all three.
    free = () => (delete p.stack, (p.stack = stackFor(p, s, copies, spreadOf(plan)))),
    /** Each number, with the stack that has it. */
    ways = {
      rows: (v: number) => ({ rows: v, floors }),
      // Fewer floors if the rows are so long that the copies do not fill them.
      columns(v: number) {
        const most = Math.min(floors, Math.ceil(copies / v));
        return fixed ? { rows: 1, floors: Math.ceil(copies / v) } : { rows: Math.ceil(copies / v / most), floors: most };
      },
      // And fewer rows if there are too few copies for so many floors.
      floors: (v: number) => ({ rows: v > 1 ? Math.min(rows, Math.max(1, Math.floor((copies - 1) / (v - 1)))) : rows, floors: v }),
    },
    gives = (id: keyof typeof ways, v: number) => stackOf({ ...p, stack: ways[id](v) }, s, copies)[id] === v,
    input = (id: keyof typeof ways, value: number, off = false) => {
      const i = numberInput(id, auto ? undefined : value, (v) => (v === undefined ? free() : put(ways[id](v))), {
        props: { placeholder: String(value) },
        min: 1,
        max: copies,
        whole: true,
        check(v) {
          if (!(v >= 1 && v <= copies) || v % 1 || gives(id, v)) return;
          const all = Array.from({ length: copies }, (_, k) => k + 1).filter((n) => gives(id, n)),
            near = [all.findLast((n) => n < v), all.find((n) => n > v)].filter((n) => n !== undefined);
          return (
            (longest(p) < copies ? `One belt or pipe is enough for ${longest(p) === 1 ? "one copy" : longest(p) + " copies"}, so ` : `With ${copies} copies, `) +
            `${v} ${v === 1 ? id.slice(0, -1) : id} ${v === 1 ? "is" : "are"} not possible.` +
            (near.length ? ` Try ${near.join(" or ")}.` : "")
          );
        },
      });
      if (off) Object.assign(i, { disabled: true, title: "An opening is at the side where the next row would be." });
      return i;
    },
    fixed = !canHaveRows(s),
    auto = !p.stack || !!p.stack.auto,
    // What the choice changes: the belts, because a row shares them, and the space.
    marks = (pipe: boolean) => s.piece.ports.filter((q) => q.pipe === pipe).map((q) => (rateAt(plan, p, s, q, result) / copies) * Math.min(columns, copies)), // prettier-ignore
    needs = [false, true].flatMap((pipe) => {
      const most = Math.max(0, ...marks(pipe));
      return most > 0 ? [`Mk.${beltMark(most, pipe)} ${pipe ? "pipes" : "belts"}`] : [];
    }),
    { min, max } = space(p, s, copies),
    size = [0, 2, 1].map((k) => Math.round(max[k] - min[k])).join(" × ");
  return [
    el(
      "div",
      { className: "fields stack", role: "group", ariaLabel: "Rows, columns and floors" },
      field("Rows", input("rows", rows, fixed)),
      field("Columns", input("columns", columns)),
      field("Floors", input("floors", floors)),
      info("stack-needs", [
        ...(needs.length ? [`A row of ${Math.min(columns, copies)} needs up to ${needs.join(" and ")}.`] : []),
        auto ? "Reflow chooses the gray numbers." : "Empty a field to let Reflow choose all three.",
        `All ${copies} copies take ${size} m (width × depth × height).`,
        ...(p.most && longest(p) < copies ? [`One belt or pipe is enough for ${longest(p) === 1 ? "one copy" : longest(p) + " copies"}, thus no row is longer.`] : []),
      ]),
      ...(auto
        ? []
        : [
            el(
              "p",
              { className: "note all" },
              button("Reset", () => change(free), { id: "reset-rows", title: "Reflow chooses the rows, columns and floors" }),
            ),
          ]),
    ),
  ];
}
/** If a person marked it as built. More copies than then are still to build. */
const isBuilt = (p: Place) => !!p.built && p.built >= result.copies[p.id].copies;
/** How many copies are built, and a box for all of them. */
function builtFields(p: Place): { box: HTMLInputElement; count: Node[] } {
  const { copies } = result.copies[p.id],
    { name } = sourceOf(p),
    done = Math.min(p.built ?? 0, copies),
    set = (n: number) => change(() => (n ? (p.built = n) : delete p.built)),
    step = (text: string, by: number, what: string) =>
      button(text, () => set(done + by), { id: `built${by}-${p.id}`, ariaLabel: `${name}: ${what}`, title: what, disabled: done + by < 0 || done + by > copies }),
    box = el("input", {
      type: "checkbox",
      id: `built-${p.id}`,
      ariaLabel: `${name}: built`,
      title: "Built",
      checked: isBuilt(p),
      indeterminate: done > 0 && done < copies,
      disabled: !copies,
      onchange: () => set(box.checked ? copies : 0),
    });
  return {
    box,
    count: copies
      ? [el("span", { className: "steps" }, step("−", -1, "One less is built"), el("span", {}, `${number(done)} of ${number(copies)}`), step("+", 1, "One more is built"))]
      : [],
  };
}
/** What to place in the game, and the settings of its machines. */
function toPlace(p: Place, s: Source): Node[] {
  const { copies, speed } = result.copies[p.id],
    m = mineOf(p.source),
    recipe = recipeOf(p.source);
  if (!copies) return [];
  const { rows, columns, floors } = stackOf(p, s, copies),
    { machines } = s.piece,
    clocks = new Set(machines.map((g) => g.clock)),
    lines = [
      ...(rows > 1 ? [`${rows} rows`] : []),
      ...(rows > 1 || floors > 1 ? [`${rows > 1 ? "of " : "rows of "}${columns}`] : []),
      ...(floors > 1 ? [`on ${floors} floors`] : []),
    ].join(" "),
    shards = pieceShards(s.piece, speed) * copies,
    first = copyWord(p, 2),
    { box, count } = builtFields(p);
  return [
    el("h3", {}, "What to place"),
    el(
      "div",
      { id: "place" },
      ul([
        [first[0].toUpperCase() + first.slice(1), number(copies) + (m && purities(m.item).length > 1 ? `, ${m.purity}` : "") + (lines ? ` in ${lines}` : "")],
        ...(recipe ? ([["Recipe", RECIPES[recipe].name]] as [Child, string][]) : []),
        // The machines of a blueprint can have clock speeds of their own.
        ...(clocks.size > 1
          ? machines.map((g): [Child, string] => [`Clock of ${g.count} × ${RECIPES[g.recipe]?.name ?? "machine"}`, percent(g.clock * speed)])
          : [["Clock of each machine", percent((machines[0]?.clock ?? 1) * speed)] as [Child, string]]),
        ...(shards ? ([["Power Shards", number(shards)]] as [Child, string][]) : []),
      ]),
    ),
    el("div", { className: "pair built" }, el("label", { className: "todo" }, box, "Built"), ...count),
  ];
}
/** The name of an opening, from the item that it has in this plan. */
const portName = (p: Place, port: Port) => `${itemName(itemAt(plan, p, sourceOf(p), port) ?? "")} ${port.out ? "out" : "in"}`;
/** The belts and the pipes to upgrade or to downgrade in the blueprint, so that they are as in the 3D view: the marks, and where they go. */
function changesOf(p: Place, s: Source, copies: number): { marks: string[]; list: [string, string][] } {
  const marks = new Set<string>();
  // The belts of single machines are not in a file, thus the model has the right ones.
  if (!copies || !canStack(s) || recipeOf(s.key)) return { marks: [], list: [] };
  const { columns } = stackOf(p, s, copies),
    markText = (mark: number) => {
      marks.add(`Mk.${mark}`);
      return `Mk.${mark}`;
    },
    // Which copies, from the opening on. All of them need no words.
    say = (n: number, start: number, isNew: boolean) => {
      if (n === (isNew ? columns - 1 : columns)) return isNew ? " between copies" : "";
      const word = start > 1 ? "" : n > 1 ? "copies " : "copy ";
      return ` (${isNew ? "after " : ""}${word}${start}${n > 1 ? `–${start + n - 1}` : ""})`;
    },
    list = lanesIn(s).flatMap((lane) => {
      const { parts, isNew } = changesFor(s, lane, columns, rateAt(plan, p, s, lane.port, result) / copies);
      let start = 1;
      const texts = parts.map((q) => {
        // Each of them stays on one line.
        const text = (markText(q.mark) + say(q.copies, start, isNew)).replaceAll(" ", "\u00a0").replace("–", "–\u2060");
        start += q.copies;
        return text;
      });
      return texts.length ? [[portName(p, lane.port), texts.join(", ")] as [string, string]] : [];
    });
  return { marks: [...marks].sort(), list };
}
/** The heading of what to change in the blueprints, with what its rows mean. */
const changesTitle = (lines: string[]) => el("div", { className: "titled" }, el("h3", {}, "Blueprint changes"), info("changes-rows", lines, "What the rows mean"));
function changes(p: Place, s: Source, copies: number): Node[] {
  const { list } = changesOf(p, s, copies);
  if (!list.length) return [];
  const title = changesTitle([
    "Each row is an input or output of the blueprint, and the Mk. that its belts or pipes need in place of the one in the file.",
    "The numbers in brackets are the copies in a row, counted from the opening. Without them, it is all copies.",
  ]);
  return [title, el("div", { id: "changes" }, ul(list))];
}
function placeDetails(p: Place): Node[] {
  const s = sourceOf(p),
    m = mineOf(p.source),
    recipe = recipeOf(p.source),
    { copies, speed } = result.copies[p.id],
    feeders = onlyFor(plan, sources, p.id).length,
    made = Object.keys(s.piece.net).filter((i) => s.piece.net[i] > 0),
    needed = Object.keys(s.piece.net).filter((i) => s.piece.net[i] < 0),
    { machines, power, makes } = result.load[p.id],
    size = [...(m || recipe || !machines ? [] : [counted(machines, "machine")]), ...(power ? [`${number(power)} MW`] : []), ...(makes ? [`makes ${number(makes)} MW`] : [])].join(
      ", ",
    ),
    head: Node[] = [
      el("h2", {}, s.name),
      el(
        "p",
        { className: "big" },
        // The count and the clock speed are in the fields.
        copies ? size : made.length ? "Not used" : "Makes nothing",
      ),
      // What a limit holds back shows at the fields.
      ...warnings(result.problems.filter((q) => q.place === p.id && !q.short)),
    ];
  if (!copies && !made.length) head.push(el("p", { className: "soft" }, "It has no machine with a recipe, thus it does not count in the numbers."));

  // What it must make, and how many there can be.
  const item = p.goal?.item ?? made[0],
    fields = el("div", { className: "fields" }, ...(recipe ? [recipeField(p, recipe)] : []));
  let which: HTMLSelectElement | undefined;
  if (made.length > 1) {
    which = el(
      "select",
      { id: "goal-item", onchange: () => p.goal && change(() => Object.assign(p.goal!, { item: which!.value, ...(p.goal!.auto && { rate: s.piece.net[which!.value] }) })) },
      ...made.map((i) => el("option", { value: i, selected: i === item }, itemName(i))),
    );
    fields.append(field("Item", which, true));
  }
  // Without a number of the person, the field shows what it makes for the others.
  const feeds = feedsOthers(plan, sources, p.id),
    amount = s.piece.net[item] * (result.runs[p.id] ?? 0),
    leave = `Leave it empty to make as much as ${feeds ? "the others need" : "possible"}`,
    // What an empty field means.
    // If a clock speed sets the size, the green numbers in the graph say enough.
    note = !p.goal
      ? "As much as the others need."
      : !p.goal.most || (result.grown[p.id] ?? p.id) !== p.id
        ? ""
        : p.id in result.most
          ? "As much as possible."
          : `One ${copyWord(p, 1)}, because no count is set.`,
    goal =
      made.length &&
      field(
        "Output",
        withUnit(
          numberInput(
            "goal",
            p.goal?.most ? undefined : p.goal?.rate,
            (v) => {
              const i = which?.value ?? item;
              // At the end of a line, no other blueprint says how much is needed (giveWork takes this away in the middle of one).
              p.goal = v ? { item: i, rate: v } : { item: i, rate: s.piece.net[i], auto: true, most: true };
            },
            {
              check: (v) => (v > 0 || Number.isNaN(v) ? undefined : `This must be more than 0. ${leave}.`),
              props: {
                placeholder: number(amount),
                title: `The most that it makes in all. ${leave}.`,
              },
            },
          ),
          unit(item).trim(),
        ),
        true,
      ),
    limit = field(
      "Count",
      withUnit(
        numberInput("limit", p.limit, (v) => (v === undefined ? delete p.limit : (p.limit = v)), {
          props: { placeholder: number(copies), title: "Leave it empty to take as many as needed. The whole factory keeps to what you set." },
        }),
        copyWord(p, 2),
      ),
    ),
    top = topSpeed(s),
    clock = field(
      "Clock",
      withUnit(
        numberInput("clock", p.clock && +(p.clock * 100).toFixed(4), (v) => (v ? (p.clock = v / 100) : delete p.clock), {
          min: 1,
          max: +(top * 100).toFixed(2),
          why: top < MOST_CLOCK ? "Faster than that, one of its machines, belts or pipes can't keep up." : undefined,
          props: {
            placeholder: String(+((copies ? speed : 1) * 100).toFixed(1)),
            title: "The highest clock speed. Leave it empty to take what is needed, up to 100%. If the nodes that you have are not enough for a set output, it can be up to 250%.",
          },
        }),
        "%",
      ),
    );
  fields.append(...(goal ? [goal] : []), ...(goal && note ? [el("p", { id: "goal-note", className: "note all" }, note)] : []), limit, ...(made.length ? [clock] : []));
  const settings: Node[] = [fields],
    short = result.short.find((q) => q.id === p.id),
    // The goals that this limit holds back, of this place or of others.
    holds = result.short.flatMap((q) => q.by.filter((b) => b.id === p.id).map((b) => ({ ...b, goal: q.id }))),
    held = holds.filter((b) => b.rate === undefined),
    low = holds.filter((b) => b.rate !== undefined).sort((a, b) => b.rate! - a.rate!)[0];
  if (goal && low)
    showError(
      goal.querySelector("input")!,
      button(sourceOf(byId(low.goal)).name, () => goTo(low.goal)),
      ` needs ${rateText(item, low.rate!)} here.`,
    );
  if (goal && short) {
    const others = short.by.filter((b) => b.id !== p.id);
    showError(
      goal.querySelector("input")!,
      `Only ${rateText(p.goal!.item, short.can)} is possible.`,
      ...others.flatMap(({ id, rate }) => [" ", button(sourceOf(byId(id)).name, () => goTo(id)), ` is limited to ${limitText(byId(id), rate !== undefined)}.`]),
    );
  }
  if (held.length) {
    const most = held.reduce((a, b) => (a.goal !== p.id && (b.goal === p.id || b.copies > a.copies) ? b : a)),
      // Whole percents, if the speed permits it.
      faster = Math.min(top, Math.ceil(most.speed * 100 - 1e-6) / 100);
    showError(
      limit.querySelector("input")!,
      ...(most.goal === p.id
        ? [`${rateText(p.goal!.item, p.goal!.rate)} needs ${most.copies} ${copyWord(p, most.copies)}.`]
        : [button(sourceOf(byId(most.goal)).name, () => goTo(most.goal)), ` needs ${most.copies} ${copyWord(p, most.copies)} here.`]),
      ...(made.length && most.speed <= top ? [" ", button(`Overclock to ${percent(faster)}`, () => change(() => (p.clock = faster)), { id: "overclock" })] : []),
    );
  }
  const why = sizedBy(p),
    // An output and a count decide before all clock speeds.
    byClock = why && why.limit === undefined && !makesAll(why),
    because = why
      ? [
          ", because ",
          button(sourceOf(why).name, () => goTo(why.id)),
          makesAll(why)
            ? ` has an output of ${rateText(why.goal!.item, why.goal!.rate)}.`
            : byClock
              ? ` at ${percent(why.clock!)} sets the size of the factory. `
              : ` has a count of ${number(why.limit!)}.`,
        ]
      : ["."],
    slow = p.clock !== undefined && copies > 0 && speed < p.clock * 0.9995,
    // It makes less than the output that is set, and that is no error, because the others do not need more.
    less = !!goal && !short && !low && outputRun(p, s) !== undefined && !makesAll(p),
    full = p.limit !== undefined && speed > (p.clock ?? 1) * 0.9995;
  if (less)
    goal.after(
      el(
        "p",
        { className: "note all", id: "less" },
        ...(full ? [`Only ${rateText(item, amount)} is possible with ${limitText(p)}.`] : [`Only ${rateText(item, amount)} is needed`, ...(slow ? ["."] : because)]),
      ),
    );
  if (slow) {
    settings.push(
      el(
        "p",
        { className: "note", id: "unused" },
        `Only ${percent(speed)} is needed`,
        ...(makesAll(p) ? [` for ${rateText(item, p.goal!.rate)}.`] : because),
        ...(byClock && p.limit === undefined && !makesAll(p)
          ? [
              button(`Use ${percent(p.clock!)} here instead`, () => change(() => (p.limit = copies)), {
                id: "size-by",
                title: `Set the count to ${number(copies)}, which then sets the size`,
              }),
            ]
          : []),
      ),
    );
  }
  if (speed > 1.00001) settings.push(el("p", { className: "soft", id: "shards" }, counted(pieceShards(s.piece, speed) * copies, "Power Shard")));
  if (m) settings.push(el("div", { className: "fields" }, ...mineFields(p, m)));

  const row = (i: string, out: boolean) => itemRow(p, i, out, Math.abs(s.piece.net[i]) * (result.runs[p.id] ?? 0)),
    rows = (title: string, l: string[], out: boolean) => (l.length ? [el("h3", {}, title), el("ul", { className: "items" }, ...l.map((i) => row(i, out)))] : []);
  const parts: Node[] = [...settings, ...rows("Makes", made, true), ...rows("Needs", needed, false)];
  if (needed.some((i) => !plan.links.some((l) => l.to === p.id && l.item === i) && standardFor(p)(i)))
    parts.push(
      el(
        "div",
        { className: "files" },
        button("Add all that it needs", () => buildChain(p), { className: "primary" }),
      ),
    );
  parts.push(layoutPart(p, copies > 1 && canStack(s) ? stackFields(p, s, copies) : []));
  parts.push(placeButtons(p));
  if (feeders)
    parts.push(
      button(`Remove it and the ${feeders === 1 ? "one that only feeds" : feeders + " that only feed"} it`, () => removePlace(p.id, true), {
        id: "remove-all",
        className: "quiet",
      }),
    );
  parts.push(...s.piece.notes.map((n) => el("p", { className: "soft" }, n)));
  return [...head, ...tabbed(parts, [...toPlace(p, s), ...partLists([p]), ...changes(p, s, copies)])];
}
/** The raw items that come from outside the plan. */
const missing = () =>
  plan.places.flatMap((p) => Object.keys(result.needs[p.id] ?? {}).flatMap((item) => (RAW.includes(item) && result.needs[p.id][item] > 1e-6 ? [{ p, item }] : [])));
/** Bring all raw items from mines: one for each item, with as many nodes as it needs. */
function addMines() {
  change(() => {
    const old = idsNow();
    for (const { p, item } of missing()) {
      let from = plan.places.find((q) => mineOf(q.source)?.item === item);
      if (!from) {
        from = { id: newId(plan.places), source: mine(mineKey(item))!.key, x: p.x, y: 0, z: p.z, turn: 0 };
        plan.places.push(from);
      }
      connect(plan, sources, from, p, item);
    }
    giveWork(plan, sources);
    for (const q of plan.places)
      if (!old.has(q.id) && plan.manual) settle(new Set([...idsNow()].filter((id) => id !== q.id)), byId(plan.links.find((l) => l.from === q.id)!.to), -1);
  });
}
function buildChain(p: Place) {
  change(() => {
    const old = idsNow();
    // One blueprint has no order that could get lost.
    if (old.size < 2) {
      delete plan.manual;
      delete plan.drawn;
    }
    fill(plan, sources, p, standardFor(p));
    giveWork(plan, sources);
    settle(old, p, -1);
  });
  whenPlaced(resetView);
}

const nameOf = (id: string) => (byId(id) ? sourceOf(byId(id)).name : outpostOf(plan, id)?.name) ?? "";
const ul = (l: [Child, string][]) => el("ul", {}, ...l.map(([a, b]) => el("li", {}, pair(a, b)))),
  /** How large a part of the plan is. What is not in a blueprint does not count as one. */
  sizeText = (places: Place[]) => {
    const sum = (f: (p: Place) => number) => places.reduce((a, p) => a + f(p), 0),
      nodes = sum((p) => (mineOf(p.source) ? result.copies[p.id].copies : 0)),
      sinks = sum((p) => (isSink(sourceOf(p)) ? result.copies[p.id].copies : 0)),
      copies = sum((p) => (isSingle(p) ? 0 : result.copies[p.id].copies)),
      machines = sum((p) => result.load[p.id].machines) - nodes;
    return el(
      "p",
      { className: "soft" },
      [
        ...(copies || !places.some(isSingle) ? [counted(copies, "blueprint")] : []),
        ...(nodes ? [counted(nodes, "miner or pump").replace("miner or pumps", "miners and pumps")] : []),
        ...(sinks ? [counted(sinks, SINK_NAME)] : []),
        counted(machines, "machine"),
        `${number(sum((p) => result.load[p.id].power))} MW`,
        ...(sum((p) => result.load[p.id].makes) ? [`makes ${number(sum((p) => result.load[p.id].makes))} MW`] : []),
      ].join(", "),
    );
  };
function tradeLists(t: ReturnType<typeof tradeOf>, needs: string): Node[] {
  const list = (title: string, m: Map<string, number>) => {
    const some = [...m].filter(([, v]) => v > 1e-6);
    return some.length ? [el("h3", {}, title), ul(rates(Object.fromEntries(some)))] : [];
  };
  return [...list("Makes", t.out), ...list(needs, t.in)];
}
/** The numbers of the factory in a few words: what it makes, its power, and how many things need a look. */
function summaryText(): Node[] {
  const made = [...tradeOf(plan, sources, result, undefined).out].filter(([, v]) => v > 1e-6),
    [first] = made,
    n = result.problems.length;
  return [
    el("b", {}, first ? `${itemName(first[0])} ${number(first[1])}${unit(first[0])}` + (made.length > 1 ? ` +${made.length - 1}` : "") : "Factory"),
    el("span", {}, `${number(plan.places.reduce((a, p) => a + result.load[p.id].power, 0))} MW`),
    ...(n ? [el("i", { title: `${n} thing${n === 1 ? "" : "s"} to look at` }, String(n))] : []),
  ];
}
/** What the person has to build, and how many: the blueprints, and the machines that are in none. */
function toBuild(places: Place[]): Node[] {
  const list = (title: string, some: Place[]) => {
    const rows = some.map((p) => {
      const { copies: n, speed } = result.copies[p.id],
        { box, count } = builtFields(p);
      return el(
        "li",
        { className: "pair" },
        el(
          "span",
          { className: "todo" },
          box,
          el(
            "span",
            {},
            button(sourceOf(p).name, () => goTo(p.id)),
            ...(n ? [el("small", {}, `at ${percent(speed)}`)] : []),
          ),
        ),
        ...(count.length ? count : [el("span", {}, String(n))]),
      );
    });
    return rows.length ? [el("h3", {}, title), el("ul", { className: "to-build" }, ...rows)] : [];
  };
  return [...list("Blueprints", places.filter((p) => !isSingle(p))), ...list("Machines", places.filter(isSingle))]; // prettier-ignore
}
function total(): Node[] {
  const gone = new Map<string, number>(),
    mined = new Map<string, number>(),
    n = result.problems.length;
  for (const l of plan.links) if (toSink(plan, sources, l) && result.flows[l.id] > 0.001) gone.set(l.item, (gone.get(l.item) ?? 0) + result.flows[l.id]);
  for (const p of plan.places) for (const [i, v] of mineOf(p.source) ? Object.entries(sourceOf(p).piece.net) : []) mined.set(i, (mined.get(i) ?? 0) + v * (result.runs[p.id] ?? 0));
  const problems = warnings(result.problems).map((w, i) => {
    const { place } = result.problems[i];
    if (place)
      w.append(
        " ",
        button("Show it", () => goTo(place)),
      );
    return w;
  });
  return [
    el("h2", {}, "Factory"),
    sizeText(plan.places),
    ...tabbed(
      [
        ...(n ? [fold(`${n} thing${n === 1 ? "" : "s"} to look at`, ...problems)] : []),
        ...tradeLists(tradeOf(plan, sources, result, undefined), "Needs from outside"),
        ...(missing().length ? [el("div", { className: "files" }, button("Add mines for these", addMines, { id: "add-mines", className: "primary" }))] : []),
        ...constraints(plan.places),
        ...(gone.size ? [el("h3", {}, "To AWESOME Sinks"), ul([...gone].map(([i, v]) => [itemName(i), `${number(v)}/min, ${points(i, v)}`]))] : []),
        ...(mined.size ? [el("h3", {}, "From the ground"), ul(rates(Object.fromEntries(mined)))] : []),
      ],
      [
        ...buildFor(plan.places),
        ...(resourceLines.length
          ? [
              el("h3", {}, "Resource lines"),
              ul(resourceLines.map((s) => [`${nameOf(s.from)} to ${nameOf(s.to)}`, `${Math.round(s.length)} m, ${s.lines === 1 ? "1 line" : s.lines + " lines"}`])),
            ]
          : []),
      ],
    ),
  ];
}

// ---- The buttons ----
for (const id of ["file", "folder"])
  $<HTMLInputElement>(id).onchange = (e) => {
    const input = e.target as HTMLInputElement;
    addFiles(fromInput(input.files!));
    input.value = "";
  };
$("add").onclick = $("first").onclick = addFromList;
$("error").onclick = () => fail();
$("summary").onclick = () => {
  pick();
  summary = true;
  show();
};
$("close").onclick = () => pressOn([]);
$("menu").onclick = () => $("menu").hidePopover();
$("undo").onclick = () => {
  if (tabs.canUnclose()) return tabs.unclose();
  const last = past.pop();
  joining = undefined;
  if (!last) return;
  next.push(JSON.stringify(plan));
  change(() => (plan = JSON.parse(last)), false);
};
$("redo").onclick = () => {
  const last = next.pop();
  joining = undefined;
  if (!last) return;
  past.push(JSON.stringify(plan));
  change(() => (plan = JSON.parse(last)), false);
};
const inOrder = () => {
  delete plan.manual;
};
$("arrange").onclick = () => change(inOrder);
{
  const input = $<HTMLInputElement>("spread");
  Object.assign(input, { min: SPREAD.least, max: SPREAD.most, step: 1 });
  // One drag over some steps is one change to undo.
  let going = false;
  input.oninput = () => {
    change(() => {
      inOrder();
      plan.spread = +input.value;
    }, !going);
    going = true;
  };
  input.onchange = () => {
    going = false;
    whenPlaced(resetView);
  };
}
$("chained").ariaPressed = String(chained);
$("chained").onclick = () => {
  chained = !chained;
  $("chained").ariaPressed = String(chained);
  keepSetting(POWER, chained ? "chained" : "poles");
  shapes.clear();
  show();
};
$("clear").onclick = () => change(() => (plan = { places: [], links: [] }));
$("save").onclick = () => {
  const a = el("a", { href: URL.createObjectURL(new Blob([toFile()], { type: "application/json" })), download: `${tabs.name()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$<HTMLInputElement>("open").onchange = async (e) => {
  const input = e.target as HTMLInputElement,
    file = input.files![0];
  input.value = "";
  if (!(await tabs.add(file.name.replace(/\.json$/i, ""), await file.text()))) fail(`${file.name} is not a plan of this page.`);
};
$("example").onclick = async () => {
  await loadExample();
  const s = fromExample("motor:2")!;
  change(() => {
    const p: Place = { id: "p1", source: s.key, x: 0, y: 0, z: 0, turn: 0 };
    plan = { places: [snap(p, s)], links: [] };
    fill(plan, sources, p, standardBlueprint);
  });
  whenPlaced(resetView);
};
addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (joining) stopJoining();
    else pressOn([]);
  }
  if ((e.target as Element).closest?.(FIELDS)) return;
  if ((e.key === "Delete" || e.key === "Backspace") && (chosen || many.length || wire)) {
    e.preventDefault();
    if (chosen) removeAll([chosen]);
    else if (many.length) removeAll(many);
    else cut(wire!);
  }
  const key = e.key.toLowerCase();
  // The letters on the buttons of the details. They wait while a list or the menu is open.
  if (/^[a-z]$/.test(key) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !document.querySelector(".chooser, :popover-open")) {
    const b = document.querySelector<HTMLButtonElement>(`#details [data-key="${key}"]`);
    // Without this, the letter goes in a field that the button opens.
    if (b) e.preventDefault();
    b?.click();
  }
  if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
    e.preventDefault();
    $(key === "y" || e.shiftKey ? "redo" : "undo").click();
  }
});
const over = (on: boolean) => document.body.classList.toggle("over", on);
addEventListener("dragover", (e) => {
  e.preventDefault();
  over(true);
});
addEventListener("dragleave", (e) => e.relatedTarget || over(false));
addEventListener("drop", async (e) => {
  e.preventDefault();
  over(false);
  addFiles(await fromDrop(e.dataTransfer!));
});

change(() => {}, false);
loadExample().then(tabs.start, () => fail("A part of the page did not load. Your plans are still in the browser. Load the page again."));
