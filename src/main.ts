// The page: the list of blueprints, the factory in 3D, and the numbers.
import * as THREE from "three";
import "satisfactory-engine/viewer.css";
import { canLock, lock, lockable, ownOf, unlock } from "./lock";
import { fromDrop, fromInput, type Added } from "satisfactory-engine/blueprint";
import {
  Belt,
  Building,
  Hypertube,
  Lift,
  Line,
  Machine,
  Pipe,
  Plan as SharedPlan,
  PowerLine,
  Generator,
  type Factory,
  type PlanFile,
  LAYERS,
  kindOf,
  ItemMap,
  Item,
  Phase,
  GAME_DATA,
  Unlock,
  type UnlockKind,
} from "satisfactory-engine/factory";
import { MATERIALS, Model, beltParts, cssColor, box, Viewer, frame, merge, pathLength, repeat, groupAt, type PortLine, type Vec3 } from "satisfactory-engine/model";
import { pieceOf, type Port } from "./piece.ts";
import { createBackground } from "./background";
import { closeChooser, openChooser, type Choice, type Facts, type Group, type Tabs } from "./chooser";
import { $, el, follow, hoverPanel, isRight, MAC, openDialog, padlock, pullLine, selectFields, splitButton, type Child } from "./dom";
import { createGraph, type Card, type End, type Side, type Wire } from "./graph";
import {
  GATE,
  anyInputs,
  bringTo,
  bringersTo,
  intoOf,
  leaveOut,
  nameInput,
  newAny,
  takeBack,
  takeIn,
  tidyInputs,
  SPREAD,
  addOutpost,
  bundleFlow,
  bundlesAt,
  colorOf,
  copyOf,
  dissolve,
  endsFor,
  giveHues,
  isPlaced,
  keepPlaces,
  isOpen,
  keepIn,
  mendOutposts,
  outOf,
  sendOut,
  moveInto,
  outpostOf,
  outpostsIn,
  paste,
  pathTo,
  EDGE,
  placesIn,
  shownAs,
  spreadOf,
  isFixed,
  someFixed,
  tradeOf,
  type Bundle,
  type Clip,
} from "./outposts";
import { gatesIn, setRate } from "./gates";
import { INSIDE, insideOf, type Inside } from "./inside";
import { PickedFiles, PlanFiles, sameName, type BlueprintLoader } from "./loaders";
import { mixable, withShare } from "./mix";
import { mendParts, readPlan } from "./mend";
import { planIn } from "./saved";
import { MINERS, RAW, groundOf, inWells, mineKey, mineName, mineOf, mineShape, mineSource, purities, wellKey, type Mine } from "./mines";
import { MOST_NODES, wellFactory } from "./wells";
import {
  ELEVATOR_NAME,
  elevatorKey,
  elevatorSource,
  isElevator,
  itemsOf,
  minutesIn,
  neededOf,
  phaseFor,
  phaseName,
  phaseNumber,
  phaseText,
  timeInput,
  timeText,
  minutesOf,
  needsOf,
} from "./elevator";
import { baseOf, fuelIn, fuelKey, fuelled, fuelsOf } from "./fuels";
import { missingSource } from "./missing";
import { tradeIn } from "./power";
import { addCosts, costsOfFactory, costsOfLine, costsOfTube, costsOfType, noCosts, type Costs } from "./cost";
import { hasIcon, pictured } from "./icons";
import { ALTERNATES, BLUEPRINTS, LOGISTICS, MACHINERY, OUTPOSTS, groupsOf, offersFor, type Offer } from "./offers";
import { MACHINES, isAlternate, machineKey, machineOf, machineOrder, machineShape, machineSource, purposeOf, recipeName, shortName, usualMachine } from "./machines";
import {
  BELOW,
  INDUSTRIAL,
  INDUSTRIAL_BELOW,
  INDUSTRIAL_NAME,
  ON_INDUSTRIAL,
  DEPOT,
  DEPOT_NAME,
  ONTOP,
  ON_TOP,
  SINK,
  SINK_NAME,
  STORAGE,
  STORAGE_NAME,
  MERGER,
  SPLITTER,
  isJunction,
  PRIORITY,
  SMART,
  GENERAL,
  isGeneral,
  UPLOADS,
  canBeFull,
  canStandBy,
  isFull,
  isOnStandby,
  isSink,
  isStorage,
  passesOn,
  sinkSource,
  sinkWithRoom,
  sinksIt,
  stackPart,
  storageSource,
  storedAt,
  waitingAt,
  comesTo,
  isAny,
  sunkAt,
  whyNotSunk,
  takesParts,
  uploadOf,
  asksForSome,
  asksOf,
  broughtIn,
  fillsOf,
  anyOf,
  ruleOf,
} from "./sinks";
import { isLess, isMore, numberBeside, SIGNS, dropSigns, isSign, symbolOf, ownSign, setSign, signOf, type Key, type Sign } from "./signs";
import { beltsAt, junctionSource } from "./junctions";
import { INPUTS, LEVELS, inputOf, portOfInput, putFirst, setPriority, withPriorities } from "./priority";
import { OUTPUTS, firstRule, itemsThrough, outputFor, portOf, ruleName, setRule, sideOf, sendAll, sendOverflow, sortSmart, whyClosed, disconnect, withRules } from "./smart";
import { putOnTop, stacked } from "./stacked";
import { rulesText, sortersOf, type Sorter } from "./mixed";
import { stackFor } from "./arrange";
import { askOf, keyOf, reflow, type Answer } from "./reflow";
import { orderRows } from "./rows";
import { beltMark, fastest, maxBelt, mostOn } from "./belts";
import { clipFrom, keptRows, mainOutput, rowsOf, type OutpostRow } from "./your-outposts";
import { BELTS, allUnlocks, canUse, isAlways, isLater, setUnlocked, toUnlock, unlockedIn } from "./unlocks";
import { canHaveRows, canStack, changesFor, inFront, innerMarks, lanesIn, longest, marksIn, sizeOf, space, stackOf, toWorld, turnedOf } from "./stack";
import { setApart } from "./apart";
import { ABOVE, DECK, stretches, type Join, type ResourceLine, type Split, type Way } from "./ways";
import type { Vec2 } from "./router";
import type { Strand } from "./strands";
import { createTabs } from "./tabs";
import {
  CARD,
  beside,
  heightsOf,
  makeRoom,
  makeRoomForCards,
  spacesOf,
  bareAt,
  cardHeight,
  cardsAt,
  goesAround,
  common,
  itemsFrom,
  comesAfter,
  limitText,
  outputFrom,
  outputRun,
  rateSet,
  keepRate,
  rateOf,
  connect,
  fill,
  dropRates,
  giveWork,
  joinWaiting,
  itemAt,
  knownItems,
  layout,
  layoutAround,
  mainItem,
  mendLinks,
  makerOrder,
  makersOf,
  newId,
  numberFormat,
  copyWord,
  feedsOthers,
  onlyFor,
  leaveIdle,
  topSpeed,
  putBetween,
  putCard,
  rateAt,
  remove,
  rowsHeight,
  rotate,
  snap,
  MOST_COUNT,
  takes,
  putCards,
  toFree,
  GRID,
  useBeside,
  work,
  inSpots,
  withoutSpots,
  type Outpost,
  type Place,
  type Plan,
  type Reflow,
  type Result,
  type Source,
  setPhase,
  usualSign,
} from "./plan";

/** If a number that shows is one of the person, and not only there because of a lock. A lock sets the count, and the clock speed if there was none. */
function isOwn(q: Place | Outpost, key: Key): boolean {
  if (!("source" in q) || !q.lock || (key !== "limit" && key !== "clock")) return true;
  const own = q.lock[key];
  return own !== undefined && !isLess(q[key]!, own) && !isMore(q[key]!, own);
}

/** A field with its unit in it. */
const withUnit = (input: HTMLElement, unit: string) => el("span", { className: "unit" }, input, el("span", { ariaHidden: "true" }, unit));
/**
 * Let the person choose if a number is the most, the least, or exactly what they want. sign is the one that it has now, or nothing if those of
 * several places differ. In an empty field, take sets the number that the field shows. Without it, the field has no number to take.
 */
function withSign(unit: HTMLElement, owners: (Place | Outpost)[], key: Key, sign: Sign | undefined, take?: () => void) {
  const input = unit.querySelector("input")!,
    isLocked = owners.some((q) => "source" in q && q.lock);
  if (isLocked) {
    // The numbers are the ones of now. Only those of the person show as set.
    input.value = owners.every((q) => isOwn(q, key)) ? input.value || (key === "output" ? "" : input.placeholder) : "";
    input.disabled = true;
    unit.classList.add("signed", "locked");
    // The lock comes to the sign, and does not take its place. It is at the two numbers that a lock holds: the count and the clock speed. An output
    // is never locked: it is the one of the person, or it follows from the others.
    const held = key === "limit" || key === "clock";
    unit.append(el("span", { className: input.value ? "sign" : "sign unset" }, el("span", { ariaHidden: "true" }, sign ? symbolOf(sign) : "…"), ...(held ? [padlock()] : [])));
    return unit;
  }
  const set = !!input.value,
    disabled = !set && !take,
    choose = (to: Sign, number = input.value) =>
      change(() => {
        // A number that is only typed yet comes first.
        unsaved.get(input)?.();
        unsaved.delete(input);
        if (!number) take?.();
        owners.forEach((q) => setSign(q, key, to));
      }),
    select = el(
      "select",
      {
        id: `${input.id}-sign`,
        ariaLabel: "At most, exactly or at least",
        title: disabled ? "Type a number first." : `${SIGNS.find((q) => q.sign === sign)?.text ?? "Different"}. In the number, press <, = or > to change it.`,
        // The Tab key goes from number to number.
        tabIndex: -1,
        disabled,
        onchange: () => (input.dataset.wrong === undefined ? choose(select.value as Sign) : showDetails()),
      },
      // In an empty field, each sign is a choice, also the one that it shows.
      ...(set && sign ? [] : [el("option", { value: "", selected: true, disabled: true, hidden: set ? false : true }, "Different")]),
      ...SIGNS.map((q) => el("option", { value: q.sign, selected: set && q.sign === sign }, `${q.mark} ${q.text}`)),
    );
  input.addEventListener("keydown", (e) => {
    if (!isSign(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const to = e.key,
      number = input.value;
    // A number that is only typed yet comes first.
    if (number !== input.defaultValue) input.dispatchEvent(new Event("change"));
    if ((number || take) && input.dataset.wrong === undefined) setTimeout(() => choose(to, number));
  });
  unit.classList.add("signed");
  // The list shows the words too, but the field has only room for the sign.
  unit.append(el("span", { className: set ? "sign" : "sign unset" }, el("span", { ariaHidden: "true" }, sign ? symbolOf(sign) : "…"), select));
  return unit;
}
/** What the numbers do that the person typed, while the list of signs beside them is open. */
const unsaved = new WeakMap<HTMLInputElement, () => void>();
/**
 * Put a number that the person typed in the plan. This draws the details again. If the person goes on to another field, that one must have the
 * focus first, or it gets lost. The list of its signs would close, thus the number waits for that.
 */
function commit(input: HTMLInputElement, set: () => void, run: (f: () => void) => void = (f) => change(f)) {
  setTimeout(() => {
    const at = document.activeElement;
    if (at?.id !== `${input.id}-sign` || !input.isConnected) return run(set);
    unsaved.set(input, set);
    at.addEventListener("blur", () => setTimeout(() => unsaved.delete(input) && run(set)), { once: true });
  });
}
/** The same for one place or outpost. now is the number that the empty field shows, and take sets it. */
const signed = (unit: HTMLElement, q: Place | Outpost, key: Key, now: number, take: (v: number) => void) => withSign(unit, [q], key, usualOr(q, key), taking(now, take));
/** What the page works out has long fractions. So many digits are more than enough for the plan. */
const taking = (now: number, take: (v: number) => void) => (now > 0 && now < Infinity ? () => take(+now.toPrecision(7)) : undefined);
/** The sign of a number: the one of the person, or what the number means without one. */
const usualOr = (q: Place | Outpost, key: Key) => ownSign(q, key) ?? usualSign(plan, sources, q, key);
/** The sign for a text, if it is not what this kind of number usually is. */
const markFor = (q: Place | Outpost, key: Key) => {
  const sign = ownSign(q, key);
  return sign && sign !== usualSign(plan, sources, { ...q, signs: undefined }, key) ? symbolOf(sign) + " " : "";
};
/** A rate as text, beside one that is not the same. */
const rateBeside = (item: Item, rate: number, other: number) => numberBeside(rate, other) + item.unit;
/** If a number is just what the person set. With at least, it can also be more. */
const isMet = (now: number, set: number, sign: Sign) => !isLess(now, set) && (sign !== ">" || !isMore(now, set));
/**
 * If a card shows only the number that the person set, because that is just what it gets. Not with at least or at most in its text: these leave open
 * how much it is, thus the card says that too, as in "1 of ≥ 1/min".
 */
const showsOne = (met: boolean, mark: string) => met && (!mark || mark.startsWith(symbolOf("=")));
const field = (label: Child, input: HTMLElement, all = false) => el("label", { className: all ? "all" : "" }, el("span", {}, label), input);
const pair = (a: Child, b: Child) => el("div", { className: "pair" }, el("span", {}, a), el("span", {}, b));
/** The name of an item in the details, with its icon. */
const itemName = (i: Item) => pictured(i.key, i.name);
const rates = (o: ReadonlyMap<Item, number>) => [...o].map(([i, v]): [Child, string] => [itemName(i), i.rateText(v)]);

// ---- The blueprints ----
const sources = new Map<string, Source>(),
  /** The last layouts by their key, for Undo and for changes that move nothing. */
  answers = new Map<string, Answer>(),
  /** The files that a person added, to save them with the plan. */
  files = new Map<string, PlanFile>();
/** Another file with the same name came in. What the page knows about the old one does not count for it. */
let edition = 0;
const addSource = (key: string, name: string, file: Factory, built?: number) => {
  const factory = fuelled(file);
  putSource({ key, name, factory, piece: pieceOf(factory), built });
  raw.set(key, file);
  // It is new, thus the ones with another fuel are new too.
  for (const k of [...sources.keys()]) if (k !== key && baseOf(k) === key) burningSource(k);
};
/** Each blueprint as it is in its file, which does not say what its generators burn. */
const raw = new Map<string, Factory>();
/** A blueprint whose generators burn another fuel than the usual one. */
function burningSource(key: string) {
  const s = sources.get(baseOf(key)),
    fuel = fuelIn(key),
    file = raw.get(baseOf(key));
  if (!s || s.missing || !file || !fuel || !fuelsOf(file).includes(fuel)) return;
  const factory = fuelled(file, fuel);
  putSource({ ...s, key, factory, piece: pieceOf(factory) });
  return sources.get(key);
}
/** The same blueprint for a fuel that its generators can burn. */
function withFuel({ key }: Source, fuel: Item): Source | undefined {
  const base = baseOf(key),
    file = raw.get(base);
  if (!file || !fuelsOf(file).includes(fuel)) return;
  const k = fuelKey(base, file, fuel);
  return sources.get(k) ?? burningSource(k);
}
function putSource(s: Source) {
  if (sources.has(s.key)) edition++;
  sources.set(s.key, s);
  forgetShapes(s.key);
}
/** Take in what a loader brings. keysFor says which blueprints of the page a file is for. */
async function bring(loader: BlueprintLoader, keysFor: (name: string) => string[]) {
  const { blueprints, problems, bad } = await loader.load();
  let found = 0;
  for (const { file, factory } of blueprints)
    for (const key of keysFor(file.name)) {
      const name = key.slice(5);
      if (sources.get(key)?.missing && plan.places.some((p) => baseOf(p.source) === key)) found++;
      addSource(key, name, factory);
      files.set(key, { ...file, name });
    }
  return { count: blueprints.length, found, problems, bad };
}
const fileKey = (name: string) => "file:" + name;
/** The files in a plan. Another plan can have another file with the same name. */
async function bringFrom(list: PlanFile[]) {
  const news = list.filter((f) => {
      const old = files.get(fileKey(f.name));
      return old?.sbp !== f.sbp || old.sbpcfg !== f.sbpcfg;
    }),
    { problems, bad } = await bring(new PlanFiles(news), (name) => [fileKey(name)]);
  // The plan keeps a file that the page can't read, thus a later version of the page can.
  for (const f of bad) {
    files.set(fileKey(f.name), f);
    sources.delete(fileKey(f.name));
  }
  return problems;
}
/** The files that a person picked. One goes to each blueprint of the plan that waits for this name, whatever its capitals. */
const bringPicked = (added: Added[]) =>
  bring(new PickedFiles(added), (name) => {
    const waiting = [...new Set(plan.places.map((p) => baseOf(p.source)))].filter((k) => sources.get(k)?.missing && sameName(k.slice(5), name)),
      own = fileKey(name);
    return !waiting.length || files.has(own) ? [...new Set([...waiting, own])] : waiting;
  });
/** The plans that Undo and Redo can bring back. */
const parsed = (...steps: string[][]) => steps.flat().map(planIn);
/** Put something in the place of each blueprint of the plan that the page has only by its name. The others are more places where its connections show. */
function putMissing(now: Pick<Plan, "places" | "links">, ...others: Pick<Plan, "places" | "links">[]) {
  for (const key of new Set(now.places.map((p) => p.source))) {
    if (!key.startsWith("file:")) continue;
    const base = baseOf(key),
      s = sources.get(base);
    if (!s || s.missing) for (const k of new Set([base, key])) putSource(missingSource(k, base.slice(5), [now, ...others]));
    else if (base !== key) burningSource(key);
  }
}
/** The blueprints of the person that are there, and not only their names. */
const ownSources = () => [...sources.values()].filter((s) => s.key.startsWith("file:") && baseOf(s.key) === s.key && !s.missing);

// The page gets the example only when it needs it.
let example: typeof import("./example") | undefined;
async function loadExample() {
  example ??= await import("./example");
}
function fromExample(id: string) {
  const key = "example:" + id;
  if (!sources.has(key)) {
    const e = example!.EXAMPLES.find((g) => g.id === id),
      b = example!.exampleFactory(id);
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
const OFFER_TEXT: Record<string, string> = {
  [MERGER]: "Three inputs, one output",
  [PRIORITY]: "Three inputs, a priority for each",
  [SPLITTER]: "One input, three outputs",
  [SMART]: "One input, a setting for each output",
};
/** The same for each kind of storage, for the mergers and the splitters, and for the Space Elevator. */
function storage(key = STORAGE) {
  if (!sources.has(key)) sources.set(key, (isJunction(key) ? junctionSource : isElevator(key) ? elevatorSource : storageSource)(key));
  return sources.get(key)!;
}
const stackParts = new Map(([BELOW, INDUSTRIAL_BELOW, ONTOP] as const).map((key) => [key, stackPart(key)]));

async function addFiles(added: Added[]) {
  const { count, found, problems } = await bringPicked(added);
  fail(problems.join(" "));
  if (count) change(() => mendLinks(plan, sources), false);
  if (asking) return askForFiles(!found);
  if (!count) return;
  if (found) return say(`${counted(found, "blueprint")} found ${found === 1 ? "its" : "their"} place.`);
  addTab = BLUEPRINTS;
  addFromList();
}
function fail(message = "") {
  $("error").textContent = message;
  $("error").hidden = !message;
}

const points = (item: Item, n = 1) => `${numberFormat(item.sinkPoints * n)} points`;
const makes = (s: Source) =>
  [...tradeIn(s.piece)]
    .filter(([, v]) => v > 0)
    .map(([i, v]) => `${numberFormat(v)} ${i.name}${i.unit}`)
    .join(", ");
/** What a row says about something that makes items: what goes in and what comes out, each with its rate, and its main product first. */
function factsOf(net: ReadonlyMap<Item, number>, main: Item | undefined, power: number): Facts {
  const text = (items: Item[]) => items.map((i) => i.rateText(Math.abs(net.get(i)!)) + (i === Item.power ? "" : ` ${i.name}`)).join(" + "),
    items = [...net.keys()];
  return {
    needs: text(items.filter((i) => net.get(i)! < 0)),
    makes: text(items.filter((i) => net.get(i)! > 0).sort((a, b) => +(b === main) - +(a === main))),
    power: power > 0 ? `${numberFormat(power)} MW` : undefined,
  };
}
const sourceFacts = (s: Source): Facts => {
    const m = mineOf(s.key),
      { notes } = s.piece,
      facts = factsOf(tradeIn(s.piece), mainItem(s), s.factory.analysis.power.consumption);
    // Without a recipe on its machines, a blueprint has no items. The notes say so.
    if (!facts.needs && !facts.makes) facts.needs = notes.join(" ") || "Makes nothing";
    if (m) return { ...facts, needs: groundOf(m) };
    return facts;
  },
  machineFacts = (m: Machine): Facts => {
    const { in: needs, out } = m.rates;
    return factsOf(
      tradeIn({ net: new Map([...needs.map(([i, v]): [Item, number] => [i, -v]), ...out]), production: m instanceof Generator ? m.production : 0 }),
      purposeOf(m),
      m.consumption,
    );
  },
  sinkFacts = (needs: string, makes: string): Facts => ({ needs, makes, power: `${new Building("ResourceSink").consumption} MW` });
/** The icon of what a source makes. What makes nothing, or only power, has the one of its building. */
const iconIn = (s: Source) => {
  const made = mainItem(s)?.key;
  return made && hasIcon(made) ? made : s.factory.buildings.find((b) => hasIcon(b.type))?.type;
};
// What the lists offer. Each kind of thing has one function for its row, which also says what it is for one item. groupsOf has the order for all lists.
/** Blueprints for an item. Those that need it go by name. */
const blueprintFor = (s: Source, offer: (s: Source) => Offer, item: Item, out: boolean): Offer | undefined => {
  if (out) s = withFuel(s, item) ?? s;
  const rate = s.piece.net.get(item) ?? 0;
  if (out ? rate < 0 : rate > 0) return { ...offer(s), order: out ? [s.name] : makerOrder(s, item) };
};
const mineOffer = (made: Item): Offer => {
    // On a normal node. The details can change that.
    const source = () => mine(mineKey(made))!;
    return {
      kind: "mine",
      name: mineName(mineOf(mineKey(made))!),
      icon: () => made.key,
      words: made.name,
      facts: () => sourceFacts(source()),
      makes: [made],
      needs: [],
      parts: [mineOf(mineKey(made))!.machine],
      source,
      forItem: (item, out) => (!out && item === made ? mineOffer(made) : undefined),
    };
  },
  machineOffer = (m: Machine): Offer => ({
    kind: isAlternate(m) ? "alternate" : "machine",
    name: shortName(m),
    // A generator has one row for each fuel.
    icon: () => (m instanceof Generator ? m.rates.in : m.rates.out)[0]?.[0].key,
    words: [m.name, recipeName(m), purposeOf(m)!.name, ...m.rates.out.map(([i]) => i.name)].join("\n"),
    facts: () => machineFacts(m),
    makes: m.rates.out.map(([i]) => i),
    needs: m.rates.in.map(([i]) => i),
    parts: [m],
    source: () => machine(machineKey(m))!,
    forItem(item, out) {
      if (!m.rates[out ? "in" : "out"].some(([i]) => i === item)) return;
      // It can make some of what it needs itself.
      const rate = machine(machineKey(m))!.piece.net.get(item) ?? 0;
      // Few of them fit, thus the machine is in the name and the icon, and not in a heading.
      if (out ? rate < 0 : rate > 0) return { ...machineOffer(m), name: `${m.name}: ${shortName(m)}`, icon: () => m.type, order: machineOrder(m, item, !out) };
    },
  }),
  sinkOffer = (needs: string, gives: string): Offer => ({
    kind: "sink",
    name: SINK_NAME,
    icon: () => iconIn(sink()),
    words: "",
    facts: () => sinkFacts(needs, gives),
    source: sink,
    forItem: (item, out) => (out && item.sinkPoints ? sinkOffer("Leftover parts", `${points(item)} each`) : undefined),
  }),
  storageOffer = (key: string, needs = "Leftover parts, or a rate that you set"): Offer => ({
    kind: "sink",
    name: key === DEPOT ? DEPOT_NAME : STORAGE_NAME,
    icon: () => iconIn(storage(key)),
    words: "",
    facts: () => ({ needs }),
    source: () => storage(key),
    forItem(item, out) {
      if (item.isFluid) return;
      if (out) return storageOffer(key);
      // A container can stand between what makes the item and what needs it.
      if (key === STORAGE) return storageOffer(key, "Any parts");
    },
  }),
  junctionOffer = (key: string): Offer => ({
    kind: "sink",
    title: "Mergers and splitters",
    name: storage(key).name,
    icon: () => iconIn(storage(key)),
    words: "",
    facts: () => ({ needs: OFFER_TEXT[key] }),
    source: () => storage(key),
    forItem: (item) => (item.isFluid ? undefined : junctionOffer(key)),
  }),
  /** A Space Elevator at the first phase that needs an item, or at Phase 1. The details can change that. */
  elevatorOffer = (item?: Item): Offer => {
    const key = elevatorKey((item && phaseFor(item)) || 1);
    return {
      kind: "elevator",
      name: ELEVATOR_NAME,
      icon: () => iconIn(storage(key)),
      words: Phase.all.flatMap((q) => [q.name, ...q.needs.map(([i]) => i.name)]).join("\n"),
      facts: () => ({ needs: item ? `${numberFormat(neededOf(key, item))} for ${phaseName(phaseNumber(key))}` : "The Project Parts of a phase" }),
      source: () => storage(key),
      forItem: (item, out) => (out && phaseFor(item) ? elevatorOffer(item) : undefined),
    };
  },
  exampleOffer = (g: { id: string; name: string; alt?: unknown }, source = () => fromExample(g.id)!): Offer => ({
    kind: g.alt ? "exampleAlternate" : "example",
    name: g.name,
    icon: () => iconIn(source()),
    words: "",
    facts: () => sourceFacts(source()),
    source,
    forItem: (item, out) => blueprintFor(source(), (s) => exampleOffer(g, () => s), item, out),
  }),
  ownOffer = (s: Source): Offer => ({
    kind: "own",
    name: s.name,
    icon: () => iconIn(s),
    words: makes(s),
    facts: () => sourceFacts(s),
    source: () => s,
    forItem: (item, out) => blueprintFor(s, ownOffer, item, out),
  });
/** If a person has unlocked what an offer needs. */
const isUnlocked = (o: Offer) => !plan.unlocked || canUse(plan, ...(o.parts ?? toUnlock(o.source())));
/** All that a person can add, for all lists, without what is locked. Without a search, the example only has its best blueprints, and those with alternate recipes only if alternates is set. */
const allOffers = (search: boolean, alternates = search): Offer[] => everyOffer(search, alternates).filter(isUnlocked);
const everyOffer = (search: boolean, alternates: boolean): Offer[] => [
  ...RAW.map(mineOffer),
  // Add has a heading for each machine.
  ...MACHINES.flatMap(({ type, name, choices }) => choices.map((m) => ({ ...machineOffer(m), title: name, building: type }))),
  sinkOffer(`Up to ${numberFormat(mostOn(false, fastest(plan)))}/min leftover parts`, "points for coupons"),
  ...[STORAGE, DEPOT].map((key) => storageOffer(key)),
  ...[MERGER, PRIORITY, SPLITTER, SMART].map(junctionOffer),
  elevatorOffer(),
  ...ownSources().map(ownOffer),
  ...(example?.EXAMPLES ?? [])
    .filter((g) => search || (g.full && (alternates || !g.alt)))
    .sort((a, b) => +!!b.full - +!!a.full)
    .map((g) => exampleOffer(g)),
];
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
/** What the page keeps in the browser has names that start with this. Each preview of a pull request has its own, because all of them share one storage with the live app. */
const KEY = "satisfactory-composer" + (/\/pr-preview\/pr-\d+\//.exec(location.pathname)?.[0] ?? "");
let plan: Plan = { places: [], links: [] },
  result: Result,
  strands: Strand[] = [],
  ways = new Map<string, Way>(),
  resourceLines: ResourceLine[] = [],
  joins: Join[] = [],
  /** The Smart Splitters on belts with several items, and in front of what takes only the rest. */
  sorters: Sorter[] = [],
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
  /** The connections that the person chose: one in the graph, or all that a belt in the 3D view carries. */
  wires: string[] = [],
  /** The numbers of the whole factory show. */
  summary = false,
  /** The person opened the details. What they choose then shows there. Without this, a press only chooses. */
  detailed = false,
  /** The opening that waits for its other end. */
  joining: { place: string; port: Port } | undefined;
const past: string[] = [],
  /** What Undo took back. */
  next: string[] = [];
const byId = (id: string) => plan.places.find((p) => p.id === id)!,
  sourceOf = (p: Place) => sources.get(p.source)!,
  /** The containers that have a depot on top, and what a place with one looks like in the 3D view. */
  bodies = (places: Place[]): { p: Place; s: Source }[] => {
    const stacks = stacked(plan),
      below = new Set(stacks.values()),
      isLarge = (p?: Place) => p?.source === INDUSTRIAL;
    return places.map((p) => {
      const on = stacks.get(p);
      if (on) return { p: { ...p, at: [p.at[0], p.at[1] + (isLarge(on) ? ON_INDUSTRIAL : ON_TOP), p.at[2]] }, s: stackParts.get(ONTOP)! };
      return { p, s: below.has(p) ? stackParts.get(isLarge(p) ? INDUSTRIAL_BELOW : BELOW)! : sourceOf(p) };
    });
  },
  /** What a person moves: the depot on a container goes where the container goes. */
  bottomOf = (p: Place) => stacked(plan).get(p) ?? p;

/** Do something to the plan, and show the result. */
function change(f: () => void, undo = true) {
  const before = JSON.stringify(plan),
    old = plan,
    oldLinks = plan.links.map((l) => ({ ...l })),
    levels = pathTo(plan, open).map((o) => o.id),
    was = inside ?? open,
    [sizes, heights] = undo && result ? [spacesOf(plan, sources, result.copies), heightsOf(plan, sources, result)] : [],
    stacks = stacked(plan);
  f();
  if (plan === old && plan.manual) {
    // A depot that does not stand on its container any more gets a place of its own.
    const now = stacked(plan);
    for (const [depot, container] of stacks)
      if ([depot, container].every((p) => plan.places.includes(p)) && !now.has(depot) && depot.at[0] === container.at[0] && depot.at[2] === container.at[2])
        beside(plan, sources, result.copies, depot, container, 1);
  }
  sortSmart(plan, sources);
  joinWaiting(plan, sources);
  tidyInputs(plan);
  putOnTop(plan);
  if (plan === old) dropRates(plan, oldLinks);
  giveWork(plan, sources);
  for (const q of [...plan.places, ...(plan.outposts ?? [])]) dropSigns(q);
  giveHues(plan);
  if (undo && JSON.stringify(plan) !== before) {
    past.push(before);
    next.length = 0;
    tabs.edited();
  }
  const there = (id?: string) => !!id && (!!byId(id) || !!outpostOf(plan, id));
  // Without the open outpost, the views show the one around it.
  if (!there(open)) open = levels.reverse().find(there);
  if (inside && !byId(inside)) inside = part = undefined;
  if (!there(chosen)) chosen = undefined;
  if (!many.every(there)) many = [];
  if (wires.length) {
    const left = new Set([...bundlesAt(plan, open).map((b) => b.id), ...(plan.belts ?? []).map((l) => ALL + l.id)]);
    wires = wires.filter((id) => left.has(id));
  }
  result = work(plan, sources);
  if (plan === old && plan.manual && sizes && result.problems.some((q) => q.tight)) {
    // A blueprint that needs more copies takes more space. The others make room, and only what the person put in the same space stays there.
    move(() => makeRoom(plan, sources, result.copies, sizes));
  }
  for (const o of [undefined, ...(plan.outposts ?? [])]) {
    const cards = cardsAt(plan, o?.id);
    if (!(o ?? plan).drawn || !cards.some((c) => c.node)) layout(plan, sources, result, o?.id);
    else {
      if (plan === old && heights) makeRoomForCards(plan, sources, result, o?.id, heights);
      const later = cards.filter((c) => !c.node);
      // One that joins a card that has its place comes first, and then the others can join that.
      while (later.length)
        newCard(
          later.splice(
            Math.max(
              0,
              later.findIndex((c) => joinOf(c)),
            ),
            1,
          )[0],
        );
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
    if (!isPlaced(plan) || sliding) result.problems = result.problems.filter((q) => !q.tight);
    inBackground(ask);
  }
  tabs.save();
  show();
  if (was && was !== (inside ?? open)) graph.fit();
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
/** Move things in the plan, and get its result. To work out all rates again takes long, and most of the time only the places are new. */
function move(f: () => void) {
  const before = withoutSpots(plan);
  f();
  result = withoutSpots(plan) === before ? inSpots(plan, sources, result) : work(plan, sources);
}
/** Put everything where the layout has it. */
function use(answer: Answer) {
  move(() => {
    for (const { id, ...spot } of answer.spots) Object.assign(byId(id), structuredClone(spot));
    for (const { id, ...side } of answer.sides)
      Object.assign(
        plan.links.find((l) => l.id === id)!,
        side,
      );
    putOnTop(plan);
  });
  ({ strands, ways, resourceLines, joins, splits } = answer);
  sorters = sortersOf(answer);
  if (isPlaced(plan)) return;
  // From now on, all stay where they are, and the belts for that are known.
  keepPlaces(plan);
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
/** The same for what does not need the belts. Where all have their places, it does not wait for them. Thus several changes can come quickly one after the other. */
function withPlaces(f: () => void) {
  if (isPlaced(plan)) f();
  else whenPlaced(f);
}
function runLater() {
  while (!waiting && later.length) later.shift()!();
}
/** What a sink gets in a minute: of one item, or of all. */
const sunk = (id: string, item?: Item) => plan.links.reduce((sum, l) => sum + (l.to === id && (!item || l.item === item) ? (result.flows[l.id] ?? 0) : 0), 0),
  /** What the person has to put in a container by hand in a minute, because nothing brings it: of one item, or of all. */
  handed = (id: string, item?: Item) => (isStorage(byId(id).source) ? [...(result.needs[id] ?? [])].reduce((sum, [i, rate]) => sum + (!item || i === item ? rate : 0), 0) : 0),
  /** What a container sends on in a minute, also out of its outpost. */
  sentFrom = (id: string, item: Item) => plan.links.reduce((sum, l) => sum + (l.from === id && l.item === item ? (result.flows[l.id] ?? 0) : 0), result.spare[id]?.get(item) ?? 0),
  /** The items of a sink, a depot or a container. */
  /** What a sink or a storage has, and then what it has only a rate for. */
  itemsAt = (p: Place) => (isElevator(p.source) ? itemsOf(p.source) : [...(passesOn(p.source) ? storedAt(plan, p) : comesTo(plan, p)), ...waitingAt(plan, p)]),
  /** What a Space Elevator gets of each item of its phase in a minute. */
  partsAt = (p: Place) => new ItemMap(needsOf(p.source).map(([item]) => [item, sunk(p.id, item)])),
  /** How long the phase of a Space Elevator takes, or why that is not known. */
  phaseNow = (p: Place) => (isOnStandby(plan, p) ? "Standby" : isFull(p) ? "Full" : phaseText(p.source, partsAt(p))),
  pointsAt = (id: string) => sunkAt(plan, id).reduce((sum, item) => sum + sunk(id, item) * item.sinkPoints, 0),
  /** What comes to a container in a minute, and what the person puts in by hand. */
  ratesText = (id: string) =>
    [...(sunk(id) > 0.001 ? [`${numberFormat(sunk(id))}/min`] : []), ...(handed(id) > 0.001 ? [`${numberFormat(handed(id))}/min by hand`] : [])].join(", "),
  /** That it is full, which is green because the person set it. */
  fullMark = () => el("span", { className: "set" }, "Full"),
  sinkText = (id: string) => {
    if (isJunction(byId(id).source)) return sunk(id) > 0.001 ? `${numberFormat(sunk(id))}/min` : "Empty";
    if (isElevator(byId(id).source)) return `Phase ${phaseNumber(byId(id).source)}: ${phaseNow(byId(id))}`;
    const stores = isStorage(byId(id).source);
    if (!stores && sunk(id) <= 0.001 && plan.links.some((l) => l.to === id && result.full[l.id] > 0.001)) return "Only overflow";
    if (isFull(byId(id))) return ["Full", ratesText(id)].filter(Boolean).join(", ");
    if (handed(id) > 0.001) return ratesText(id);
    return sunk(id) > 0.001 ? (stores ? `${numberFormat(sunk(id))}/min` : `${numberFormat(pointsAt(id))} points/min`) : stores ? "Nothing to store" : "Nothing to sink";
  };
/** What a container keeps to fill it, of all items with a rate for that. */
function fillText(p: Place): { rate: string; set?: string } | undefined {
  const { id } = p,
    some = [...(fillsOf(p) ?? [])];
  if (!some.length || isOnStandby(plan, p)) return;
  const set = some.reduce((sum, [, rate]) => sum + rate, 0),
    now = some.reduce((sum, [item, rate]) => sum + Math.min(rate, Math.max(0, sunk(id, item) - sentFrom(id, item))), 0);
  return !isLess(now, set) ? { rate: `${numberFormat(set)}/min` } : { rate: numberBeside(now, set), set: `${numberBeside(set, now)}/min` };
}
/** Send what the others leave of an item to a sink near its blueprint: one that has room, or a new one. */
function sinkRest(p: Place, item: Item | Item[], rate = item instanceof Item ? (result.spare[p.id]?.get(item) ?? 0) : 0) {
  let bad: string | undefined;
  change(() => {
    const old = idsNow();
    let to = sinkWithRoom(plan, sources, result.flows, p.in, rate);
    if (!to) {
      to = { id: newId(plan.places), source: sink().key, at: [p.at[0], 0, p.at[2]], turns: 0, ...(p.in && { in: p.in }) };
      plan.places.push(to);
    }
    bad = sendOverflow(plan, sources, p, to, [item].flat());
    giveWork(plan, sources);
    settle(old, p, 1);
  });
  fail(bad);
}
/** Give each item of a container or a depot one of its own, beside the old one and below it in the graph. */
function splitUp(p: Place, items: Item[]) {
  change(() => {
    const old = idsNow(),
      some = setApart(plan, p, items);
    giveWork(plan, sources);
    settle(old, p, 1);
    for (const q of some) if (q.node) putCard(plan, sources, result, q, ...q.node);
  });
}
/** Put in a Smart Splitter, so that a place gets only what the others leave. */
function leaveRest(p: Place, to: Place, items: Item[]) {
  let bad: string | undefined;
  change(() => {
    const old = idsNow();
    bad = sendOverflow(plan, sources, p, to, items);
    giveWork(plan, sources);
    settle(old, p, 1);
  });
  fail(bad);
}
const nodeOf = (id: string) => (byId(id) ?? outpostOf(plan, id))?.node;
/** A connection of a new card to one that has its place. */
const joinOf = (c: Place | Outpost) => [...bundlesAt(plan, c.in), ...bareAt(plan, c.in)].find((q) => (q.from === c.id && nodeOf(q.to)) || (q.to === c.id && nodeOf(q.from)));
/** Put a new card beside one that it joins, or in the middle of the view. */
function newCard(c: Place | Outpost) {
  const l = joinOf(c),
    node = nodeOf,
    put = (x: number, y: number) => putCard(plan, sources, result, c, x, y);
  if ("source" in c && isJunction(c.source) && putBetween(plan, sources, result, c)) return;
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
  const used = new Set(places.map((p) => baseOf(p.source)));
  return [...files].filter(([k]) => used.has(k)).map(([, f]) => f);
};
/** The plan with its name and the files of the person, for a file or a link. */
const shared = (): SharedPlan<Plan & { files: PlanFile[] }> => new SharedPlan({ name: tabs.name(), data: { ...plan, files: filesFor(plan.places) } });
/** Get the blueprints, the machines and the mines that some places need. This gives the places that have theirs. old is the plan that they come to. */
async function withSources({ places, links, files: own = [] }: Pick<Plan, "places" | "links"> & { files?: PlanFile[] }, ...old: Plan[]) {
  await loadExample();
  fail((await bringFrom(own)).join(" "));
  putMissing({ places, links }, ...old);
  for (const p of places)
    if (p.source.startsWith("example:")) {
      fromExample(baseOf(p.source).slice(8));
      if (!sources.has(p.source)) burningSource(p.source);
    } else if (p.source === SINK) sink();
    else if (takesParts(p.source)) storage(p.source);
    else mine(p.source) ?? machine(p.source);
  return places.filter((p) => sources.has(p.source));
}
/** stale says that something else happened while the blueprints came. Then the plan that shows stays. */
async function fromFile(text: string, stale = () => false) {
  const data = readPlan(text);
  mendOutposts(data);
  const places = await withSources(data),
    has = new Set(places.map((p) => p.id));
  if (stale()) return false;
  later.length = 0;
  change(() => {
    plan = {
      places,
      links: data.links.filter((l) => has.has(l.from) && has.has(l.to)),
      ...(data.belts && { belts: data.belts.filter((l) => has.has(l.from) && has.has(l.to)) }),
      manual: data.manual,
      ...(data.reflow && { reflow: data.reflow }),
      ...(data.spread !== undefined && { spread: data.spread }),
      ...(data.fixed && { fixed: true }),
      ...(data.upload && { upload: data.upload }),
      ...(data.belt && { belt: data.belt }),
      ...(data.unlocked && { unlocked: data.unlocked }),
      ...(data.started && { started: true }),
      drawn: data.drawn || places.some((p) => p.node),
      outposts: data.outposts,
    };
    mendLinks(plan, sources);
    if (plan.manual || places.length < 2) return;
    // Older files do not say that the blueprints have their places. If they stand free, they stay there.
    giveWork(plan, sources);
    plan.manual = !work(plan, sources).problems.some((q) => q.tight);
  }, false);
  past.length = next.length = 0;
  return true;
}

/** All that belongs to one plan while another one shows. */
interface Visit {
  plan: Plan;
  files: [string, PlanFile][];
  past: string[];
  next: string[];
  open?: string;
  chosen?: string;
  detailed: boolean;
  later: (() => void)[];
  look: () => void;
}
const isEmpty = () => !plan.places.length && !plan.outposts?.length,
  /** If the page to start a plan shows. */
  isNew = () => isEmpty() && !plan.started,
  tabs = createTabs<Visit>($("plans"), KEY, {
    text: () => shared().write(),
    outposts: () => JSON.stringify(rowsOf(plan, sources, result, madeIn)),
    empty: () => isEmpty(),
    emptyText(text) {
      try {
        const { places, outposts } = JSON.parse(text);
        return Array.isArray(places) && !places.length && !outposts?.length;
      } catch {
        // The page can't read it, but the person can have something in it.
        return false;
      }
    },
    fail: (message) => fail(message),
    named() {
      showWay();
      showDetails();
    },
    undoes: () => showActions(),
    leave() {
      const all = [JSON.stringify(plan), ...past, ...next];
      return {
        plan,
        files: [...files].filter(([k]) => all.some((t) => [k, k + "|"].some((q, i) => t.includes(i ? JSON.stringify(q).slice(0, -1) : JSON.stringify(q))))),
        past: past.splice(0),
        next: next.splice(0),
        open,
        chosen,
        detailed,
        later: later.splice(0),
        look: graph.look(),
      };
    },
    async enter(visit, text) {
      pick();
      summary = detailed = false;
      open = inside = undefined;
      if (visit) {
        await bringFrom(visit.files.map(([, f]) => f));
        putMissing(visit.plan, ...parsed(visit.past, visit.next));
        ({ open, chosen, detailed } = visit);
        later.push(...visit.later);
        change(() => mendLinks((plan = visit.plan), sources), false);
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
    // The views, and what is chosen and open, stay as they are.
    async renew(text, stale) {
      if (await fromFile(text, stale)) show();
    },
  });

// ---- Copy and paste ----
/** What is in the clipboard, as text. Thus it also goes to another plan, and to another window. */
interface Copied extends Clip {
  composer: 1;
  files: PlanFile[];
  /** The plan and the outpost that it is from. */
  from: string;
}
const levelNow = () => `${tabs.id()} ${open ?? ""}`;
/** The last copy, for the Paste button. A copy in one window goes to the others too, as with the keys. A preview of a pull request has its own. */
let copied: string | undefined;
const copies = new BroadcastChannel(`copies ${location.pathname}`);
copies.onmessage = ({ data }: MessageEvent<string>) => {
  copied = data;
  showActions();
};
const COPY = MAC ? "⌘C" : "Ctrl+C",
  CUT = MAC ? "⌘X" : "Ctrl+X",
  PASTE = MAC ? "⌘V" : "Ctrl+V";
const chosenIds = () => (chosen ? [chosen] : many);
/** All buttons beside Add, from the state of the page alone: Undo and Redo, what the person can do with what they chose in the view, and Paste. */
function showActions() {
  // The open outpost or blueprint is not in the view.
  const some = chosenIds().some((id) => id !== open && id !== inside),
    word = wires.length ? "Disconnect" : "Remove";
  $("undo").hidden = !past.length && !tabs.canUnclose();
  $("redo").hidden = !next.length;
  $("copy-chosen").hidden = !some;
  $("remove-chosen").hidden = !some && !wires.length;
  $("remove-chosen").lastElementChild!.textContent = word;
  $("paste").hidden = !copied;
  // Nobody can add something to a blueprint.
  $<HTMLButtonElement>("paste").disabled = !!inside;
  // On a phone, only the picture shows.
  for (const [id, name, key] of [
    ["copy-chosen", "Copy", COPY],
    ["remove-chosen", word, "Del"],
    ["paste", "Paste", PASTE],
  ]) {
    $(id).ariaLabel = name;
    $(id).title = `${name} (${key})`;
  }
}
/** What the person copies or cuts, in a few words. */
const copiedName = () => (chosen ? chosenText() : `${many.length} items`);
/** word is what the page says that it did. */
function copyChosen(word = "Copied") {
  const ids = chosenIds();
  if (!ids.length) return;
  const clip = copyOf(plan, ids),
    text: Copied = { composer: 1, from: levelNow(), ...clip, files: filesFor(clip.places) };
  copied = JSON.stringify(text);
  copies.postMessage(copied);
  showActions();
  say(`${word} ${copiedName()}`, 2000);
  return copied;
}
/** Tell something for a moment. */
let told = 0;
function say(text: string, time = 4000) {
  $("hint").textContent = text;
  $("hint").hidden = false;
  clearTimeout(told);
  told = window.setTimeout(() => ($("hint").hidden = true), time);
}
/** node is the middle of the new cards, if the person chose a place for them. With a joint, the copy is an outpost at the end of a connection that the person pulled. */
async function pasteText(text: string, node?: [number, number], joint?: { end: ItemEnd; drop: Drop }) {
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
  data = { ...data, ...mendParts(data) };
  const places = await withSources(data, plan, ...parsed(past, next));
  if (!places.length && !data.outposts.length) return;
  const add = () => {
    let bad: string | undefined;
    change(() => {
      const old = idsNow(),
        // In 3D, it goes to the outpost of the blueprint that it is for.
        level = joint?.drop.port ? byId(joint.end.id)?.in : open,
        top = paste(plan, { ...data, places }, level, newId),
        some = plan.places.filter((p) => !old.has(p.id));
      mendLinks(plan, sources);
      giveWork(plan, sources);
      // What goes in and out of the copy depends on its rates.
      result = work(plan, sources);
      if (joint) {
        const { end, drop } = joint,
          near = (waitingFor(end)[0] ?? meant(end)[0])?.at,
          to = drop.ground ?? (near && [near[0], near[2]]);
        bad = joinWith(end, top[0].id);
        if (to) putNear(some, to);
        if (drop.node) putEnd(top[0] as Outpost, end, drop.node);
        // The page knows a better place for its card then.
        else delete top[0].node;
      }
      toFree(plan, sources, result.copies, ...some);
      if (joint) {
        if (joint.drop.node) drawn();
      } else if (top.every((c) => c.node)) {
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
    });
    fail(bad);
  };
  withPlaces(add);
}
/** Move places, all by the same and on the grid, until their middle is at a point of the ground. */
function putNear(some: Place[], to: [number, number]) {
  const [x, z] = ([0, 2] as const).map((k, i) => {
    const all = some.map((p) => p.at[k]);
    return Math.round((to[i] - (Math.min(...all) + Math.max(...all)) / 2) / GRID) * GRID;
  });
  for (const p of some) p.at = [p.at[0] + x, p.at[1], p.at[2] + z];
}
/** Put the card of an outpost where a person let go of a connection, with its input or output for that at the pointer. */
function putEnd(o: Outpost, { item, out }: ItemEnd, [x, y]: [number, number]) {
  const row = [...tradeOf(plan, sources, result, o.id)[out ? "in" : "out"].keys()].indexOf(item);
  putCard(plan, sources, result, o, out ? x : x - CARD.w, y - CARD.head - CARD.row * (Math.max(0, row) + 0.5));
}
/** If the person writes in a field, marked a text or has a question open, the browser copies and pastes by itself. */
const FIELDS = "input:not([type=checkbox], [type=range]), select",
  isText = (e: Event) => !!document.querySelector("dialog[open]") || !!(e.target as Element).closest?.(`${FIELDS}, .chooser`) || !!getSelection()?.toString();
addEventListener("copy", (e) => {
  const text = isText(e) ? undefined : copyChosen();
  if (!text) return;
  e.clipboardData!.setData("text/plain", text);
  e.preventDefault();
});
addEventListener("cut", (e) => {
  const text = isText(e) ? undefined : copyChosen("Cut");
  if (!text) return;
  e.clipboardData!.setData("text/plain", text);
  e.preventDefault();
  removeAll(chosenIds());
});
addEventListener("paste", (e) => {
  if (!isText(e)) pasteText(e.clipboardData!.getData("text/plain"));
});
/** Copy without the keys. */
function copyByButton() {
  getSelection()?.removeAllRanges();
  copied = undefined;
  document.execCommand("copy");
  // A browser that copies nothing without a marked text.
  const text = copied ? undefined : copyChosen();
  if (text) navigator.clipboard?.writeText(text).catch(() => {});
}
/** On a phone, Paste shows only when nothing is chosen, and not below open details. */
function copyForPaste() {
  copyByButton();
  if (!$("paste").checkVisibility()) pressOn([]);
}
/** Remove what is chosen. */
function removeChosen() {
  if (wires.length) cut(wires);
  else removeAll(chosenIds());
}
/** The buttons do the same as the keys. */
const copyButtons = () => [
  keyed("Copy", COPY, copyForPaste, { id: "copy" }),
  keyed(
    "Cut",
    CUT,
    () => {
      const name = copiedName();
      copyByButton();
      if (!copied) return;
      removeAll(chosenIds());
      say(`Cut ${name}`, 2000);
    },
    { id: "cut" },
  ),
];

/** Put a blueprint beside all others. node is the place of its card, if the person chose one. */
function place(s: Source, node?: [number, number]) {
  change(() => {
    const boxes = plan.places.map((p) => space(p, sourceOf(p), result.copies[p.id].copies)),
      { w, l } = sizeOf(s),
      p: Place = {
        id: newId(plan.places),
        source: s.key,
        at: boxes.length ? [Math.min(...boxes.map((b) => b.min[0])) + w / 2, 0, Math.max(...boxes.map((b) => b.max[2])) + 8 + l / 2] : [w / 2, 0, l / 2],
        turns: 0,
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
/** How much a connection of the graph carries. */
const flowOf = (b: Bundle) => bundleFlow(b, result);
/** The blueprints that an end in the graph means. For the output of an outpost, it is what takes the item outside, and that can be nothing. */
function meant({ id, item, out }: ItemEnd): Place[] {
  if (id !== GATE.in && id !== GATE.out) return endsFor(plan, sources, result, id, item, out);
  const own = bundlesAt(plan, open).filter((b) => b.item === item && (id === GATE.in ? b.from : b.to) === id),
    ends = own.flatMap((b) => b.links).map((l) => byId(id === GATE.in ? l.from : l.to));
  // What comes to the input can wait there for something that takes it.
  return [...new Set(id === GATE.in ? [...ends, ...own.flatMap((b) => b.brings), ...bringersTo(plan, open, item)] : ends)];
}
/** The places that an input of an outpost goes to, while it is for no item yet. It is a row on the card of the outpost, or on its Input when it is open. */
const waitingFor = ({ id, port }: End): Place[] => {
  const any = anyOf(port);
  return any ? (anyInputs(plan, id === GATE.in ? open : id).get(any) ?? []) : [];
};
/** An end whose item is known. */
type ItemEnd = End & { item: Item };
/** What takes an item that goes to a card. An input of an outpost that is for no item yet is for this one from now on. */
function takersOf(end: ItemEnd): Place[] {
  const { id, item, port } = end,
    own = anyOf(port) ? [] : meant({ id, item, out: false });
  if (own.length || !outpostOf(plan, id)) return own;
  const fits = (some: Place[]) => some.filter((p) => takes(sourceOf(p), item)),
    key = anyOf(port) ?? [...anyInputs(plan, id)].find(([, some]) => fits(some).length)?.[0],
    to = key ? fits(waitingFor({ ...end, port: key.key })) : [];
  for (const p of to) nameInput(p, key!, item);
  return to;
}
/** Connect places with a card. An outpost where nothing takes the item gets a new input. This gives a reason if that can't be. */
function sendTo(from: Place[], end: ItemEnd, port?: Port, takers?: Place[]): string | undefined {
  const [waits] = waitingFor(end),
    to = takers ?? takersOf(end);
  let bad: string | undefined;
  if (!to.length && waits) return whyNotSunk(end.item, sourceOf(waits));
  if (!to.length && !from.length) return `Nothing brings ${end.item.name} here yet.`;
  if (!to.length && outpostOf(plan, end.id)) for (const p of from) bringTo(p, end.item, end.id);
  for (const p of from) for (const q of to) bad ??= connect(plan, sources, p, q, end.item, { from: port, to: portAt(end) });
  return bad;
}
/** The opening of an end that is an output of a Smart Splitter, or an input of a Priority Merger. */
const portAt = (end: End) => (end.port && byId(end.id) ? sourceOf(byId(end.id)).piece.ports.find((q) => q.id === end.port) : undefined);
/** The outputs of a card, with an own row for each item where one output lets several through. */
const outputsOf = (c: Card): Side[] =>
  c.outputs
    .filter((q) => !anyOf(q.port))
    .flatMap((q) => (!q.port || q.item ? [q] : itemsThrough(plan, byId(c.id), sideOf(q.port)!).map((item): Side => ({ ...q, item, name: item.name }))));
/** Add a blueprint at the end of a connection that the person pulled. */
function addAt(s: Source, end: End, drop: Drop) {
  const { id, item, out } = end;
  let bad: string | undefined;
  change(() => {
    const old = idsNow(),
      waits = waitingFor(end);
    // The input that was for no item yet is for this one from now on.
    if (item && out) for (const e of waits) nameInput(e, anyOf(end.port)!, item);
    const ends = item ? (out ? meant({ ...end, item }) : takersOf({ ...end, item })) : waits.length || !byId(id) ? waits : [byId(id)],
      toOutput = id === GATE.out,
      own = bundlesAt(plan, open).find((b) => b.item === item && (out ? b.from : b.to) === id),
      p = ends[0] ?? waits[0] ?? own?.sends[0] ?? own?.gets[0] ?? plan.places[0],
      level = drop.port ? p.in : open,
      q: Place = { id: newId(plan.places), source: s.key, at: p.at, turns: 0, ...(level && { in: level }) };
    plan.places.push(q);
    if (toOutput && item) sendOut(plan, q, item, open!);
    if (id === GATE.in) takeIn(plan, q, item ?? anyOf(end.port)!, open!);
    const port = drop.port ?? portAt(end);
    if (!item && id === GATE.in) bad = undefined;
    else if (!item && waits.length) for (const e of waits) bad ??= sendAll(plan, sources, q, e);
    else if (!item) bad = out ? sendAll(plan, sources, p, q, port?.id) : sendAll(plan, sources, q, p, undefined, port?.id);
    else for (const e of ends) bad = out ? connect(plan, sources, e, q, item, { from: port }) : connect(plan, sources, q, e, item, { to: port });
    if (drop.node) {
      // The input or the output of the new card comes to the pointer.
      const [x, y] = drop.node,
        i = [...s.piece.net.keys()].filter((k) => s.piece.net.get(k)! > 0 !== out).findIndex((k) => k === item);
      putCard(plan, sources, result, q, out ? x : x - CARD.w, y - CARD.head - CARD.row * (Math.max(0, i) + 0.5));
      drawn();
    }
    giveWork(plan, sources);
    // While the page works out the first order, it knows a better place there.
    if (drop.ground && plan.manual) snap(Object.assign(q, { at: [drop.ground[0], q.at[1], drop.ground[1]] } satisfies Partial<Place>), s);
    else settle(old, p, out ? 1 : -1);
    pick(q.id);
  });
  fail(bad);
}
/** Join two cards. If they are joined already, this takes the connection away. For a sink that takes any item, on is the output that the person let go on. */
function joinCards(end: End, other: string, at?: [number, number], on?: Item, port?: string): void {
  // An input of an outpost that is for no item yet.
  if (!end.item && (end.id === GATE.in || other === GATE.in)) return joinInput(end, other, at, on, port);
  // A belt from such an output brings all, also if the person lets go on the input of one item.
  if (!end.item && (!on || (end.out && isGeneralOutput(end.id, end.port))) && joinAll(end, other, port)) return;
  if (!end.item && end.out && end.port) return joinOutput(end, other, at!, on, port);
  if (!end.item && end.out) {
    // The same for an empty container, with the inputs of the other card.
    const items = cards.find((c) => c.id === other)!.inputs.filter((q) => q.item && !q.item.isFluid);
    if (on || items.length === 1) return joinCards({ ...end, item: on ?? items[0].item }, other, undefined, undefined, port);
    if (!items.length && outpostOf(plan, other)) return fail(`Connect what comes to the ${nameOf(end.id)} first.`);
    return items.length ? askForUser(end, at!, {}, undefined, other) : undefined;
  }
  if (!end.item) {
    // If the other card has more than one item for a sink, and the person let go on none of them, the person chooses.
    const to = sourceOf(byId(end.id) ?? waitingFor(end)[0]),
      items = outputsOf(cards.find((c) => c.id === other)!).filter(
        (q) => q.item && sinksIt(to, q.item) && !bundles.some((l) => l.item === q.item && l.from === other && l.to === end.id),
      );
    if (on) return items.some((q) => q.item === on) ? joinCards({ ...end, item: on }, other, undefined, undefined, port) : undefined;
    if (items.length === 1) return joinCards({ ...end, item: items[0].item }, other, undefined, undefined, port);
    return items.length ? askForAny(end.id, at!, {}, undefined, other, end.port) : undefined;
  }
  // From another output of a Smart Splitter, or to another input of a Priority Merger, it moves there.
  const here = { ...end, item: end.item },
    [start, goal] = startAndGoal(here, other, port),
    old = bundlesAt(plan, open).find((b) => b.from === start.id && b.to === goal.id && b.item === here.item),
    moves = (there?: string, now?: string) => !!there && there !== now;
  if (old && !moves(start.port, old.port) && !moves(goal.port, old.toPort)) return cut([old.id]);
  let bad: string | undefined;
  change(() => void (bad = joinWith(here, other, port)));
  fail(bad);
}
/** The two ends of a connection between an end and another card, in the direction of the item. */
function startAndGoal(here: ItemEnd, other: string, port?: string): [ItemEnd, ItemEnd] {
  const target = { id: other, item: here.item, out: !here.out, port };
  return here.out ? [here, target] : [target, here];
}
/** Connect an end with another card, as part of a change. This gives a reason if that can't be. */
function joinWith(here: ItemEnd, other: string, port?: string): string | undefined {
  const { item } = here,
    [start, goal] = startAndGoal(here, other, port);
  for (const p of waitingFor(start)) nameInput(p, anyOf(start.port)!, item);
  const a = meant({ id: start.id, item, out: true });
  if (goal.id === GATE.out) {
    for (const p of a) {
      if (p.source === SMART) {
        const side = outputFor(p, item, start.port);
        if (!side) return whyClosed(p, item, start.port);
        if (!p.rules?.[side]) setRule(plan, sources, p, side, firstRule(plan, sources, p, item));
      }
      sendOut(plan, p, item, open!);
    }
    return;
  }
  // An input for any item is for this one after the first look.
  const takers = takersOf(goal);
  if (start.id === GATE.in) for (const q of takers) takeIn(plan, q, item, open!);
  return sendTo(a, goal, portAt(start), takers);
}
/** Join a card with an input of the open outpost that is for no item yet. Away from the rows of the Input, this makes a new one. Joined again, it goes away. */
function joinInput(end: End, other: string, at?: [number, number], on?: Item, port?: string): void {
  const fromInput = end.id === GATE.in,
    [id, own, key] = fromInput ? [other, port, anyOf(end.port)] : [end.id, end.port, anyOf(port)];
  // An item at one of the ends is then also that of the other one.
  if (on) return joinCards({ ...end, item: on }, other, undefined, undefined, port);
  const p = byId(id),
    inner = waitingFor({ id, out: false, port: own ?? [...anyInputs(plan, id).keys()][0]?.key });
  if (p ? !isSink(sourceOf(p)) || isElevator(p.source) : !inner.length) {
    const items = cards.find((c) => c.id === id)!.inputs.filter((q) => q.item && !q.item.isFluid);
    if (items.length === 1) return joinCards({ ...end, item: items[0].item }, other, undefined, undefined, port);
    return items.length ? askForUser(end, at!, {}, undefined, other) : fail("Nothing comes to this input yet.");
  }
  const old = key && bundles.find((b) => b.from === GATE.in && b.to === id && b.item === key);
  if (old) return cut([old.id]);
  change(() => {
    const name = key ?? newAny(plan.places);
    if (p) return takeIn(plan, p, name, open!);
    for (const q of inner) {
      takeIn(plan, q, anyOf(own) ?? [...anyInputs(plan, id)].find(([, some]) => some.includes(q))![0], open!);
      if (key) nameInput(q, anyOf(own)!, key);
    }
  });
}
/** If a card only passes on what comes, and nothing comes yet. */
const isBare = (id: string) => !!byId(id) && passesOn(byId(id).source) && !sunkAt(plan, id).length;
/** If an output of a Smart Splitter is for no item of its own. As in the game, a belt there takes all that it lets through. */
function isGeneralOutput(id: string, port?: string) {
  const p = byId(id),
    side = p?.source === SMART && port ? sideOf(port) : undefined;
  return !!side && (!p.rules?.[side] || isGeneral(p.rules[side]));
}
/** Join a card that sends on all that comes, also later: one that has nothing yet, or such an output of a Smart Splitter. Joined again, it goes away. */
function joinAll(end: End, other: string, there?: string): boolean {
  const [from, to] = end.out ? [end.id, other] : [other, end.id],
    [port, into] = end.out ? [end.port, there] : [there, end.port];
  if (!(isBare(from) || isGeneralOutput(from, port))) return false;
  if (outpostOf(plan, to)) {
    // Without a row, it goes to the first input that is for no item yet.
    const inner = waitingFor({ id: to, out: false, port: into ?? [...anyInputs(plan, to).keys()][0]?.key });
    let bad: string | undefined;
    if (inner.length) change(() => inner.forEach((q) => (bad ??= sendAll(plan, sources, byId(from), q, port))));
    fail(bad);
    return !!inner.length;
  }
  if (!byId(to) || !isSink(sourceOf(byId(to)))) return false;
  const same = (l: { from: string; fromPort: string; to: string; toPort?: string }) =>
      l.from === from && l.to === to && (!port || l.fromPort === port) && (!into || l.toPort === into),
    old = plan.belts?.find(same),
    links = plan.links.filter(same);
  if (old || links.length) {
    change(() => {
      disconnect(plan, links);
      plan.belts = plan.belts?.filter((l) => l !== old);
    });
    return true;
  }
  let bad: string | undefined;
  change(() => void (bad = sendAll(plan, sources, byId(from), byId(to), port, into)));
  fail(bad);
  return true;
}
/** The start of the id of a line in the graph for a belt that carries nothing yet. */
const ALL = "all ";
/** Join an output of a Smart Splitter that has no rule for one item. */
function joinOutput(end: End, other: string, at: [number, number], on?: Item, port?: string) {
  if (on) return joinCards({ ...end, item: on }, other, undefined, undefined, port);
  const p = byId(end.id),
    side = sideOf(end.port!)!,
    to = cards.find((c) => c.id === other)!,
    came = itemsThrough(plan, p, side),
    fit = came.filter((i) => to.inputs.some((q) => q.item === i) || to.accepts?.(i)),
    needs = to.inputs.filter((q) => q.item && !q.item.isFluid),
    join = (items: Item[]) => {
      let bad: string | undefined;
      change(() => {
        for (const item of items) bad ??= sendTo([p], { id: other, item, out: false, port }, portAt(end));
      });
      fail(bad);
    };
  // The output of an outpost has an own row for each item, thus the person says which one goes there.
  if (other === GATE.out) {
    if (came.length < 2) return came.length ? joinCards({ ...end, item: came[0] }, other) : fail(`Connect what comes to the ${sourceOf(p).name} first.`);
    return openChooser(`Send to ${to.title}`, ...at, () => [
      { title: "", choices: came.map((item): Choice => ({ name: item.name, facts: () => ({}), run: () => joinCards({ ...end, item }, other) })) },
    ]);
  }
  if (fit.length === 1 || (p.rules?.[side] && fit.length)) return join(fit);
  if (needs.length === 1) return joinCards({ ...end, item: needs[0].item }, other);
  if (needs.length) askForUser(end, at, {}, undefined, other);
  else if (outpostOf(plan, other)) fail(`Connect what comes to the ${sourceOf(p).name} first.`);
}
/** Take connections of the graph away. Each one can stand for more than one between two outposts. */
function cut(ids: string[], level = open) {
  const all = bundlesAt(plan, level).filter((b) => ids.includes(b.id));
  wires = [];
  change(() => {
    if (plan.belts) plan.belts = plan.belts.filter((l) => !ids.includes(ALL + l.id));
    for (const { links, sends, gets, brings, item, to } of all) {
      disconnect(plan, links);
      for (const p of gets) leaveOut(plan, p, item, level!);
      for (const p of brings) takeBack(plan, p, item, level, to);
      for (const p of sends) keepIn(plan, p, item, level!);
      // Without a connection to the output, its rate has nothing to say.
      if (to === GATE.out && !bundlesAt(plan, level).some((b) => b.to === to && b.item === item)) setRate(plan, level!, item, true);
    }
  });
}
/** Choose blueprints and outposts. If the one does not show, this opens the outpost that has it. */
function pick(...ids: string[]) {
  chosen = ids.length === 1 ? ids[0] : undefined;
  many = ids.length > 1 ? ids : [];
  wires = [];
  joining = part = undefined;
}
/** Close the details. What the person chose stays, so that they can move it, but not if it is what the views show. */
function closeDetails() {
  summary = detailed = false;
  if (chosen && (chosen === inside || chosen === open)) pick();
  show();
}
/** The person pressed something in a view. This only chooses it. A press on nothing closes the details. */
function pressOn(ids: string[], way: string[] = []) {
  summary = false;
  pick(...ids);
  wires = way;
  show();
}
function goTo(id: string) {
  pick(id);
  if (inside || !shownAs(plan, id, open)) enter((byId(id) ?? outpostOf(plan, id))?.in);
  else show();
  graph.reveal();
}
/** Open an outpost, a blueprint, or the whole factory. */
function enter(id: string | undefined) {
  const p = id ? byId(id) : undefined;
  // Without its file, there is nothing to look at.
  if (p && sourceOf(p).missing) return askForFiles();
  inside = p?.id;
  if (p) {
    pick();
    summary = false;
  }
  open = p ? p.in : id;
  if (chosen && !shownAs(plan, chosen, open)) chosen = undefined;
  many = [];
  wires = [];
  joining = undefined;
  show();
  graph.fit();
}
/** Where the way back leads from the open blueprint or outpost. Nothing is the whole factory. */
const levelAbove = () => (inside ? open : outpostOf(plan, open)?.in);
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
    // It is not in the view any more. Only open details still show it.
    else if (!detailed && chosenIds().some((id) => ids.includes(id))) pick();
  });
}
/** The tab of the list that was open last. The browser remembers it. */
const ADD_TAB = KEY + " add";
let addTab = [MACHINERY, ALTERNATES, LOGISTICS, BLUEPRINTS, OUTPOSTS].find((t) => t === setting(ADD_TAB)) ?? MACHINERY;
/** The tabs of all lists with things to add. They open at the same one. */
const addTabs = (): Tabs => ({
  list: [
    {
      title: MACHINERY,
      parts: [
        { part: MACHINERY, name: "Base" },
        { part: ALTERNATES, name: "Alternate" },
      ],
    },
    { title: LOGISTICS, parts: [{ part: LOGISTICS, name: LOGISTICS }] },
    {
      title: "Blueprints and outposts",
      // Both are one card with others in it.
      hidden: true,
      parts: [
        { part: BLUEPRINTS, name: BLUEPRINTS },
        { part: OUTPOSTS, name: OUTPOSTS },
      ],
    },
  ],
  open: addTab,
  opened: (part) => keepSetting(ADD_TAB, (addTab = part)),
  note: plan.unlocked && { text: "What is locked is not in this list.", button: "Unlocks", run: showUnlocks },
});
/** Ask which blueprint or machine goes at the end of a connection. */
function askFor(ends: End[], at: [number, number], drop: Drop, closed?: () => void) {
  if (!ends[0].item) {
    const [end] = ends,
      side = end.out && end.port && sideOf(end.port),
      came = side ? itemsThrough(plan, byId(end.id), side) : [];
    // At an output of a Smart Splitter, it is one of the items that come in.
    if (came.length)
      return askFor(
        came.map((item) => ({ ...end, item })),
        at,
        drop,
        closed,
      );
    return end.out ? askForUser(end, at, drop, closed) : askForAny(end.id, at, drop, closed, undefined, end.port);
  }
  const named = ends.filter((e): e is ItemEnd => !!e.item),
    { out } = named[0],
    many = named.length > 1,
    names = named.map((e) => e.item.name).join(" or "),
    from = named[0].port ?? drop.port?.id,
    /** What takes any item gets all that such an output lets through. A machine gets only its own item. */
    whole: End | undefined = out && isGeneralOutput(named[0].id, from) ? { id: named[0].id, out, port: from } : undefined;
  // To read the other plans takes time, thus only once for each list.
  let outposts: Group[] | undefined;
  openChooser(
    out ? `Send ${names} to` : `Get ${names} from`,
    ...at,
    () => {
      const here: Choice[] = [],
        // The few that fit can have alternate recipes too, without a search.
        everything = allOffers(false, true),
        offers: (Offer & { end: End })[] = [];
      for (const e of named) {
        // A person can find these by all of their items, because the list has only what fits.
        const add = (o: Offer) => {
          const all = o.kind === "sink" ? whole : undefined;
          // The name of a container does not say which of the items goes there.
          if (many && !all && o.kind === "sink") o = { ...o, facts: () => ({ needs: e.item.name }) };
          if (all && offers.some((q) => q.end === all && q.name === o.name)) return;
          offers.push({ ...o, end: all ?? e, words: [o.words, ...[...o.source().piece.net.keys()].map((i) => i.name)].join("\n") });
        };
        offersFor(everything, e.item, out).forEach(add);
        const self = shownAs(plan, e.id, open) ?? e.id;
        for (const card of cards) {
          if (
            card.id === self ||
            (card.kind === "gate" && (self === GATE.in || self === GATE.out)) ||
            !((out ? card.inputs : card.outputs).some((q) => q.item === e.item) || (out ? card.accepts : card.gives)?.(e.item))
          )
            continue;
          if (bundles.some((l) => l.item === e.item && l[out ? "from" : "to"] === self && l[out ? "to" : "from"] === card.id)) continue;
          if (whole && card.kind === "sink") {
            if (e === named[0] || !named.slice(0, named.indexOf(e)).some((q) => card.accepts?.(q.item)))
              here.push({ name: card.title, icon: () => iconAt(card.id), facts: () => ({ needs: GENERAL.any }), run: () => void joinAll(whole, card.id) });
          } else here.push({ name: card.title, icon: () => iconAt(card.id), facts: () => ({ needs: many ? e.item.name : undefined }), run: () => joinCards(e, card.id) });
        }
      }
      outposts ??= outpostsFor(drop, (net) => named.find((e) => (net.get(e.item) ?? 0) * (out ? -1 : 1) > 0));
      return [{ title: "Connect to", choices: here, above: true }, ...groupsOf(offers, (o) => addAt(o.source(), o.end, drop)), ...outposts];
    },
    closed,
    addTabs(),
  );
}
/** The icon of a card to connect to. A machine has the one of its building, as in the rows below. An outpost has none. */
function iconAt(id: string) {
  const p = byId(id);
  return p && (machineOf(p.source)?.type ?? iconIn(sourceOf(p)));
}
/** What an offer makes that a sink takes, its main product first. */
function feeds(o: Offer, to: Source) {
  const made = () => {
    const s = o.source(),
      main = mainItem(s);
    return [...(main ? [main] : []), ...[...s.piece.net.keys()].filter((i) => i !== main && s.piece.net.get(i)! > 0)];
  };
  return (o.makes ?? made()).find((i) => sinksIt(to, i));
}
/** Ask what goes to a sink, with all that makes something for it. With from, only the outputs of that card. */
function askForAny(id: string, at: [number, number], drop: Drop, closed?: () => void, from?: string, into?: string) {
  const to = sourceOf(byId(id) ?? waitingFor({ id, out: false, port: into })[0]);
  let outposts: Group[] | undefined;
  openChooser(
    `Send to ${nameOf(id)}`,
    ...at,
    (searching) => {
      const here = cards.flatMap((card) =>
          from && card.id !== from
            ? []
            : isBare(card.id) && card.id !== id && !from
              ? [{ name: card.title, icon: () => iconAt(card.id), facts: () => ({ makes: ANY.name }), run: () => void joinAll({ id, out: false, port: into }, card.id) }]
              : outputsOf(card)
                  .filter(({ item }) => item && sinksIt(to, item) && !bundles.some((l) => l.item === item && l.from === card.id && l.to === id))
                  .map(({ item, name, port }): Choice => ({
                    name: card.title,
                    icon: () => iconAt(card.id),
                    words: name,
                    facts: () => ({ makes: name }),
                    run: () => joinCards({ id, item, out: false, port: into }, card.id, undefined, undefined, port),
                  }))
                  // Nothing comes there yet, thus this is a new input.
                  .concat(
                    card.id === GATE.in && !from
                      ? { name: card.title, words: ANY.name, facts: () => ({ makes: ANY.name }), run: () => joinCards({ id, out: false, port: into }, card.id) }
                      : [],
                  ),
        ),
        offers = from
          ? []
          : allOffers(searching)
              .filter((o) => (o.kind === "sink" ? passesOn(o.source().key) : feeds(o, to)))
              // A person can find a blueprint by all of its items too.
              .map((o) => (o.makes || o.kind === "sink" ? o : { ...o, words: [o.words, ...[...o.source().piece.net.keys()].map((i) => i.name)].join("\n") }));
      return [
        { title: "Connect to", choices: here, above: true },
        ...groupsOf(offers, (o) => {
          addAt(o.source(), { id, item: o.kind === "sink" ? undefined : feeds(o, to), out: false, port: into }, drop);
        }),
        ...(from
          ? []
          : (outposts ??= outpostsFor(drop, (net) => {
              const main = mainOutput(net),
                item = [...(main ? [main] : []), ...net.keys()].find((i) => net.get(i)! > 0 && sinksIt(to, i));
              return item && { id, item, out: false, port: into };
            }))),
      ];
    },
    closed,
    from ? undefined : addTabs(),
  );
}
/** The first item of an offer that a container can bring to it. */
const wants = (o: Offer) => (o.needs ?? [...o.source().piece.net].flatMap(([i, v]) => (v < 0 ? [i] : []))).find((i) => !i.isFluid);
/** Ask where an empty container brings something, with all that needs parts. With to, only the inputs of that card. */
function askForUser(end: End, at: [number, number], drop: Drop, closed?: () => void, to?: string) {
  let outposts: Group[] | undefined;
  openChooser(
    `Send from ${end.id === GATE.in ? "Input" : nameOf(end.id)} to`,
    ...at,
    (searching) => {
      const isAnything = end.id === GATE.in || isBare(end.id),
        here = cards.flatMap((card) =>
          card.id === end.id || (to && card.id !== to)
            ? []
            : !to && isAnything && card.kind === "sink"
              ? [{ name: card.title, facts: () => ({ needs: ANY.name }), run: () => joinCards(end, card.id) }]
              : card.inputs
                  .filter(({ item }) => item && !item.isFluid)
                  .map(({ item, name }): Choice => ({ name: card.title, words: name, facts: () => ({ needs: name }), run: () => joinCards({ ...end, item }, card.id) })),
        ),
        offers = to ? [] : allOffers(searching).filter((o) => (o.kind === "sink" ? isAnything : wants(o)));
      return [
        { title: "Connect to", choices: here, above: true },
        ...groupsOf(offers, (o) => addAt(o.source(), { ...end, item: o.kind === "sink" ? undefined : wants(o) }, drop)),
        ...(to
          ? []
          : (outposts ??= outpostsFor(drop, (net) => {
              const item = [...net.keys()].find((i) => net.get(i)! < 0 && !i.isFluid);
              return item && { ...end, item };
            }))),
      ];
    },
    closed,
    to ? undefined : addTabs(),
  );
}
/** The names of what the person copied. */
const copiedText = (text: string) => {
  const { places, outposts } = JSON.parse(text) as Copied;
  return [...outposts, ...places].filter((q) => !q.in).map((q) => ("name" in q ? q.name : (sources.get(q.source)?.name ?? ""))).filter(Boolean).join(", "); // prettier-ignore
};
/** What goes in (below 0) and out of an outpost. */
type Net = ReadonlyMap<Item, number>;
/** The outposts of all plans. A press adds a copy, with all that is in it. At the end of a connection, only those that fit show. */
function outpostGroups(add: (copy: string, net: Net) => void, fits: (net: Net) => boolean = () => true): Group[] {
  const isOpen = (key: string) => {
      const s = key === SINK ? sink() : takesParts(key) ? storage(key) : (sources.get(key) ?? mine(key) ?? machine(key));
      // Of a file that is not here, nobody knows what it needs. The copy then says it.
      return !s || canUse(plan, ...toUnlock(s));
    },
    group = (title: string, rows: OutpostRow[], clip: (id: string) => Clip & { files: PlanFile[] }): Group => ({
      part: OUTPOSTS,
      title,
      choices: rows
        .map((o) => ({ o, net: new Map((o.net ?? []).map(([key, v]) => [Item.of(key), v])) }))
        .filter(({ o, net }) => fits(net) && (!plan.unlocked || o.sources.every(isOpen)))
        .map(({ o, net }) => {
          const main = mainOutput(net),
            namesOf = (sign: number) =>
              [...net.keys()]
                .filter((i) => net.get(i)! * sign > 0)
                .sort((a, b) => +(b === main) - +(a === main))
                .map((i) => i.name)
                .join(" + ");
          return {
            name: o.name,
            icon: () => main?.key,
            tone: o.color,
            line: o.root,
            path: o.path,
            words: [[...o.path, o.name].join(" / "), ...[...net.keys()].map((i) => i.name)].join("\n"),
            facts: () => (o.sources.length ? { needs: namesOf(-1), makes: namesOf(1) } : { needs: "Empty" }),
            run: () => add(JSON.stringify({ composer: 1, from: "", ...clip(o.id) } satisfies Copied), net),
          };
        }),
    });
  return [
    group(tabs.name(), rowsOf(plan, sources, result, madeIn), (id) => {
      const clip = copyOf(plan, [id]);
      return { ...clip, files: filesFor(clip.places) };
    }),
    ...tabs.others().map(({ name, text, outposts }) => group(name, keptRows(text, outposts), (id) => clipFrom(text, id))),
  ].filter((g) => g.choices.length);
}
/** The outposts for the end of a connection. joint finds the item of an outpost that goes there or comes from there. */
const outpostsFor = (drop: Drop, joint: (net: Net) => ItemEnd | undefined) =>
  outpostGroups(
    (copy, net) => void pasteText(copy, undefined, { end: joint(net)!, drop }),
    (net) => !!joint(net),
  );
/** Ask what to add where the person pressed, or with no place for its card. */
function askAny(at: [number, number], node?: [number, number], button?: HTMLElement) {
  // Nobody can add something to a blueprint.
  if (inside) enter(open);
  const corner = (dy: number): [number, number] | undefined => node && [Math.round(node[0] - CARD.w / 2), Math.round(node[1] - dy)],
    newOutpost = () =>
      change(() => {
        pick(addOutpost(plan, open, corner(CARD.head / 2)).id);
        if (node) drawn();
      });
  // To read the other plans takes time, thus only once for each list.
  let outposts: Group[] | undefined;
  openChooser(
    // In an open outpost, it goes in there.
    `Add to ${outpostOf(plan, open)?.name ?? tabs.name()}`,
    ...at,
    (searching) => {
      return [
        ...(copied ? [{ part: "Copied", title: "", choices: [{ name: "Paste", facts: () => ({ needs: copiedText(copied!) }), run: () => void pasteText(copied!, node) }] }] : []),
        ...groupsOf(allOffers(searching), (o) => place(o.source(), corner(65))),
        { part: OUTPOSTS, title: "", choices: [{ name: "New outpost", facts: () => ({ needs: "A nested group of buildings" }), run: newOutpost }] },
        ...(outposts ??= outpostGroups((copy) => void pasteText(copy, node))),
      ];
    },
    undefined,
    {
      ...addTabs(),
      head: { part: BLUEPRINTS, element: $("load") },
      button,
    },
  );
}
function addFromList() {
  askAny([0, 0], undefined, $("add"));
}
function removePlace(id: string, feeders: boolean) {
  change(() => remove(plan, [id, ...(feeders ? onlyFor(plan, sources, id).map((p) => p.id) : [])]));
}
/** All blueprints that the plan can add for an item. */
function candidates(item: Item): Source[] {
  // On a normal node. The details can change that.
  const isOpen = (s: Source) => canUse(plan, ...toUnlock(s));
  const ground = RAW.includes(item) ? [mine(mineKey(item))!].filter(isOpen) : [];
  const own = makersOf(item, ownSources()).filter(isOpen);
  const examples = (example?.EXAMPLES ?? [])
    .filter((g) => g.full)
    .map((g) => ({ g, s: fromExample(g.id)! }))
    .filter(({ s }) => isOpen(s));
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
/** The best one that is not an alternate, because a person has to find those first. */
const standardBlueprint = (item: Item) => {
  const s = candidates(item)[0];
  return s && example?.EXAMPLES.find((g) => "example:" + g.id === s.key)?.alt ? undefined : s;
};
const standardMachine = (item: Item) => {
  const usual = usualMachine(item, (m) => canUse(plan, m));
  if (!RAW.includes(item)) return usual && machine(machineKey(usual));
  return canUse(plan, mineOf(mineKey(item))!.machine) ? mine(mineKey(item)) : undefined;
};
/** What to add for all that a place needs: machines for a machine and a Space Elevator, and blueprints for a blueprint. */
const standardFor = (p: Place) => (machineOf(p.source) || isElevator(p.source) ? standardMachine : standardBlueprint);

// ---- The 3D view ----
/** The mark of a belt or a pipe for a rate, with the fastest belt of the plan. */
const markOn = (rate: number, pipe: boolean) => beltMark(rate, pipe, fastest(plan));
/** What to build, by its name: how many of each building, and how many metres of each belt and each pipe, such as "Belt Mk.2". */
type Parts = Map<string, number>;
const lineKey = (pipe: boolean, mark: number) => `${pipe ? "Pipe" : "Belt"} Mk.${mark}`,
  addPart = (to: Parts, key: string, n: number) => to.set(key, (to.get(key) ?? 0) + n),
  layers = Object.keys(LAYERS),
  /** The place of each part in the lists: the machines first, and the floors and the walls last. */
  ranks = new Map([["Hypertube", 2.5]]),
  /** The building of each part that has an icon. */
  typeOf = new Map([["Hypertube", "PipeHyper"]]),
  rankOf = (key: string) => ranks.get(key) ?? (key.startsWith("Pipe Mk") ? 2 : 1),
  addBuilding = (to: Parts, type: string, n = 1) => {
    const { name, layer } = kindOf(type);
    ranks.set(name, layers.indexOf(layer));
    if (hasIcon(type)) typeOf.set(name, type);
    addPart(to, name, n);
  };
const shapes = new Map<string, THREE.Object3D>(),
  /** The belts in each shape, for the items on them. */
  belts = new Map<string, Vec3[][]>(),
  /** The parts of a shape, and what they cost. */
  partsOf = new Map<string, Parts>(),
  costs = new Map<string, Costs>();
/** The models of a blueprint, with each set of marks, are made again when its file changes. */
const forgetShapes = (source: string) => [...shapes.keys()].filter((k) => k === source || k.startsWith(source + " ")).forEach((k) => shapes.delete(k));
/** The model of a blueprint, for all copies with the same belts. */
const shapeOf = (p: Place, s: Source, marks: Map<string, number>) =>
  shapeAs([s.key, ...marks, ...(p.turned ?? []), ...((p.rules ?? p.priorities) ? [JSON.stringify(p.rules ?? p.priorities)] : [])].join(" "), () =>
    withPriorities(
      withRules(
        turnedOf(p, s).withMarks((b) => marks.get(b.id), { exact: true }),
        p.rules,
      ),
      p.priorities,
    ),
  );
/** A mine has the belt that its row needs, and nothing comes from before its first node. */
const mineShapeOf = (s: Source, mark: number, ends: { first: boolean; back: boolean; front: boolean }) =>
  shapeAs([s.key, mark, ...Object.values(ends)].join(" "), () => mineShape(s.factory, mark, ends));
/** Each opening of a machine has the belt or the pipe that its row needs. */
const machineShapeOf = (p: Place, s: Source, marks: Record<string, number>, first: boolean, last: boolean) =>
  shapeAs([s.key, ...Object.values(marks), first, last, ...(p.turned ?? [])].join(" "), () => machineShape(turnedOf(p, s), marks, first, last, p.turned));
function shapeAs(key: string, make: () => Factory) {
  let g = shapes.get(key)!;
  if (!g) {
    const m = new Model(document.createElement("div"));
    const factory = make(),
      own: Parts = new Map();
    factory.draw(m);
    for (const b of factory.buildings) {
      if (b instanceof Belt || b instanceof Pipe || b instanceof Lift)
        addPart(own, lineKey(b instanceof Pipe, b.mark), pathLength(b instanceof Lift ? [[0, 0, 0], b.top] : b.path));
      else if (kindOf(b.type).shape.is !== "wire") addBuilding(own, b.type);
    }
    partsOf.set(key, own);
    costs.set(key, costsOfFactory(factory));
    // The items of all copies are one part, thus they are not in the shape of one.
    m.items.forEach((i) => i.o.removeFromParent());
    belts.set(
      key,
      m.items.flatMap((i) => i.paths),
    );
    g = m.root;
    shapes.set(key, g);
  }
  return { g, belts: belts.get(key)!, parts: partsOf.get(key)!, cost: costs.get(key)! };
}
/** The model of each copy of a place. Its belts are as fast as its place in the row needs. */
function shapesOf(p: Place, s: Source) {
  const { copies, speed } = result.copies[p.id],
    n = Math.max(1, copies),
    stack = stackOf(p, s, copies),
    rate = new Map(s.piece.ports.map((port) => [port, rateAt(plan, p, s, port, result) / n])),
    mine = mineOf(s.key);
  if (mine?.nodes) {
    const { item, nodes } = mine,
      { pipes, back } = p,
      size = s.piece.space.max,
      shape = shapeAs([s.key, pipes, speed, !!back].join(" "), () => wellFactory(s.name, item, nodes, size, { pipes, speed, back }));
    return () => shape;
  }
  if (mine) {
    const mark = markOn(stack.columns * speed * Math.max(0, ...s.piece.net.values()), mine.item.isFluid),
      back = !!p.back,
      isLast = (i: number) => i === n - 1 || (i + 1) % stack.columns === 0,
      isFirst = (i: number) => i % stack.columns === 0;
    // Nothing comes to the first node from another one of its row. At the other end, the row is the other way round.
    return (i: number) => mineShapeOf(s, mark, { first: back ? isLast(i) : isFirst(i), back, front: inFront(p, n) && (back ? isFirst(i) : isLast(i)) });
  }
  if (passesOn(p.source)) {
    // Each belt has the mark for what goes through its opening, and the lift for what goes to the depot on top.
    const own = sourceOf(p),
      rates = own.piece.ports.map((port) => ({ at: port.at, rate: rateAt(plan, p, own, port, result) })),
      up = plan.links.reduce((sum, l) => sum + (l.from === p.id && stacked(plan).has(byId(l.to)) ? (result.flows[l.id] ?? 0) : 0), 0),
      shape = shapeOf(
        p,
        s,
        new Map(
          s.factory.buildings.flatMap((b): [string, number][] => {
            if (b instanceof Lift) return [[b.id, markOn(up, false)]];
            // One of the ends of the belt is at the opening.
            const ends = b instanceof Line && [b.path[0], b.path.at(-1)!].map((q) => q.map((v, k) => v + b.position[k]).join());
            return ends ? [[b.id, markOn(rates.find((q) => ends.includes(q.at.join()))?.rate ?? 0, false)]] : [];
          }),
        ),
      );
    return () => shape;
  }
  if (isElevator(s.key)) {
    const shape = shapeOf(p, s, new Map(s.piece.ports.map((port) => [port.end[0], markOn(rateAt(plan, p, s, port, result), false)])));
    return () => shape;
  }
  if (s.key === SINK || takesParts(s.key)) {
    const most = Math.max(...[result.flows, result.full].map((flows) => plan.links.reduce((sum, l) => sum + (l.to === p.id ? (flows[l.id] ?? 0) : 0), 0))),
      mark = markOn((most / n) * stack.columns, false),
      shape = shapeOf(p, s, new Map(s.factory.buildings.flatMap((b) => (b instanceof Line || b instanceof Lift ? [[b.id, mark]] : []))));
    return () => shape;
  }
  const machine = !!machineOf(s.key),
    inner = machine ? undefined : innerMarks(s, (port) => itemAt(plan, p, s, port), speed, fastest(plan));
  return (i: number) => {
    if (inner) return shapeOf(p, s, new Map([...inner, ...marksIn(s, stack, i, (port) => rate.get(port)!, fastest(plan))]));
    const column = i % stack.columns,
      marks = Object.fromEntries(s.piece.ports.map((q) => [q.id, markOn(rate.get(q)! * stack.carries(q, i), q.pipe)]));
    return machineShapeOf(p, s, marks, !column, column === stack.columns - 1 || i === n - 1);
  };
}
/** What to build: everything, what the blueprints bring, and what a person adds to them by hand. */
interface PartList {
  all: Parts;
  inside: Parts;
  added: Parts;
  cost: Record<"all" | "inside" | "added", Costs>;
}
/** The parts of some places, and of the connections and the resource lines between them. */
function partsFor(places: Place[], own: Strand[] = []): PartList {
  const inside: Parts = new Map(),
    added: Parts = new Map(),
    cost = { all: noCosts(), inside: noCosts(), added: noCosts() },
    /** What a person builds beside the blueprints. */
    build = (type: string, n = 1) => {
      addBuilding(added, type, n);
      addCosts(cost.added, costsOfType(type), n);
    },
    lay = (pipe: boolean, mark: number, path: Vec3[]) => {
      addPart(added, lineKey(pipe, mark), pathLength(path));
      addCosts(cost.added, costsOfLine(pipe, mark, path));
    },
    split = (pipe: boolean, type: string, n = 1) => build(pipe ? "PipelineJunction_Cross" : type, n);
  for (const { p, s } of bodies(places)) {
    const { copies } = result.copies[p.id];
    if (!copies) continue;
    const stack = stackOf(p, s, copies),
      shapeAt = shapesOf(p, s),
      rate = (port: Port) => rateAt(plan, p, s, port, result),
      { w, l } = sizeOf(s),
      tiles = (m: number) => Math.ceil(m / 8 - 1e-6);
    // A single machine is in no blueprint.
    for (let i = 0; i < copies; i++) {
      const shape = shapeAt(i);
      for (const [key, n] of shape.parts) addPart(isSingle(p) ? added : inside, key, n);
      addCosts(isSingle(p) ? cost.added : cost.inside, shape.cost);
    }
    for (const { port, path, copies: behind } of stack.joins(lanesIn(s))) lay(port.pipe, markOn((rate(port) / copies) * behind, port.pipe), path);
    for (const { port, parts, joints, holes } of stack.feeds) {
      for (const { path, share } of parts) lay(port.pipe, markOn(rate(port) * share, port.pipe), path);
      if (joints.length) split(port.pipe, port.out ? "ConveyorAttachmentMerger" : "ConveyorAttachmentSplitter", joints.length);
      if (holes.length) build("FoundationPassthrough_Pipe", holes.length);
    }
    // The floor of a blueprint without one, and the part in front of its rows, where the lines between the rows are.
    const front = new Set(stack.feeds.filter((f) => f.line).map((f) => f.port.at[2] > (s.piece.space.min[2] + s.piece.space.max[2]) / 2)).size,
      floor = tiles(w * stack.columns) * (front + (s.piece.floorBelow ? tiles(l * stack.rows) : 0)) * stack.floors;
    if (floor) build("Foundation_8x1_01", floor);
  }
  const ids = new Set(own.map((l) => l.id)),
    ours = (links: string[]) => links.some((id) => ids.has(id));
  for (const { path, pipe, rate } of linesBetween(own)) lay(pipe, markOn(rate, pipe), path);
  /** If a Smart Splitter is there, in place of a splitter. */
  const sorted = (at: Vec3) => sorters.some((q) => sameSpot(q.at, at));
  for (const q of splits) if (ours(q.links) && !sorted(q.at)) split(q.item.isFluid, q.merges ? "ConveyorAttachmentMerger" : "ConveyorAttachmentSplitter");
  for (const q of joins) if (ours([...q.first, ...q.rest])) split(q.pipe, "ConveyorAttachmentMergerPriority");
  for (const q of sorters) if (ours(q.branches.flatMap((b) => b.links))) build(SORTER_TYPE[q.type]);
  for (const s of resourceLines) {
    if (!ours(s.links)) continue;
    build("Foundation_8x1_01", foundationsOf(s));
    addPart(added, "Hypertube", s.length);
    addCosts(cost.added, costsOfTube(s.length));
    build("PowerPoleMk1", pointsAlong(s.path, POLE).length);
  }
  const all = new Map(inside);
  for (const [key, n] of added) addPart(all, key, n);
  addCosts(cost.all, cost.inside);
  addCosts(cost.all, cost.added);
  return { all, inside, added, cost };
}
/** A part of a belt or a pipe between the places. */
interface Stretch {
  path: Vec3[];
  /** The strands that use it. */
  links: string[];
  pipe: boolean;
  /** What all of them carry together, and the most that they carry, now or when the storage is full. */
  now: number;
  rate: number;
}
/** What a strand carries, if its connection carries this. */
const partOf = (l: Strand, flows: Record<string, number>) => (result.flows[l.of] > 0 ? (l.flow / result.flows[l.of]) * (flows[l.of] ?? 0) : l.id === l.of ? (flows[l.of] ?? 0) : 0);
let stretched: { ways: typeof ways; list: Stretch[] } | undefined;
/** The parts that some strands use, with what the others carry on them too: the model and the lists need the belt that carries it all. */
function linesBetween(own: Iterable<Strand>): Stretch[] {
  if (stretched?.ways !== ways) {
    const known = new Map(strands.map((l) => [l.id, l]));
    stretched = {
      ways,
      list: stretches(
        ways,
        [...splits, ...joins].map((n) => n.at),
      ).map(({ path, links }) => ({
        path,
        links,
        pipe: known.get(links[0])!.item.isFluid,
        now: links.reduce((sum, id) => sum + known.get(id)!.flow, 0),
        // It must also carry what comes when the storage is full.
        rate: Math.max(...[result.flows, result.full].map((flows) => links.reduce((sum, id) => sum + partOf(known.get(id)!, flows), 0))),
      })),
    };
  }
  const ids = new Set([...own].map((l) => l.id));
  return stretched.list.filter(({ links }) => links.some((id) => ids.has(id)));
}
/** The name of a part, with its icon. A belt or a pipe has its color in the 3D view. */
const partName = (key: string): Child => {
  if (!isLine(key)) return pictured(typeOf.get(key), key);
  const mark = +key.slice(-1),
    swatch = el("i", { className: "swatch" });
  swatch.style.background = cssColor((key.startsWith("Pipe") ? Pipe : Belt).materialFor(mark).color.getHex());
  return el("span", {}, swatch, key);
};
const isLine = (key: string) => /^(Belt|Pipe) Mk\.\d$/.test(key);
function partRows(id: string, parts: Parts, hidden = false): Node {
  const rows = [...parts].filter(([, n]) => n > 0.5).sort(([a], [b]) => rankOf(a) - rankOf(b) || a.localeCompare(b));
  return el(
    "div",
    { id, className: "lines", hidden },
    rows.length
      ? ul(rows.map(([key, n]) => [partName(key), numberFormat(Math.round(n)) + (isLine(key) || key === "Hypertube" ? " m" : "")]))
      : el("p", { className: "soft" }, "None."),
  );
}
/** The items that some buildings cost, with the most of one first. */
function costRows({ items, unknown }: Costs): Node[] {
  const rows = [...items].filter(([, n]) => n > 0.5).sort(([a, n], [b, m]) => m - n || a.name.localeCompare(b.name));
  if (!rows.length && !unknown.size) return [];
  return [
    el("h3", {}, "Cost"),
    el("div", { id: "cost", className: "lines" }, ul(rows.map(([item, n]) => [itemName(item), numberFormat(Math.round(n))]))),
    ...(unknown.size ? [el("p", { className: "soft", id: "no-cost" }, `Without ${[...unknown].sort().join(", ")}, because the page does not know that cost.`)] : []),
  ];
}
/** Which buildings the list has, and the cost. The choice stays for the next blueprint too. */
const GROUPS = ["All", "Blueprints", "Other"] as const;
let group: (typeof GROUPS)[number] = "All";
/** All buildings, those in the blueprints, and the others. Without a blueprint, a person builds all of them by hand. */
function partLists(places: Place[], own?: Strand[]): Node[] {
  const { all, inside, added, cost } = partsFor(places, own);
  if (!all.size) return [];
  const title = el("h3", {}, "Buildings");
  if (!places.some((p) => !isSingle(p) && result.copies[p.id].copies)) return [title, partRows("all-buildings", all), ...costRows(cost.all)];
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
    ...costRows(cost[group === "Blueprints" ? "inside" : group === "Other" ? "added" : "all"]),
  ];
}
const GROUND = new THREE.LineBasicMaterial({ color: 0x3a3c45 }),
  PICKED = new THREE.LineBasicMaterial({ color: 0xfa9549 }),
  /** The blue of the blueprints in the graph, brighter for a thin line. */
  BLUEPRINT = new THREE.LineBasicMaterial({ color: 0x5b9bdc }),
  mark = (color: number) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }),
  MARK = { in: mark(0x6fb1ff), out: mark(0xfa9549), fits: mark(0xffffff) },
  BALL = new THREE.SphereGeometry(1, 16, 12);
let balls: { place: string; port: Port; at: THREE.Vector3; r: number }[] = [],
  groups = new Map<string, THREE.Object3D>(),
  areas: { id: string; box: THREE.Box3; parts: THREE.Object3D[] }[] = [];
const FLOOR = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  AREA_ON = new THREE.MeshBasicMaterial({ color: 0x3d3327, depthWrite: false }),
  areaLooks = new Map<string, { floor: THREE.Material; edge: THREE.LineBasicMaterial }>(),
  /** How the ground of an outpost looks with its color. */
  areaOf = (color: string) => {
    if (!areaLooks.has(color))
      areaLooks.set(color, {
        floor: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x26272d).lerp(new THREE.Color(color), 0.35), depthWrite: false }),
        edge: new THREE.LineBasicMaterial({ color }),
      });
    return areaLooks.get(color)!;
  };

function ground(root: THREE.Object3D, x0: number, x1: number, z0: number, z1: number) {
  const p: number[] = [],
    size = Math.max(x1 - x0, z1 - z0),
    step = size > 800 ? 32 * Math.ceil(size / 32_000) : 8;
  for (let x = x0; x <= x1; x += step) p.push(x, 0, z0, x, 0, z1);
  for (let z = z0; z <= z1; z += step) p.push(x0, 0, z, x1, 0, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  root.add(new THREE.LineSegments(g, GROUND));
}
/** The space of blueprints in the 3D view. */
const all = (places = placesIn(plan, open)) => {
  const b = new THREE.Box3();
  for (const { p, s } of bodies(places)) {
    const { min, max } = space(p, s, result.copies[p.id].copies);
    b.expandByPoint(new THREE.Vector3(...min)).expandByPoint(new THREE.Vector3(...max));
  }
  return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-32, 0, -32), new THREE.Vector3(32, 16, 32)) : b;
};
/** The other opening can join the one that waits. */
function fits(p: Place, port: Port) {
  if (!joining || joining.place === p.id || joining.port.out === port.out) return [];
  const o = byId(joining.place);
  return joining.port.out ? common(plan, sources, o, joining.port, p, port) : common(plan, sources, p, port, o, joining.port);
}

/** A machine in a blueprint can be faster than 100%. */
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
  const {
      space: { min, max },
      floorBelow,
    } = s.piece,
    { g, belts } = shapesOf(p, s)(0),
    up = floorBelow - min[1],
    raised = ([x, y, z]: Vec3): Vec3 => [x, y + up, z],
    edge = (v: number) => Math.sign(v) * (Math.ceil(Math.abs(v) / 8) * 8 + 16);
  ground(model.root, edge(min[0]), edge(max[0]), edge(min[2]), edge(max[2]));
  repeat(model.root, g, [[0, up, 0]]);
  if (result.copies[p.id].copies) model.flow(model.root, belts.map((path) => path.map(raised))); // prettier-ignore
  if (floorBelow)
    box(model.root, { size: [max[0] - min[0], floorBelow, max[2] - min[2]], at: [(min[0] + max[0]) / 2, floorBelow / 2, (min[2] + max[2]) / 2], material: MATERIALS.slab });
  for (const [id, { building, name, speed: own }] of parts) {
    const { width: w, length: l, height: h } = building.size,
      space = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -l / 2), new THREE.Vector3(w / 2, h, l / 2)).applyMatrix4(
        new THREE.Matrix4().compose(new THREE.Vector3(...raised(building.position)), new THREE.Quaternion(...building.rotation), new THREE.Vector3(1, 1, 1)),
      ),
      [size, middle] = [space.getSize(new THREE.Vector3()), space.getCenter(new THREE.Vector3())],
      on = id === part;
    partBoxes.push({ id, box: space });
    if (on) frame(model.root, { size: [size.x, size.y, size.z], at: [middle.x, middle.y, middle.z] }).material = PICKED;
    model.label(name, [middle.x, space.max.y, middle.z], { sub: own === undefined ? "" : `at ${percent(own * speed)}`, color: on ? "#fa9549" : undefined });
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
  // An inner outpost comes after the one around it, thus its floor is on top.
  const deep = (o: Outpost) => pathTo(plan, o.id).length;
  for (const o of outpostsIn(plan, open).sort((a, b) => deep(a) - deep(b))) {
    const places = placesIn(plan, o.id);
    if (!places.length) continue;
    const { min, max } = all(places).expandByScalar(EDGE),
      [w, l] = [max.x - min.x, max.z - min.z],
      on = o.id === chosen,
      color = colorOf(plan, o.id),
      floor = new THREE.Mesh(FLOOR, on ? AREA_ON : areaOf(color).floor),
      points = [
        [min.x, min.z],
        [max.x, min.z],
        [max.x, max.z],
        [min.x, max.z],
      ].map(([x, z]) => new THREE.Vector3(x, 0.1, z)),
      line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), on ? PICKED : areaOf(color).edge);
    floor.scale.set(w, 1, l);
    // All floors have the same height. Where two of them overlap, the later one covers the other.
    floor.position.set(min.x + w / 2, 0.02, min.z + l / 2);
    floor.renderOrder = areas.length + 1;
    model.root.add(floor, line);
    areas.push({ id: o.id, box: new THREE.Box3(new THREE.Vector3(min.x, -1, min.z), new THREE.Vector3(max.x, 0, max.z)), parts: [floor, line] });
    model.label(o.name, [min.x + w / 2, 0, max.z], { sub: pathTo(plan, o.id).some((q) => q.standby) ? "Outpost, standby" : "Outpost", color: on ? "#fa9549" : color });
  }
  for (const { p, s } of bodies(placesIn(plan, open))) {
    const { min, max } = s.piece.space,
      { w, l } = sizeOf(s),
      { copies, speed } = result.copies[p.id],
      n = Math.max(1, copies),
      stack = stackOf(p, s, copies),
      far: [number, number, number] = [stack.columns - 1, stack.rows - 1, stack.floors - 1],
      g = groupAt(model.root, { at: p.at, turns: p.turns }),
      rate = new Map(s.piece.ports.map((port) => [port, rateAt(plan, p, s, port, result) / n])),
      shapeAt = shapesOf(p, s);
    groups.set(p.id, g);
    const items: Vec3[][] = [],
      /** Where each shape stands. Many copies have the same one. */
      spots = new Map<THREE.Object3D, Vec3[]>();
    for (let i = 0; i < n; i++) {
      const shape = shapeAt(i),
        [cx, cy, cz] = toWorld({ ...p, at: [0, 0, 0], turns: 0 }, s, [0, 0, 0], stack.spot(i));
      spots.set(shape.g, [...(spots.get(shape.g) ?? []), [cx, cy, cz]]);
      if (!copies) continue;
      for (const path of shape.belts) items.push(path.map(([x, y, z]): Vec3 => [x + cx, y + cy, z + cz]));
    }
    for (const [shape, at] of spots) repeat(g, shape, at);
    model.flow(g, items);
    // From each copy to the next one in its row.
    const between: Vec3[][] = [];
    for (const { port, path, copies: behind } of stack.joins(lanesIn(s))) {
      const v = rate.get(port)! * behind;
      const mark = markOn(v, port.pipe);
      if (port.pipe) model.pipe(model.root, path, { mark });
      else
        new Belt(
          path.map(([x, y, z]): Vec3 => [x, y - BELT_TOP, z]),
          { mark },
        ).draw(model, { moving: false });
      if (!port.pipe && v > 0.001) between.push(path);
    }
    model.flow(model.root, between);
    const { min: low, max: high } = stackOf({ ...p, at: [0, 0, 0], turns: 0 }, s, copies).solid,
      f = frame(g, { size: [w * stack.columns, high[1], l * stack.rows], at: [(low[0] + high[0]) / 2, high[1] / 2, (low[2] + high[2]) / 2] });
    model.addFrame(f);
    // The floor below each level, if the blueprint has none.
    const { floorBelow } = s.piece;
    if (floorBelow)
      for (let i = 0; i < stack.floors; i++)
        box(g, {
          size: [w * stack.columns, floorBelow, l * stack.rows],
          at: [(low[0] + high[0]) / 2, low[1] + i * stack.floorHeight + floorBelow / 2, (low[2] + high[2]) / 2],
          material: MATERIALS.slab,
        });
    // The box has the color of the outpost that it is in. Outside of them, a blueprint is blue, as in the graph.
    if (p.id === chosen || many.includes(p.id)) f.material = PICKED;
    else if (p.in) f.material = areaOf(colorOf(plan, p.in)).edge;
    else if (!isSingle(p)) f.material = BLUEPRINT;
    const top = toWorld(p, s, [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2], [far[0] / 2, far[1] / 2, far[2]]);
    model.label(s.name, top, {
      sub: s.missing ? "Needs its file" : isOnStandby(plan, p) ? "Standby" : isSink(s) ? sinkText(p.id) : copies ? `${copies} × at ${percent(speed)}` : "",
      color: p.id === chosen ? "#fa9549" : undefined,
    });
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
      model.branches(model.root, { ...feed, pipe: port.pipe, merges: port.out, style: (share) => ({ mark: markOn(rate * share, port.pipe), moving: rate * share > 0.001 }) });
    }
  }
  // The belts and the pipes between the blueprints. What two connections share is one belt that carries both. They have no labels, because
  // one for each input and output would cover the model. The graph has their items and rates, and the details have the rest.
  const shown = new Map(strands.flatMap((l) => (groups.has(l.from) && groups.has(l.to) && ways.has(l.id) ? [[l.id, l] as const] : []))),
    between = linesBetween(shown.values());
  for (const { path, pipe, rate, now } of between) drawLine(model, path, pipe, rate, now);
  /** A splitter or a merger where belts meet: only the layout knows which one, not the belts. set gives the setting for the belt that has these connections. */
  const drawSplitter = (at: Vec3, links: string[], merges: boolean, set?: (links: string[]) => Pick<PortLine, "rules" | "priority">) => {
    const lines = between.filter((l) => !l.pipe && l.links.some((id) => links.includes(id)));
    model.beltJoint(model.root, { at: [at[0], at[1] - 1, at[2]], ports: Model.portsAt(at, lines.map((l) => ({ path: l.path, ...set?.(l.links) })), { merges }) }); // prettier-ignore
  };
  for (const { at, item, links, merges } of splits) {
    if (links.filter((id) => shown.has(id)).length < 2 || sorters.some((q) => sameSpot(q.at, at))) continue;
    if (item.isFluid) new Building("PipelineJunction_Cross", { at }).draw(model);
    else drawSplitter(at, links, merges);
  }
  for (const j of joins) {
    const to = strands.find((l) => l.id === j.first[0])!;
    if (!groups.has(to.to)) continue;
    if (j.pipe) new Building("PipelineJunction_Cross", { at: j.at }).draw(model);
    else drawSplitter(j.at, [...j.first, ...j.rest], true, (links) => ({ priority: links.some((id) => j.first.includes(id)) ? 2 : 0 }));
    model.label(j.pipe ? "Priority junction" : "Priority Merger", [j.at[0], j.at[1] + 2, j.at[2]]);
  }
  for (const { at, type, branches } of sorters) {
    const all = branches.flatMap((b) => b.links);
    if (all.filter((id) => shown.has(id)).length < 2) continue;
    drawSplitter(at, all, false, (links) => {
      const own = branches.find((b) => links.every((id) => b.links.includes(id)));
      // The belt that comes in has all of them.
      return own ? { rules: own.rules.map((r) => (isGeneral(r) ? r : "item")) } : {};
    });
    // The details of its belts have the settings.
    model.label(type, [at[0], at[1] + 2, at[2]]);
  }
  const chosenLinks = new Set(
    bundlesAt(plan, open)
      .filter((b) => wires.includes(b.id))
      .flatMap((b) => b.links.map((l) => l.id)),
  );
  drawnLines = new Map(
    resourceLines.flatMap((s) => {
      const own = s.links.map((id) => strands.find((l) => l.id === id)!);
      if (!own.every((l) => groups.has(l.from) && groups.has(l.to))) return [];
      return [
        drawResourceLine(
          model,
          s,
          own.some((l) => chosenLinks.has(l.of)),
        ),
      ];
    }),
  );
}
const sameSpot = (a: Vec3, b: Vec3) => a.every((v, k) => Math.abs(v - b[k]) < 0.05),
  SORTER_TYPE = { "Smart Splitter": "ConveyorAttachmentSplitterSmart", "Programmable Splitter": "ConveyorAttachmentSplitterProgrammable" },
  /** Where the belts of an output of a splitter go. While the page works out new belts, a place can be gone already. */
  endsOf = ({ links }: { links: string[] }) => [...new Set(strands.filter((l) => links.includes(l.id) && byId(l.to)).map((l) => sourceOf(byId(l.to)).name))].join(", ");
/** A belt with its lifts, or a pipe. */
function drawLine(model: Model, path: Vec3[], pipe: boolean, rate: number, now = rate) {
  const mark = markOn(rate, pipe);
  if (pipe) model.pipe(model.root, path, { mark });
  else {
    // The points of a way are on the top of the belts, and those of a building are where it joins.
    const joint = ([x, y, z]: Vec3): Vec3 => [x, y - BELT_TOP, z],
      turnsTo = ([x, z]: Vec2) => Math.round(Math.atan2(-z, x) / (Math.PI / 2)),
      { level, lifts } = beltParts(path);
    for (const part of level) new Belt(part.map(joint), { mark }).draw(model, { moving: now > 0.001 });
    for (const { x, z, from, to, ways } of lifts) {
      const [turns, end] = ways.map(turnsTo);
      new Lift({ at: joint([x, from, z]), height: to - from, turns, endTurns: end - turns, mark }).draw(model, { moving: now > 0.001 });
    }
  }
}
/** How far the top of a belt is above the place where it joins. */
const BELT_TOP = 0.1;
/** The resource lines of the last model. Most changes leave them as they are. */
let drawnLines = new Map<string, THREE.Object3D>();
function drawResourceLine(model: Model, s: ResourceLine, on: boolean) {
  const { path, decks, y, legs } = s,
    key = JSON.stringify([path, decks, y, legs, on]),
    g = drawnLines.get(key) ?? resourceLineShape(model, s, on);
  model.root.add(g);
  return [key, g] as const;
}
function resourceLineShape(model: Model, s: ResourceLine, on: boolean) {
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
      part(1, s.y + d * DECK.up, 0, DECK.wide, MATERIALS.slab);
      for (const side of [0.5 - half, half - 0.5]) part(0.6, s.y + d * DECK.up + 1.2, side, 0.6, on ? MATERIALS.light : MATERIALS.primary);
    }
  });
  for (const {
    at: [x, z],
    along,
  } of s.legs) {
    for (const side of [1 - half, half - 1])
      box(g, { size: [1, top, 1], at: [x + (along === "z" ? side : 0), top / 2, z + (along === "x" ? side : 0)], material: MATERIALS.secondary, edges: true });
    box(g, { size: [along === "z" ? DECK.wide : 1.2, 0.8, along === "x" ? DECK.wide : 1.2], at: [x, s.y - 0.9, z], material: MATERIALS.secondary, edges: true });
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
        material: MATERIALS.secondary,
        edges: true,
      });
    for (const side of [0.5 - half, half - 0.5]) beam([0.6, DECK.tube - 1.7, 0.6], [side, top + 0.5 + (DECK.tube - 1.7) / 2]);
    beam([0.6, 0.4, DECK.wide], [0, y - 1.2]);
  }
  const tops = poles.map((at) => {
    const pole = new Building("PowerPoleMk1", { at });
    pole.draw(model, { group: g });
    return pole.tip;
  });
  new Hypertube(
    s.path.map(([x, z]): Vec3 => [x, y, z]),
    { radius: 4 },
  ).draw(model, { group: g });
  tops.slice(1).forEach((to, i) => new PowerLine(tops[i], to).draw(model, { group: g }));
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
/** A part as text. Beside another one that is not the same, it has more digits if both look the same. */
const percent = (v: number, beside = v) => {
  const text = (q: number) => `${+(q * 100).toFixed(1)}%`;
  return text(v) === text(beside) && (isLess(v, beside) || isMore(v, beside)) ? `${numberBeside(v * 100, beside * 100)}%` : text(v);
};

/** What gives the views their size, without the details. While it is the same, they keep their zoom. */
function viewFrame() {
  const { views, side } = $("stage").dataset;
  return [innerWidth, innerHeight, views, side, $("divide").parentElement!.style.getPropertyValue("--share")].join();
}
const viewer = new Viewer($("view"), { controls: $("controls"), onPress: press, wheel: "always", frame: viewFrame });
// The graph beside the model has the names. In a small view, they would cover the model.
$("view").classList.add("bare");
// The viewer listens there too, and comes first.
$("controls").addEventListener("click", () => ($("controls").querySelector("[data-a=labels]")!.ariaPressed = String(!$("view").classList.contains("bare"))));

/** See all of it again. Only the page does this, with a hidden button, because that is how the viewer takes it. */
const resetView = () => {
  resets = true;
  if (!isStale()) useReset();
};
/** The camera starts again when the 3D view shows the model of now. */
let resets = false;
function useReset() {
  if (resets) $("controls").querySelector<HTMLButtonElement>("[data-a=reset]")!.click();
  resets = false;
}
/** What the 3D view shows now. */
let shown = "",
  /** The plan that it is from. */
  shownTab: string | undefined,
  /** Shows the sign after a moment. For a short wait, it would only be a flash. */
  sign = 0;
/** What the 3D view has to show now. */
const modelNow = () =>
  JSON.stringify([
    plan.places.map((p) => ({ ...p, node: 0, limit: 0, output: 0 })),
    plan.links,
    plan.outposts?.map((o) => ({ ...o, node: 0 })),
    result.copies,
    result.flows,
    [open, inside, part, chosen, many, wires, joining?.place, joining?.port.id, edition],
  ]);
/** The model is not the one of now: its layout or its turn has not come yet, or nobody sees it. */
const isStale = () => !!waiting || shownTab !== tabs.id() || shown !== modelNow();
/** The model that the page makes after the next picture. */
let coming = 0;
/**
 * Make the 3D model again, if something in it changed and a person can see it. The graph and the details do not wait for that: the page shows them
 * first. While the layout is not there, the old model stays, with a sign that the page works on it.
 */
function showModel() {
  const isSeen = $("stage").dataset.views !== "graph",
    stale = isStale(),
    comes = isSeen && stale && !waiting;
  $("model").ariaBusy = String(!!waiting);
  // The layout is there, and only the model is not. The tests wait for this too.
  $("model").toggleAttribute("data-coming", comes);
  // The old model can stay, but not the one of another plan.
  $("view").style.visibility = stale && shownTab !== tabs.id() ? "hidden" : "";
  if (!comes) {
    cancelAnimationFrame(coming);
    coming = 0;
  } else if (!coming) {
    const own = (coming = requestAnimationFrame(() => setTimeout(() => own === coming && drawModel())));
  }
  if (waiting) return void (sign ||= window.setTimeout(() => ($("working").hidden = false), 200));
  clearTimeout(sign);
  sign = 0;
  $("working").hidden = true;
  if (!stale) useReset();
}
/** Make the model that comes, at once. What a person does in the 3D view needs the model of now. */
function drawModel() {
  if (!coming) return;
  cancelAnimationFrame(coming);
  coming = 0;
  shown = modelNow();
  shownTab = tabs.id();
  $("model").removeAttribute("data-coming");
  $("view").style.visibility = "";
  const name = inside ? sourceOf(byId(inside)).name : (outpostOf(plan, open)?.name ?? tabs.name()),
    piece = inside && sourceOf(byId(inside)).piece,
    isBare = !inside && !bodies(placesIn(plan, open)).length,
    { min, max } = piece ? new THREE.Box3(new THREE.Vector3(...piece.space.min), new THREE.Vector3(...piece.space.max)) : all();
  viewer.show(
    { name, draw: build },
    {
      // With the first thing in it, the camera starts again, at the usual angle.
      key: `plan ${tabs.id()} ${open ?? ""} ${inside ?? ""}${isBare ? " bare" : ""}`,
      label: `3D model of ${name}${inside ? "" : `, ${countText(placesIn(plan, open))}`}`,
      // From an angle, an empty grid looks skewed, and only a part of it fits. Thus it stands straight then, and all of it fits in a view of any shape.
      camera: isBare
        ? { azimuth: Math.PI, elevation: 0.8, distance: 245, target: [0, 0, 0] }
        : {
            azimuth: -2.85,
            elevation: 0.8,
            distance: Math.max(piece ? 45 : 70, Math.hypot(max.x - min.x, max.z - min.z) * 1.5),
            target: [(min.x + max.x) / 2, 6, (min.z + max.z) / 2],
          },
      focus: chosenBox,
    },
  );
  useReset();
}
/** The space that the chosen things take in the 3D view. */
function chosenBox() {
  const ids = chosen ? [chosen, ...many] : many;
  return [...placesIn(plan, open).map((p) => ({ id: p.id, box: all([p]) })), ...areas, ...(inside ? partBoxes : [])]
    .filter(({ id }) => (inside ? id === part : ids.includes(id)))
    .reduce((b, q) => b.union(q.box), new THREE.Box3());
}
/** The way back: the plan, and each outpost or blueprint that is open, with its power. The last one is what the views show, and a press opens its details. */
function showWay() {
  $("way").hidden = isNew();
  const n = result.problems.length,
    steps: { id?: string; name: string; className?: string }[] = [
      { name: tabs.name() },
      ...pathTo(plan, open).map(({ id, name }) => ({ id, name, className: "outpost" })),
      ...(inside ? [{ id: inside, name: sourceOf(byId(inside)).name, className: "blueprint" }] : []),
    ];
  $("way").replaceChildren(
    ...steps.map(({ id, name, className = "" }, i) => {
      const left = steps.length - 1 - i,
        places = id && id === inside ? [byId(id)] : placesIn(plan, id),
        b = el(
          "button",
          {
            type: "button",
            className,
            title: ["Show the details", "Go back (Esc)"][left] ?? "",
            ariaCurrent: left ? null : "true",
            onclick: () => (left ? enter(id) : showNumbers()),
          },
          el("b", {}, name),
          netPower(places),
          ...(n && !i ? [el("i", { title: `${n} thing${n === 1 ? "" : "s"} to look at` }, String(n))] : []),
        );
      if (className === "outpost") b.style.setProperty("--tone", colorOf(plan, id!));
      return b;
    }),
  );
}
/** Open the details of what the views show: the plan, an outpost or a blueprint. */
function showNumbers() {
  const id = inside ?? open;
  pick(...(id ? [id] : []));
  summary = !id;
  detailed = true;
  show();
}
function show() {
  showGraph();
  $("empty").hidden = !isNew();
  showWay();
  showActions();
  $("reflow").hidden = !!inside || !hasOrder();
  if ($("reflow").hidden) $("reflow-settings").hidePopover();
  // Without outposts, there is nothing more than what is here.
  const parted = withOutposts();
  reflowButton.parts[1].hidden = !parted;
  reflowButton.parts[0].title = isFixed(plan, open)
    ? "Reflow is off in its settings"
    : `Put ${open ? "what is in this outpost" : "the plan"} in order.` +
      (parted ? " Each outpost in it moves as one piece, and stays as it is inside." : "") +
      (open ? " The rest of the plan stays where it is." : "");
  reflowButton.parts[1].title = `Put ${open ? "this outpost" : "the plan"} in order, and also what is in the outposts in it, each with its own settings. Where Reflow is off, all stays`;
  $<HTMLButtonElement>("add").disabled = !!inside;
  $<HTMLInputElement>("spread").value = String(spreadOf(plan, open));
  $<HTMLInputElement>("fixed").checked = $<HTMLInputElement>("spread").disabled = reflowButton.parts[0].disabled = isFixed(plan, open);
  $("arrange").hidden = cards.length < 2;
  $("fit").hidden = isEmpty();
  showDetails();
  graph.follow();
  showModel();
}
/** The slider that the person drags. The page draws all around it again, but the slider itself has to stay, or the drag ends. */
let sliding: HTMLInputElement | undefined;
function renewAround(slider: HTMLInputElement, old: Element, parts: Node[]) {
  const has = (n: Node) => n instanceof Element && (n.id === slider.id || !!n.querySelector(`#${CSS.escape(slider.id)}`)),
    at = parts.findIndex(has),
    kept = [...old.childNodes].find((n) => n.contains(slider));
  if (at < 0 || !kept) return old.replaceChildren(...parts);
  for (const n of [...old.childNodes]) if (n !== kept) n.remove();
  kept.before(...parts.slice(0, at));
  kept.after(...parts.slice(at + 1));
  if (kept !== slider) renewAround(slider, kept as Element, [...parts[at].childNodes]);
  else slider.ariaValueText = (parts[at] as HTMLInputElement).ariaValueText;
}
/** What the open details are about. */
let about = "",
  /** If the plan was empty when the details showed last. */
  wasEmpty = true;
/** What the person chose, in a few words. */
function chosenText() {
  if (chosen) return outpostOf(plan, chosen)?.name ?? sourceOf(byId(chosen)).name;
  if (wires.length) return chosenBundles().length ? itemsText(chosenBundles()) : ANY.name;
  return `${many.length} chosen`;
}
/**
 * The details of what the person chose, or the numbers of the factory if they opened those. Until the person opens them, there is only a button
 * for them. They are in the page before that, because the keys press their buttons.
 */
function showDetails() {
  typed = false;
  const { activeElement: at } = document,
    focus = at?.id,
    parts = details(),
    empty = isEmpty();
  // One takes the place of the other: the numbers do not come back when the person closes the details.
  // A plan that gets empty closes them too. In an empty one, a person can still open them for the settings.
  if ((empty && !wasEmpty) || parts.length) summary = false;
  wasEmpty = empty;
  if (sliding?.isConnected) renewAround(sliding, $("chosen"), parts);
  else $("chosen").replaceChildren(...parts);
  $("total").replaceChildren(...(summary ? total() : []));
  // The next thing that the person chooses must not open them.
  detailed &&= !!parts.length || summary;
  $("details").hidden = !detailed;
  $("more").hidden = detailed || !parts.length;
  $("more").firstElementChild!.textContent = parts.length ? chosenText() : "";
  if (focus && !at!.isConnected) document.getElementById(focus)?.focus();
  // Details that open start at the top. A change in open details keeps what the person looks at.
  const now = $("details").hidden ? "" : JSON.stringify([tabs.id(), summary, chosen, many, wires]);
  if (now && now !== about) $("details").scrollTop = 0;
  about = now;
  $("stage").style.setProperty("--least", `${leastDetails()}px`);
  // The next ones open as tall as the person made them.
  if ($("details").hidden) sizeDetails();
}

/** The height of the title and the line below it. On a phone, the details are never smaller, and then the tabs do not show. */
function leastDetails() {
  const title = $("details").querySelector("h2"),
    line = title?.nextElementSibling;
  return (title?.offsetHeight ?? 0) + (line instanceof HTMLParagraphElement ? line.offsetHeight : 0) + 4;
}

selectFields();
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
const madeIn = (places: Place[]) => places.reduce((a, p) => a + result.load[p.id].makes, 0),
  /** The power that the generators of some places make, minus what the places need: "+1,734.2 MW", or "-265.8 MW" in red. */
  netPower = (places: Place[]) => {
    const net = madeIn(places) - powerIn(places),
      size = numberFormat(Math.abs(net)),
      sign = size === "0" ? "" : net < 0 ? "-" : "+";
    return el("span", { className: sign === "-" ? "lacking" : "", title: "Production minus Consumption" }, `${sign}${size} MW`);
  },
  /** The power for the details: "+2,000 - 265.8 = +1,734.2 MW". If there is only one part, it stands alone: "+2,000 MW" or "-265.8 MW". */
  powerSum = (places: Place[]) => {
    const [made, needed] = [madeIn(places), powerIn(places)],
      gained = (text: string) => el("span", { className: "gained" }, text),
      lacking = (text: string) => el("span", { className: "lacking" }, text),
      sum = () => [gained(`+${numberFormat(made)}`), " ", lacking(`- ${numberFormat(needed)}`), " = ", netPower(places)];
    return el("span", { className: "power" }, ...(!made ? [netPower(places)] : !needed ? [gained(`+${numberFormat(made)} MW`)] : sum()));
  },
  powerIn = (places: Place[]) => places.reduce((a, p) => a + result.load[p.id].power, 0),
  /** Parts of a text with commas between them. */
  listed = (parts: Child[]): Child[] => parts.flatMap((part, i) => (i ? [", ", part] : [part])),
  counted = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`,
  /** One that is not in a blueprint: a machine, a miner, a pump, a sink or a splitter. */
  isSingle = (p: Place) => !!machineOf(p.source) || !!mineOf(p.source) || p.source === SINK || takesParts(p.source);

// ---- The graph ----
/** The rates of the input and the output are those of the open outpost. */
const ofGate = (id: string) => (id === GATE.in || id === GATE.out ? open! : id);
const graph = createGraph($("graph"), {
  choose(ids) {
    if (inside) pressPart(ids[0]);
    else pressOn(ids.map(ofGate));
  },
  chooseWire(id) {
    if (inside) return;
    pick();
    wires = [id];
    show();
  },
  details(id) {
    detailed = true;
    // With several chosen, the details are for all of them.
    if (many.includes(id)) show();
    else pressOn([ofGate(id)]);
  },
  cut: (id) => inside || cut([id]),
  // Only a press chooses, thus a drag chooses nothing.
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
  join: (end, id, at, item, port) => inside || joinCards(end, id, at, item, port),
  pull: (end, { at, to }) => inside || askFor([end], at, { node: to }),
  add: ({ at, to }) => inside || askAny(at, to),
  above: () => $("top").offsetTop + $("top").offsetHeight + 6,
  frame: viewFrame,
});
/** The three outputs of a Smart Splitter, from left to right, each with what it lets through. */
function smartOutputs(p: Place): Side[] {
  return OUTPUTS.map(({ side, name }) => {
    const port = portOf(side),
      rule = p.rules?.[side],
      own = bundles.filter((b) => b.from === p.id && b.port === port);
    return {
      item: isGeneral(rule) ? undefined : rule,
      name: ruleName(rule ?? "any"),
      rate: [name, ...(own.length ? [`${numberFormat(own.reduce((sum, b) => sum + flowOf(b), 0))}/min`] : [])].join(" · "),
      fluid: false,
      joined: own.length > 0 || !!plan.belts?.some((l) => l.from === p.id && l.fromPort === port),
      port,
      hint: `${name} output: drag to choose ${rule ? `where ${isGeneral(rule) ? `it sends ${ruleName(rule)}` : `the ${ruleName(rule)} goes`}` : "what goes out"}`,
    };
  });
}
/** What the items on one belt are called together. */
const together = (items: Item[]) => (items.length > 1 ? counted(items.length, "item") : items.length ? items[0].name : ANY.name);
/** The three inputs of a Priority Merger, from left to right, each with its priority. */
function priorityInputs(p: Place): Side[] {
  return INPUTS.map(({ side, name }) => {
    const port = portOfInput(side),
      own = bundles.filter((b) => b.to === p.id && b.toPort === port),
      items = [...new Set(own.map((b) => b.item))],
      level = LEVELS[p.priorities?.[side] ?? 0];
    return {
      item: items.length === 1 ? items[0] : undefined,
      name: together(items),
      // Its connection says the rate, because the card has no room for more.
      rate: `${name} · ${level}`,
      fluid: false,
      joined: own.length > 0 || !!plan.belts?.some((l) => l.to === p.id && l.toPort === port),
      port,
      hint: `${name} input, ${level.toLowerCase()} priority: drag to choose what comes in`,
    };
  });
}
/** What the graph shows now. */
let cards: Card[] = [],
  bundles: Bundle[] = [];
/** The small cards beside the others for what comes from outside, and what goes there. An outpost and a blueprint have the same ones. */
function addGates(side: (id: string, out: boolean) => Side[], fixed?: boolean) {
  const xs = cards.map((c) => c.x),
    top = Math.min(...cards.map((c) => c.y)),
    head = 30,
    sides: Record<string, Side[]> = { [GATE.in]: side(GATE.in, true), [GATE.out]: side(GATE.out, false) },
    some = Object.values(sides).some((l) => l.length);
  for (const [id, title, out] of [
    [GATE.in, "Input", true],
    [GATE.out, "Output", false],
  ] as const) {
    const l = sides[id];
    // An outpost always has an input and an output, for what the person gets and sends there.
    const empty = !l.length && !fixed && open && (xs.length || some) ? `Drag an ${out ? "input" : "output"} here` : undefined;
    if (!l.length && !empty) continue;
    // As wide as its longest text.
    const w = Math.min(CARD.w, Math.max(...[title, empty ?? "", ...l.flatMap((s) => [s.name, s.rate])].map((t) => 36 + 8 * t.length)));
    cards.push({
      id,
      kind: "gate",
      fixed,
      title,
      // In an empty outpost, there is room for a card between the two.
      x: out ? Math.min(...xs, xs.length ? Infinity : 0) - w - CARD.gap : Math.max(...xs, xs.length ? -Infinity : 0) + CARD.w + CARD.gap,
      // Its first row is as high as the one of the first card, for a straight line.
      y: (xs.length ? top : 0) + CARD.head - head,
      w,
      head,
      h: head + CARD.row * Math.max(1, l.length) + 4,
      count: "",
      inputs: out ? [] : l,
      outputs: out ? l : [],
      empty,
      ...(!fixed && { [out ? "gives" : "accepts"]: () => true }),
    });
  }
}
/** The machines in the open blueprint, and the connections between them. */
function showInside({ plan: own, parts, speed, s }: NonNullable<ReturnType<typeof openBlueprint>>) {
  bundles = bundlesAt(own, INSIDE);
  const side = (id: string, out: boolean, net: ReadonlyMap<Item, number>): Side[] =>
      [...net.keys()]
        .filter((i) => (out ? net.get(i)! > 0 : net.get(i)! <= 0))
        .map((item) => ({
          item,
          name: item.name,
          rate: item.rateText(Math.abs(net.get(item)!) * speed),
          fluid: item.isFluid,
          joined: bundles.some((l) => l.item === item && l[out ? "from" : "to"] === id),
        })),
    /** The power in short, if there is some. */
    power = (needs: number, makes: number) => (makes ? [`makes ${numberFormat(makes * speed)} MW`] : needs ? [`${numberFormat(needs)} MW`] : []);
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
      count: [...(at === undefined ? [] : [percent(at * speed)]), ...power(at === undefined ? needs : needs * Machine.powerFactor(speed), makes)].join(", ") || "No recipe",
      inputs,
      outputs,
    };
  });
  const { net } = s.piece;
  addGates((id, out) => {
    // What comes in is on the right side of its card, thus it is an output there.
    const items = [...net].filter(([i, v]) => v < 0 === out && bundles.some((b) => b.item === i && b[out ? "from" : "to"] === id));
    return side(id, out, new ItemMap(items.map(([i, v]) => [i, -v])));
  }, true);
  orderRows(cards, bundles);
  // The cards have all rates. How the machines share a belt is not known for each pair of them.
  graph.show(cards, bundles.map((b): Wire => ({ id: b.id, from: b.from, to: b.to, item: b.item, text: "", idle: !speed })), chosenCards(), []); // prettier-ignore
  $("bare-outpost").hidden = cards.length > 0;
  $("bare-outpost").textContent = "This blueprint has no machines.";
}
function pressPart(id?: string) {
  part = id;
  show();
}
/** The row of a card for an item that it does not have yet. */
const ANY: Side = { name: "Any item", rate: "", fluid: false, joined: false };
/** The rows of an outpost for its inputs that are for no item yet. Each one says where it goes. */
const anyRows = (level: string | undefined, joined: (item: Item) => boolean): Side[] =>
  [...anyInputs(plan, level)].map(([port, to]) => ({
    ...ANY,
    port: port.key,
    rate: [...new Set(to.map((p) => sourceOf(p).name))].join(", "),
    joined: joined(port),
  }));
/** The cards of what is chosen. In an open blueprint, that is a machine. What a person chose in 3D can be in an outpost that is closed here, and then it has no card. */
const chosenCards = () => (inside ? (part ? [part] : []) : chosenIds().filter((id) => shownAs(plan, id, open) === id));
function showGraph() {
  const one = openBlueprint();
  if (one) return showInside(one);
  bundles = bundlesAt(plan, open);
  const side = (id: string, out: boolean, all: Iterable<[item: Item, rate: number]>): Side[] => {
      return [...all].map(([item, rate]) => ({
        item,
        name: item.name,
        rate: item.rateText(rate),
        fluid: item.isFluid,
        free: item === Item.power,
        joined: bundles.some((l) => l.item === item && l[out ? "from" : "to"] === id),
      }));
    },
    /** The rows of an outpost, with the rates that the person set for them. */
    withRates = (id: string, out: boolean, rows: Side[]) =>
      rows.map((q): Side => {
        const rate = q.item && outpostOf(plan, id)!.rates?.[out ? "out" : "in"]?.get(q.item);
        if (!q.item || rate === undefined) return q;
        const o = outpostOf(plan, id)!,
          key: Key = `${out ? "out" : "in"} ${q.item}`,
          now = tradeOf(plan, sources, result, id)[out ? "out" : "in"].get(q.item) ?? 0,
          mark = markFor(o, key),
          full = showsOne(isMet(now, rate, usualOr(o, key)), mark),
          low = result.tight.find((g) => g.outpost === id && g.item === q.item && g.out === out);
        return {
          ...q,
          held: low ? heldRate(low) : unmetAt(id, key),
          set: full || mark + q.item.rateText(rate),
          rate: full ? mark + q.rate : numberFormat(now),
        };
      }),
    problems = (ids: string[]) =>
      result.problems
        .filter((q) => q.place && ids.includes(q.place))
        .map((q) => q.text)
        .join("\n"),
    /** What a limit is too low for. */
    heldText = (id: string, output: boolean) =>
      result.short
        .flatMap((q) =>
          q.by
            .filter((b) => b.id === id && (b.rate !== undefined) === output)
            .map((b) => `${sourceOf(byId(q.id)).name} needs ${numberFormat(b.rate === undefined ? b.copies : rateSet(byId(id), sourceOf(byId(id)), b.rate)!.rate)}.`),
        )
        .join(" ");
  cards = cardsAt(plan, open).map((c): Card => {
    const at = { id: c.id, x: c.node![0], y: c.node![1] };
    if (!("source" in c)) {
      const t = tradeOf(plan, sources, result, c.id),
        places = placesIn(plan, c.id);
      return {
        ...at,
        kind: "outpost",
        color: colorOf(plan, c.id),
        title: c.name,
        h: rowsHeight(t.in.size, t.out.size),
        ...(pathTo(plan, c.id).some((o) => o.standby) ? { standby: true, count: "Standby" } : { count: places.length ? countText(places) : "Empty" }),
        locked: isLocked([c]),
        warn: problems([c.id, ...outpostsIn(plan, c.id).map((o) => o.id), ...places.map((p) => p.id)]),
        inputs: [
          ...withRates(c.id, false, side(c.id, false, t.in)),
          ...anyRows(
            c.id,
            (key) =>
              bundles.some((b) => b.item === key && b.to === c.id) ||
              !!plan.belts?.some((l) => byId(l.to).gets?.get(key) && shownAs(plan, l.to, open) === c.id && shownAs(plan, l.from, open) !== c.id),
          ),
        ],
        // What it does not take yet gets a new input.
        accepts: () => true,
        outputs: withRates(c.id, true, side(c.id, true, t.out)),
      };
    }
    const s = sourceOf(c),
      standby = isOnStandby(plan, c),
      { copies, speed, efficiency, byOutput, why = "" } = result.copies[c.id],
      // With at most or at least, it can be another number than the one of the person. A lock has only numbers that are met.
      countMet = !!c.lock || copies === c.limit,
      clockMet = c.clock !== undefined && isMet(speed, c.clock, signOf(c, "clock")),
      locked = !!c.lock,
      net = (out: boolean) =>
        side(
          c.id,
          out,
          s.missing
            ? knownItems(s.piece, out).map((item) => [item, 0])
            : [...tradeIn(s.piece)].filter(([, v]) => v > 0 === out).map(([item, v]) => [item, Math.abs(v) * (result.runs[c.id] ?? 0)]),
        ).map((q) => (s.missing ? { ...q, rate: "" } : q));
    if (isSink(s))
      return {
        ...at,
        kind: "sink",
        title: s.name,
        h: cardHeight(plan, sources, result, c.id),
        standby,
        count: standby ? "Standby" : isFull(c) && !isElevator(c.source) ? "Full" : sinkText(c.id),
        fill: isFull(c) ? undefined : fillText(c),
        ...(isFull(c) && !standby && { set: { count: true, speed: false }, ...(!isElevator(c.source) && { speed: ratesText(c.id) }) }),
        ...(c.points && !standby && { set: { count: true, speed: false }, held: heldPoints(c) }),
        ...(c.minutes && !standby && !isFull(c) && { set: { count: true, speed: false }, held: heldTime(c) }),
        warn: problems([c.id]),
        inputs:
          c.source === PRIORITY
            ? priorityInputs(c)
            : side(
                c.id,
                false,
                itemsAt(c).map((item) => [item, sunk(c.id, item)]),
              )
                .map((q) => {
                  // It has a row for each item of its phase, also before that comes.
                  if (isElevator(c.source) && !q.joined) return { ...q, rate: "" };
                  if (!q.item) return q;
                  if (handed(c.id, q.item) > 0.001) return { ...q, rate: "By hand" };
                  const rate = c.asks?.get(q.item);
                  if (rate === undefined || standby) return q;
                  const now = sunk(c.id, q.item),
                    sign = signOf(c, `asks ${q.item}`),
                    mark = markFor(c, `asks ${q.item}`),
                    full = showsOne(isMet(now, rate, sign), mark);
                  return {
                    ...q,
                    set: full || mark + rateBeside(q.item, rate, now),
                    rate: full ? mark + q.rate : numberBeside(now, rate),
                    ...(isLess(now, rate) && sign !== "<" && { held: `Only ${rateBeside(q.item, now, rate)} is possible.` }),
                  };
                })
                .concat(
                  isElevator(c.source)
                    ? []
                    : {
                        ...ANY,
                        joined:
                          bundles.some((b) => b.to === c.id && isAny(b.item)) ||
                          !!plan.belts?.some((l) => l.to === c.id && !plan.links.some((q) => q.from === l.from && q.to === l.to)),
                      },
                ),
        outputs: !passesOn(c.source)
          ? []
          : c.source === SMART
            ? smartOutputs(c)
            : itemsAt(c).length
              ? side(
                  c.id,
                  true,
                  itemsAt(c).map((item) => [item, sentFrom(c.id, item)]),
                ).map((q) => (q.joined ? q : { ...q, rate: "" }))
              : [{ ...ANY, joined: !!plan.belts?.some((l) => l.from === c.id) }],
        accepts: (item) => sinksIt(s, item),
        ...(passesOn(c.source) && { gives: (item) => !item.isFluid && (c.source !== SMART || !!outputFor(c, item)) }),
      };
    /** The output or the input whose rate the person set. If it is less than that, the card shows both numbers. */
    const withSet = (o: Side): Side => {
      const all = outputRun(c, s),
        own = all && !standby ? rateSet(c, s) : undefined;
      if (!all || !own || o.item !== own.item) return o;
      const run = result.runs[c.id] ?? 0,
        now = run * Math.abs(rateOf(s, own.item)),
        mark = markFor(c, "output"),
        full = showsOne(isMet(run, all, usualOr(c, "output")), mark);
      return {
        ...o,
        held: heldText(c.id, true) || unmetAt(c.id, "output"),
        set: full || mark + rateBeside(own.item, own.rate, now),
        rate: full ? mark + o.rate : numberBeside(now, own.rate),
      };
    };
    return {
      ...at,
      kind: machineOf(c.source) || mineOf(c.source) ? "machine" : "blueprint",
      title: s.name,
      missing: s.missing,
      h: cardHeight(plan, sources, result, c.id),
      standby,
      locked,
      ...(efficiency !== undefined && !byOutput && !standby && { efficiency: { text: percent(efficiency, 1) + (c.built ? "" : " efficiency"), why } }),
      count: s.missing ? "Needs its file" : standby ? "Standby" : copies ? `${countMet && !locked ? markFor(c, "limit") : ""}${numberFormat(copies)} ×` : "Not used",
      speed:
        copies && !s.missing
          ? c.clock !== undefined && clockMet && !locked && markFor(c, "clock")
            ? markFor(c, "clock") + percent(speed)
            : `at ${percent(speed, c.clock)}`
          : undefined,
      // A clock speed is only the highest one. If less is enough, the card shows both.
      built: !copies || !c.built ? undefined : isBuilt(c) ? "✓" : `${numberFormat(c.built)} built`,
      set: {
        count: c.limit !== undefined && isOwn(c, "limit") && (countMet || withMark(c, "limit", numberFormat(c.limit))),
        speed: c.clock !== undefined && isOwn(c, "clock") && (clockMet || markFor(c, "clock") + percent(c.clock, speed)),
      },
      held: standby ? undefined : heldText(c.id, false),
      warn: problems([c.id]),
      inputs: net(false).map(withSet),
      outputs: net(true).map(withSet),
    };
  });
  // Inside an outpost: what comes from the rest of the factory, and what goes there.
  addGates((id, out) => {
    const rates = new ItemMap();
    for (const b of bundles) if ((out ? b.from : b.to) === id && !isAny(b.item)) rates.set(b.item, (rates.get(b.item) ?? 0) + flowOf(b));
    if (!open) return side(id, out, rates);
    // What comes here, but nothing takes it yet.
    if (out)
      for (const p of bringersTo(plan, open))
        for (const [item, ids] of p.brings!) if (ids.includes(open)) rates.set(item, (rates.get(item) ?? 0) + (result.spare[p.id]?.get(item) ?? 0));
    return [...withRates(open, !out, side(id, out, rates)), ...(out ? anyRows(open, () => true) : [])];
  });
  const around = goesAround(plan, sources);
  const lines = bundles.map((b): Wire => {
    // An input that is for no item yet. At an outpost in this one, it has a row of its own too.
    if (isAny(b.item)) return { id: b.id, from: b.from, to: b.to, text: "", idle: true, port: b.item.key, ...(byId(b.to) ? {} : { toPort: b.item.key }) };
    const v = flowOf(b),
      // The cards say the rate, unless more than one connection shares it.
      shared = bundles.some(
        (q) =>
          q !== b &&
          ((q.item === b.item && (q.from === b.from || (q.to === b.to && q.toPort === b.toPort))) ||
            (!!b.port && q.from === b.from && q.port === b.port) ||
            (!!b.toPort && q.to === b.to && q.toPort === b.toPort)),
      );
    return {
      id: b.id,
      from: b.from,
      to: b.to,
      item: b.item,
      text: shared || b.toPort || b.links.some((l) => around.has(l.id)) ? numberFormat(v) : "",
      idle: v < 0.001,
      port: b.port,
      toPort: b.toPort,
    };
  });
  // A belt that carries nothing yet.
  for (const l of plan.belts ?? []) {
    const [from, to] = [shownAs(plan, l.from, open), shownAs(plan, l.to, open)];
    if (!from || !to || from === to || plan.links.some((q) => q.from === l.from && q.to === l.to)) continue;
    lines.push({
      id: ALL + l.id,
      from,
      to,
      text: "",
      idle: true,
      ...(byId(l.from).source === SMART && from === l.from && { port: l.fromPort }),
      ...(byId(l.to).source === PRIORITY && to === l.to && { toPort: l.toPort }),
      ...(to !== l.to && { toPort: [...(byId(l.to).gets?.keys() ?? [])].find((key) => isAny(key) && intoOf(plan, byId(l.to), key).some((o) => o.id === to))?.key }),
    });
  }
  orderRows(cards, lines);
  graph.show(cards, lines, chosenCards(), wires);
  $("bare-outpost").hidden = !open || cards.length > 0;
  $("bare-outpost").textContent = "This outpost is empty.";
}
for (const type of ["dblclick", "contextmenu"] as const)
  $("empty").addEventListener(type, (e) => {
    e.preventDefault();
    askAny([e.clientX, e.clientY], graph.middle());
  });
$("arrange").onclick = () => {
  const one = openBlueprint(),
    kept = chosenCards();
  // What is chosen stays where it is on the screen. Without it, all shows.
  if (kept.length) graph.hold();
  if (one) {
    layoutAround(one.plan, one.sources, one.result, INSIDE, kept);
    show();
  } else change(() => layoutAround(plan, sources, result, open, kept));
  if (!kept.length) graph.fit();
};
$("fit").onclick = graph.fit;

/** With both views, they stand side by side, or the graph above the 3D model. The window decides, until the person chooses. That is a setting of the app, and not of a plan. */
const SIDE = KEY + " both",
  /** The views that showed last. This is a setting of the app too. */
  VIEWS = KEY + " views",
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
  keepSetting(VIEWS, b.value);
  views(b.value);
  // While only the graph shows, nothing makes the model.
  showModel();
};
{
  // The window decides, until the person presses one.
  const last = setting(VIEWS);
  views(last && /^(graph|both|model)$/.test(last) ? last : innerWidth > 1050 && innerHeight > 650 ? "both" : "graph");
}

// After a quick move of a finger, the browser takes the next tap, up to a second later, only as the end of a scroll, and makes no click of it. These parts never
// scroll by the browser, so it does not get the moves on them.
for (const id of ["graph", "view", "grip", "divide", "plans"]) $(id).addEventListener("touchmove", (e) => e.cancelable && e.preventDefault(), { passive: false });

// The line between the two views gives one more space, and the other less.
{
  const SHARE = KEY + " share",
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

/** On a phone, the details can show only their title, or take the whole screen. Without either, they are as tall as the person made them. */
function sizeDetails(size?: "least" | "most") {
  const { dataset } = $("stage");
  if (size) dataset.size = size;
  else delete dataset.size;
  for (const [id, name] of [
    ["least", "Minimize"],
    ["most", "Maximize"],
  ] as const) {
    $(id).ariaPressed = String(size === id);
    $(id).ariaLabel = size === id ? "Restore" : name;
  }
  // Only the title and the line below it show then, whatever was in sight before.
  if (size === "least") $("details").scrollTop = 0;
}
for (const id of ["least", "most"] as const) $(id).onclick = () => sizeDetails($("stage").dataset.size === id ? undefined : id);

// On a phone, the handle above the details makes them taller, and the views smaller. How tall they are is a setting of the app.
{
  const TALL = KEY + " details",
    USUAL = 0.6,
    LEAST = 96,
    grip = $("grip"),
    box = $("details"),
    panes = $("divide").parentElement!;
  let tall = USUAL,
    from: { y: number; height: number; tall: number } | undefined;
  const set = (to: number) => {
      tall = Math.max(0, Math.min(0.9, to));
      $("stage").style.setProperty("--tall", String(tall));
      grip.ariaValueNow = String(Math.round(tall * 100));
    },
    setHeight = (height: number, before = tall) => {
      // At the end, they are minimized, and keep the height for later.
      if (height <= leastDetails()) {
        set(before);
        return sizeDetails("least");
      }
      // The views keep some space too.
      const to = Math.min(box.offsetHeight + panes.clientHeight - LEAST, height) / innerHeight;
      sizeDetails();
      set(to);
    },
    keep = () => keepSetting(TALL, String(tall));
  set(+(setting(TALL) ?? "") || USUAL);
  grip.onpointerdown = (e) => {
    if (e.button) return;
    grip.setPointerCapture(e.pointerId);
    from = { y: e.clientY, height: box.offsetHeight, tall };
  };
  grip.onpointermove = (e) => {
    if (!from || !grip.hasPointerCapture(e.pointerId)) return;
    const up = from.y - e.clientY,
      short = box.scrollHeight <= box.clientHeight;
    if (!up) return;
    setHeight(from.height + up, from.tall);
    // Short details are never taller than what is in them. A pull up on those does not make the others smaller.
    if (up > 0 && short && tall < from.tall) set(from.tall);
  };
  grip.onlostpointercapture = () => {
    keep();
    from = undefined;
  };
  grip.onkeydown = (e) => {
    const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setHeight(box.offsetHeight + step * 0.05 * innerHeight);
    keep();
  };
}

/** What is below the pointer: an opening, or a blueprint and the point on it. */
function below(ray: THREE.Ray) {
  const ball = balls.filter((b) => ray.distanceToPoint(b.at) < Math.max(b.r, 1.5) * 1.3).sort((a, b) => a.at.distanceTo(ray.origin) - b.at.distanceTo(ray.origin))[0];
  if (ball) return { ball };
  return placesBelow(ray)[0];
}
/** The blueprints below the pointer, with the point on each. The nearest one is the first. */
function placesBelow(ray: THREE.Ray) {
  return placesIn(plan, open)
    .flatMap((place) => {
      const [{ p, s: source }] = bodies([place]),
        s = space(p, source, result.copies[place.id].copies),
        at = ray.intersectBox(new THREE.Box3(new THREE.Vector3(...s.min), new THREE.Vector3(...s.max)), new THREE.Vector3());
      return at ? [{ place, at, far: at.distanceTo(ray.origin) }] : [];
    })
    .sort((a, b) => a.far - b.far);
}
/** The belts and the pipes of a line of the graph. */
const strandsIn = (b: Bundle) => strands.filter((l) => b.links.some((q) => q.id === l.of));
/**
 * The connections that go on the belt or the pipe below the pointer, if the graph shows them too. onTop is if it is a belt of a container or a sink,
 * in front of its building. Then a press means the belt.
 */
function wayBelow(ray: THREE.Ray): { way: string[]; onTop: boolean } | undefined {
  let best: { links: string[]; far: number; onTop: boolean } | undefined;
  const [a, b, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    look = (path: Vec3[], links: string[], hidden?: number) =>
      path.slice(1).forEach((q, i) => {
        const room = ray.distanceSqToSegment(a.set(...path[i]), b.set(...q), hit),
          far = hit.distanceTo(ray.origin);
        // From far away, a belt is thin.
        if (room < Math.max(1.5, far * 0.01) ** 2 && far < (hidden ?? Infinity) && (!best || far < best.far)) best = { links, far, onTop: hidden !== undefined };
      }),
    own = bundles.flatMap(strandsIn).filter((l) => groups.has(l.from) && groups.has(l.to) && ways.has(l.id));
  for (const { path, links } of linesBetween(own)) look(path, links);
  for (const { p, s } of bodies(placesIn(plan, open))) {
    if (!isSink(s)) continue;
    const {
        ports,
        space: { max },
      } = s.piece,
      joint = isJunction(p.source),
      // Its belts are 4 m long, and the building is between them. Those of a merger or a splitter are at all sides.
      long = joint ? 2 : 4,
      points = (
        joint
          ? [
              [2, 1, 2],
              [6, 3, 6],
            ]
          : [
              [4, 1, 0],
              [ports.some((q) => q.out) ? max[0] - 4 : max[0], max[1], max[2]],
            ]
      ).map((at) => new THREE.Vector3(...toWorld(p, s, at as Vec3, [0, 0, 0]))),
      body = ray.intersectBox(new THREE.Box3().setFromPoints(points), new THREE.Vector3())?.distanceTo(ray.origin) ?? Infinity;
    for (const { at, out, id } of ports) {
      const links = own.filter((l) => (out ? l.from === p.id && l.fromPort === id : l.to === p.id && l.toPort === id)).map((l) => l.id),
        [x, y, z] = at;
      if (links.length)
        look(
          // From the edge to the building.
          [at, (joint && x === 4 ? [x, y, z ? z - long : long] : [x ? x - long : long, y, z]) as Vec3].map((q) => toWorld(p, s, q, [0, 0, 0])),
          links,
          body,
        );
    }
  }
  if (!best) return;
  const on = new Set(best.links),
    way = bundles.filter((q) => strandsIn(q).some((l) => on.has(l.id))).map((q) => q.id);
  return way.length ? { way, onTop: best.onTop } : undefined;
}
/** A blueprint or an outpost, or the connections on one belt. */
type Pressed = { id: string } | { way: string[] };
/** Where the last click in the 3D view was, and all that is there. The first one is on top. */
let spot: { x: number; y: number; list: Pressed[] } | undefined;
const isPressed = (q: Pressed) => ("way" in q ? wires.join("\n") === q.way.join("\n") : chosen === q.id),
  isThere = (q: Pressed) => ("way" in q ? q.way.every((id) => bundles.some((b) => b.id === id)) : !!byId(q.id) || !!outpostOf(plan, q.id));
/** All that is below the pointer. The first one is on top. */
function allBelow(ray: THREE.Ray) {
  const found = placesBelow(ray),
    line = wayBelow(ray),
    ground = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()),
    // The outposts on this point of the ground. The one on top is the first.
    under = ground ? areas.filter((a) => a.box.containsPoint(ground.clone().setY(-0.5))).reverse() : [],
    belt = line ? [{ way: line.way }] : [],
    here: Pressed[] = [...(line?.onTop ? belt : []), ...found.map((q) => ({ id: q.place.id })), ...(line?.onTop ? [] : belt), ...under.map(({ id }) => ({ id }))];
  return { found, line, ground, under, here };
}
// A right click opens the details at once, of what is chosen there or else of what is on top. A drag with that button moves the view.
$("view").addEventListener("pointerdown", (e) => {
  if (!isRight(e)) return;
  follow(
    e,
    () => {},
    (_, moved, stopped) => {
      if (moved || stopped || waiting || inside) return;
      drawModel();
      const { here } = allBelow(viewer.ray(e.clientX, e.clientY)),
        one = here.find((q) => isPressed(q) || ("id" in q && many.includes(q.id))) ?? here[0];
      if (!one) return;
      detailed = true;
      if ("id" in one && many.includes(one.id)) show();
      else pressOn("id" in one ? [one.id] : [], "way" in one ? one.way : undefined);
    },
  );
});
function press(e: PointerEvent, ray: THREE.Ray): boolean {
  // The old model can still turn, but what it shows is not the plan.
  if (waiting) return false;
  drawModel();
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
  const { found, line, ground, under, here } = allBelow(ray),
    has = (q?: Pressed) => !!q && !!spot?.list.some((o) => JSON.stringify(o) === JSON.stringify(q)),
    far = spot ? Math.hypot(e.clientX - spot.x, e.clientY - spot.y) : Infinity,
    // The pointer can move a little between two clicks. The next one still means the same things.
    same = spot && spot.list.length > 1 && spot.list.some(isPressed) && (far < 8 || (far < 24 && has(here[0]))),
    list = same ? spot!.list : here,
    now = list.findIndex(isPressed),
    // A click chooses what is on top, and the next one what is below that. The pointer can move a little, if the same thing is on top.
    again = now === 0 || (now > 0 && JSON.stringify(list[0]) === JSON.stringify(spot?.list[0])),
    click = () => {
      const one = (again ? [...list.slice(now + 1), ...list.slice(0, now + 1)] : list).find(isThere);
      spot = one && { x: e.clientX, y: e.clientY, list };
      pressOn(one && "id" in one ? [one.id] : [], one && "way" in one ? one.way : undefined);
    },
    // A drag moves what the last click here chose, also if something else is on top.
    held = again ? chosen : undefined,
    heldArea = under.find((a) => a.id === held),
    { place: p, at } = found.find((q) => q.place.id === held) ?? (heldArea ? undefined : found[0]) ?? {},
    area = heldArea ?? (p || line ? undefined : under.find((a) => a.id === chosen));
  // The first press chooses an outpost, and the next one can move it.
  if (area) {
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
        if (!moved) return click();
        spot = undefined;
        if (!(dx || dz)) return;
        change(() => {
          for (const q of all) q.at = [q.at[0] + dx, q.at[1], q.at[2] + dz];
          keepPlaces(plan);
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
        if (moved) spot = undefined;
        else click();
      },
    );
    return false;
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -at!.y),
    to = new THREE.Vector3(),
    base = bottomOf(p),
    [x, , z] = p.at,
    next = { ...base },
    // A container and the depot on it move together.
    moved3D = plan.places.filter((q) => bottomOf(q) === base).map((q) => groups.get(q.id)!);
  follow(
    e,
    (q) => {
      if (!viewer.ray(q.clientX, q.clientY).intersectPlane(plane, to)) return;
      next.at = [x + to.x - at!.x, base.at[1], z + to.z - at!.z];
      snap(next, sourceOf(base));
      for (const g of moved3D) g.position.set(next.at[0], g.position.y, next.at[2]);
      viewer.refresh();
    },
    (_, moved) => {
      if (!moved) return click();
      spot = undefined;
      change(() => {
        base.at = next.at;
        keepPlaces(plan);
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
  drawModel();
  const ray = viewer.ray(q.clientX, q.clientY),
    it = below(ray),
    p = byId(id),
    net = sourceOf(p).piece.net,
    items = (port.out ? itemsFrom(plan, sources, p) : [...net.keys()].filter((i) => net.get(i)! < 0)).filter(
      (i) => port.pipe === i.isFluid && (!port.items.length || port.items.includes(i)),
    );
  if (it && "ball" in it && it.ball!.place !== id) return fits(byId(it.ball!.place), it.ball!.port).length ? pressPort(it.ball!.place, it.ball!.port) : stopJoining();
  const other = it && "place" in it && it.place !== p ? it.place : undefined;
  if (other) {
    const s = sourceOf(other),
      // A sink takes what the other one makes.
      fit = port.out ? itemsFrom(plan, sources, p, s).filter((i) => takes(s, i)) : itemsFrom(plan, sources, other, sourceOf(p)).filter((i) => takes(sourceOf(p), i)),
      item = fit.find((i) => !plan.links.some((l) => l.to === (port.out ? other.id : id) && l.item === i)) ?? fit[0];
    joining = undefined;
    if (!item) return show();
    return change(() => void (port.out ? connect(plan, sources, p, other, item, { from: port }) : connect(plan, sources, other, p, item, { to: port })));
  }
  const any = !items.length && isSink(sourceOf(p));
  if (it || (!items.length && !any)) return stopJoining();
  const at = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.at[1]), new THREE.Vector3());
  askFor(
    (any ? [undefined] : items).map((item) => ({ id, item, out: port.out })),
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
      const [a, b] = other.out ? [other, port] : [port, other];
      return change(
        () =>
          void (isGeneralOutput(from.id, a.id) && isSink(sourceOf(to)) ? sendAll(plan, sources, from, to, a.id, b.id) : connect(plan, sources, from, to, item, { from: a, to: b })),
      );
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
        ? `This must be ${numberFormat(min)} or more.`
        : min === max
          ? `This can only be ${numberFormat(min)}.`
          : `This must be from ${numberFormat(min)} to ${numberFormat(max)}.`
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
        else delete input.dataset.wrong;
        if (wrong) return showError(input, wrong, ...(why && v > max! ? [" " + why] : []));
        commit(input, () => set(text ? v : undefined), run);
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
const chosenBundles = () => bundles.filter((b) => wires.includes(b.id)),
  itemsText = (list: Bundle[]) => {
    const items = new Set(list.map((b) => b.item));
    return items.size > 1 ? counted(items.size, "item") : list[0].item.name;
  };
/** One connection, or all that share a belt: what it carries, how it goes, and what to build. */
function wayDetails(): Node[] {
  const list = chosenBundles(),
    [b] = list;
  if (!b || isAny(b.item)) {
    const all = b ?? plan.belts?.find((l) => wires.includes(ALL + l.id));
    if (!all) return [];
    return [
      el("h2", {}, ANY.name),
      el("p", { className: "soft" }, `${all.from === GATE.in ? "Input" : nameOf(all.from)} → ${nameOf(all.to)}`),
      el("p", { className: "soft" }, "Nothing comes yet."),
      el(
        "div",
        { className: "files" },
        keyed("Disconnect", "Del", () => cut(wires)),
      ),
    ];
  }
  const pipe = b.item.isFluid,
    links = list.flatMap((q) => q.links),
    now = links.length && links.every((l) => l.way === links[0].way) ? (links[0].way ?? "") : "",
    title = (id: string) => cards.find((c) => c.id === id)?.title ?? "",
    select = el(
      "select",
      {
        id: "way-type",
        onchange: () =>
          change(() => {
            for (const l of links)
              if (select.value) l.way = select.value as "belt" | "resource";
              else delete l.way;
          }),
      },
      el("option", { value: "", selected: !now }, "Automatic: a resource line if it is far"),
      el("option", { value: "belt", selected: now === "belt" }, pipe ? "Pipe on the ground" : "Belt on the ground"),
      el("option", { value: "resource", selected: now === "resource" }, "Resource line"),
    ),
    own = list.flatMap(strandsIn),
    all = own.flatMap((l) => ways.get(l.id) ?? []),
    linesUsed = [...new Set(all.flatMap((w) => w.resourceLine ?? []))],
    parts: Node[] = [
      el("h2", {}, pictured(new Set(list.map((q) => q.item)).size > 1 ? undefined : b.item.key, itemsText(list))),
      el("p", { className: "soft" }, b.item.rateText(list.reduce((sum, q) => sum + flowOf(q), 0))),
      ...(list.length > 1
        ? [
            el("h3", {}, pipe ? "On this pipe" : "On this belt"),
            el(
              "ul",
              { id: "carries" },
              ...list.map((q) =>
                el(
                  "li",
                  { className: "pair" },
                  pictured(
                    q.item.key,
                    el(
                      "span",
                      { className: "stored" },
                      q.item.name,
                      el(
                        "small",
                        {},
                        button(`${title(q.from)} to ${title(q.to)}`, () => pressOn([], [q.id])),
                      ),
                    ),
                  ),
                  el("span", {}, q.item.rateText(flowOf(q))),
                ),
              ),
            ),
          ]
        : [el("p", { className: "soft" }, `${title(b.from)} to ${title(b.to)}`)]),
      // It has no belt before something outside takes it.
      ...(links.length ? [el("div", { className: "fields" }, field("Goes on", select, true))] : []),
    ];
  if (now === "resource" && all.some((w) => !w.resourceLine))
    parts.push(el("p", { className: "warn" }, "The two are too near for a resource line. Drag one of them away in the 3D view."));
  const meet = joins.find((j) => own.some((l) => j.first.includes(l.id) || j.rest.includes(l.id)));
  if (meet) {
    const first = own.some((l) => meet.first.includes(l.id));
    parts.push(
      el("h3", {}, first ? "Goes in first" : "Fills up the rest"),
      el(
        "p",
        { className: "soft" },
        meet.pipe
          ? `Join the pipes with Pipeline Junctions. The ${b.item.name} that goes first comes in at the bottom, and the other pipe comes in from ${ABOVE} m above. The game fills from the lowest pipe first. The upper pipe needs enough head lift for that height.`
          : `Join the belts with a Priority Merger. Set the input of the ${b.item.name} that goes first to high, and the others to low.`,
      ),
    );
  }
  const passed = sorters.filter((q) => q.branches.some((o) => own.some((l) => o.links.includes(l.id))));
  // The settings of each splitter that this connection goes through, from its start to its end.
  for (const { type, branches } of passed) parts.push(el("h3", {}, type), ul(branches.map((o) => [endsOf(o), rulesText(o)])));
  // As in the other details, what to build comes after what the person decides.
  parts.push(...partLists([], own));
  for (const s of linesUsed) parts.push(fold("Resource line parts", ul(resourceLineParts(s))));
  parts.push(
    el(
      "div",
      { className: "files" },
      keyed(list.length > 1 ? "Disconnect all" : "Disconnect", "Del", () => cut(wires)),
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
const fold = (title: string, ...parts: Node[]) => foldWith(title, [title], ...parts);
/** The same with more in its heading, such as a number that changes. The title is its name. */
function foldWith(title: string, heading: Child[], ...parts: Node[]) {
  const e = el(
    "details",
    { className: "fold", open: unfolded.has(title), ontoggle: () => void (e.open ? unfolded.add(title) : unfolded.delete(title)) },
    el("summary", {}, ...heading),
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
            detailed = true;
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
const KEYS: Record<string, string> = { Del: "Delete Backspace", "⌘C": "Meta+C", "Ctrl+C": "Control+C", "⌘X": "Meta+X", "Ctrl+X": "Control+X" };
const warnings = (l: Result["problems"]) =>
  l.map(({ place, text, sink: item, rate, tight, first, greedy, apart, locked }) => {
    const w = el("p", { className: "warn" }, text);
    if (locked)
      w.append(
        " ",
        button("Unlock", () => change(() => setUnlocked(plan, locked, true))),
      );
    if (place && item)
      w.append(
        " ",
        button("Sink the rest", () => sinkRest(byId(place), item, rate)),
      );
    if (tight)
      w.append(
        " ",
        button("Make room", () => change(() => makeRoom(plan, sources, result.copies))),
      );
    if (place && greedy)
      w.append(
        " ",
        button("Use a Smart Splitter with Overflow", () => leaveRest(byId(place), byId(greedy.to), greedy.items)),
      );
    if (place && apart)
      w.append(
        " ",
        button(`Use a ${byId(place).source === DEPOT ? "depot" : "container"} for each item`, () => splitUp(byId(place), apart)),
      );
    if (place && first)
      w.append(
        " ",
        button(byId(place).source === PRIORITY ? "Give it priority" : "Use a Priority Merger", () => change(() => void (storage(PRIORITY) && putFirst(plan, byId(place), first)))),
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
  if (inWells(m.item) && m.item.key !== "Desc_NitrogenGas")
    out.push(
      field(
        "From",
        pickOne("from", [["node", kindOf(mineOf(mineKey(m.item))!.machine).name], ["well", "Resource Well"]].filter(([v]) => (v === "well") === !!m.nodes || canUse(plan, mineOf(v === "well" ? wellKey(m.item) : mineKey(m.item))!.machine)) as [string, string][], m.nodes ? "well" : "node", (v) => (v === "well" ? wellKey(m.item) : mineKey(m.item))), // prettier-ignore
      ),
    );
  if (m.nodes)
    for (const [i, purity] of ["Impure", "Normal", "Pure"].entries()) {
      const others = m.nodes.reduce((sum, n, k) => sum + (k === i ? 0 : n), 0);
      out.push(
        field(
          `${purity} nodes`,
          numberInput(
            `nodes-${purity.toLowerCase()}`,
            m.nodes[i],
            (v) =>
              remake(
                p,
                wellKey(
                  m.item,
                  m.nodes!.map((n, k) => (k === i ? (v ?? 0) : n)),
                ),
              ),
            {
              min: others ? 0 : 1,
              max: MOST_NODES,
              whole: true,
            },
          ),
        ),
      );
    }
  else if (purities(m).length > 1)
    out.push(
      field(
        "Node",
        pickOne("node", purities(m).map((q) => [q, q[0].toUpperCase() + q.slice(1)]), m.purity, (v) => mineKey(m.item, v as Mine["purity"], m.machine)), // prettier-ignore
      ),
    );
  if (MINERS.includes(m.machine))
    out.push(
      field(
        "Miner",
        pickOne("miner", MINERS.filter((q) => q === m.machine || canUse(plan, q)).map((q) => [q, `Mk.${q.at(-1)}`]), m.machine, (v) => mineKey(m.item, m.purity, v)), // prettier-ignore
      ),
    );
  return out;
}
/** The recipe of a machine. The connections stay for the items that the new recipe has too. */
function recipeField(p: Place, now: Machine) {
  // What is locked is not a choice, but the recipe that the machine has stays.
  const choices = MACHINES.find((m) => m.type === now.type)!.choices.filter((m) => m === now || canUse(plan, m)),
    select = el(
      "select",
      {
        id: "recipe",
        onchange: () =>
          change(() => {
            const s = machine(select.value)!,
              was = rateSet(p, sourceOf(p)),
              has = (id: string) => s.piece.ports.some((q) => q.id === id);
            p.source = s.key;
            plan.links = plan.links.filter((l) => (l.from !== p.id || has(l.fromPort)) && (l.to !== p.id || has(l.toPort)));
            keepRate(p, s, was);
          }),
      },
      ...choices.map((m) => el("option", { value: machineKey(m), selected: m === now }, recipeName(m))),
    );
  return field(now instanceof Generator ? "Fuel" : "Recipe", select, true);
}
/** What the generators of a blueprint burn. The game does not save it in the file. The connections stay for the items that the new fuel needs too. */
function fuelField(p: Place, fuels: Item[]) {
  const s = sourceOf(p),
    select = el(
      "select",
      {
        id: "fuel",
        onchange: () =>
          change(() => {
            const to = withFuel(s, Item.of(select.value));
            if (!to) return;
            const was = rateSet(p, s);
            p.source = to.key;
            plan.links = plan.links.filter((l) => (l.from !== p.id || to.piece.net.get(l.item)! > 0) && (l.to !== p.id || to.piece.net.get(l.item)! < 0));
            keepRate(p, to, was);
          }),
      },
      ...fuels.map((i) => el("option", { value: i.key, selected: i === (fuelIn(p.source) ?? fuels[0]) }, i.name)),
    );
  return field("Fuel", select, true);
}
/** The rate of an output or an input that the person set. */
const setText = (p: Place) => {
  const { item, rate } = rateSet(p, sourceOf(p))!;
  return item.rateText(rate);
};
/** If a place makes all of the output that the person set. */
const makesAll = (p: Place) => {
  const all = outputRun(p, sourceOf(p));
  return !!all && !isLess(result.runs[p.id] ?? 0, all);
};
/** The part of a set output that a place could make, but nothing takes it. A sink can take it. */
function notMade(p: Place, item: Item): number {
  if (isOnStandby(plan, p) || ownSign(p, "output") === "<") return 0;
  const why = sizedBy(p),
    { speed } = result.copies[p.id];
  if (p.output?.item !== item || !outputRun(p, sourceOf(p)) || makesAll(p) || (p.limit !== undefined && !isLess(speed, p.clock ?? 1))) return 0;
  // What comes before it can hold it back too.
  return why && comesAfter(plan, why.id, p.id) ? 0 : p.output.rate - rateOf(sourceOf(p), item) * (result.runs[p.id] ?? 0);
}
/** The plan with only the connections between places that are not on standby. */
const running = (): Plan => {
  const off = new Set(plan.places.filter((q) => isOnStandby(plan, q)).map((q) => q.id));
  return off.size ? { ...plan, links: plan.links.filter((l) => !off.has(l.from) && !off.has(l.to)) } : plan;
};
/** The other place that says how large the factory after this one is: with its output or its count, or without them with its clock speed. */
function sizedBy(p: Place): Place | undefined {
  // What is behind a standby needs nothing from here.
  const live = running();
  const ends = plan.places.filter((q) => q.output?.most && comesAfter(live, p.id, q.id)),
    grown = ends.map((q) => result.grown[q.id]).find((id) => id && id !== p.id);
  if (grown) return byId(grown);
  const held = plan.places.find((q) => {
    const at = result.copies[q.id];
    return q !== p && (makesAll(q) || (q.limit && at && !isLess(at.speed, q.clock ?? 1))) && ends.some((e) => e.id in result.most && comesAfter(live, q.id, e.id));
  });
  // If no end is open, an output at the end of the line decides, or a sink or a storage that asks for a rate.
  return held ?? plan.places.find((q) => q !== p && (makesAll(q) || asksForSome(plan, q) || fillsOf(q)) && comesAfter(live, p.id, q.id));
}
/**
 * The nearest place before this one that runs as fast as it can, thus this one gets no more. If this one might need no more, it must be the only one
 * that gets what comes from there.
 */
function heldBefore(p: Place, wantsMore: boolean): Place | undefined {
  const live = running(),
    flowing = live.links.filter((l) => result.flows[l.id] > 1e-6),
    before = [p.id];
  // The list grows while it goes on, thus the nearest ones come first.
  for (const id of before) {
    const q = byId(id);
    if (
      q !== p &&
      q.limit &&
      result.copies[id] &&
      !isLess(result.copies[id].speed, q.clock ?? 1) &&
      (wantsMore || flowing.every((l) => l.from !== id || comesAfter({ ...live, links: flowing }, l.to, p.id)))
    )
      return q;
    for (const l of flowing) if (l.to === id && !before.includes(l.from)) before.push(l.from);
  }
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
  delete p.asks;
  delete p.fills;
  delete p.points;
  delete p.minutes;
  delete p.mix;
  delete p.signs;
  delete p.full;
  if (p.output && !p.output.auto) p.output = { item: p.output.item, rate: rateOf(sourceOf(p), p.output.item), auto: true, most: true };
}
/** The clock speed that a field without a number shows. */
const speedOf = ({ id }: Place) => (result.copies[id].copies ? result.copies[id].speed : 1);
/** Why a rate of an outpost is too low. */
const heldRate = ({ item, now, need, rate }: Result["tight"][number]) =>
  need === undefined ? `Only ${rateBeside(item, now, rate)} is possible.` : `${rateBeside(item, need, rate)} is needed.`;
/** Why the plan can't keep to a number of a place or an outpost. */
const unmetAt = (id: string, key: Key) => result.unmet.find((q) => q.id === id && q.key === key)?.text;
/** A number that the person set, on a line of its own that says what it is for. */
interface Row {
  label: string;
  /** The item or the building of its icon. */
  icon?: string;
  text: string;
  held: boolean;
}
/** A number with its sign. */
const withMark = (q: Place | Outpost, key: Key, text: string) => `${symbolOf(usualOr(q, key))} ${text}`;
/** The rates that the person set at a sink or a storage with several items, each with its item. */
function ratesAt(p: Place): Row[] {
  const items = isSink(sourceOf(p)) ? itemsAt(p) : [];
  if (items.length < 2) return [];
  return items.flatMap((item) => {
    const now = sunk(p.id, item) || handed(p.id, item),
      set = p.asks?.get(item),
      fill = p.fills?.get(item);
    if (!set && !fill) return [];
    const texts = [...(set ? [withMark(p, `asks ${item}`, item.rateText(set))] : []), ...(fill ? [`${withMark(p, `fills ${item}`, item.rateText(fill))} to fill`] : [])],
      // At most is never too little.
      [asks, fills] = [signOf(p, `asks ${item}`) === "<" ? 0 : (set ?? 0), fillsOf(p)?.get(item) ?? 0];
    return [{ icon: item.key, label: item.name, text: texts.join(", "), held: isLess(now, asks) || isLess(now - sentFrom(p.id, item), fills) }];
  });
}
/** The shares of a custom mix, each with its source. */
const sharesAt = (p: Place): Row[] =>
  [...(p.mix?.values() ?? [])].flatMap((shares) =>
    Object.entries(shares).flatMap(([id, share]) => {
      const l = plan.links.find((q) => q.id === id);
      return l ? [{ icon: iconAt(l.from), label: shortNameOf(byId(l.from)), text: percent(share), held: false }] : [];
    }),
  );
const gateKey = (g: { item: Item; out: boolean }): Key => `${g.out ? "out" : "in"} ${g.item}`;
/** The outputs, the counts, the clock speeds, the rates and the mixes that the person set, and the rates of some outposts. */
function constraints(places: Place[], outposts: Outpost[]): Node[] {
  const { short, tight } = result,
    gates = gatesIn(
      plan,
      outposts.map((o) => o.id),
    ),
    // The inputs of each outpost come first, as in its details.
    ordered = [...new Set(gates.map((g) => g.outpost))].flatMap((id) => [false, true].flatMap((out) => gates.filter((g) => g.outpost === id && g.out === out))),
    ofGates = ordered.map((g) => ({
      name: `${outpostOf(plan, g.outpost)!.name} ${g.out ? "output" : "input"}`,
      icon: undefined,
      text: "",
      held: false,
      rows: [
        {
          icon: g.item.key,
          label: g.item.name,
          text: withMark(outpostOf(plan, g.outpost)!, gateKey(g), g.item.rateText(g.rate)),
          held: tight.some((q) => q.id === g.id) || !!unmetAt(g.outpost, gateKey(g)),
        },
      ],
      go: () => goTo(g.outpost),
      clear: () => setRate(plan, g.outpost, g.item, g.out),
    }));
  const ofPlaces = places.flatMap((built) => {
    // Of what is locked, only the numbers of the person are constraints.
    const p = ownOf(built),
      held = short.some((q) => q.id === p.id || q.by.some((b) => b.id === p.id)) || !!heldTime(p) || result.unmet.some((q) => q.id === p.id),
      goal = p.output && !p.output.auto ? rateSet(p, sourceOf(p)) : undefined,
      // One output needs no name. An input does, or it looks like the output.
      named = !!p.output?.input || [...tradeIn(sourceOf(p).piece).values()].filter((v) => v > 0).length > 1,
      rates = ratesAt(p),
      rows = [
        ...(goal && named ? [{ icon: goal.item.key, label: goal.item.name, text: withMark(p, "output", goal.item.rateText(goal.rate)), held }] : []),
        ...rates,
        ...sharesAt(p),
      ];
    const texts = [
      ...(goal && !named ? [withMark(p, "output", goal.item.rateText(goal.rate))] : []),
      ...(p.limit !== undefined ? [withMark(p, "limit", `${numberFormat(p.limit)} ${copyWord(p, p.limit)}`)] : []),
      ...(p.clock !== undefined ? [withMark(p, "clock", percent(p.clock))] : []),
      ...(rates.length
        ? []
        : [
            ...[...(p.asks ?? [])].map(([item, rate]) => withMark(p, `asks ${item}`, item.rateText(rate))),
            ...[...(p.fills ?? [])].map(([item, rate]) => `${withMark(p, `fills ${item}`, item.rateText(rate))} to fill`),
          ]),
      ...(p.points ? [withMark(p, "points", `${numberFormat(p.points)} points/min`)] : []),
      ...(p.minutes ? [withMark(p, "minutes", timeText(p.minutes))] : []),
      ...(isFull(p) ? ["Full"] : []),
    ];
    if (!texts.length && !rows.length) return [];
    return [{ name: sourceOf(p).name, icon: iconAt(p.id), text: texts.join(", "), held, rows, go: () => goTo(p.id), clear: built.lock ? undefined : () => free(byId(p.id)) }];
  });
  const some = [...ofGates, ...ofPlaces];
  if (!some.length) return [];
  return [
    el("h3", {}, "Constraints"),
    el(
      "ul",
      { id: "constraints" },
      ...some.map(({ name, icon, text, held, rows, go, clear }) =>
        el(
          "li",
          {},
          el(
            "div",
            { className: "pair" },
            pictured(icon, button(name, go)),
            el(
              "span",
              { className: held ? "held" : "set" },
              text,
              ...(!clear
                ? []
                : [button("×", () => change(clear), { className: "off", ariaLabel: `Clear ${name}${rows.length === 1 ? ` ${rows[0].label}` : ""}`, title: "Clear" })]),
            ),
          ),
          ...rows.map((q) => el("div", { className: "pair rate" }, pictured(q.icon, q.label), el("span", { className: q.held ? "held" : "set" }, q.text))),
        ),
      ),
    ),
    ...(some.length > 1 ? [button("Clear all", () => change(() => some.forEach((q) => q.clear?.())), { id: "clear-all", className: "quiet" })] : []),
  ];
}
/** One clock speed for all that the person chose. */
function sharedClock(places: Place[]): Node[] {
  const some = places.filter((p) => !p.lock && [...tradeIn(sourceOf(p).piece).values()].some((v) => v > 0));
  if (!some.length) return [];
  const top = Math.min(...some.map((p) => topSpeed(sourceOf(p), fastest(plan)))),
    same = <T>(f: (p: Place) => T) => (some.every((p) => f(p) === f(some[0])) ? f(some[0]) : undefined),
    now = same((p) => p.clock),
    speed = same((p) => percent(result.copies[p.id].speed));
  return [
    el(
      "div",
      { className: "fields" },
      field(
        "Clock",
        withSign(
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
                why: top < Machine.maxClock ? "Faster than that, one of the machines, belts or pipes can't keep up." : undefined,
                props: {
                  placeholder: some.some((p) => p.clock !== undefined) || !speed ? "Different" : speed.replace("%", ""),
                  title: "The clock speed of all that you chose. Leave it empty to take what is needed, up to 100%.",
                },
              },
            ),
            "%",
          ),
          some,
          "clock",
          same((p) => usualOr(p, "clock")),
          // Each has its own speed now, and keeps that.
          () => some.forEach((p) => (p.clock ??= +speedOf(p).toPrecision(7))),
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
        ...tradeLists(tradeOf(plan, sources, result, new Set(places.map((p) => p.id))), places, { amounts: sharedClock(places) }),
        ...constraints(
          places,
          many.flatMap((id) => (outpostOf(plan, id) ? [outpostOf(plan, id)!, ...outpostsIn(plan, id)] : [])),
        ),
        ...goneLists(places),
        el(
          "div",
          { className: "files" },
          keyed("Make an outpost", "G", () => moveTo(many, "new"), { className: "primary", id: "group" }),
        ),
        el(
          "div",
          { className: "actions" },
          ...standbyButton(many.map((id) => byId(id) ?? outpostOf(plan, id)!)),
          ...fullButton(many.map((id) => byId(id) ?? outpostOf(plan, id)!)),
          ...lockButton(many.map((id) => byId(id) ?? outpostOf(plan, id)!)),
          ...copyButtons(),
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
    slotted = inMachines(places),
    changed = places.flatMap((p): [Child, string][] => {
      const { marks, list } = changesOf(p, sourceOf(p), result.copies[p.id].copies);
      const all = [...marks, ...(p.turned && list.length ? ["other end"] : [])];
      return all.length
        ? [
            [
              pictured(
                iconAt(p.id),
                button(sourceOf(p).name, () => goTo(p.id)),
              ),
              all.join(", "),
            ],
          ]
        : [];
    });
  return [
    ...toBuild(places),
    ...(slotted.length ? [el("h3", {}, "Boosters"), el("div", { id: "in-machines" }, ul(slotted))] : []),
    ...partLists(
      places,
      strands.filter((l) => has.has(l.from) && has.has(l.to)),
    ),
    ...(changed.length
      ? [
          changesTitle([
            "Each row is a blueprint, and the Mk. that some of its belts or pipes need in place of the one in the file. Other end is for one with an input that comes in at its other end. Press a name to see which.",
          ]),
          el("div", { id: "to-change" }, ul(changed)),
        ]
      : []),
  ];
}
/** The rates of what goes out of an outpost, or into it. The person can set the most of each. */
function rateFields(o: Outpost, out: boolean): Node[] {
  const list = [...tradeOf(plan, sources, result, o.id)[out ? "out" : "in"]],
    way = out ? "out" : "in",
    anys = out ? [] : [...anyInputs(plan, o.id)];
  if (!list.length && !anys.length) return [];
  const fields = el("div", { className: "fields", id: `rates-${way}` });
  for (const [item, now] of list) {
    const set = o.rates?.[way]?.get(item),
      put = (v?: number) => {
        if (out && v) for (const p of endsFor(plan, sources, result, o.id, item, true)) sendOut(plan, p, item, o.id);
        setRate(plan, o.id, item, out, v);
      },
      input = numberInput(`rate-${way}-${item}`, set, put, {
        check: (v) => (v > 0 || Number.isNaN(v) ? undefined : "This must be more than 0."),
        props: {
          placeholder: numberFormat(now),
          title: out ? "How much goes out. Leave it empty to send out what the others need, or what is left." : "How much comes in. Leave it empty to take what is needed.",
        },
      });
    const ends = outpostEnds(o, item, out);
    const key: Key = `${way} ${item}`,
      bad = unmetAt(o.id, key);
    fields.append(field(itemName(item), signed(withUnit(input, item.unit.trim()), o, key, now, put), true), ends);
    if (set === undefined) continue;
    const low = result.tight.find((g) => g.outpost === o.id && g.item === item && g.out === out);
    if (low) showError(input, heldRate(low));
    else if (bad) showError(input, bad);
    else if (isMore(now, set) && ownSign(o, key) === ">") input.closest("label")!.after(el("p", { className: "note all" }, `${rateBeside(item, now, set)} is needed.`));
    else if (isLess(now, set)) input.closest("label")!.after(el("p", { className: "note all" }, `Only ${rateBeside(item, now, set)} is needed.`));
  }
  // These are for no item yet, thus they have no rate.
  const rows = anys.map(([port, to]) =>
    el("div", { className: "items all" }, pair(ANY.name, [...new Set(to.map((p) => sourceOf(p).name))].join(", ")), connectButton({ id: o.id, out: false, port: port.key }, false)),
  );
  return [el("h3", {}, out ? "Outputs" : "Inputs"), ...(list.length ? [fields] : []), ...rows];
}
/** A title that is the field for the name. Its own texts and id leave out the word "name", see chooser.ts. tone is the color of the line around it. */
function titleField(id: string, ariaLabel: string, now: string, tone: string, put: (name: string) => void): Node {
  const name = el("input", {
    id,
    className: "kind",
    value: now,
    maxLength: 60,
    ariaLabel,
    autocomplete: "off",
    onchange() {
      const text = name.value.trim();
      // As with the numbers, the next field gets the focus first.
      if (text && text !== now) setTimeout(() => put(text));
      else name.value = now;
    },
    onkeydown(e: KeyboardEvent) {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      // Esc keeps the old name, as in the tabs, and the details stay open.
      e.stopPropagation();
      if (e.key === "Escape") name.value = now;
      name.blur();
    },
  });
  name.style.setProperty("--tone", tone);
  return el("h2", { title: "Rename" }, name);
}
function outpostDetails(o: Outpost): Node[] {
  const places = placesIn(plan, o.id);
  return [
    titleField("outpost-title", "Title of the outpost", o.name, colorOf(plan, o.id), (name) => change(() => (o.name = name))),
    places.length ? sizeText(places) : el("p", { className: "soft" }, "It is empty. Drag cards onto it, or open it and add some."),
    ...standbyNote(o),
    ...tabbed(
      [
        ...rateFields(o, false),
        ...storageList(places),
        ...rateFields(o, true),
        // Its own rates are above.
        ...constraints(places, outpostsIn(plan, o.id)),
        ...goneLists(places),
        el("div", { id: "layout" }, el("h3", {}, "Layout"), el("div", { className: "fields" }, whereSelect([o.id], o.in))),
        el(
          "div",
          { className: "actions" },
          ...(o.id === open ? [] : [keyed("Open", "O", () => enter(o.id), { className: "primary" })]),
          ...(places.length ? [keyed("Rotate", "R", () => rotateOutpost(o.id))] : []),
          ...standbyButton([o]),
          ...lockButton([o]),
          ...copyButtons(),
          keyed("Remove", "Del", () => removeAll([o.id]), { title: "This removes the blueprints in it too." }),
        ),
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
  if (chosen && sourceOf(byId(chosen)).missing) return missingDetails(byId(chosen));
  if (chosen && byId(chosen).source === SMART) return smartDetails(byId(chosen));
  if (chosen && byId(chosen).source === PRIORITY) return priorityDetails(byId(chosen));
  if (chosen && isJunction(byId(chosen).source)) return junctionDetails(byId(chosen));
  if (chosen && isElevator(byId(chosen).source)) return elevatorDetails(byId(chosen));
  if (chosen) return (isSink(sourceOf(byId(chosen))) ? sinkDetails : placeDetails)(byId(chosen));
  return wires.length ? wayDetails() : many.length ? severalDetails() : [];
}
/** The button that asks for the other end of a connection. */
function connectButton(end: End, more: boolean) {
  const b = button(
    more ? "Connect another" : "Connect",
    () => {
      const { left, top } = b.getBoundingClientRect(),
        o = outpostOf(plan, end.id);
      // The other end of an outpost is outside of it.
      if (o && o.in !== open) goTo(o.id);
      askFor([end], [left, top], {});
    },
    {
      id: `connect-${[...(anyOf(end.port) ? [end.port!.replace(" ", "-")] : end.port ? [end.out ? sideOf(end.port) : inputOf(end.port)] : []), end.item].join("-")}`,
      ariaLabel: `${more ? "Connect another to" : "Connect"} ${end.item ? end.item.name : ANY.name}`,
      className: "quiet",
    },
  );
  return b;
}
/** The other end of a connection, and the button that takes it away. */
const jointOf = (out: boolean, name: string, go: () => void, off: () => void) =>
  el(
    "span",
    { className: "joint" },
    el("span", { ariaHidden: "true" }, out ? "→" : "←"),
    button(name, go, { ariaLabel: `${out ? "to" : "from"} ${name}` }),
    button("×", off, { ariaLabel: `Disconnect ${name}`, title: "Disconnect", className: "off" }),
  );
/** The blueprint at the other end of a connection. */
const linkJoint = (l: Plan["links"][number], out: boolean) =>
  jointOf(
    out,
    sourceOf(byId(out ? l.to : l.from)).name,
    () => goTo(out ? l.to : l.from),
    () =>
      change(() => {
        disconnect(plan, [l]);
      }),
  );
/** The same where no field has the rate. */
const ratesBelow = (ends: { show: Child; rate: string }[], ...more: Child[]) => el("div", { className: "items all" }, ...ends.map((e) => pair(e.show, e.rate)), ...more);
/** What one input or output is connected to, below the field of its rate. The field has the rate of a single connection already, thus only several show how they share it. */
const endsBelow = (ends: { show: Child; rate: string; points?: string }[], ...more: Child[]) =>
  el("div", { className: "items all" }, ...ends.map((e) => pair(e.show, [...(ends.length > 1 ? [e.rate] : []), ...(e.points ? [e.points] : [])].join(", "))), ...more);
/** What an input or an output of an outpost is connected to, and the button for one more. */
function outpostEnds(o: Outpost, item: Item, out: boolean) {
  const all = bundlesAt(plan, o.in).filter((b) => b.item === item && (out ? b.from : b.to) === o.id);
  return endsBelow(
    all.map((b) => {
      const id = out ? b.to : b.from,
        outside = id === GATE.out || id === GATE.in,
        name = outside ? `${out ? "Output" : "Input"} of ${outpostOf(plan, o.in)!.name}` : nameOf(id),
        rate = flowOf(b),
        show = jointOf(
          out,
          name,
          () => (outside ? enter(o.in) : goTo(id)),
          () => cut([b.id], o.in),
        );
      return { show, rate: item.rateText(rate) };
    }),
    ...(out || !all.length ? [connectButton({ id: o.id, item, out }, all.length > 0)] : []),
  );
}
/** The input of an outpost that a place gets an item from, while nothing is connected to it outside. */
const inputJoints = (p: Place, i: Item) =>
  intoOf(plan, p, i)
    .slice(0, 1)
    .map((o) =>
      jointOf(
        false,
        `Input of ${o.name}`,
        () => enter(o.id),
        () => change(() => leaveOut(plan, p, i, o.id)),
      ),
    );
/** What an item of a blueprint is connected to, the button for one more, and the button that sinks what is left. */
function itemEnds(p: Place, i: Item, out: boolean) {
  const links = plan.links.filter((l) => (out ? l.from : l.to) === p.id && l.item === i),
    connect = connectButton({ id: p.id, item: i, out }, links.length > 0),
    // Something is left, and it is not what the blueprint is for.
    // What goes to the output of an outpost where nothing is connected yet.
    outer = out && isOpen(plan, p, i) ? outOf(plan, p, i)[0] : undefined,
    ends = [
      ...links.map((l) => ({ show: linkJoint(l, out), rate: result.flows[l.id] ?? 0 })),
      // An outpost where nothing takes it yet.
      ...(out ? (p.brings?.get(i) ?? []) : []).map((id) => ({
        show: jointOf(
          true,
          nameOf(id),
          () => goTo(id),
          () => change(() => takeBack(plan, p, i, outpostOf(plan, id)!.in, id)),
        ),
        rate: result.spare[p.id]?.get(i) ?? 0,
      })),
      ...(out || links.some((l) => !shownAs(plan, l.from, p.gets?.get(i))) ? [] : inputJoints(p, i).map((show) => ({ show, rate: result.needs[p.id]?.get(i) ?? 0 }))),
      ...(outer
        ? [
            {
              show: el(
                "span",
                { className: "joint" },
                el("span", { ariaHidden: "true" }, "→"),
                button(`Output of ${outer.name}`, () => enter(outer.id)),
                button("×", () => change(() => keepIn(plan, p, i, outer.id)), { ariaLabel: `Keep in ${outer.name}`, title: "Disconnect", className: "off" }),
              ),
              rate: result.spare[p.id]?.get(i) ?? 0,
            },
          ]
        : []),
    ],
    { rest: stuck } = result.copies[p.id],
    left = out ? (result.spare[p.id]?.get(i) ?? 0) || (stuck?.item === i && stuck.rate) || notMade(p, i) : 0,
    rest =
      left > 0.01 &&
      !outer &&
      i.sinkPoints &&
      (links.length || i !== mainItem(sourceOf(p))) &&
      button(`Sink the ${links.length ? `other ${numberFormat(left)}${i.unit}` : "rest"}`, () => sinkRest(p, i, left), { className: "quiet" });
  return { ends, connect, rest: rest ? [rest] : [] };
}
/** Which of several connections goes in first, where the page joins them with a Priority Merger or a priority junction. */
function firstNote(p: Place, i: Item): Node[] {
  const own = plan.links.filter((l) => l.to === p.id && l.item === i),
    meet = joins.find((j) => own.some((l) => j.first.includes(l.id)) && own.some((l) => j.rest.includes(l.id)));
  if (!meet) return [];
  const names = [...new Set(own.filter((l) => meet.first.includes(l.id)).map((l) => nameOf(l.from)))];
  return [el("p", { className: "soft" }, `${names.join(" and ")} ${names.length > 1 ? "have" : "has"} priority.`)];
}
/** The name of a source in a mix: of a machine, only its recipe. */
function shortNameOf(p: Place) {
  const single = machineOf(p.source);
  return single ? shortName(single) : sourceOf(p).name;
}
/** A checkbox for a mix of several sources, and then the sliders for their shares: one for two of them, or one for each if there are more. */
function mixFields(p: Place, item: Item): Node[] {
  const links = mixable(plan, sources, p, item),
    set = p.mix?.get(item),
    all = links.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), 0);
  if (!links.length) return [];
  // It starts with what the page chose, thus the box alone moves nothing.
  const shares = set ?? Object.fromEntries(links.map((l) => [l.id, all > 1e-6 ? (result.flows[l.id] ?? 0) / all : 1 / links.length])),
    name = (l: Plan["links"][number]) => shortNameOf(byId(l.from)),
    part = (l: Plan["links"][number]) => el("span", {}, name(l), el("small", { className: "set" }, percent(shares[l.id]))),
    slider = (l: Plan["links"][number]) => {
      const before = p.mix,
        input = el("input", {
          type: "range",
          id: `mix-${l.id}`,
          min: "0",
          max: "100",
          step: "1",
          value: String(shares[l.id] * 100),
          ariaLabel: `Share of ${name(l)}`,
          ariaValueText: percent(shares[l.id]),
        }),
        put = (mix: Place["mix"]) => {
          const q = byId(p.id);
          if (mix) q.mix = mix;
          else delete q.mix;
        },
        mixed = () => new ItemMap([...(before ?? []), [item, withShare(shares, l.id, +input.value / 100)]]);
      input.oninput = () => {
        sliding = input;
        change(() => put(mixed()), false);
      };
      // One drag is one change to undo. It starts again from the mix before, so that the others make room for what is new.
      input.onchange = () => {
        sliding = undefined;
        change(() => put(before), false);
        change(() => put(mixed()));
      };
      return input;
    };
  const box = el("input", {
    type: "checkbox",
    id: `mix-${item}`,
    checked: !!set,
    onchange: () =>
      change(() => {
        byId(p.id).mix = new ItemMap(byId(p.id).mix).with(item, box.checked ? shares : undefined);
      }),
  });
  return [
    el(
      "div",
      { className: "mix", role: "group", ariaLabel: `Mix of ${item.name}` },
      el("label", { className: "check", title: "Choose how much comes from each. Without this, it is the way with the fewest machines" }, box, "Custom mix"),
      ...(!set
        ? []
        : links.length === 2
          ? [el("div", { className: "sides" }, ...links.map(part)), slider(links[1])]
          : links.flatMap((l) => [el("div", { className: "sides" }, part(l)), slider(l)])),
    ),
  ];
}
/** An item of a blueprint, with the blueprints at the other end. One connection is on the line of the item, and more of them are below it. */
function itemRow(p: Place, i: Item, out: boolean, rate: number) {
  const { ends, connect, rest } = itemEnds(p, i, out),
    row = (left: Child[], right: string) => el("div", { className: "pair" }, el("span", { className: "goes" }, ...left), el("span", {}, right));
  return el(
    "li",
    {},
    row([itemName(i), ...(ends.length === 1 ? [ends[0].show] : ends.length ? [] : [connect])], i.rateText(rate)),
    ...(ends.length > 1 ? ends.map((e) => row([e.show], i.rateText(e.rate))) : []),
    ...(out ? [] : firstNote(p, i)),
    ...(out ? [] : mixFields(p, i)),
    // An output can go to as many others as the person wants.
    ...(out && ends.length ? [connect] : []),
    ...rest,
  );
}
/** The person puts a place somewhere. All others stay where they are, thus they need their places first. */
const byHand = (p: Place, f: (p: Place) => void) =>
  withPlaces(() => {
    if (byId(p.id)) change(() => f(byId(p.id)));
  });
const rotateOutpost = (id: string) =>
  withPlaces(() => {
    if (outpostOf(plan, id)) change(() => rotate(placesIn(plan, id), sources, result.copies));
  });
/** Puts all of these on standby, or takes them off it if all of them are. Nothing if none of them can be that. */
function standbyButton(all: (Place | Outpost)[]): Node[] {
  const some = all.filter((q) => !("source" in q) || canStandBy(q)),
    on = some.every((q) => q.standby);
  if (!some.length) return [];
  return [
    keyed(
      "Standby",
      "S",
      () =>
        change(() => {
          for (const q of some) {
            if (on) delete q.standby;
            else q.standby = true;
          }
        }),
      { id: "standby", ariaPressed: String(on), title: "On standby, it makes nothing, takes nothing and needs no power. Its connections stay." },
    ),
  ];
}
/** Says that all of these are full, or that they fill if all of them are full. Only what stores items has this: a container, a depot and a Space Elevator. */
function fullButton(all: (Place | Outpost)[]): Node[] {
  const some = all.filter((q): q is Place => "source" in q && canBeFull(q)),
    on = some.every(isFull);
  if (!some.length) return [];
  return [
    keyed(
      "Full",
      "F",
      () =>
        change(() => {
          for (const p of some) {
            if (on) delete p.full;
            else p.full = true;
          }
        }),
      { id: "full", ariaPressed: String(on), title: "When it is full, it takes in only what goes out again, such as to a machine. Until then it takes all that it can." },
    ),
  ];
}
/** If something is locked, and nothing in it could be locked too. */
const isLocked = (all: (Place | Outpost)[]) => {
  const some = lockable(plan, sources, result, all);
  return some.length > 0 && some.every((p) => p.lock);
};
/** Locks all of these at their numbers, or unlocks them if all of them are locked. What has no numbers now, such as a machine on standby, shows the button too, but it does nothing. */
function lockButton(all: (Place | Outpost)[]): Node[] {
  const some = lockable(plan, sources, result, all),
    on = isLocked(all);
  if (all.every((q) => "source" in q && !canLock(q))) return [];
  return [
    keyed("Lock", "L", () => change(() => some.forEach((p) => (on ? unlock(p) : lock(plan, sources, result, p)))), {
      id: "lock",
      ariaPressed: String(on),
      disabled: !some.length,
      title: some.length
        ? "As if you built it as it shows: the count and the clock speed stay, and it runs as in the game. Unlock it, and your own numbers come back."
        : "It does not work now, so it has no numbers to lock.",
    }),
  ];
}
const lockNote = (p: Place): Node[] => (p.lock ? [el("p", { className: "soft", id: "locked" }, padlock(), " Locked. Unlock it to change its numbers.")] : []);
/** If something works only when an outpost around it does, the name of that outpost. */
function standbyNote({ in: level }: Place | Outpost): Node[] {
  const o = pathTo(plan, level).find((q) => q.standby);
  return o
    ? [
        el(
          "p",
          { className: "soft", id: "standby-by" },
          "On standby with ",
          button(o.name, () => goTo(o.id)),
          ".",
        ),
      ]
    : [];
}
const placeButtons = (p: Place) =>
  el(
    "div",
    { className: "actions" },
    ...(isSingle(p) || sourceOf(p).missing || p.id === inside ? [] : [keyed("Open", "O", () => enter(p.id), { title: "See the machines in it" })]),
    keyed("Rotate", "R", () => byHand(bottomOf(p), (q) => ((q.turns = (q.turns + 1) % 4), snap(q, sourceOf(q))))),
    ...standbyButton([p]),
    ...fullButton([p]),
    ...lockButton([p]),
    ...copyButtons(),
    keyed("Remove", "Del", () => removePlace(p.id, false), { id: "remove" }),
  );
/** How high it stands. */
function heightField(p: Place) {
  const base = bottomOf(p);
  return field(
    "Height above ground (m)",
    numberInput("height", base.at[1], (v) => (base.at = [base.at[0], v ?? 0, base.at[2]]), { props: { step: "4" }, run: (f) => byHand(base, f) }),
    true,
  );
}
/** How the copies stand, and where. This changes no rate. */
const layoutPart = (p: Place, rows: Node[] = []) =>
  el("div", { id: "layout" }, el("h3", {}, "Layout"), ...rows, el("div", { className: "fields" }, heightField(p), whereSelect([p.id], p.in)));
/** One that the plan has only by its name. */
/** The title of a blueprint or a machine. As on the cards, a blueprint has a line around it. */
const placeTitle = (p: Place) => {
  const { name } = sourceOf(p);
  return el("h2", {}, isSingle(p) ? pictured(iconAt(p.id), name) : el("span", { className: "kind" }, pictured(iconAt(p.id), name)));
};
const missingDetails = (p: Place): Node[] => [
  placeTitle(p),
  ...warnings(result.problems.filter((q) => q.place === p.id)),
  el("div", { className: "files" }, ...pickButtons()),
  layoutPart(p),
  placeButtons(p),
];
/** How fast the Dimensional Depots are, by the research of the person. */
const depotSpeed = (): Node =>
  el(
    "div",
    { className: "fields" },
    field(
      "Upload speed of all depots",
      el(
        "select",
        { id: "upload", title: "What you unlocked in the MAM", onchange: (e: Event) => change(() => (plan.upload = +(e.target as HTMLSelectElement).value)) },
        ...UPLOADS.map((n, i) => el("option", { value: String(n), selected: n === uploadOf(plan) }, `${n}/min` + (i ? "" : " (no upgrade)"))),
      ),
      true,
    ),
  );
/** The fastest belt that the person has. No row, no belt and no resource line of the plan needs a faster one. */
const beltField = (): Node =>
  field(
    "Max belt",
    el(
      "select",
      {
        id: "max-belt",
        title: "The fastest belt that you unlocked. If it is not enough for a row, the copies stand in more rows.",
        onchange: (e: Event) =>
          change(() => {
            const mark = +(e.target as HTMLSelectElement).value;
            if (mark === maxBelt({ unlocked: plan.unlocked })) delete plan.belt;
            else plan.belt = mark;
          }),
      },
      ...Belt.speeds.flatMap((rate, i) => {
        const mark = i + 1,
          isMax = mark === maxBelt(plan);
        // The first belt is always there.
        return isMax || mark === 1 || canUse(plan, BELTS[i]) ? [el("option", { value: String(mark), selected: isMax }, `Mk.${mark} (${numberFormat(rate)}/min)`)] : [];
      }),
    ),
    true,
  );
/** Why a sink does not get the points that the person set. */
function heldPoints(p: Place): string | undefined {
  const now = pointsAt(p.id),
    own = [...(p.asks ?? [])].reduce((sum, [i, rate]) => sum + rate * i.sinkPoints, 0);
  const sign = signOf(p, "points");
  if (!p.points || isOnStandby(plan, p) || sign === "<" || (sign === ">" && now > p.points) || (!isLess(now, p.points) && !isMore(now, p.points))) return;
  const items = sunkAt(plan, p.id);
  // Then no item is there that can bring more or less.
  return items.length && (own > p.points || items.every((i) => p.asks?.get(i)))
    ? `The rates that are set give ${numberFormat(own)} points/min.`
    : `Only ${numberBeside(now, p.points)} points/min is possible.`;
}
/** How many of an item the phase of a Space Elevator needs, and how long they take. */
function neededRow(p: Place, item: Item): Node {
  const count = neededOf(p.source, item),
    rate = sunk(p.id, item);
  return pair(`${numberFormat(count)} needed`, rate > 0 ? timeText(count / rate) : "");
}
/** How long the phase of a Space Elevator takes with what comes in. */
const minutesAt = (p: Place) => minutesOf(p.source, partsAt(p));
/** Why a Space Elevator does not complete its phase in the time that the person set. While a part is not connected, the card says that. */
function heldTime(p: Place): string | undefined {
  if (!p.minutes || signOf(p, "minutes") === ">") return;
  const now = minutesAt(p);
  if (now === Infinity || now < p.minutes * 1.0005) return;
  const own = Math.max(...needsOf(p.source).map(([item, count]) => (p.asks?.get(item) ? count / p.asks.get(item)! : 0)));
  return own > p.minutes * 1.0005 ? `With the rates that are set, it takes ${timeText(Math.max(own, now))}.` : `It takes at least ${timeText(now)}.`;
}
/** In how much time a Space Elevator must complete its phase. */
function timeField(p: Place): Node {
  const now = minutesAt(p),
    input = el("input", {
      id: "phase-time",
      autocomplete: "off",
      value: p.minutes ? timeInput(p.minutes) : "",
      placeholder: now < Infinity ? timeInput(now) : "",
      title:
        "In how much time the phase must be complete: hours and minutes such as 8:30, also with seconds such as 8:30:15, or hours such as 8.5. The parts without a rate come just fast enough for it.",
      onchange() {
        const text = input.value.trim(),
          minutes = minutesIn(text);
        if (text && !minutes) {
          input.dataset.wrong = "";
          return showError(input, minutes === 0 ? "This must be more than 0." : "Write hours and minutes, such as 8:30, or hours, such as 8.5.");
        }
        delete input.dataset.wrong;
        commit(input, () => (minutes ? (p.minutes = minutes) : delete p.minutes));
      },
    }),
    fields = el(
      "div",
      { className: "together" },
      field(
        "Time to complete",
        signed(withUnit(input, "h"), p, "minutes", now, (v) => (p.minutes = v)),
        true,
      ),
    ),
    held = heldTime(p);
  if (held) showError(input, held);
  return fields;
}
/** What the field of the time does not say. */
function timeNote(p: Place): Node[] {
  const now = minutesAt(p),
    text = now === Infinity ? phaseNow(p) : p.minutes && signOf(p, "minutes") !== ">" && now < p.minutes * 0.9995 ? `Only ${timeText(now)} is needed.` : "";
  return text ? [el("p", { className: "note all", id: now === Infinity ? "phase-note" : "less" }, isFull(p) && text === "Full" ? fullMark() : text)] : [];
}
/** The phase of a Space Elevator, and how long it takes with what comes in. */
const phaseFields = (p: Place): Node =>
  el(
    "div",
    { className: "fields" },
    field(
      "Phase",
      el(
        "select",
        {
          id: "phase",
          onchange: (e: Event) => {
            const phase = +(e.target as HTMLSelectElement).value;
            storage(elevatorKey(phase));
            change(() => setPhase(plan, p, phase));
          },
        },
        ...Phase.all.map(({ number: n }) => el("option", { value: String(n), selected: n === phaseNumber(p.source) }, phaseName(n).replace("Phase ", ""))),
      ),
      true,
    ),
    timeField(p),
    ...timeNote(p),
  );
/** What comes to a sink or a storage: how much of each item it asks for, and from where. */
function sinkInputs(p: Place, items: Item[]): Node[] {
  if (!items.length) return [];
  const fields = el("div", { className: "fields", id: "asks" });
  for (const item of items) {
    const hand = handed(p.id, item) > 0.001,
      now = hand ? handed(p.id, item) : sunk(p.id, item),
      set = p.asks?.get(item),
      sign = signOf(p, `asks ${item}`),
      put = (v?: number) => {
        p.asks = new ItemMap(p.asks).with(item, v || undefined);
      },
      input = numberInput(`ask-${item}`, set, put, {
        check: (v) =>
          !(v > 0 || Number.isNaN(v)) ? "This must be more than 0." : v < (p.fills?.get(item) ?? 0) ? `${item.rateText(p.fills!.get(item)!)} of it is to fill.` : undefined,
        props: { placeholder: numberFormat(now), title: "How much it asks for. Leave it empty to take only what the others leave over." },
      });
    const links = plan.links.filter((l) => l.to === p.id && l.item === item),
      // The field of the points has them already.
      single = items.length === 1,
      ends = links.map((l) => {
        const rate = result.flows[l.id] ?? 0;
        return {
          show: linkJoint(l, false) as Child,
          rate: item.rateText(rate),
          points: takesParts(p.source) || !rate || (single && links.length === 1) ? undefined : points(item, rate),
        };
      });
    if (!links.length) for (const show of inputJoints(p, item)) ends.push({ show, rate: item.rateText(0), points: undefined });
    fields.append(
      field(itemName(item), signed(withUnit(input, item.unit.trim()), p, `asks ${item}`, now, put), true),
      ...(set !== undefined && !hand && sign !== "=" && !isMet(now, set, sign) && (sign === "<" || now > set) ? [staysNote(item, now, sign)] : []),
      ...(hand ? [el("p", { className: "note all" }, "Nothing brings it here, so put it in by hand.")] : []),
      endsBelow(ends, ...(ends.length ? [] : [connectButton({ id: p.id, item, out: false }, false)]), ...(isElevator(p.source) ? [neededRow(p, item)] : [])),
    );
    if (set !== undefined && sign !== "<" && !isOnStandby(plan, p) && isLess(now, set))
      showError(
        input,
        p.source === DEPOT && !isLess(sunk(p.id), uploadOf(plan))
          ? `The upload speed is only ${numberFormat(uploadOf(plan))}/min.`
          : `Only ${rateBeside(item, now, set)} is possible.`,
      );
  }
  // More would come, but the belt can't bring it. That is no fault, as in the game: what comes before it makes less.
  if (result.fullBelts.some((b) => b.place === p.id)) {
    const max = fastest(plan);
    fields.append(el("p", { className: "note all", id: "full-belt" }, `The belt is full. Mk.${max.belt} carries only ${numberFormat(mostOn(false, max))}/min.`));
  }
  return [el("h3", {}, "Inputs"), fields];
}
/** What stays in a container, in a section of its own, so that each input has only its rate and where it comes from, as the outputs do. */
function fillFields(p: Place, items: Item[]): Node[] {
  const comes = (item: Item) => plan.links.some((l) => l.to === p.id && l.item === item) || inputJoints(p, item).length > 0,
    goes = (item: Item) => !!p.sends?.get(item) || plan.links.some((l) => l.from === p.id && l.item === item),
    // Where nothing goes on, all that comes in fills it, and the input has that rate already.
    some = isFull(p) ? [] : items.filter((item) => p.fills?.get(item) || (passesOn(p.source) && comes(item) && goes(item)));
  if (!some.length) return [];
  const fields = el("div", { className: "fields", id: "fills" });
  for (const item of some) addFill(fields, p, item);
  return [el("h3", {}, "Fill"), fields];
}
/** What comes where the person set a most or a least, if it is another number. */
const staysNote = (item: Item, now: number, sign: Sign) =>
  el("p", { className: "note all" }, sign === "<" ? `Only ${item.rateText(now)} is left over.` : `With what is left over, it is ${item.rateText(now)}.`);
/** How much of an item a container keeps to fill up, on top of what goes on. */
function addFill(fields: Element, p: Place, item: Item) {
  const now = Math.max(0, sunk(p.id, item) - sentFrom(p.id, item)),
    set = p.fills?.get(item),
    put = (v?: number) => {
      p.fills = new ItemMap(p.fills).with(item, v || undefined);
    },
    input = numberInput(`fill-${item}`, set, put, {
      check: (v) =>
        !(v > 0 || Number.isNaN(v)) ? "This must be more than 0." : v > (p.asks?.get(item) ?? Infinity) ? `Only ${item.rateText(p.asks!.get(item)!)} comes in.` : undefined,
      props: {
        placeholder: numberFormat(now),
        title: "How much stays here to fill it, on top of what goes on. The rates that you set after it come first. Leave it empty to keep all that comes.",
      },
    });
  const sign = signOf(p, `fills ${item}`);
  fields.append(field(itemName(item), signed(withUnit(input, item.unit.trim()), p, `fills ${item}`, now, put), true));
  if (set !== undefined && !isMet(now, set, sign) && sign !== "=" && (sign === "<" || now > set)) fields.append(staysNote(item, now, sign));
  if (set !== undefined && sign !== "<" && !isOnStandby(plan, p) && isLess(now, set)) showError(input, `Only ${rateBeside(item, now, set)} is left after what goes on.`);
}
/** How many points a sink asks for, from all its items. */
function pointsField(p: Place): Node {
  const input = numberInput("points", p.points, (v) => (v ? (p.points = v) : delete p.points), {
      check: (v) => (v > 0 || Number.isNaN(v) ? undefined : "This must be more than 0."),
      props: { placeholder: numberFormat(pointsAt(p.id)), title: "How many points it asks for. The items without a rate bring them, all with the same rate." },
    }),
    held = heldPoints(p),
    fields = el(
      "div",
      { className: "fields" },
      field(
        "Points",
        signed(withUnit(input, "points/min"), p, "points", pointsAt(p.id), (v) => (p.points = v)),
        true,
      ),
    );
  if (held) showError(input, held);
  return fields;
}
/** What goes to the storage in some places, and to which kind. A part that only goes to a container is not in the Dimensional Depot. */
function storageList(places: Place[]): Node[] {
  const rows = places
    .filter((p) => isStorage(p.source) && !isElevator(p.source))
    .flatMap((p) => sunkAt(plan, p.id).map((item) => ({ p, item, rate: Math.max(0, sunk(p.id, item) - sentFrom(p.id, item)) })))
    // What a container sends on does not stay there.
    .filter(({ p, item, rate }) => rate > 1e-3 || !(sentFrom(p.id, item) > 0));
  if (!rows.length) return [];
  return [
    el("h3", {}, "Storage"),
    el(
      "ul",
      { id: "storage" },
      ...rows.map(({ p, item, rate }) =>
        el(
          "li",
          { className: "pair" },
          pictured(
            item.key,
            el(
              "span",
              { className: "stored" },
              item.name,
              el(
                "small",
                {},
                button(sourceOf(p).name, () => goTo(p.id)),
              ),
            ),
          ),
          el("span", {}, item.rateText(rate)),
        ),
      ),
    ),
  ];
}
/** The phases of the Space Elevators in some places, and how long they take. */
function phaseList(places: Place[]): Node[] {
  const some = places.filter((p) => isElevator(p.source));
  if (!some.length) return [];
  return [
    el("h3", {}, ELEVATOR_NAME),
    el(
      "ul",
      { id: "phases" },
      ...some.map((p) =>
        el(
          "li",
          {},
          pair(
            button(phaseName(phaseNumber(p.source)), () => goTo(p.id)),
            isFull(p) && !isOnStandby(plan, p) ? fullMark() : phaseNow(p),
          ),
        ),
      ),
    ),
  ];
}
/** If a container is the larger one, which has two inputs and two outputs. */
function industrialBox(p: Place): Node[] {
  if (p.source !== INDUSTRIAL && !canUse(plan, ...toUnlock(storage(INDUSTRIAL)))) return [];
  const box = el("input", {
    type: "checkbox",
    id: "industrial",
    checked: p.source === INDUSTRIAL,
    onchange: () =>
      change(() => {
        p.source = storage(box.checked ? INDUSTRIAL : STORAGE).key;
        // Each connection gets an opening again: two inputs have room for two items without a merger.
        for (const l of plan.links) {
          if (l.from === p.id) l.fromPort = "";
          if (l.to === p.id) l.toPort = "";
        }
        mendLinks(plan, sources);
      }),
  });
  return [el("label", { className: "check", title: `${INDUSTRIAL_NAME}: two inputs and two outputs` }, box, "Industrial")];
}
/** What an opening of the open card sends or gets, while nothing comes yet. */
const allAt = (port: string, links: Plan["links"], out = true) =>
  (plan.belts ?? []).flatMap((b) => {
    const [here, at, there] = out ? [b.from, b.fromPort, b.to] : [b.to, b.toPort, b.from];
    if (here !== chosen || at !== port || links.some((l) => (out ? l.to : l.from) === there)) return [];
    return [
      {
        show: jointOf(
          out,
          nameOf(there),
          () => goTo(there),
          () => cut([ALL + b.id]),
        ),
        rate: "0/min",
      },
    ];
  });
/** The priority of each input of a Priority Merger, and what comes there. */
function priorityDetails(p: Place): Node[] {
  const items = itemsAt(p),
    inputs = INPUTS.flatMap(({ side, name }): Node[] => {
      const port = portOfInput(side),
        links = plan.links.filter((l) => l.to === p.id && l.toPort === port),
        now = p.priorities?.[side] ?? 0,
        select = el(
          "select",
          { id: `input-${side}`, onchange: () => change(() => setPriority(p, side, +select.value)) },
          ...LEVELS.map((text, level) => el("option", { value: String(level), selected: level === now }, text)).reverse(),
        ),
        ends = [...new Set(links.map((l) => l.from))]
          .map((from) => {
            const belt = links.filter((l) => l.from === from);
            return {
              show: jointOf(
                false,
                nameOf(from),
                () => goTo(from),
                () => change(() => disconnect(plan, belt)),
              ),
              rate: `${numberFormat(belt.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), 0))}/min`,
            };
          })
          .concat(allAt(port, links, false));
      return [field(`${name} input`, select, true), ratesBelow(ends, ...(ends.length ? [] : [connectButton({ id: p.id, out: false, port }, false)]))];
    });
  return [
    placeTitle(p),
    el("p", { className: "soft" }, sinkText(p.id)),
    ...warnings(result.problems.filter((q) => q.place === p.id)),
    el("h3", {}, "Inputs"),
    el("div", { className: "fields" }, ...inputs),
    ...(items.length ? [el("h3", {}, "Outputs"), el("ul", { className: "items", id: "sent" }, ...items.map((item) => itemRow(p, item, true, sentFrom(p.id, item))))] : []),
    layoutPart(p),
    placeButtons(p),
  ];
}
/** What each output of a Smart Splitter lets through, and where it goes. */
function smartDetails(p: Place): Node[] {
  const items = itemsAt(p),
    outputs = OUTPUTS.flatMap(({ side, name }): Node[] => {
      const rule = p.rules?.[side],
        port = portOf(side),
        links = plan.links.filter((l) => l.from === p.id && l.fromPort === port),
        rateOfAll = (all: typeof links) => all.reduce((sum, l) => sum + (result.flows[l.id] ?? 0), 0),
        option = (value: string, text: string) => el("option", { value, selected: value === `${rule ?? "any"}` }, text),
        select = el(
          "select",
          { id: `output-${side}`, onchange: () => change(() => setRule(plan, sources, p, side, ruleOf(select.value), true)) },
          option("any", GENERAL.any),
          ...items.map((i) => option(i.key, i.name)),
          ...Object.entries(GENERAL).flatMap(([value, text]) => (value === "any" ? [] : [option(value, text)])),
        );
      return [
        field(`${name} output`, select, true),
        ratesBelow(
          [...new Set(links.map((l) => l.to))]
            .map((to) => {
              const those = links.filter((l) => l.to === to);
              return { show: linkJoint(those[0], true), rate: `${numberFormat(rateOfAll(those))}/min` };
            })
            .concat(allAt(port, links)),
          connectButton({ id: p.id, item: isGeneral(rule) ? undefined : rule, out: true, port }, links.length > 0),
        ),
      ];
    });
  return [
    placeTitle(p),
    el("p", { className: "soft" }, sinkText(p.id)),
    ...warnings(result.problems.filter((q) => q.place === p.id)),
    ...(items.length ? [] : [el("p", { className: "soft" }, "Drag an output here, and then up to three inputs.")]),
    ...(items.length ? [el("h3", {}, "Inputs"), el("ul", { className: "items", id: "got" }, ...items.map((item) => itemRow(p, item, false, sunk(p.id, item))))] : []),
    el("h3", {}, "Outputs"),
    el("div", { className: "fields" }, ...outputs),
    layoutPart(p),
    placeButtons(p),
  ];
}
/** What goes through a merger or a splitter. */
function junctionDetails(p: Place): Node[] {
  const items = itemsAt(p),
    merges = p.source === MERGER,
    list = (title: string, id: string, out: boolean) => [
      el("h3", {}, title),
      el("ul", { className: "items", id }, ...items.map((item) => itemRow(p, item, out, out ? sentFrom(p.id, item) : sunk(p.id, item)))),
    ];
  return [
    placeTitle(p),
    el("p", { className: "soft" }, sinkText(p.id)),
    el(
      "p",
      { className: "soft" },
      items.length
        ? `${beltsAt(plan, p).length} of 3 ${merges ? "inputs" : "outputs"} used`
        : merges
          ? "Drag up to three outputs here."
          : "Drag an output here, and then up to three inputs.",
    ),
    ...warnings(result.problems.filter((q) => q.place === p.id)),
    ...(items.length ? [...list("Inputs", "got", false), ...list("Outputs", "sent", true)] : []),
    layoutPart(p),
    placeButtons(p),
  ];
}
/** What a Space Elevator needs for its phase, and from where that comes. */
const elevatorDetails = (p: Place): Node[] => [
  placeTitle(p),
  ...standbyNote(p),
  ...warnings(result.problems.filter((q) => q.place === p.id)),
  phaseFields(p),
  ...sinkInputs(p, itemsAt(p)),
  ...addAll(p, itemsAt(p)),
  layoutPart(p),
  placeButtons(p),
];
/** What a sink takes, and from where. */
function sinkDetails(p: Place): Node[] {
  const items = itemsAt(p),
    stores = isStorage(p.source),
    all = sunk(p.id),
    // The fields below have the points, and the rate of a single item.
    size = listed([
      ...(isOnStandby(plan, p) ? ["Standby"] : isFull(p) ? [fullMark()] : items.length && all > 0.001 ? [] : [sinkText(p.id)]),
      ...(items.length > 1 ? [counted(items.length, "item"), ...(all > 0.001 ? [`${numberFormat(all)}/min`] : [])] : []),
      ...(items.length && !stores ? [powerSum([p])] : []),
    ]);
  return [
    placeTitle(p),
    ...(size.length ? [el("p", { className: "soft" }, ...size)] : []),
    ...standbyNote(p),
    ...(items.length ? [] : [el("p", { className: "soft" }, "Drag an output here. It takes what the other connections leave over, or a rate that you set.")]),
    ...warnings(result.problems.filter((q) => q.place === p.id)),
    ...(p.source === DEPOT ? [depotSpeed()] : []),
    ...(passesOn(p.source) ? industrialBox(p) : []),
    ...(stores || !(items.length || p.points) ? [] : [pointsField(p)]),
    ...sinkInputs(p, items),
    ...fillFields(p, items),
    ...(passesOn(p.source) && items.length
      ? [el("h3", {}, "Outputs"), el("ul", { className: "items", id: "sent" }, ...items.map((item) => itemRow(p, item, true, sentFrom(p.id, item))))]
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
    free = () => (delete p.stack, (p.stack = stackFor(p, s, copies, spreadOf(plan, p.in)))),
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
      return most > 0 ? [`Mk.${markOn(most, pipe)} ${pipe ? "pipes" : "belts"}`] : [];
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
        `All ${copies} copies take ${size} m (width × length × height).`,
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
      ? [
          el(
            "span",
            { className: "steps" },
            step("−", -1, "One less is built"),
            el("span", {}, `${numberFormat(done)} of ${numberFormat(copies)}`),
            step("+", 1, "One more is built"),
          ),
        ]
      : [],
  };
}
/** What a person puts in the machines of some places: the Power Shards for their clock speeds, and the Somersloops that their files have. */
function inMachines(places: Place[]): [Child, string][] {
  let shards = 0,
    sloops = 0;
  for (const p of places) {
    const { copies, speed } = result.copies[p.id],
      { factory } = sourceOf(p);
    shards += factory.analysis.powerShards(speed) * copies;
    sloops += factory.machines.reduce((sum, m) => sum + m.somersloops, 0) * copies;
  }
  return [
    ...(shards ? [[pictured("Desc_CrystalShard", "Power Shards"), numberFormat(shards)] as [Child, string]] : []),
    ...(sloops ? [[pictured("Desc_WAT1", "Somersloops"), numberFormat(sloops)] as [Child, string]] : []),
  ];
}
/** What to place in the game, and the settings of its machines. */
function toPlace(p: Place, s: Source): Node[] {
  const { copies, speed } = result.copies[p.id],
    m = mineOf(p.source),
    single = machineOf(p.source);
  if (!copies) return [];
  const { rows, columns, floors } = stackOf(p, s, copies),
    { machines } = s.piece,
    clocks = new Set(machines.map((g) => g.machine.clock ?? 1)),
    lines = [
      ...(rows > 1 ? [`${rows} rows`] : []),
      ...(rows > 1 || floors > 1 ? [`${rows > 1 ? "of " : "rows of "}${columns}`] : []),
      ...(floors > 1 ? [`on ${floors} floors`] : []),
    ].join(" "),
    first = copyWord(p, 2),
    { box, count } = builtFields(p);
  return [
    el("h3", {}, "What to place"),
    el(
      "div",
      { id: "place" },
      ul([
        [first[0].toUpperCase() + first.slice(1), numberFormat(copies) + (m && !m.nodes && purities(m).length > 1 ? `, ${m.purity}` : "") + (lines ? ` in ${lines}` : "")],
        ...(single ? ([["Recipe", recipeName(single)]] as [Child, string][]) : []),
        // The machines of a blueprint can have clock speeds of their own.
        ...(clocks.size > 1
          ? machines.map((g): [Child, string] => [`Clock of ${g.count} × ${g.machine.recipe?.name ?? "machine"}`, percent((g.machine.clock ?? 1) * speed)])
          : [["Clock of each machine", percent((machines[0]?.machine.clock ?? 1) * speed)] as [Child, string]]),
        ...inMachines([p]),
      ]),
    ),
    el("div", { className: "pair built" }, el("label", { className: "todo" }, box, "Built"), ...count),
  ];
}
/** The name of an opening, from the item that it has in this plan. */
const portName = (p: Place, port: Port) => `${itemAt(plan, p, sourceOf(p), port)?.name ?? ""} ${port.out ? "out" : "in"}`;
/** The belts and the pipes to upgrade or to downgrade in the blueprint, so that they are as in the 3D view: the marks, and where they go. */
function changesOf(p: Place, s: Source, copies: number): { marks: string[]; list: [string, string][] } {
  const marks = new Set<string>();
  // The belts of single machines are not in a file, thus the model has the right ones.
  if (!copies || !canStack(s) || machineOf(s.key)) return { marks: [], list: [] };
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
      const { parts, isNew } = changesFor(s, lane, columns, rateAt(plan, p, s, lane.port, result) / copies, fastest(plan));
      let start = 1;
      const texts = parts.map((q) => {
        // Each of them stays on one line.
        const text = (markText(q.mark) + say(q.copies, start, isNew)).replaceAll(" ", "\u00a0").replace("–", "–\u2060");
        start += q.copies;
        return text;
      });
      if (p.turned?.includes(lane.port.id)) texts.push("other end");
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
    "Other end: the items come in at the other end of the row, because that is shorter. Turn the splitters of this input around (180°), and build its belts in the other direction.",
  ]);
  return [title, el("div", { id: "changes" }, ul(list))];
}
function placeDetails(p: Place): Node[] {
  const s = sourceOf(p),
    m = mineOf(p.source),
    single = machineOf(p.source),
    { copies, speed, efficiency, why: waits } = result.copies[p.id],
    feeders = onlyFor(plan, sources, p.id).length,
    made = [...tradeIn(s.piece).keys()].filter((i) => rateOf(s, i) > 0),
    fuels = raw.has(baseOf(p.source)) ? fuelsOf(raw.get(baseOf(p.source))!) : [],
    needed = [...s.piece.net.keys()].filter((i) => s.piece.net.get(i)! < 0),
    { machines, power, makes } = result.load[p.id],
    size = listed([...(m || single || !machines ? [] : [counted(machines, "machine")]), ...(power || makes ? [powerSum([p])] : [])]),
    standby = isOnStandby(plan, p),
    text = copies ? size : [standby ? "Standby" : made.length ? "Not used" : "Makes nothing"],
    head: Node[] = [
      placeTitle(p),
      // The count and the clock speed are in the fields.
      ...(text.length ? [el("p", { className: "soft" }, ...text)] : []),
      ...standbyNote(p),
      ...lockNote(p),
      // What a limit holds back shows at the fields.
      ...warnings(result.problems.filter((q) => q.place === p.id && !q.short)),
    ];
  if (!copies && !made.length) head.push(el("p", { className: "soft" }, "It has no machine with a recipe, thus it does not count in the numbers."));

  // What it is, what it must make, and how many there can be.
  const item = p.output?.item ?? made[0],
    // The item whose rate is set. It can be an input, which sets the same number at the recipe's rate.
    own = (p.output && rateSet(p, s)!.item) ?? item,
    kind = [...(single ? [recipeField(p, single)] : []), ...(fuels.length > 1 ? [fuelField(p, fuels)] : []), ...(m ? mineFields(p, m) : [])];
  // Without a number of the person, the field shows what it makes for the others.
  const feeds = feedsOthers(plan, sources, p.id),
    rateNow = (i: Item) => Math.abs(rateOf(s, i)) * (result.runs[p.id] ?? 0),
    amount = rateNow(own),
    leave = `Leave it empty to make as much as ${feeds ? "the others need" : "possible"}`,
    // What an empty field means.
    // If a clock speed sets the size, the green numbers in the graph say enough.
    note =
      standby || p.lock
        ? ""
        : !p.output
          ? (["limit", "clock"] as const).some((key) => p[key] !== undefined && (ownSign(p, key) ?? "<") !== "<")
            ? ""
            : "As much as the others need."
          : !p.output.most || (result.grown[p.id] ?? p.id) !== p.id
            ? ""
            : p.id in result.most
              ? "As much as possible."
              : `One ${copyWord(p, 1)}, because no count is set.`,
    set = p.output && !p.output.auto,
    /** The sign that a number for this item has, or would have. */
    signAs = (i: Item) => {
      const q = { ...p, output: made.includes(i) ? { item: i, rate: 1 } : outputFrom(s, i, 1) };
      return set && i !== own ? usualSign(plan, sources, { ...q, signs: undefined }, "output") : usualOr(q, "output");
    },
    outputAt = (i: Item, rate: number) => (made.includes(i) ? { item: i, rate } : outputFrom(s, i, rate)),
    // One number sets them all, because a recipe ties them together.
    rateField = (i: Item, id: string, makes: boolean) =>
      field(
        itemName(i),
        withSign(
          withUnit(
            numberInput(
              id,
              i !== own || p.output?.most ? undefined : rateSet(p, s)?.rate,
              (v) => {
                // An empty field of another item changes nothing.
                if (!v && i !== own) return;
                if (i !== own) setSign(p, "output");
                // At the end of a line, no other blueprint says how much is needed (giveWork takes this away in the middle of one).
                p.output = v ? outputAt(i, v) : { item, rate: rateOf(s, item), auto: true, most: true };
              },
              {
                check: (v) => (v > 0 || Number.isNaN(v) ? undefined : `This must be more than 0. ${leave}.`),
                props: {
                  placeholder: numberFormat(rateNow(i)),
                  title: `How much it ${makes ? "makes" : "takes"} in all. ${leave}.`,
                },
              },
            ),
            i.unit.trim(),
          ),
          [p],
          "output",
          signAs(i),
          taking(rateNow(i), (v) => {
            p.output = outputAt(i, v);
          }),
        ),
        true,
      ),
    outputs = made.map((i, k) => rateField(i, k ? `goal-${i}` : "goal", true)),
    // What makes nothing has no output that its inputs could set.
    inputs = made.length ? needed.map((i) => rateField(i, `need-${i}`, false)) : [],
    goal = [...outputs, ...inputs][[...made, ...needed].indexOf(own)],
    limit = field(
      "Count",
      signed(
        withUnit(
          numberInput("limit", p.limit, (v) => (v === undefined ? delete p.limit : (p.limit = v)), {
            max: MOST_COUNT,
            props: { placeholder: numberFormat(copies), title: "Leave it empty to take as many as needed. The whole plan keeps to what you set." },
          }),
          copyWord(p, 2),
        ),
        p,
        "limit",
        copies,
        (v) => (p.limit = v),
      ),
    ),
    top = topSpeed(s, fastest(plan)),
    clock = field(
      "Clock",
      signed(
        withUnit(
          numberInput("clock", p.clock && +(p.clock * 100).toFixed(4), (v) => (v ? (p.clock = v / 100) : delete p.clock), {
            min: 1,
            max: +(top * 100).toFixed(2),
            why: top < Machine.maxClock ? "Faster than that, one of its machines, belts or pipes can't keep up." : undefined,
            props: {
              placeholder: String(+(((p.lock && p.clock) || (copies ? speed : 1)) * 100).toFixed(1)),
              title: "Leave it empty to take what is needed, up to 100%. If the nodes that you have are not enough for a set output, it can be up to 250%.",
            },
          }),
          "%",
        ),
        p,
        "clock",
        speedOf(p),
        (v) => (p.clock = v),
      ),
    );
  const making = el(
      "div",
      { className: "fields", id: "makes" },
      ...outputs.flatMap((e, k) => {
        const { ends, connect, rest } = itemEnds(p, made[k], true),
          more = [...(made[k] === Item.power ? [] : [connect]), ...rest];
        return [
          e,
          ...(ends.length || more.length
            ? [
                endsBelow(
                  ends.map((q) => ({ show: q.show, rate: made[k].rateText(q.rate) })),
                  ...more,
                ),
              ]
            : []),
        ];
      }),
    ),
    taken = el(
      "div",
      { className: "fields", id: "takes" },
      ...inputs.flatMap((e, k) => {
        const i = needed[k],
          { ends, connect } = itemEnds(p, i, false);
        return [
          e,
          endsBelow(
            ends.map((q) => ({ show: q.show, rate: i.rateText(q.rate) })),
            ...(ends.length ? [] : [connect]),
            ...firstNote(p, i),
            ...mixFields(p, i),
          ),
        ];
      }),
    ),
    settings: Node[] = kind.length ? [el("fieldset", { className: "fields", disabled: !!p.lock }, ...kind)] : [],
    /** The texts about them stand in the same grid, thus they all have its gaps. */
    amounts = el("div", { className: "fields" }, limit, ...(made.length ? [clock] : [])),
    short = result.short.find((q) => q.id === p.id),
    // The outputs that this limit holds back, of this place or of others. On standby, they say it themselves.
    holds = (standby ? [] : result.short).flatMap((q) => q.by.filter((b) => b.id === p.id).map((b) => ({ ...b, end: q.id }))),
    held = holds.filter((b) => b.rate === undefined),
    low = holds.filter((b) => b.rate !== undefined).sort((a, b) => b.rate! - a.rate!)[0];
  // One output has the note at its field. It is about all of them if there are more.
  if (note && !low)
    (made.length > 1 || own !== item ? making.lastElementChild! : (goal ?? making.lastElementChild))?.after(el("p", { id: "goal-note", className: "note all" }, note));
  if (goal && low)
    showError(
      goal.querySelector("input")!,
      button(sourceOf(byId(low.end)).name, () => goTo(low.end)),
      ` needs ${own.rateText(rateSet(p, s, low.rate)!.rate)} here.`,
    );
  if (goal && short) {
    const others = short.by.filter((b) => b.id !== p.id);
    showError(
      goal.querySelector("input")!,
      `Only ${rateBeside(own, rateSet(p, s, short.can)!.rate, rateSet(p, s)!.rate)} is possible.`,
      ...short.gates.flatMap((g) => [
        " ",
        button(outpostOf(plan, g.outpost)!.name, () => goTo(g.outpost)),
        ` ${g.out ? "sends out" : "takes in"} only ${g.item.rateText(g.rate)} of ${g.item.name}.`,
      ]),
      ...others.flatMap(({ id, rate }) => [
        " ",
        button(sourceOf(byId(id)).name, () => goTo(id)),
        isOnStandby(plan, byId(id)) ? " is on standby." : ` is limited to ${limitText(byId(id), rate === undefined ? undefined : sourceOf(byId(id)))}.`,
      ]),
    );
  }
  if (held.length) {
    const most = held.reduce((a, b) => (a.end !== p.id && (b.end === p.id || b.copies > a.copies) ? b : a)),
      // Whole percents, if the speed permits it.
      faster = Math.min(top, Math.ceil(most.speed * 100 - 1e-6) / 100);
    showError(
      limit.querySelector("input")!,
      ...(most.end === p.id
        ? [`${own.rateText(rateSet(p, s)!.rate)} needs ${most.copies} ${copyWord(p, most.copies)}.`]
        : [button(sourceOf(byId(most.end)).name, () => goTo(most.end)), ` needs ${most.copies} ${copyWord(p, most.copies)} here.`]),
      ...(made.length && most.speed <= top && !p.lock ? [" ", button(`Overclock to ${percent(faster)}`, () => change(() => (p.clock = faster)), { id: "overclock" })] : []),
    );
  }
  const badOutput = unmetAt(p.id, "output");
  if (goal && badOutput) showError(goal.querySelector("input")!, badOutput);
  // What the machines show in the game. An output of the person that is lower is no fault.
  if (efficiency !== undefined && !standby)
    amounts.append(el("p", { id: "efficiency", className: unmetAt(p.id, "clock") ? "error all" : "note all" }, `Efficiency ${percent(efficiency, 1)}. ${waits}`));
  const why = sizedBy(p),
    // An output and a count decide before all clock speeds.
    byClock = why && why.limit === undefined && !asksForSome(plan, why) && !fillsOf(why) && !makesAll(why),
    ratesOf = (some: ReadonlyMap<Item, number>) => [...some].map(([i, rate]) => `${i.rateText(rate)} of ${i.name}`),
    // A sink can ask for points and for rates, and a container for a rate that has a part to fill it.
    // At most asks for nothing.
    asks = [
      ...(why?.points && signOf(why, "points") !== "<" ? [`${numberFormat(why.points)} points/min`] : []),
      // Without a number of its own, it can ask for what the rate of its outpost brings.
      ...ratesOf(
        why && !why.asks && !why.points && !why.minutes
          ? (asksOf(plan, why) ?? new ItemMap())
          : new ItemMap([...(why?.asks ?? [])].filter(([i]) => signOf(why!, `asks ${i}`) !== "<")),
      ),
    ],
    fills = ratesOf((why && fillsOf(why)) ?? new ItemMap()),
    asked = [
      ...(why?.minutes && signOf(why, "minutes") !== ">" ? [`completes its phase in ${timeText(why.minutes)}`] : []),
      ...(asks.length ? [`asks for ${asks.join(" and ")}`] : []),
      ...(fills.length ? [`fills with ${fills.join(" and ")}`] : []),
    ],
    // A place after it fills a container or a sink as fast as it can, and that needs its parts.
    built = plan.places.find((q) => q !== p && (result.asBuilt.includes(q.id) || q.id in result.more) && comesAfter(running(), p.id, q.id)),
    // A sink or a storage without a number of its own gets what the input rate of its outpost asks for. That rate is the number of the person.
    rated = why && !why.asks && !why.points && !why.minutes ? (plan.outposts ?? []).find((o) => broughtIn(plan, why, o.id).size) : undefined,
    // All that it makes goes to a container or a sink whose belt is full.
    sends = plan.links.filter((l) => l.from === p.id && result.flows[l.id] > 1e-6),
    fullAt = sends.length > 0 && result.fullBelts.map((b) => b.place).find((id) => sends.every((l) => l.to === id || comesAfter(running(), l.to, id))),
    because = fullAt
      ? [", because the belt into the ", button(sourceOf(byId(fullAt)).name, () => goTo(fullAt)), " is full."]
      : built
        ? [", because ", button(sourceOf(built).name, () => goTo(built.id)), built.lock ? " is locked." : " fills what is after it."]
        : rated && asks.length
          ? [", because ", button(rated.name, () => goTo(rated.id)), ` asks for ${asks.join(" and ")} at its Input.`]
          : why
            ? [
                ", because ",
                button(sourceOf(why).name, () => goTo(why.id)),
                makesAll(why)
                  ? ` has an ${why.output!.input ? "input" : "output"} of ${setText(why)}.`
                  : byClock
                    ? ` at ${percent(why.clock!)} sets the size of the plan. `
                    : asked.length
                      ? ` ${asked.join(" and ")}.`
                      : why.lock
                        ? " is locked."
                        : why.limit !== undefined
                          ? ` has a count of ${numberFormat(why.limit)}.`
                          : " needs no more.",
              ]
            : ["."],
    slow = p.clock !== undefined && copies > 0 && isLess(speed, p.clock),
    asBuilt = result.asBuilt.includes(p.id) || result.more[p.id],
    // It makes less than the output that is set, and that is no error, because the others do not need more.
    less = !!goal && !standby && !short && !low && !badOutput && outputRun(p, s) !== undefined && !makesAll(p),
    stop = (slow || less) && !makesAll(p) && !fullAt ? heldBefore(p, !!asBuilt) : undefined,
    stopText = stop ? [button(sourceOf(stop).name, () => goTo(stop.id)), ` is limited to ${limitText(stop)}.`] : [],
    full = p.limit !== undefined && !isLess(speed, p.clock ?? 1);
  if (less)
    goal.after(
      el(
        "p",
        { className: "note all", id: "less" },
        ...(full
          ? [`Only ${rateBeside(own, amount, rateSet(p, s)!.rate)} is possible with ${limitText(p)}.`]
          : [`Only ${rateBeside(own, amount, rateSet(p, s)!.rate)} is ${stop ? "possible. " : fullAt ? "possible" : "needed"}`, ...(stop ? stopText : slow ? ["."] : because)]),
      ),
    );
  if (slow) {
    amounts.append(
      el(
        "p",
        { className: "note all", id: "unused" },
        // What fills a container does that as fast as it can, as in the game, and so does all that is locked. That has room, thus only its inputs hold it back.
        fullAt
          ? `Only ${percent(speed, p.clock)} is possible`
          : asBuilt || stop
            ? `Only ${percent(speed, p.clock)} is possible. ${stop ? "" : "Not enough comes in."}`
            : `Only ${percent(speed, p.clock)} is needed`,
        ...(stop
          ? [button(sourceOf(stop).name, () => goTo(stop.id)), ` is limited to ${limitText(stop)}.`]
          : fullAt
            ? because
            : asBuilt
              ? []
              : makesAll(p)
                ? [` for ${setText(p)}.`]
                : because),
        ...(byClock && !stop && !p.lock && p.limit === undefined && copies <= MOST_COUNT && !makesAll(p)
          ? [
              button(`Use ${percent(p.clock!)} here instead`, () => change(() => (p.limit = copies)), {
                id: "size-by",
                title: `Set the count to ${numberFormat(copies)}, which then sets the size`,
              }),
            ]
          : []),
      ),
    );
  }
  // At least is not enough for the others.
  if (goal && !badOutput && ownSign(p, "output") === ">" && isMore(amount, rateSet(p, s)!.rate))
    goal.after(el("p", { className: "note all" }, `${rateBeside(own, amount, rateSet(p, s)!.rate)} is needed.`));
  if (p.clock !== undefined && signOf(p, "clock") === ">" && isMore(speed, p.clock)) amounts.append(el("p", { className: "note all" }, `${percent(speed, p.clock)} is needed.`));
  if (p.limit !== undefined && ownSign(p, "limit") && copies !== p.limit && !standby)
    amounts.append(el("p", { className: "note all" }, `${copies < p.limit ? "Only " : ""}${numberFormat(copies)} ${copyWord(p, copies)} ${copies === 1 ? "is" : "are"} needed.`));
  if (speed > 1.00001) amounts.append(el("p", { className: "note all", id: "shards" }, counted(s.factory.analysis.powerShards(speed) * copies, "Power Shard")));

  const parts: Node[] = [
    ...settings,
    amounts,
    ...(!needed.length ? [] : [el("h3", {}, "Inputs"), made.length ? taken : el("ul", { className: "items" }, ...needed.map((i) => itemRow(p, i, false, rateNow(i))))]),
    ...addAll(p, needed),
    ...(made.length ? [el("h3", {}, "Outputs"), making] : []),
  ];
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
  plan.places.flatMap((p) => [...(result.needs[p.id]?.keys() ?? [])].flatMap((item) => (RAW.includes(item) && result.needs[p.id].get(item)! > 1e-6 ? [{ p, item }] : [])));
/** Bring all raw items from mines: one for each item, with as many nodes as it needs. */
function addMines() {
  change(() => {
    const old = idsNow();
    for (const { p, item } of missing()) {
      let from = plan.places.find((q) => mineOf(q.source)?.item === item);
      if (!from) {
        from = { id: newId(plan.places), source: mine(mineKey(item))!.key, at: [p.at[0], 0, p.at[2]], turns: 0 };
        plan.places.push(from);
      }
      connect(plan, sources, from, p, item);
    }
    giveWork(plan, sources);
    for (const q of plan.places)
      if (!old.has(q.id) && plan.manual) settle(new Set([...idsNow()].filter((id) => id !== q.id)), byId(plan.links.find((l) => l.from === q.id)!.to), -1);
  });
}
/** The button that brings all that a place needs, while something of it is missing. */
const addAll = (p: Place, needed: Item[]): Node[] =>
  needed.some((i) => !plan.links.some((l) => l.to === p.id && l.item === i) && standardFor(p)(i))
    ? [
        el(
          "div",
          { className: "files" },
          button("Add automatically", () => buildChain(p), { className: "primary", title: "Add all that it needs, down to the extractors" }),
        ),
      ]
    : [];
function buildChain(p: Place) {
  change(() => {
    const old = idsNow();
    // One blueprint has no order that could get lost.
    if (old.size < 2 && !plan.fixed) {
      delete plan.manual;
      delete plan.drawn;
    }
    fill(plan, sources, p, standardFor(p));
    useBeside(plan, sources, old, sink);
    giveWork(plan, sources);
    leaveIdle(plan, sources, old);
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
      kept = (key: string) => sum((p) => (p.source === key ? result.copies[p.id].copies : 0)),
      containers = kept(STORAGE),
      industrial = kept(INDUSTRIAL),
      depots = kept(DEPOT),
      elevators = sum((p) => +isElevator(p.source)),
      mergers = kept(MERGER),
      priority = kept(PRIORITY),
      splitters = kept(SPLITTER),
      smart = kept(SMART),
      sinks = sum((p) => (isSink(sourceOf(p)) && !takesParts(p.source) ? result.copies[p.id].copies : 0)),
      copies = sum((p) => (isSingle(p) ? 0 : result.copies[p.id].copies)),
      machines = sum((p) => (mineOf(p.source) ? 0 : result.load[p.id].machines));
    return el(
      "p",
      { className: "soft" },
      ...listed([
        ...(copies || !places.some(isSingle) ? [counted(copies, "blueprint")] : []),
        ...(nodes ? [counted(nodes, "extractor")] : []),
        ...(sinks ? [counted(sinks, SINK_NAME)] : []),
        ...(containers ? [counted(containers, STORAGE_NAME)] : []),
        ...(industrial ? [counted(industrial, INDUSTRIAL_NAME)] : []),
        ...(depots ? [counted(depots, DEPOT_NAME)] : []),
        ...(elevators ? [counted(elevators, ELEVATOR_NAME)] : []),
        ...(mergers ? [counted(mergers, storage(MERGER).name)] : []),
        ...(priority ? [counted(priority, storage(PRIORITY).name)] : []),
        ...(splitters ? [counted(splitters, storage(SPLITTER).name)] : []),
        ...(smart ? [counted(smart, storage(SMART).name)] : []),
        counted(machines, "machine"),
        powerSum(places),
      ]),
    );
  };
function tradeLists(t: ReturnType<typeof tradeOf>, places: Place[], { amounts = [], bring = [] }: { amounts?: Node[]; bring?: Node[] } = {}): Node[] {
  const list = (title: string, m: ReadonlyMap<Item, number>) => {
    const some = [...m].filter(([, v]) => v > 1e-6);
    return some.length ? [el("h3", {}, title), ul(rates(new ItemMap(some)))] : [];
  };
  return [...amounts, ...list("Inputs", t.in), ...bring, ...storageList(places), ...phaseList(places), ...list("Outputs", t.out)];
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
          pictured(
            iconAt(p.id),
            el(
              "span",
              {},
              button(sourceOf(p).name, () => goTo(p.id)),
              ...(n ? [el("small", {}, `at ${percent(speed)}`)] : []),
            ),
          ),
        ),
        ...(count.length ? count : [el("span", {}, String(n))]),
      );
    });
    return rows.length ? [el("h3", {}, title), el("ul", { className: "to-build" }, ...rows)] : [];
  };
  return [...list("Blueprints", places.filter((p) => !isSingle(p))), ...list("Machines", places.filter(isSingle))]; // prettier-ignore
}
/** What some places bring to AWESOME Sinks, and what they take from the ground. */
function goneLists(places: Place[]): Node[] {
  const gone = new ItemMap(),
    mined = new ItemMap(),
    add = (to: ItemMap, item: Item, rate: number) => rate > 0.001 && to.set(item, (to.get(item) ?? 0) + rate);
  for (const p of places) {
    if (isSink(sourceOf(p)) && !takesParts(p.source)) for (const item of sunkAt(plan, p.id)) add(gone, item, sunk(p.id, item));
    if (mineOf(p.source)) for (const [item, v] of sourceOf(p).piece.net) add(mined, item, v * (result.runs[p.id] ?? 0));
  }
  return [
    ...(gone.size ? [el("h3", {}, "To AWESOME Sinks"), ul([...gone].map(([i, v]) => [itemName(i), `${numberFormat(v)}/min, ${points(i, v)}`]))] : []),
    ...(mined.size ? [el("h3", {}, "Resources"), ul(rates(new ItemMap(mined)))] : []),
  ];
}
/** A box for some unlocks: it is checked if all of them are unlocked, and half if only some are. by says why a person can't change it. */
function unlockBox(id: string, name: string, all: Unlock[], by?: string): Node {
  const set = unlockedIn(plan),
    // What is always unlocked does not count for its group.
    some = all.filter((u) => !isAlways(u)),
    given = some.length ? by : "It is always unlocked",
    n = some.filter((u) => set.has(u)).length,
    box = el("input", {
      type: "checkbox",
      id: `unlock-${id}`,
      checked: !!given || n === some.length,
      indeterminate: n > 0 && n < some.length,
      disabled: !!given,
      onchange: () => change(() => setUnlocked(plan, some, box.checked)),
    });
  return el("label", { className: "check", title: given ?? (some.length && some.every(isLater) ? "Composer does not use it yet" : "") }, box, el("span", {}, name));
}
/** What the person has unlocked in the game: the milestones, the research in the MAM and the alternate recipes. */
function unlockList(): Node {
  const set = unlockedIn(plan),
    kinds: { kind: UnlockKind; title: string }[] = [
      { kind: "milestone", title: "Milestones" },
      { kind: "research", title: "MAM" },
      { kind: "alternate", title: "Alternate recipes" },
    ],
    all = (on: boolean) => () => change(() => setUnlocked(plan, allUnlocks(), on)),
    /** Some unlocks in groups, in their order. */
    grouped = (some: Unlock[], text: (u: Unlock) => string) => [...new Set(some.map(text))].map((name) => ({ name, list: some.filter((u) => text(u) === name) })),
    groupBox = (id: string, name: string, list: Unlock[], ...parts: Node[]) =>
      el("div", { className: "unlock-group", role: "group", ariaLabel: name }, unlockBox(id, name, list), ...parts),
    groupsIn = (some: Unlock[]) =>
      grouped(some, (u) => u.group).map(({ name, list }) => groupBox(`${list[0].kind} ${list[0].group}`, name, list, ...list.map((u) => unlockBox(u.key, u.name, [u], given(u))))),
    given = (u: Unlock) => {
      if (u.kind === "alternate" && !set.has(u) && Unlock.waysTo(u.recipes[0]).some((way) => way.every((o) => set.has(o)))) return "Research in the MAM gives it too";
    };
  return el(
    "div",
    { id: "unlocks" },
    el("h3", {}, "Unlocks"),
    el(
      "div",
      { className: "unlocked" },
      el("span", {}, `${set.size} of ${allUnlocks().length} unlocked`),
      button("All", all(true), { id: "unlock-all", disabled: set.size === allUnlocks().length }),
      button("None", all(false), { id: "unlock-none", disabled: [...set].every(isAlways) }),
    ),
    ...kinds.map(({ kind, title }) => {
      const some = allUnlocks().filter((u) => u.kind === kind);
      return foldWith(
        title,
        [title, el("small", {}, `${some.filter((u) => set.has(u)).length} of ${some.length}`)],
        unlockBox(kind, `All ${kind === "research" ? "research" : title.toLowerCase()}`, some),
        // The phases open the tiers.
        ...(kind === "milestone" ? grouped(some, (u) => `Phase ${u.phase!.number}`).map(({ name, list }) => groupBox(name, name, list, ...groupsIn(list))) : groupsIn(some)),
      );
    }),
  );
}
/** Open the details of the whole plan, at the top. */
function showPlan() {
  enter(undefined);
  showNumbers();
}
/** Open the details of the plan at its unlocks. */
function showUnlocks() {
  showPlan();
  document.getElementById("unlocks")?.scrollIntoView();
}
function total(): Node[] {
  const n = result.problems.length;
  const problems = warnings(result.problems).map((w, i) => {
    const { place } = result.problems[i];
    if (place)
      w.append(
        " ",
        button("Show it", () => goTo(place)),
      );
    return w;
  });
  const id = tabs.id();
  return [
    // A plan has no color of its own.
    titleField("plan-title", "Title of the plan", tabs.name(), "transparent", (name) => tabs.rename(id, name)),
    sizeText(plan.places),
    ...tabbed(
      [
        ...(n ? [fold(`${n} thing${n === 1 ? "" : "s"} to look at`, ...problems)] : []),
        ...tradeLists(tradeOf(plan, sources, result, undefined), plan.places, {
          bring: missing().length ? [el("div", { className: "files" }, button("Add extractors for these", addMines, { id: "add-mines", className: "primary" }))] : [],
        }),
        ...constraints(plan.places, plan.outposts ?? []),
        ...goneLists(plan.places),
        el("div", { id: "layout" }, el("h3", {}, "Layout"), el("div", { className: "fields" }, beltField())),
        unlockList(),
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
/** Start an empty plan, with all unlocked or nothing. */
const startPlan = (unlocked: boolean) => {
  change(() => {
    plan.started = true;
    setUnlocked(plan, allUnlocks(), unlocked);
  });
  // The person can now set what else is unlocked.
  if (!unlocked) showPlan();
};
const newButton = splitButton("New", [
  { name: "Start", label: "New plan with only Tier 0 unlocked", run: () => startPlan(false) },
  { name: "Unlocked", label: "New plan with all unlocked", run: () => startPlan(true) },
]);
newButton.parts[0].id = "new-start";
newButton.parts[0].title = "For a new game: only Tier 0 is unlocked";
newButton.parts[1].id = "new-unlocked";
newButton.parts[1].title = "All milestones, research and alternate recipes are unlocked";
$("new").prepend(newButton.whole);
$("add").onclick = (e) => {
  if (!$("add").ariaExpanded) addFromList();
  // The second press of a double-click does not close the list again.
  else if (e.detail < 2) closeChooser();
};
$("error").onclick = () => fail();
$("close").onclick = closeDetails;
$("more").onclick = () => {
  detailed = true;
  show();
};
$("copy-chosen").onclick = copyForPaste;
$("remove-chosen").onclick = removeChosen;
$("paste").onclick = () => void pasteText(copied!);
$("undo").onclick = () => {
  if (tabs.canUnclose()) return tabs.unclose();
  const last = past.pop();
  joining = undefined;
  if (!last) return;
  next.push(JSON.stringify(plan));
  tabs.edited();
  change(() => (plan = planIn(last)), false);
};
$("redo").onclick = () => {
  const last = next.pop();
  joining = undefined;
  if (!last) return;
  past.push(JSON.stringify(plan));
  tabs.edited();
  change(() => (plan = planIn(last)), false);
};
/** If the open level has an outpost with something in it. */
const withOutposts = () => placesIn(plan, open).some((p) => p.in !== open);
/** If Reflow can change something at the open level: how several things stand, or the rows of the copies of only one. */
const hasOrder = () => {
  const places = placesIn(plan, open),
    [p] = places;
  return places.length > 1 || (!!p && result.copies[p.id]?.copies > 1 && sources.has(p.source) && canStack(sourceOf(p)));
};
/** Put what is in the open outpost in order, or the factory. */
const inOrder = (what: Reflow) => {
  const o = outpostOf(plan, open);
  if (o) o.reflow = what;
  // Where nothing has to stay, the old places do not matter. Thus the page can know the answer from before.
  else if (!someFixed(plan) && (what === "all" || !withOutposts())) delete plan.manual;
  else plan.reflow = what;
};
const reflowNow = (what: Reflow) => {
  change(() => inOrder(what));
  whenPlaced(resetView);
};
// Its name opens the settings, and the parts do it.
const reflowName = el("button", { type: "button", id: "reflow-name", ariaLabel: "Reflow settings" }, "Reflow");
const reflowButton = splitButton(reflowName, [
  { name: "Here", label: "Reflow here", run: () => reflowNow("level") },
  { name: "+ Nested", label: "Reflow here and in nested outposts", run: () => reflowNow("all") },
]);
hoverPanel(reflowName, $("reflow-settings"));
reflowButton.parts[0].id = "reflow-here";
reflowButton.parts[1].id = "reflow-nested";
$("reflow").append(reflowButton.whole);
{
  const input = $<HTMLInputElement>("spread");
  Object.assign(input, { min: SPREAD.least, max: SPREAD.most, step: 1 });
  // A setting moves nothing. Here and + Nested use it. One drag over some steps is one change to undo.
  let going = false;
  input.oninput = () => {
    change(() => ((outpostOf(plan, open) ?? plan).spread = +input.value), !going);
    going = true;
  };
  // A drag that ends where it started brings no change event.
  input.onchange = input.onpointerdown = input.onkeydown = () => void (going = false);
}
$<HTMLInputElement>("fixed").onchange = (e) =>
  change(() => {
    const o = outpostOf(plan, open) ?? plan;
    if ((e.target as HTMLInputElement).checked) o.fixed = true;
    else delete o.fixed;
  });
/** The end of the name of a saved plan. Before there was one of its own, it was .json, and those files still open. */
const EXTENSION = ".sfcpl",
  PLAN_FILE = /\.(sfcpl|json)$/i;
function savePlan(withFiles = true) {
  // With the type of JSON, some browsers put .json after the name.
  const text = new Blob([shared().write({ files: withFiles })], { type: "application/octet-stream" }),
    a = el("a", { href: URL.createObjectURL(text), download: tabs.name() + EXTENSION });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("save").onclick = () => savePlan();
$("save").title += ` (${MAC ? "⌘S" : "Ctrl+S"})`;
// An iPhone lets nobody choose a file with an end that it does not know.
if (!matchMedia("(pointer: coarse)").matches) $<HTMLInputElement>("open").accept = `${EXTENSION},.json`;
/** Longer links do not fit in a message of some chats, and link shorteners refuse them. */
const LONG = 2000;
const DAY = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }),
  SOURCE = "https://github.com/nixpulvis/satisfactory-composer";
/** What the app is, and what its data is from. */
$("info").onclick = () => {
  const link = (text: string, href: string) => el("a", { href, target: "_blank", rel: "noopener" }, text);
  openDialog(
    "Satisfactory Composer",
    el("p", {}, "Plan factories with your own blueprints. Your plans and files stay in this browser."),
    el("h3", {}, "Game version"),
    el("p", { id: "game-version" }, `Recipes and unlocks are those of game version ${GAME_DATA.version}, checked on ${DAY.format(new Date(GAME_DATA.checked))}.`),
    el("h3", {}, "More"),
    el(
      "ul",
      {},
      el("li", {}, link("How it works", `${SOURCE}#readme`)),
      el("li", {}, link("Report a problem", `${SOURCE}/issues`)),
      el("li", {}, link("Licenses", "./licenses.txt")),
    ),
    el("p", { className: "soft" }, "Satisfactory and its icons belong to Coffee Stain Studios, who did not make this app."),
    el("div", { className: "row" }, el("button", { className: "primary", autofocus: true }, "Close")),
  );
};
$("share").onclick = () =>
  // Before that, the blueprints of a new plan have no places.
  whenPlaced(() => {
    const own = filesFor(plan.places).length,
      link = el("input", { id: "share-link", readOnly: true, ariaLabel: "Link" }),
      size = el("p", { className: "soft", id: "share-size" }),
      include = el("input", { type: "checkbox", id: "share-files", checked: true, onchange: () => make() }),
      copy = button("Copy link", copyLink, { className: "primary", id: "copy-link", autofocus: true });
    let last = 0;
    async function make() {
      const n = ++last;
      copy.disabled = true;
      const url = await shared().linkTo(location.href, { files: include.checked });
      if (n !== last) return;
      link.value = url;
      copy.disabled = false;
      copy.textContent = "Copy link";
      size.textContent =
        `${url.length.toLocaleString("en")} characters.` + (url.length > LONG ? " Some chats and link shorteners don't take a link this long. A file always works." : "");
    }
    async function copyLink() {
      try {
        await navigator.clipboard.writeText(link.value);
      } catch {
        link.select();
        document.execCommand("copy");
      }
      copy.textContent = "Copied";
    }
    openDialog(
      `Share ${tabs.name()}`,
      el("p", {}, "The whole plan is in the link, and nothing goes to a server. Whoever opens it gets a copy."),
      ...(own
        ? [
            el("label", { className: "check" }, include, `Include ${own === 1 ? "your blueprint file" : `your ${own} blueprint files`}`),
            el("p", { className: "soft" }, "Without them, the plan has only the names. The other person adds the files, and each one goes to its place."),
          ]
        : []),
      link,
      size,
      el(
        "div",
        { className: "row" },
        button("Save as a file", () => savePlan(include.checked), { id: "share-save" }),
        copy,
      ),
    );
    make();
  });
/** The names of the blueprints that the plan has without their files. */
const lacking = () => [...new Set(plan.places.map(sourceOf).flatMap((s) => (s.missing ? [s.name] : [])))].sort((a, b) => a.localeCompare(b));
const pickButtons = () => [button("Choose folder", () => $("folder").click()), button("Choose files", () => $("file").click(), { className: "primary", autofocus: true })];
/** The question for the files, while it is open. */
let asking: HTMLDialogElement | undefined;
/** Ask for the files that the plan needs. none says that the person chose some, but not one of these. */
function askForFiles(none = false) {
  asking?.close();
  const names = lacking();
  if (!names.length) return;
  const box = openDialog(
    names.length === 1 ? "Add 1 blueprint file" : `Add ${names.length} blueprint files`,
    el("p", {}, "This plan has only the names of these blueprints. Choose their .sbp files, and each one goes to its place."),
    el("ul", { id: "lacking" }, ...names.map((n) => el("li", {}, n))),
    ...(none ? [el("p", { className: "warn" }, "None of the files that you chose has one of these names.")] : []),
    el("div", { className: "row" }, el("button", { value: "" }, "Later"), ...pickButtons()),
  );
  asking = box;
  box.addEventListener("close", () => asking === box && (asking = undefined));
}
/** Open a plan from a file or a link in a tab of its own. */
async function openShared(name: string, text: string) {
  if (!(await tabs.add(name, text))) return false;
  askForFiles();
  return true;
}
/** Open the plan of a link. The address loses it, so that the page does not open it again when it loads again. */
async function openLink() {
  const { href } = location;
  if (!SharedPlan.isLink(href)) return;
  history.replaceState(null, "", location.pathname + location.search);
  const bad = "This link has no plan that Composer can read. A part of it can be missing. Ask for it again, or for the plan as a file.";
  try {
    const link = await SharedPlan.fromLink(href);
    if (!(await openShared(link.name, link.write()))) fail(bad);
  } catch (e) {
    console.error(e);
    fail(bad);
  }
}
addEventListener("hashchange", openLink);
/** Open files of plans, each in a tab of its own. */
async function openPlans(files: File[]) {
  const bad: string[] = [];
  for (const file of files) if (!(await openShared(file.name.replace(PLAN_FILE, ""), await file.text()))) bad.push(file.name);
  if (bad.length) fail(bad.map((name) => `${name} is not a plan of this page.`).join(" "));
}
$<HTMLInputElement>("open").onchange = (e) => {
  const input = e.target as HTMLInputElement,
    files = [...input.files!];
  input.value = "";
  openPlans(files);
};
/** When the plan from the last visit is there. It would replace what a person adds before that. */
let started: Promise<unknown>;
$("example").onclick = async () => {
  await started;
  await loadExample();
  const s = fromExample("motor:2")!;
  change(() => {
    const p: Place = { id: "p1", source: s.key, at: [0, 0, 0], turns: 0 };
    plan = { places: [snap(p, s)], links: [] };
    fill(plan, sources, p, standardBlueprint);
    // The example shows what an outpost is: the steel comes from its own part of the factory.
    const { from } = plan.links.find((l) => l.item.key === "Desc_SteelPipe")!,
      steel = addOutpost(plan, undefined);
    steel.name = "Steel Works";
    moveInto(plan, [from, ...onlyFor(plan, sources, from).map((q) => q.id)], steel.id);
  });
  whenPlaced(resetView);
};
addEventListener("keydown", (e) => {
  // The browser would save the page. With a question open, nothing is saved.
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if (e.repeat || document.querySelector("dialog[open]")) return;
    // A number goes in the plan when its field loses the focus.
    (document.activeElement as HTMLElement | null)?.blur();
    return void setTimeout(() => savePlan());
  }
  // A question has its own keys.
  if (document.querySelector("dialog[open]")) return;
  if (e.key === "Escape") {
    // One press takes one step back: first an open menu, which closes by itself, then the details, then what is chosen, then the open blueprint or outpost.
    if (document.querySelector(":popover-open")) return;
    if (joining) stopJoining();
    else if (detailed) closeDetails();
    else if (part || chosen || many.length || wires.length) pressOn([]);
    else if ((inside || open) && !e.repeat && !document.querySelector(".chooser")) enter(levelAbove());
  }
  if ((e.target as Element).closest?.(FIELDS)) return;
  if ((e.key === "Delete" || e.key === "Backspace") && (chosen || many.length || wires.length)) {
    e.preventDefault();
    removeChosen();
  }
  const key = e.key.toLowerCase();
  // The letters on the buttons of the details. They wait while a list is open.
  if (/^[a-z]$/.test(key) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !document.querySelector(".chooser, :popover-open")) {
    const b = document.querySelector<HTMLButtonElement>(`#details [data-key="${key}"]`);
    // Without this, the letter goes in a field that the button opens.
    if (b) e.preventDefault();
    b?.click();
  }
  // All cards of the open level, but not the text of the page. In an open blueprint, there is only one to choose at a time.
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === "a") {
    e.preventDefault();
    // A marked text would keep Copy from taking the cards.
    getSelection()?.removeAllRanges();
    if (!inside && !document.querySelector(".chooser, :popover-open")) pressOn(cards.filter((c) => c.kind !== "gate").map((c) => c.id));
  }
  if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
    e.preventDefault();
    $(key === "y" || e.shiftKey ? "redo" : "undo").click();
  }
});
const over = (on: boolean) => document.body.classList.toggle("over", on);
/**
 * A press in the views can open something below the finger, such as the button for the details. The click that a phone sends after it must not reach that.
 * A click from the keyboard or from this page has no detail.
 */
let inViews = false;
const isInViews = (e: Event) => !!(e.target as Element).closest?.(".panes") && !(e.target as Element).closest("#more");
addEventListener("pointerdown", (e) => (inViews = isInViews(e)), true);
addEventListener(
  "click",
  (e) => {
    if (!inViews || !e.detail || isInViews(e)) return;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);
addEventListener("dragover", (e) => {
  e.preventDefault();
  over(true);
});
addEventListener("dragleave", (e) => e.relatedTarget || over(false));
addEventListener("drop", async (e) => {
  e.preventDefault();
  over(false);
  // The browser forgets the files after the first wait.
  const data = e.dataTransfer!,
    plans = [...data.files].filter((f) => PLAN_FILE.test(f.name)),
    others = data.files.length > plans.length,
    added = fromDrop(data);
  await started;
  // Blueprints that come with a plan can be the ones that it lacks.
  if (plans.length) await openPlans(plans);
  if (others) addFiles((await added).filter(({ path }) => !PLAN_FILE.test(path)));
});

change(() => {}, false);
started = loadExample().then(
  () => tabs.start().then(openLink),
  () => fail("A part of the page did not load. Your plans are still in the browser. Load the page again."),
);
