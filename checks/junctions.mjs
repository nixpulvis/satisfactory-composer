// The mergers and splitters of a person: they change no number that is set, each belt has an opening of its own, and the belts have room.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { mineKey, mineSource } from "../src/mines.ts";
import { junctionSource, pastJunctions } from "../src/junctions.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { connect, giveWork, makeRoom, work } from "../src/plan.ts";
import { tradeOf } from "../src/outposts.ts";
import { askOf, keyOf, packed, reflow, unpacked } from "../src/reflow.ts";
import { sortersOf } from "../src/mixed.ts";
import { INPUTS, portOfInput, putFirst, setPriority, withPriorities } from "../src/priority.ts";
import { disconnect, portOf, sendAll, setRule, withBelt, withRules } from "../src/smart.ts";
import { DEPOT, MERGER, PRIORITY, SINK, SMART, SPLITTER, STORAGE, sinkSource, storageSource } from "../src/sinks.ts";
import { putOnTop, stacked } from "../src/stacked.ts";
import { copied } from "../src/saved.ts";
import { check, finish, looks } from "./looks.mjs";

const ORE = Item.of("Desc_OreIron"),
  COPPER = Item.of("Desc_OreCopper"),
  INGOT = Item.of("Desc_IronIngot"),
  PLATE = Item.of("Desc_IronPlate"),
  sources = new Map([...[STORAGE, DEPOT].map((k) => [k, storageSource(k)]), ...[MERGER, PRIORITY, SPLITTER, SMART].map((k) => [k, junctionSource(k)]), [SINK, sinkSource()]]),
  mine = (purity, machine, more = {}, item = ORE) => ({ of: mineKey(item, purity, machine), ...more }),
  smelter = (more = {}) => ({ of: INGOT, ...more }),
  makes = (rate) => ({ output: { item: INGOT, rate } });
function plan(places, lines, outposts) {
  const p = { places: [], links: [], ...(outposts && { outposts }) };
  let x = 0;
  for (const [id, { of, ...more }] of Object.entries(places)) {
    const source = String(of);
    if (!sources.has(source)) sources.set(source, source.startsWith("mine:") ? mineSource(source) : { ...machineSource(machineKey(usualMachine(of))), key: source });
    p.places.push({ id, source, at: [(x += 60), 0, 0], turns: 0, ...more });
  }
  for (const line of lines) {
    const wrong = join(p, line);
    check(!wrong, `${line}: ${wrong}`);
  }
  giveWork(p, sources);
  return p;
}
function join(p, line) {
  const [ends, of] = line.split(" of "),
    item = of ? Item.of(of) : ORE,
    [a, b] = ends.split(" > ").map((id) => p.places.find((q) => q.id === id));
  return connect(p, sources, a, b, item);
}
const texts = (r) => r.problems.filter((q) => !q.tight).map((q) => q.text);
/** What each line carries, in their order. There are no problems, or one with this text. */
function carries(name, p, want, text) {
  const r = work(p, sources),
    have = p.links.map((l) => Math.round((r.flows[l.id] ?? 0) * 100) / 100);
  check(JSON.stringify(have) === JSON.stringify(want), `${name}: ${have} and not ${want}`);
  check(Object.values(r.flows).length === p.links.length, `${name}: a line that nobody made`);
  check(text ? texts(r).some((t) => t.includes(text)) : !texts(r).length, `${name}: ${texts(r)}`);
  return r;
}
/** The belts, with the junctions at each of their turns. */
function lies(name, p) {
  putOnTop(p);
  const first = reflow(askOf(p, sources, work(p, sources), 0));
  for (const turn of [undefined, 0, 1, 2, 3]) {
    const q = copied(p);
    for (const { id, ...spot } of first.spots) Object.assign(q.places.find((o) => o.id === id), spot); // prettier-ignore
    q.manual = true;
    if (turn !== undefined) for (const o of q.places) if ([MERGER, PRIORITY, SPLITTER, SMART].includes(o.source)) o.turns = turn;
    makeRoom(q, sources, work(q, sources).copies);
    const answer = reflow(unpacked(packed(askOf(q, sources, work(q, sources), 0))));
    for (const { id, ...side } of answer.sides) Object.assign(q.links.find((l) => l.id === id), side); // prettier-ignore
    const r = work(q, sources);
    check(keyOf(q, r, 0) === answer.key, `${name}, turn ${turn}: the answer is for another plan`);
    for (const j of q.places.filter((o) => [MERGER, PRIORITY, SPLITTER].includes(o.source))) {
      const into = j.source !== SPLITTER,
        ports = q.links.filter((l) => (into ? l.to : l.from) === j.id).map((l) => (into ? l.toPort : l.fromPort)),
        ends = new Set(q.links.filter((l) => (into ? l.to : l.from) === j.id).map((l) => (into ? l.from + l.fromPort : l.to)));
      check(new Set(ports).size === ends.size, `${name}, turn ${turn}: two belts at one opening`);
    }
    looks(q, sources, r, `${name}, turn ${turn}`, answer);
  }
}

// Two miners with other settings on one belt, without a container.
{
  const p = plan({ a: mine("normal", "MinerMk1", { limit: 1 }), b: mine("pure", "MinerMk2", { limit: 1 }), m: { of: MERGER }, s: smelter() }, ["a > m", "b > m", "m > s"]);
  carries("two miners", p, [60, 240, 300]);
  lies("two miners", p);
  check(join(p, "a > m") === undefined && p.links.length === 3, "the same line again");
}
// One belt to three smelters, and a fourth one has no opening.
{
  const p = plan({ a: mine("pure", "MinerMk2"), t: { of: SPLITTER }, x: smelter(makes(30)), y: smelter(makes(60)), z: smelter(makes(90)), v: smelter(makes(30)) }, [
    "a > t",
    "t > x",
    "t > y",
    "t > z",
  ]);
  check(/three outputs/.test(join(p, "t > v")) && p.links.length === 4, "a fourth output");
  p.places.pop();
  carries("a splitter", p, [180, 30, 60, 90]);
  lies("a splitter", p);
}
// A merger to a splitter, and to another merger.
{
  const p = plan(
    { a: mine("normal", "MinerMk1", { limit: 1, clock: 0.5 }), b: mine("normal", "MinerMk1", { limit: 1, clock: 0.5 }), c: mine("normal", "MinerMk1", { limit: 1, clock: 0.5 }), m: { of: MERGER }, n: { of: MERGER }, t: { of: SPLITTER }, x: smelter(makes(45)), y: smelter(makes(45)) }, // prettier-ignore
    ["a > m", "b > m", "m > n", "c > n", "n > t", "t > x", "t > y"],
  );
  const r = carries("one after the other", p, [30, 30, 60, 30, 90, 45, 45]);
  check(
    [..."mnt"].every((id) => r.copies[id].copies === 1),
    "there is one of each",
  );
  lies("one after the other", p);
}
// Nothing stays in them: a rate that is more than the others need is only a limit, unless a container takes the rest.
carries("a limit", plan({ a: mine("normal", "MinerMk1", { output: { item: ORE, rate: 120 } }), m: { of: MERGER }, s: smelter(makes(30)) }, ["a > m", "m > s"]), [30, 30]);
carries(
  "a container after it",
  plan({ a: mine("normal", "MinerMk1", { output: { item: ORE, rate: 120 } }), m: { of: MERGER }, s: smelter(makes(30)), c: { of: STORAGE } }, ["a > m", "m > s", "m > c"]),
  [120, 30, 90],
);
// Each connection of a machine gets the same, also one to storage or to a sink, and also behind a merger.
for (const [name, lines, want] of [
  ["the sink behind it", ["a > c", "a > m", "m > k"], [30, 30, 30]],
  ["the storage behind it", ["a > k", "a > m", "m > c"], [30, 30, 30]],
]) {
  const p = plan({ a: mine("normal", "MinerMk1", { limit: 1 }), m: { of: MERGER }, c: { of: STORAGE }, k: { of: SINK } }, lines),
    r = carries(name, p, want),
    sink = p.links.find((l) => l.to === "k");
  check(r.full[sink.id] === 60, `${name}: the sink gets ${r.full[sink.id]} when the storage is full`);
}
carries("nothing after it", plan({ a: mine("normal", "MinerMk1", { limit: 2 }), m: { of: MERGER } }, ["a > m"]), [120]);
check(!stacked(plan({ a: mine("normal", "MinerMk1"), m: { of: MERGER }, d: { of: DEPOT } }, ["a > m", "m > d"])).size, "a depot does not stand on a merger");
// In a ring, nothing hangs.
work(plan({ a: mine("normal", "MinerMk1"), m: { of: MERGER }, n: { of: MERGER }, s: smelter() }, ["a > m", "m > n", "n > m", "n > s"]), sources);
work(plan({ m: { of: MERGER }, n: { of: MERGER } }, ["m > n", "n > m"]), sources);

// Two items on one belt: a Smart Splitter sorts them where the belt parts, but a splitter of the person can't.
{
  const places = { a: mine("normal", "MinerMk1"), b: mine("normal", "MinerMk1", {}, COPPER), m: { of: MERGER }, x: smelter(makes(30)), y: { of: Item.of("Desc_CopperIngot") } },
    into = ["a > m", `b > m of ${COPPER}`],
    p = plan(places, [...into, "m > x", `m > y of ${COPPER}`]);
  carries("two items", p, [30, 30, 30, 30]);
  lies("two items", p);
  putOnTop(p);
  const answer = reflow(askOf(p, sources, work(p, sources), 0)),
    sorters = sortersOf(answer);
  check(sorters.length === 1 && sorters[0].type === "Smart Splitter", "a Smart Splitter behind the merger");
  carries("a splitter does not sort", plan({ ...places, t: { of: SPLITTER } }, [...into, "m > t", `m > t of ${COPPER}`, "t > x", `t > y of ${COPPER}`]), [30, 30, 30, 30, 30, 30], "Use a Smart Splitter"); // prettier-ignore
}
// A Smart Splitter sorts them. Each output has one rule: an item, or a general one.
{
  const COPPER_INGOT = Item.of("Desc_CopperIngot"),
    SCREW = Item.of("Desc_IronScrew"),
    places = { a: mine("normal", "MinerMk1"), b: mine("normal", "MinerMk1", {}, COPPER), m: { of: MERGER }, t: { of: SMART }, x: smelter(makes(30)), y: { of: COPPER_INGOT }, k: { of: SINK }, c: { of: STORAGE } }, // prettier-ignore
    into = ["a > m", `b > m of ${COPPER}`, "m > t", `m > t of ${COPPER}`],
    made = (lines, rules = {}, more = {}) => {
      const p = plan({ ...places, ...more }, into),
        t = p.places.find((q) => q.id === "t");
      for (const line of lines) check(!join(p, line), `smart: ${line}`);
      for (const [side, rule] of Object.entries(rules)) setRule(p, sources, t, side, rule, true);
      giveWork(p, sources);
      return { p, t };
    },
    out = (p) => p.links.filter((l) => l.from === "t").map((l) => `${["left", "center", "right"].find((side) => portOf(side) === l.fromPort)} ${l.to} ${l.item}`).sort().join(); // prettier-ignore
  // A connection gives an output its item.
  const { p, t } = made(["t > x", `t > y of ${COPPER}`]);
  check(JSON.stringify(t.rules) === JSON.stringify({ left: ORE, center: COPPER }), `smart: ${JSON.stringify(t.rules)}`);
  carries("smart", p, [30, 30, 30, 30, 30, 30]);
  lies("smart", p);
  check(!join(p, "t > c") && out(p) === `center y ${COPPER},left c ${ORE},left x ${ORE}`, `smart: two at one output: ${out(p)}`);
  check(
    /no output of the Smart Splitter lets Iron Screw|No output/i.test((setRule(p, sources, t, "right", ORE, true), join(p, `t > c of ${SCREW}`))),
    "smart: all outputs are for other items",
  );
  const again = made(["t > x"], { right: "overflow" });
  disconnect(
    again.p,
    again.p.links.filter((l) => l.from === "t"),
  );
  setRule(again.p, sources, again.t, "center", "any", true);
  check(JSON.stringify(again.t.rules) === JSON.stringify({ right: "overflow" }), `smart: for any item again: ${JSON.stringify(again.t.rules)}`);
  // The signs of the model.
  const [body] = withRules(junctionSource(SMART).factory, { left: ORE, right: "overflow" }).buildings;
  check([body.left.key, body.center, body.right].join() === `${ORE},none,overflow`, "smart: the signs");

  // The rest goes to a sink, with each item that comes in, also a later one.
  const rest = made(["t > x", `t > k of ${COPPER}`], { center: "undefined" });
  check(out(rest.p) === `center k ${COPPER},left x ${ORE}`, `smart: undefined: ${out(rest.p)}`);
  setRule(rest.p, sources, rest.t, "center", "overflow");
  check(out(rest.p) === `center k ${COPPER},center k ${ORE},left x ${ORE}`, `smart: overflow: ${out(rest.p)}`);
  lies("smart, overflow", rest.p);
  check(!texts(work(rest.p, sources)).length, `smart, overflow: ${texts(work(rest.p, sources))}`);
  sources.set(SCREW.key, { ...machineSource(machineKey(usualMachine(SCREW))), key: SCREW.key });
  rest.p.places.push({ id: "s", source: SCREW.key, at: [900, 0, 0], turns: 0 });
  check(!join(rest.p, `s > t of ${SCREW}`), "smart: one more item");
  check(out(rest.p).includes(`center k ${SCREW}`), "smart: a new item");
  check(withBelt(rest.p, [rest.p.links.find((l) => l.to === "k")]).length === 3, "smart: the belt of a general rule goes away as one");
  setRule(rest.p, sources, rest.t, "center", undefined);
  check(out(rest.p) === `left x ${ORE}` && !rest.t.rules.center, "smart: none");

  // What can stop it.
  const stops = (name, { p }, text) => check(texts(work(p, sources)).some((q) => q.includes(text)), `${name}: ${texts(work(p, sources))}`); // prettier-ignore
  stops("no output", made(["t > x"]), "No output is for Copper Ore");
  stops("nothing there", made(["t > x"], { right: COPPER }), "The right output for Copper Ore is not connected");
  stops("not for it", made(["t > x"], { left: "any" }), `Copper Ore can block the left output, because ${sources.get(INGOT.key).name} does not take it`);
  const full = { a: mine("normal", "MinerMk2", { output: { item: ORE, rate: 120 } }), x: smelter(makes(90)) };
  {
    const { p, t } = made(["t > x", `t > y of ${COPPER}`], {}, full);
    setRule(p, sources, t, "right", ORE);
    connect(
      p,
      sources,
      t,
      p.places.find((q) => q.id === "k"),
      ORE,
      { from: { id: portOf("right") } },
    );
    stops("a sink", { p }, "Set the right output to Overflow");
    setRule(p, sources, t, "right", "overflow");
    check(!texts(work(p, sources)).length, `a sink for the rest: ${texts(work(p, sources))}`);
    lies("smart, three outputs", p);
  }
  // One after the other, and in a ring.
  {
    const p = plan({ ...places, u: { of: SMART } }, [...into, `t > y of ${COPPER}`]),
      t = p.places.find((q) => q.id === "t");
    join(p, "t > u");
    setRule(p, sources, t, "center", "any");
    check(p.links.filter((l) => l.to === "u").length === 2, "smart: all go on to the next one");
    join(p, "u > t");
    join(p, "u > x");
    giveWork(p, sources);
    work(p, sources);
  }
}
// A belt between two that have nothing yet brings on all that comes later.
{
  const p = plan({ a: mine("normal", "MinerMk1", { limit: 1 }), b: mine("normal", "MinerMk1", { limit: 1 }, COPPER), m: { of: MERGER }, t: { of: SPLITTER }, u: { of: SMART }, c: { of: STORAGE }, d: { of: STORAGE }, e: { of: STORAGE } }, []),
    at = (id) => p.places.find((q) => q.id === id),
    lines = () => p.links.map((l) => `${l.from}${l.to}`).sort().join(); // prettier-ignore
  for (const [from, to] of ["mt", "tu", "uc", "td", "te"]) check(!sendAll(p, sources, at(from), at(to)), `all from ${from} to ${to}`);
  check(/three outputs/.test(sendAll(p, sources, at("t"), at("b"))) && p.belts.length === 5, "a fourth belt that carries nothing yet");
  join(p, "a > m");
  check(lines() === "am,mt,td,te,tu,uc", `all: one item: ${lines()}`);
  join(p, `b > m of ${COPPER}`);
  check(p.links.length === 12, `all: two items: ${lines()}`);
  check(new Set(p.links.filter((l) => l.from === "t").map((l) => l.fromPort)).size === 3, "all: each belt has its opening");
  lies("all", p);
  disconnect(p, [p.links.find((l) => l.from === "t" && l.to === "d")]);
  setRule(p, sources, at("u"), "left", ORE);
  check(p.belts.length === 3 && p.links.filter((l) => l.to === "d").length === 1 && p.links.filter((l) => l.to === "c").length === 1, `all: ${lines()} after one goes away`);
}
// A sink at a splitter takes as much as each other output. That is only a problem if one of them needs more.
for (const [need, gets, bad] of [
  [30, 30, false],
  [90, 60, true],
]) {
  const p = plan({ a: mine("normal", "MinerMk2", { output: { item: ORE, rate: 120 } }), t: { of: SPLITTER }, x: smelter(makes(need)), k: { of: SINK } }, [
    "a > t",
    "t > x",
    "t > k",
  ]);
  carries(`a sink beside ${need}`, p, [120, gets, 120 - gets], bad && "takes too much");
}
// More than one belt can carry.
carries(
  "too much",
  plan({ a: mine("pure", "MinerMk3", { limit: 2 }), b: mine("pure", "MinerMk3", { limit: 2 }), m: { of: MERGER }, s: smelter() }, ["a > m", "b > m", "m > s"]),
  [960, 960, 1920],
  "No belt is fast enough",
);
// Out of an outpost, with nothing outside yet, and with a smelter there.
{
  const p = plan({ a: mine("normal", "MinerMk1", { in: "o", limit: 1 }), b: mine("pure", "MinerMk1", { in: "o", limit: 1 }), m: { of: MERGER, in: "o", sends: new ItemMap([[ORE, "o"]]) }, s: smelter() }, ["a > m", "b > m"], [
      { id: "o", name: "Mines" },
    ]), // prettier-ignore
    out = () => tradeOf(p, sources, work(p, sources), "o").out.get(ORE);
  check(out() === 180, `out of the outpost: ${out()}`);
  join(p, "m > s");
  giveWork(p, sources);
  check(out() === 180, `out of the outpost to a smelter: ${out()}`);
  p.outposts[0].rates = { out: new ItemMap([[ORE, 90]]) };
  check(out() === 90, `a rate for the output: ${out()}`);
}

// What fills a container, and the upload speed of a depot, are the same behind mergers and splitters.
{
  const one = mine("normal", "MinerMk1", { limit: 1, clock: 1 }),
    p = plan({ a: one, b: one, m: { of: MERGER }, k: { of: STORAGE, fills: new ItemMap([[ORE, 20]]) }, t: { of: SPLITTER }, x: smelter(makes(30)), y: smelter(makes(30)) }, [
      "a > m",
      "b > m",
      "m > k",
      "k > t",
      "t > x",
      "t > y",
    ]),
    { flows } = work(p, sources),
    [a, b, m, k, x, y] = p.links.map((l) => Math.round(flows[l.id] * 100) / 100);
  check(a + b === 80 && m === 80 && k === 60 && x === 30 && y === 30, `a container that fills behind a merger: ${[a, b, m, k, x, y]}`);
  const q = plan({ a: one, t: { of: SPLITTER }, d: { of: DEPOT }, s: { of: SINK } }, ["a > t", "t > d", "t > s"]);
  carries("a depot behind a splitter", q, [60, 15, 45]);
}

// A second end for what Any Undefined sends on shares it, and takes nothing away. In the screens of the user, that was Iron Ore beside Caterium Ore.
{
  const start = (more = {}) => {
      const p = plan(
        { a: mine("normal", "MinerMk1", { limit: 1, clock: 1 }), b: mine("normal", "MinerMk1", { limit: 1, clock: 1 }, COPPER), m: { of: MERGER }, t: { of: SMART }, k: { of: STORAGE }, x: smelter(), y: smelter(), d: { of: STORAGE }, ...more }, // prettier-ignore
        ["a > m", `b > m of ${COPPER}`, "m > t", `m > t of ${COPPER}`, `t > k of ${COPPER}`],
      );
      return p;
    },
    at = (p, id) => p.places.find((q) => q.id === id),
    to = (p, id) => p.links.filter((l) => l.from === "t" && l.to === id),
    flow = (p, id) => {
      giveWork(p, sources);
      const { flows } = work(p, sources);
      return to(p, id).map((l) => Math.round(flows[l.id])).join(); // prettier-ignore
    };
  let p = start();
  join(p, "t > x");
  setRule(p, sources, at(p, "t"), "center", "undefined");
  check(!join(p, "t > y") && at(p, "t").rules.right === "undefined" && flow(p, "x") === "30" && flow(p, "y") === "30", `two smelters behind Any Undefined: ${JSON.stringify(at(p, "t").rules)}, ${flow(p, "x")} and ${flow(p, "y")}`); // prettier-ignore
  p = start();
  join(p, "t > d");
  setRule(p, sources, at(p, "t"), "center", "undefined");
  check(!sendAll(p, sources, at(p, "t"), at(p, "x"), portOf("right")) && to(p, "d").length === 1 && to(p, "x").length === 1, "Any item beside Any Undefined");
}

// Balancers share all that comes in, also where a belt goes back to the start. What is on the belts inside is the same for each way.
{
  const three = [0, 1, 2],
    each = (from, to) => from.flatMap((a) => to.map((b) => `${a} > ${b}`)),
    pairs = (from, to, n) => Array.from({ length: n }, (_, i) => `${from}${i} > ${to}${i}`),
    many = (value, n) => Array(n).fill(value),
    balancers = {
      "1-4": { lines: ["a0 > s0", ...each(["s0"], ["s1", "s2"]), ...each(["s1"], ["o0", "o1"]), ...each(["s2"], ["o2", "o3"])], flows: [60, 30, 30, ...many(15, 4)] },
      "2-2": { lines: [...pairs("a", "s", 2), ...each(["s0", "s1"], ["m0", "m1"]), ...pairs("m", "o", 2)], flows: [60, 60, ...many(30, 4), 60, 60] },
      "3-3": { lines: [...pairs("a", "s", 3), ...each(["s0", "s1", "s2"], ["m0", "m1", "m2"]), ...pairs("m", "o", 3)], flows: [...many(60, 3), ...many(20, 9), ...many(60, 3)] },
      "4-2": {
        lines: [...each(["a0", "a1"], ["p0"]), ...each(["a2", "a3"], ["p1"]), ...pairs("p", "s", 2), ...each(["s0", "s1"], ["m0", "m1"]), ...pairs("m", "o", 2)],
        flows: [...many(60, 4), 120, 120, ...many(60, 4), 120, 120],
      },
      // Two more splitters after the first three, because a merger has only three inputs.
      "5-3": {
        lines: [
          ...pairs("a", "s", 5),
          ...each(["s0", "s1", "s2"], ["m0", "m1", "m2"]),
          ...each(["s3", "s4"], ["n0", "n1", "n2"]),
          ...three.map((i) => `m${i} > n${i}`),
          ...pairs("n", "o", 3),
        ],
        flows: [...many(60, 5), ...many(20, 15), ...many(60, 3), ...many(100, 3)],
      },
      // The sixth output of the splitters goes back to the start.
      "1-5": {
        lines: ["a0 > m0", "m0 > s0", ...each(["s0"], ["s1", "s2"]), ...each(["s1"], ["o0", "o1", "o2"]), ...each(["s2"], ["o3", "o4", "m0"])],
        flows: [60, 72, 36, 36, ...many(12, 6)],
      },
    },
    kinds = { a: mine("normal", "MinerMk1", { limit: 1 }), s: { of: SPLITTER }, o: smelter() };
  for (const [name, { lines, flows }] of Object.entries(balancers))
    for (const [way, more] of Object.entries({ smelters: {}, sinks: { o: { of: SINK } }, "priority mergers": { m: { of: PRIORITY } } })) {
      const ids = [...new Set(lines.flatMap((l) => l.split(" > ")))].sort(),
        p = plan(Object.fromEntries(ids.map((id) => [id, { ...kinds, ...more }[id[0]] ?? { of: MERGER }])), lines);
      carries(`balancer ${name}, ${way}`, p, flows);
      if (way !== "sinks") lies(`balancer ${name}, ${way}`, p);
    }
}

// A Priority Merger takes first what comes to the input with the highest priority. The others bring only what is missing.
{
  const [left, center, right] = INPUTS.map((q) => portOfInput(q.side)),
    three = (rate, more = {}) =>
      plan(
        {
          a: mine("normal", "MinerMk1", { limit: 1, clock: 1 }),
          b: mine("normal", "MinerMk1", { limit: 1, clock: 1 }),
          c: mine("normal", "MinerMk1"),
          m: { of: PRIORITY },
          s: smelter({ ...makes(rate), ...more }),
        },
        ["a > m", "b > m", "c > m", "m > s"],
      ),
    at = (p, id) => p.places.find((q) => q.id === id),
    ranks = (p, ...levels) => INPUTS.forEach(({ side }, i) => setPriority(at(p, "m"), side, levels[i]));
  let p = three(90);
  check(p.links.slice(0, 3).map((l) => l.toPort).join() === [left, center, right].join(), "each belt gets the next free input"); // prettier-ignore
  for (const [levels, want] of [
    [
      [2, 1, 0],
      [60, 30, 0],
    ],
    [
      [0, 1, 2],
      [0, 0, 90],
    ],
    [
      [1, 2, 0],
      [30, 60, 0],
    ],
    [
      [0, 2, 0],
      [30, 60, 0],
    ],
  ]) {
    ranks(p, ...levels);
    carries(`priorities ${levels}`, p, [...want, 90]);
  }
  p = three(150);
  ranks(p, 2, 1, 0);
  carries("all of the first two, and the rest from the last", p, [60, 60, 30, 150]);
  lies("priorities", p);
  // A place that the person chose stays, and two belts change places.
  const s = sources.get(PRIORITY),
    port = (id) => ({ to: s.piece.ports.find((q) => q.id === id) }),
    inputs = () => ["a", "b", "c"].map((id) => p.links.find((l) => l.from === id).toPort).join();
  check(!connect(p, sources, at(p, "a"), at(p, "m"), ORE, port(right)) && inputs() === [right, center, left].join(), "a belt goes to another input, and the one there takes its place"); // prettier-ignore
  p.places.push({ ...at(p, "a"), id: "d" });
  check(connect(p, sources, at(p, "d"), at(p, "m"), ORE)?.includes("only three inputs") && p.links.length === 4, "a fourth belt");
  disconnect(p, [p.links.find((l) => l.from === "b")]);
  check(!connect(p, sources, at(p, "d"), at(p, "m"), ORE) && p.links.at(-1).toPort === center, "a new belt gets the free input");
  // An empty merger can already have its input, and what comes later goes there.
  p = plan({ m: { of: MERGER }, q: { of: PRIORITY }, a: mine("normal", "MinerMk1"), s: smelter(makes(30)) }, []);
  check(!sendAll(p, sources, at(p, "m"), at(p, "q"), undefined, center) && p.belts[0].toPort === center, "an empty merger at an input");
  check(!join(p, "a > q") && p.links[0].toPort === left, "the input of an empty merger is not free");
  join(p, "a > m");
  check(p.links.find((l) => l.from === "m")?.toPort === center, "what comes later goes to the input that the person chose");
  // What a loop brings back comes first, and new parts only fill it up.
  p = plan({ a: mine("normal", "MinerMk1"), m: { of: PRIORITY }, t: { of: SPLITTER }, s: smelter(makes(30)), r: smelter(makes(30)) }, [
    "a > m",
    "m > t",
    "t > s",
    "t > r",
    "t > m",
  ]);
  setPriority(at(p, "m"), "center", 2);
  carries("a loop with a priority", p, [60, 90, 30, 30, 30]);
  // The usual reason for one in the game: silica from Alumina Solution has to go, or the refineries stop. New silica only brings the rest.
  const [SOLUTION, SCRAP, SILICA, ALUMINUM] = [Item.of("Desc_AluminaSolution"), Item.of("Desc_AluminumScrap"), Item.of("Desc_Silica"), Item.of("Desc_AluminumIngot")],
    silica = (merger, old, fresh, more = {}) => {
      const p = plan(
        {
          r: { of: SOLUTION, ...more },
          p: { of: SCRAP },
          q: { of: SILICA },
          m: { of: merger },
          f: { of: ALUMINUM, output: { item: ALUMINUM, rate: 240 } },
        },
        [`r > p of ${SOLUTION}`, `p > f of ${SCRAP}`, `r > m of ${SILICA}`, `q > m of ${SILICA}`, `m > f of ${SILICA}`],
      );
      if (merger === PRIORITY) for (const [side, level] of [["left", old], ["center", fresh]]) setPriority(at(p, "m"), side, level); // prettier-ignore
      giveWork(p, sources);
      return p;
    };
  // The refineries do not grow until they make all of it: then their Alumina Solution would have no place to go.
  for (const more of [{}, { limit: 2 }, { limit: 20 }]) {
    p = silica(PRIORITY, 2, 0, more);
    const { runs } = carries(`old silica first, ${JSON.stringify(more)}`, p, [240, 360, 100, 200, 300]);
    check(Math.abs(runs.r - 2) < 1e-6, `old silica first: ${runs.r} refineries`);
  }
  lies("old silica first", p);
  // In a merger, or with the same priority, new silica can fill the belt. One press puts the old one first.
  const alone = /^Other Silica can block/;
  for (const [text, p] of [
    ["a merger", silica(MERGER)],
    ["the same priority", silica(PRIORITY, 0, 0)],
    ["both high", silica(PRIORITY, 2, 2)],
  ]) {
    // prettier-ignore
    const { problems } = carries(`old silica in ${text}`, p, [240, 360, 100, 200, 300], "Other Silica can block Refinery: Alumina Solution."),
      { first } = problems.find((q) => alone.test(q.text)) ?? {};
    check(first?.join() === p.links.find((l) => l.from === "r" && l.to === "m").id, `old silica in ${text}: ${first}`);
    putFirst(p, at(p, "m"), first ?? []);
    carries(`old silica put first in ${text}`, p, [240, 360, 100, 200, 300]);
    check(at(p, "m").source === PRIORITY && new Set(p.links.filter((l) => l.to === "m").map((l) => l.toPort)).size === 2, `the inputs after ${text}`);
  }
  // Where new silica comes first, the old one stays, and the refineries stop.
  carries("new silica first", silica(PRIORITY, 0, 2), [240, 360, 0, 300, 300], "give it a higher priority in the Priority Merger");
  const signs = withPriorities(s.factory, { left: 2, right: 1 }).buildings.find((b) => b.priorities).priorities;
  check(signs.join() === "0,1,2", `the signs: ${signs}`);
}

// In any plan, the numbers are those of the same plan with a connection for each way, and what comes in goes out. Only ends without a number can
// get another part, because each splitter of the person parts what comes to it (checks/shares.mjs). What has a number keeps it. A container or a
// sink at a Conveyor Splitter gets as much as each belt beside it, so there the two plans differ.
{
  const LOOKS = Number(process.env.LOOKS ?? 40);
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let n = 0; n < 300; n++) {
    const places = {},
      lines = [],
      some = (prefix, count) => Array.from({ length: count }, (_, i) => prefix + i),
      mines = some("a", 1 + random(4)),
      joints = some("j", 1 + random(4)),
      ends = some("s", 1 + random(4));
    for (const id of mines) places[id] = mine(["impure", "normal", "pure"][random(3)], "MinerMk1", random(2) ? { limit: 1 + random(3) } : {});
    for (const id of joints) places[id] = { of: [MERGER, SPLITTER, SMART, PRIORITY][random(4)] };
    for (const id of ends) places[id] = smelter(random(3) ? makes(15 * (1 + random(6))) : {});
    if (random(3) === 0) places.c = { of: random(2) ? STORAGE : SINK };
    const p = plan(places, []),
      ranked = p.places.filter((q) => q.source === PRIORITY);
    for (const q of ranked) for (const { side } of INPUTS) setPriority(q, side, random(3));
    for (const id of mines) join(p, `${id} > ${joints[random(joints.length)]}`);
    joints.forEach((id, i) => i && join(p, `${joints[random(i)]} > ${id}`));
    for (const id of [...ends, ...(places.c ? ["c"] : [])]) join(p, `${joints[random(joints.length)]} > ${id}`);
    giveWork(p, sources);
    const r = work(p, sources),
      flow = (end, id) => p.links.reduce((sum, l) => sum + (l[end] === id ? r.flows[l.id] : 0), 0),
      direct = { ...pastJunctions(p, sources).plan, places: p.places },
      q = work({ ...direct, links: direct.links.flatMap(({ by: _, ...l }) => (l.to === "c" ? [] : [l])) }, sources);
    for (const id of joints) if (p.links.some((l) => l.from === id) && p.links.some((l) => l.to === id)) check(Math.abs(flow("from", id) - flow("to", id)) < 0.01, `any plan ${n}: ${id} gets ${flow("to", id)} and gives ${flow("from", id)}`); // prettier-ignore
    // A priority says which mine works, but not how much there is.
    const free = ends.filter((id) => !places[id].output);
    const at = p.links.find((l) => l.to === "c");
    if (at) {
      const beside = p.links.filter((l) => l.from === at.from && l !== at),
        // A merger or a splitter that leads nowhere yet keeps the item back.
        isOpen = beside.some((l) => joints.includes(l.to) && !p.links.some((o) => o.from === l.to));
      if (places[at.from].of === SPLITTER && !isOpen)
        check(r.flows[at.id] > Math.max(0, ...beside.map((l) => r.flows[l.id])) - 0.01, `any plan ${n}: c gets ${r.flows[at.id]} beside ${beside.map((l) => r.flows[l.id])}`);
      // What a machine gets is never more than without the splitters and without what stands beside it there.
      for (const id of ends) if (places[id].output) check(r.runs[id] < q.runs[id] + 1e-3, `any plan ${n}: ${id} runs ${r.runs[id]} times, and ${q.runs[id]} without the splitters`);
    } else {
      for (const id of free.length ? ends.filter((id) => !free.includes(id)) : ranked.length ? ends : [...mines, ...ends])
        check(Math.abs(r.runs[id] - q.runs[id]) < 1e-3, `any plan ${n}: ${id} runs ${r.runs[id]} times and not ${q.runs[id]}`);
      // A merger takes the same from each input, also where another mine could bring more. So one end alone can get less, but never more.
      if (free.length === 1)
        check(
          r.runs[free[0]] > 0 === q.runs[free[0]] > 0 && r.runs[free[0]] < q.runs[free[0]] + 1e-3,
          `any plan ${n}: ${free} runs ${r.runs[free[0]]} times, and ${q.runs[free[0]]} without the splitters`,
        );
    }
    // Where more than two belts share one opening, their splitters can still be too near to each other. That was so before there were mergers of a person.
    const shared = joints.some((id) => p.links.filter((l) => ([MERGER, PRIORITY].includes(places[id].of) ? l.from : l.to) === id).length > 2);
    if (n < LOOKS && !shared) lies(`any plan ${n}`, p);
  }
}
// Any network: what comes in at a merger or a splitter goes out again, if there is a way out for it.
{
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    pick = (l) => l[Math.floor(random() * l.length)],
    KINDS = [MERGER, PRIORITY, SPLITTER, SMART];
  for (let n = 0; n < 300; n++) {
    const joints = Array.from({ length: 2 + Math.floor(random() * 5) }, (_, i) => [`j${i}`, { of: pick(KINDS) }]),
      ends = Array.from({ length: 3 }, (_, i) => [`e${i}`, pick([smelter(), smelter(makes(pick([15, 30, 60]))), { of: SINK }, { of: DEPOT }])]),
      p = plan({ a: mine("pure", "MinerMk1", { limit: 1 }), b: mine("normal", "MinerMk2"), ...Object.fromEntries([...joints, ...ends]) }, []),
      ids = joints.map(([id]) => id);
    for (const q of p.places) if (q.source === PRIORITY) for (const { side } of INPUTS) setPriority(q, side, Math.floor(random() * 3));
    join(p, `a > ${pick(ids)}`);
    join(p, `b > ${pick(ids)}`);
    for (let k = 0; k < 5 * ids.length; k++) {
      const [from, to] = [pick(ids), pick([...ids, ...ends.map(([id]) => id)])];
      if (from !== to && p.links.some((l) => l.to === from)) join(p, `${from} > ${to}`);
    }
    giveWork(p, sources);
    const { flows } = work(p, sources),
      leads = (id, seen = new Set()) => !seen.has(id) && !!seen.add(id) && p.links.some((l) => l.from === id && (!ids.includes(l.to) || leads(l.to, seen))),
      sum = (id, end) => p.links.reduce((all, l) => all + (l[end] === id ? flows[l.id] : 0), 0);
    check(Object.values(flows).every((v) => v > -1e-6), `network ${n}: ${JSON.stringify(flows)}`); // prettier-ignore
    for (const id of ids) if (leads(id)) check(Math.abs(sum(id, "to") - sum(id, "from")) < 0.01, `network ${n}: ${sum(id, "to")} come to ${id}, and ${sum(id, "from")} leave it`);
  }
}
finish("Mergers and splitters change no number, and their belts have room.");
