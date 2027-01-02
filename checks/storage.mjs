// What comes out of a container: it goes to what needs it, then to what takes the rest, and only then does it stay.
import { Generator, Item, ItemMap } from "satisfactory-engine/factory";
import { sendOut, tradeOf } from "../src/outposts.ts";
import { mineKey, mineSource } from "../src/mines.ts";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { setApart } from "../src/apart.ts";
import { connect, fill, giveWork, makeRoom, toSink, work } from "../src/plan.ts";
import { askOf, reflow } from "../src/reflow.ts";
import { rulesText, sortersOf } from "../src/mixed.ts";
import { BELOW, DEPOT, INDUSTRIAL, INDUSTRIAL_BELOW, ONTOP, ON_INDUSTRIAL, ON_TOP, SINK, STACK, STORAGE, sinkSource, sinksIt, stackPart, storageSource } from "../src/sinks.ts";
import { asOne, putOnTop, stacked } from "../src/stacked.ts";
import { check, finish, looks } from "./looks.mjs";

const INGOT = Item.of("Desc_IronIngot"),
  PLATE = Item.of("Desc_IronPlate"),
  sources = new Map([...[STORAGE, INDUSTRIAL, DEPOT].map((k) => [k, storageSource(k)]), [SINK, sinkSource()]]);
/** A plan of places by their names, each a key of a source or the item that it makes, and lines such as "ingot > box" of ingots. */
function plan(places, lines, outposts) {
  const p = { places: [], links: [], upload: 240, ...(outposts && { outposts }) };
  let x = 0;
  for (const [id, { of, ...more }] of Object.entries(places)) {
    const source = String(of);
    if (!sources.has(source)) sources.set(source, { ...machineSource(machineKey(usualMachine(of))), key: source });
    p.places.push({ id, source, at: [(x += 100), 0, 0], turns: 0, ...more });
  }
  for (const line of lines) {
    const [ends, of] = line.split(" of "),
      item = of ? Item.of(of) : INGOT,
      [a, b] = ends.split(" > ").map((id) => p.places.find((q) => q.id === id)),
      wrong = connect(p, sources, a, b, item);
    check(!wrong, `${line}: ${wrong}`);
  }
  giveWork(p, sources);
  return p;
}
/** What each line carries, in the order of the lines. */
function carries(name, p, want, more = {}) {
  const r = work(p, sources),
    have = p.links.map((l) => Math.round((r.flows[l.id] ?? 0) * 100) / 100);
  check(JSON.stringify(have) === JSON.stringify(want), `${name}: ${have} and not ${want}`);
  for (const [id, runs] of Object.entries(more)) check(Math.abs(r.runs[id] - runs) < 1e-3, `${name}: ${id} runs ${r.runs[id]} times and not ${runs}`);
  check(Object.values(r.flows).length === p.links.length, `${name}: a line that nobody made`);
  return r;
}
const plates = (rate) => ({ of: PLATE, output: { item: PLATE, rate } });

let r = carries("one user", plan({ m: { of: INGOT }, c: { of: STORAGE }, u: plates(40) }, ["m > c", "c > u"]), [60, 60], { m: 2, c: 1 });
check(!r.problems.some((q) => !q.tight), `one user: ${r.problems.map((q) => q.text)}`);
carries("the rest stays", plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: { of: STORAGE }, u: plates(40) }, ["m > c", "c > u"]), [90, 60]);
carries("two containers", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: STORAGE }, u: plates(20) }, ["m > c", "c > d", "d > u"]), [30, 30, 30]);
carries(
  "a depot takes the same",
  plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: { of: STORAGE }, d: { of: DEPOT }, u: plates(40) }, ["m > c", "c > d", "c > u"]),
  [90, 45, 45],
  { d: 1 },
);
carries("only a depot", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT } }, ["m > c", "c > d"]), [30, 30]);
carries("a depot with a rate", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT, asks: new ItemMap([[INGOT, 45]]) } }, ["m > c", "c > d"]), [60, 45], { m: 2 });
carries(
  "a full container and a depot with a rate",
  plan({ m: { of: INGOT }, c: { of: STORAGE, full: true }, d: { of: DEPOT, asks: new ItemMap([[INGOT, 45]]) } }, ["m > c", "c > d"]),
  [45, 45],
  { m: 1.5 },
);
carries("a depot and a sink", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT }, s: { of: SINK } }, ["m > c", "c > d", "c > s"]), [30, 15, 15], { s: 1 });
// The rate of a container is all that comes in, also what goes on.
carries("a container with a rate", plan({ m: { of: INGOT }, c: { of: STORAGE, asks: new ItemMap([[INGOT, 75]]) }, u: plates(40) }, ["m > c", "c > u"]), [75, 60], { m: 2.5 });
r = carries("a rate that is too low", plan({ m: { of: INGOT }, c: { of: STORAGE, asks: new ItemMap([[INGOT, 30]]) }, u: plates(40) }, ["m > c", "c > u"]), [30, 30], { u: 1 });
check(
  r.problems.some((q) => q.place === "u" && q.text.includes("Storage Container takes in only 30/min")),
  `why it is too little: ${r.problems.map((q) => q.text)}`,
);
carries("exactly enough", plan({ m: { of: INGOT }, c: { of: STORAGE, asks: new ItemMap([[INGOT, 60]]) }, u: plates(40) }, ["m > c", "c > u"]), [60, 60]);
// What fills it comes on top of what goes on, also if more goes on.
{
  const box = (more) => ({ of: STORAGE, fills: new ItemMap([[INGOT, 15]]), ...more }),
    lines = ["m > c", "c > u"];
  r = carries("filling", plan({ m: { of: INGOT }, c: box(), u: plates(40) }, lines), [75, 60], { m: 2.5 });
  check(!r.problems.some((q) => !q.tight) && Object.keys(r.flows).length === 2, `filling: ${r.problems.map((q) => q.text)}`);
  carries("filling, and more goes on", plan({ m: { of: INGOT }, c: box(), u: plates(80) }, lines), [135, 120]);
  carries("filling, and more is left over", plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: box(), u: plates(40) }, lines), [90, 60]);
  carries("filling two in a row, the last one first", plan({ m: { of: INGOT, limit: 1 }, c: box(), d: box(), u: plates(10) }, ["m > c", "c > d", "d > u"]), [30, 30, 15]);
  carries("filling two in a row, with a little more", plan({ m: { of: INGOT, limit: 1 }, c: box(), d: box(), u: plates(5) }, ["m > c", "c > d", "d > u"]), [30, 22.5, 7.5]);
  carries(
    "an input and a sink beside it",
    plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: { of: STORAGE, asks: new ItemMap([[INGOT, 60]]) }, s: { of: SINK } }, ["m > c", "m > s"]),
    [45, 45],
  );
  r = work(plan({ m: { of: INGOT }, c: box({ asks: new ItemMap([[INGOT, 60]]) }), u: plates(36) }, lines), sources);
  check(
    r.problems.some((q) => q.text.endsWith("fills with only 6 of 15/min of Iron Ingot, because it takes in only 60/min of Iron Ingot.")),
    `why it fills with less: ${r.problems.map((q) => q.text)}`,
  );
  // Another way to the user makes room to fill a container. That takes nothing from the user, and the container with a rate says what it lacks.
  const ways = { a: { of: INGOT, limit: 3.5 }, b: { of: INGOT }, c: { of: STORAGE, asks: new ItemMap([[INGOT, 100]]) }, u: { of: PLATE } };
  r = carries(
    "filling past an input",
    plan({ ...ways, d: { of: STORAGE, fills: new ItemMap([[INGOT, 20]]) } }, ["a > c", "a > d", "c > u", "d > u", "b > u"]),
    [85, 20, 85, 0, 15],
  );
  check(
    r.problems.some((q) => q.place === "c" && q.text === "Storage Container gets only 85 of 100/min of Iron Ingot."),
    `an input gets less: ${r.problems.map((q) => q.text)}`,
  );
  carries("filling beside a sink", plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: box(), u: plates(40), s: { of: SINK } }, [...lines, "c > s"]), [90, 60, 30]);
  carries("filling alone", plan({ m: { of: INGOT }, c: box() }, ["m > c"]), [15], { m: 0.5 });
  carries("filling the second of two", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: box(), u: plates(40) }, ["m > c", "c > d", "d > u"]), [90, 75, 60]);
  carries(
    "filling the second of two, and the first is full",
    plan({ m: { of: INGOT }, c: { of: STORAGE, full: true }, d: box(), u: plates(40) }, ["m > c", "c > d", "d > u"]),
    [75, 75, 60],
  );
  carries("filling, with a rate for all", plan({ m: { of: INGOT }, c: box({ asks: new ItemMap([[INGOT, 100]]) }), u: plates(40) }, lines), [100, 60]);
  r = carries("filling, with a rate that is too low", plan({ m: { of: INGOT }, c: box({ asks: new ItemMap([[INGOT, 60]]) }), u: plates(40) }, lines), [60, 60]);
  check(r.problems.filter((q) => !q.tight).length === 1 && r.problems.some((q) => q.place === "c"), `filling, with a rate that is too low: ${r.problems.map((q) => q.text)}`);
  // The rates that the person set after it come first. One that has no number gets what is left.
  carries("filling, with too few machines", plan({ m: { of: INGOT, limit: 2.2 }, c: box(), u: plates(40) }, lines), [66, 60]);
  carries("filling, and what goes on would take all", plan({ m: { of: INGOT, limit: 6 }, c: box(), u: { of: PLATE } }, lines), [180, 165]);
  const open = { d: { of: DEPOT }, u: { of: PLATE } };
  r = carries("filling before one without a number", plan({ m: { of: INGOT }, c: box({ asks: new ItemMap([[INGOT, 100]]) }), ...open }, ["m > c", "c > d", "c > u"]), [100, 0, 85]);
  check(!r.problems.length, `filling before one without a number: ${r.problems.map((q) => q.text)}`);
  carries("filling with less than a depot takes", plan({ m: { of: INGOT, limit: 0.5 }, c: box(), ...open }, ["m > c", "c > d", "c > u"]), [15, 0, 0]);
  carries("filling, and what goes on has no number", plan({ m: { of: INGOT }, c: box(), u: { of: PLATE } }, lines), [45, 30]);
  carries("filling beside another user", plan({ m: { of: INGOT, limit: 2 }, c: box(), u: plates(20), v: plates(18) }, [...lines, "m > v"]), [33, 30, 27]);
  carries("filling, and a depot with a rate", plan({ m: { of: INGOT, limit: 1 }, c: box(), d: { of: DEPOT, asks: new ItemMap([[INGOT, 25]]) } }, ["m > c", "c > d"]), [30, 25]);
  r = work(plan({ m: { of: INGOT, limit: 1 }, c: box(), u: plates(40) }, lines), sources);
  check(
    r.short.every((q) => ["c", "u"].includes(q.id)) && r.problems.some((q) => q.place === "c" && q.text.includes("fills with only")),
    `filling, with too few machines: ${JSON.stringify(r.short)} ${r.problems.map((q) => q.text)}`,
  );
  const p = readPlan(JSON.stringify({ composer: 1, ...plan({ m: { of: INGOT }, c: box(), u: plates(40) }, lines) }));
  check(p.places[1].fills.get(INGOT) === 15, "a saved plan keeps what fills a container");
}
// Where nothing fills a container, the person does that by hand. Both ends of the connection then have the same rate.
{
  const byHand = (name, p, want, hand) => {
    const s = carries(name, p, want);
    for (const [id, rate] of Object.entries(hand))
      check(Math.abs((s.needs[id]?.get(INGOT) ?? 0) - rate) < 1e-3, `${name}: ${id} has ${s.needs[id]?.get(INGOT)} by hand and not ${rate}`);
    check(!Object.keys(s.runs).some((id) => id.startsWith("hand")), `${name}: a place that nobody made`);
    return s;
  };
  const u = plates(40),
    c = { of: STORAGE },
    d = { of: STORAGE };
  r = byHand("by hand", plan({ c, u }, ["c > u"]), [60], { c: 60, u: 0 });
  check(!r.problems.some((q) => !q.tight), `by hand: ${r.problems.map((q) => q.text)}`);
  byHand("by hand, through two", plan({ c, d, u }, ["c > d", "d > u"]), [60, 60], { c: 60, d: 0 });
  byHand("by hand, in a circle", plan({ c, d, u }, ["c > d", "d > c", "d > u"]), [60, 0, 60], { c: 60, d: 0 });
  byHand("a machine comes before the hand", plan({ m: { of: INGOT }, c, u }, ["c > u", "m > u"]), [0, 60], { c: 0 });
  byHand("by hand, for one of two users", plan({ m: { of: INGOT }, c, u, v: plates(20) }, ["c > u", "c > v", "m > v"]), [60, 0, 30], { c: 60 });
  // What comes by hand is no machine: the plan takes the same way as if nothing were connected there.
  const BASIC = "machine:Recipe_Alternate_IronIngot_Basic";
  sources.set(BASIC, machineSource(BASIC));
  const ore = plan({ c, a: { of: BASIC }, b: { of: INGOT }, u: plates(40) }, ["c > a of Desc_OreIron", "c > a of Desc_Stone", "c > b of Desc_OreIron", "a > u", "b > u"]);
  check(Math.abs(work(ore, sources).runs.a - 1.2) < 1e-3, "by hand, the plan takes the fewest machines");
  byHand("a depot asks for nothing by hand", plan({ c, d: { of: DEPOT } }, ["c > d"]), [0], { c: 0 });
  byHand("a rate by hand", plan({ c, d: { of: DEPOT, asks: new ItemMap([[INGOT, 45]]) } }, ["c > d"]), [45], { c: 45 });
  // An outpost with a rate lets no more in.
  const site = plan({ c, u: { ...plates(40), in: "o" } }, ["c > u"], [{ id: "o", name: "Site", rates: { in: new ItemMap([[INGOT, 30]]) } }]);
  byHand("by hand, into an outpost with a rate", site, [30], { c: 30 });
  // Inside an outpost, it is what comes in.
  const box = plan({ c: { ...c, in: "o" }, u: { ...u, in: "o" } }, ["c > u"], [{ id: "o", name: "Site" }]);
  check(tradeOf(box, sources, work(box, sources), "o").in.get(INGOT) === 60, "an outpost says what it needs by hand");
  // The other items in the container are in the way of what the person puts in.
  r = byHand("by hand, beside another item", plan({ w: { of: Item.of("Desc_CopperIngot") }, c, u }, ["w > c of Desc_CopperIngot", "c > u"]), [30, 60], { c: 60 });
  check(
    r.problems.some((q) => q.place === "c" && q.text.includes("this one stops the others")),
    `by hand, beside another item: ${r.problems.map((q) => q.text)}`,
  );
}
// A depot takes no more than it uploads.
{
  const slow = (rate, ...rest) => Object.assign(plan(...rest), { upload: rate }),
    d = { of: DEPOT },
    box = { of: STORAGE },
    m = { of: INGOT, output: { item: INGOT, rate: 90 } };
  carries("a slow depot", slow(15, { m: { of: INGOT }, d }, ["m > d"]), [15], { m: 0.5 });
  carries("a depot faster than one machine", slow(60, { m: { of: INGOT }, d }, ["m > d"]), [30], { m: 1 });
  carries("a slow depot after many machines", slow(60, { m: { of: INGOT, limit: 6 }, d }, ["m > d"]), [60], { m: 2 });
  r = carries("a slow depot and a set output", slow(15, { m, d }, ["m > d"]), [15], { m: 3 });
  check(
    r.problems.map((q) => [q.text, q.sink].join()).join() === `Smelter: Iron Ingot has 75/min of Iron Ingot left over, because the Dimensional Depot uploads only 15/min.,${INGOT}`,
    `a slow depot: ${r.problems.map((q) => q.text)}`,
  );
  carries("a slow depot and a sink", slow(15, { m, d, s: { of: SINK } }, ["m > d", "m > s"]), [15, 75]);
  carries("a slow depot beside a container", slow(15, { m, d, c: box }, ["m > d", "m > c"]), [15, 75]);
  carries("a slow depot on a container", slow(15, { m, c: box, d }, ["m > c", "c > d"]), [90, 15]);
  carries("a slow depot and a sink on a container", slow(15, { m, c: box, d, s: { of: SINK } }, ["m > c", "c > d", "c > s"]), [90, 15, 75]);
  carries("two slow depots", slow(30, { m, d, e: d, c: box }, ["m > d", "m > e", "m > c"]), [30, 30, 30]);
  carries(
    "a slow depot of two items",
    slow(30, { m, n: { of: Item.of("Desc_CopperIngot"), output: { item: Item.of("Desc_CopperIngot"), rate: 90 } }, d }, ["m > d", "n > d of Desc_CopperIngot"]),
    [15, 15],
  );
  // An extractor without a number makes what the depot beside its machine uploads of its item.
  {
    const [iron, copper] = [Item.of("Desc_OreIron"), Item.of("Desc_OreCopper")].map((i) => mineKey(i, "pure", "MinerMk2"));
    for (const k of [iron, copper]) sources.set(k, mineSource(k));
    const lines = ["i > m of Desc_OreIron", "i > d of Desc_OreIron", "u > d of Desc_OreCopper"];
    const p = slow(15, { i: { of: iron }, u: { of: copper, limit: 1 }, m: { of: INGOT }, d }, lines),
      { flows } = work(p, sources);
    check(p.links.map((l) => Math.round((flows[l.id] ?? 0) * 100) / 100).join() === "30,7.5,7.5", `a depot of two items, beside a machine: ${JSON.stringify(flows)}`);
  }
  // Each item gets the same, and what one of them leaves goes to the others.
  {
    const COPPER = Item.of("Desc_CopperIngot"),
      two = (copper, up, more = {}, c) =>
        slow(
          up,
          { m, n: { of: COPPER, output: { item: COPPER, rate: copper } }, d: { ...d, ...more }, ...(c && { c }) },
          c ? ["m > c", `n > c of ${COPPER}`, "c > d", `c > d of ${COPPER}`] : ["m > d", `n > d of ${COPPER}`],
        );
    carries("a slow depot of two items that come at other rates", two(30, 15), [7.5, 7.5]);
    carries("a slow depot of an item that brings little", two(3, 15), [12, 3]);
    carries("a slow depot of two items, one with a rate", two(30, 15, { asks: new ItemMap([[COPPER, 5]]) }), [10, 5]);
    carries(
      "a slow depot of two items with rates that are too high",
      two(90, 30, {
        asks: new ItemMap([
          [COPPER, 90],
          [INGOT, 10],
        ]),
      }),
      [10, 20],
    );
    const filled = { of: STORAGE, fills: new ItemMap([[INGOT, 20]]) };
    carries("filling, and a slow depot of two items", two(30, 15, {}, filled), [90, 30, 7.5, 7.5]);
    carries("filling, and a slow depot of an item that brings little", two(3, 15, {}, filled), [90, 3, 12, 3]);
  }
  carries("a depot that asks for too much", slow(15, { m: { of: INGOT }, d: { ...d, asks: new ItemMap([[INGOT, 45]]) } }, ["m > d"]), [15]);
  // The output of a container that fills takes all that it can first.
  const fills = { ...box, fills: new ItemMap([[INGOT, 20]]) };
  carries("filling, and a slow depot", slow(15, { m: { of: INGOT }, c: fills, d, u: plates(40) }, ["m > c", "c > d", "c > u"]), [95, 15, 60]);
  carries("filling, and a slow depot before that", slow(15, { m: { of: INGOT, limit: 2.4 }, c: fills, d, u: plates(40) }, ["m > c", "c > d", "c > u"]), [72, 12, 60]);
  r = carries("filling, and a depot that gets a part", slow(60, { m: { of: INGOT, limit: 3 }, c: fills, d, u: plates(40) }, ["m > c", "c > d", "c > u"]), [90, 30, 60]);
  check(r.problems.filter((q) => !q.tight).length === 1 && r.problems.some((q) => q.place === "c"), `only the filling is a problem: ${r.problems.map((q) => q.text)}`);
  r = work(slow(15, { m, n: { of: Item.of("Desc_CopperIngot") }, c: box, d, e: d }, ["m > c", "n > c of Desc_CopperIngot", "c > d", "c > e of Desc_CopperIngot"]), sources);
  check(
    r.problems.filter((q) => !q.tight).length === 2 && r.problems.filter((q) => !q.tight).every((q) => q.text.includes("can't go on")),
    `each item has one warning: ${r.problems.map((q) => q.text)}`,
  );
  const p = readPlan(JSON.stringify({ composer: 1, ...slow(60, { m, d }, ["m > d"]) }));
  check(p.upload === 60 && !readPlan(JSON.stringify({ composer: 1, ...p, upload: 17 })).upload, "a saved plan keeps the upload speed");
}
// Two machines fill it, and one of them also has a line of its own.
{
  const p = plan({ a: { of: INGOT, limit: 1 }, b: { of: INGOT, limit: 1 }, c: { of: STORAGE }, u: plates(40) }, ["a > c", "b > c", "c > u"]);
  carries("two that fill it", p, [30, 30, 60]);
}
carries("beside it", plan({ m: { of: INGOT }, c: { of: STORAGE }, u: plates(20), v: plates(20) }, ["m > c", "m > u", "c > v"]), [30, 30, 30], { m: 2 });
// A loop of containers does not stop the page.
carries("a loop", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: STORAGE }, u: plates(20) }, ["m > c", "c > d", "d > c", "d > u"]), [30, 30, 0, 30]);
{
  const p = plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT } }, ["m > c", "c > d"]);
  check(toSink(p, sources, p.links[0]), "a container before a depot takes what is left");
  p.places[2].asks = new ItemMap([[INGOT, 10]]);
  check(!toSink(p, sources, p.links[0]), "a container before a rate does not take what is left");
}
// Out of an outpost, from the container in it.
{
  const make = (rates) => {
      const p = plan(
        { m: { of: INGOT, in: "o", output: { item: INGOT, rate: 90 } }, c: { of: STORAGE, in: "o" } },
        ["m > c"],
        [{ id: "o", name: "Site", ...(rates && { rates }) }],
      );
      sendOut(p, p.places[1], INGOT, "o");
      return p;
    },
    out = (p, r) => Math.round(tradeOf(p, sources, r, "o").out.get(INGOT) ?? 0);
  let p = make();
  check(out(p, carries("sent out", p, [90])) === 90, "all of it goes out");
  p = make({ out: new ItemMap([[INGOT, 50]]) });
  r = carries("sent out with a rate", p, [90]);
  check(out(p, r) === 50, `a rate of an output: ${out(p, r)}`);
  p.places.push({ id: "u", source: PLATE.key, at: [900, 0, 0], turns: 0, output: { item: PLATE, rate: 20 } });
  check(!connect(p, sources, p.places[1], p.places[2], INGOT), "a line out of the outpost");
  r = carries("a line out of the outpost", p, [90, 30]);
  check(out(p, r) === 30, `a line and a rate: ${out(p, r)}`);
}
// A depot that only a container fills, and that is all that the container fills, stands on it.
{
  const p = plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT }, u: plates(20) }, ["m > c", "c > d"]),
    [, c, d, u] = p.places,
    space = () => makeRoom(p, sources, work(p, sources).copies),
    has = () => [...stacked(p)].map((two) => two.map((q) => q.id).join(" on ")).join();
  p.manual = true;
  Object.assign(c, { at: [200, c.at[1], 12], turns: 1 });
  putOnTop(p);
  check(has() === "d on c" && d.at[0] === 200 && d.at[2] === 12 && d.turns === 1, "the depot stands on its container");
  const one = asOne(p, sources);
  check(one.plan.places.length === 3 && one.plan.links.length === 1 && one.plan.places[1].source === STACK, "the layout has them as one thing");
  check(!work(p, sources).problems.some((q) => q.tight), "the two are not in each other's way");
  u.at = [200, 6, 12];
  check(
    work(p, sources).problems.some((q) => q.tight),
    "something else in the depot is a problem",
  );
  space();
  check(!work(p, sources).problems.some((q) => q.tight) && d.at[0] === c.at[0] && d.at[2] === c.at[2], "the depot moves with its container");
  // Both are where they are together, and nothing stands in something else.
  const all = storageSource(STACK).factory.buildings,
    [below, above] = [stackPart(BELOW), stackPart(ONTOP)];
  check(below.factory.buildings.length + above.factory.buildings.length === all.length, "the two parts are the whole");
  const top = (b) => b.type === "CentralStorage";
  check(
    above.factory.buildings[0].position[1] + ON_TOP === all.find(top).position[1] && above.piece.space.max[1] + ON_TOP === storageSource(STACK).piece.space.max[1],
    "the depot is on top",
  );
  // With another connection, both stand on the ground.
  for (const [a, b, name] of [
    [p.places[0], d, "another one fills the depot"],
    [c, u, "the container fills another one"],
  ]) {
    connect(p, sources, a, b, INGOT);
    check(!has(), name);
    p.links.pop();
  }
  c.in = "o";
  check(!has(), "they are in two outposts");
  // The layout puts the two at one place, and what is beside them somewhere else.
  delete c.in;
  delete p.manual;
  connect(p, sources, p.places[0], u, INGOT);
  giveWork(p, sources);
  const answer = reflow(askOf(p, sources, work(p, sources), 0));
  check(answer.spots.length === 3 && !answer.strands.some((l) => l.to === "d"), "the layout has no belt to the depot");
}
// An industrial container has a second output, thus it can fill something else beside the depot on top.
const COPPER = Item.of("Desc_CopperIngot"),
  WIRE = Item.of("Desc_Wire"),
  stackedIn = (p) => [...stacked(p)].map((two) => two.map((q) => q.id).join(" on ")).join();
{
  const lines = ["m > c", "c > d", "c > u"],
    make = (of, more = []) => plan({ m: { of: INGOT }, c: { of }, d: { of: DEPOT }, u: plates(20), e: { of: DEPOT }, n: { of: COPPER } }, [...lines, ...more]);
  check(!stackedIn(make(STORAGE)), "a container with two connections has no depot on top");
  const p = make(INDUSTRIAL);
  putOnTop(p);
  check(stackedIn(p) === "d on c", "an industrial one has");
  const [, up, down] = p.links.map((l) => +l.fromPort.split(" ").at(-2));
  check(up === 6 && down === 2, `the upper output is for the depot: ${up}, ${down}`);
  const one = asOne(p, sources);
  check(one.plan.links.length === 2 && one.sources.get(one.plan.places[1].source).piece.ports.some((q) => q.id === p.links[2].fromPort), "the lower output is still there");
  check(!stackedIn(make(INDUSTRIAL, ["c > e"])), "with two depots, none is on top");
  const two = make(INDUSTRIAL, [`n > c of ${COPPER}`]);
  putOnTop(two);
  check(!stackedIn(two) && two.links.filter((l) => l.from === "c").every((l) => l.fromPort.includes(" 2 ")), "with two items, no depot is on top, and all go out of one output");
  check(new Set(two.links.filter((l) => l.to === "c").map((l) => l.toPort)).size === 2, "two items have an input each");
  const single = plan({ m: { of: INGOT }, n: { of: COPPER }, c: { of: STORAGE }, d: { of: DEPOT } }, ["m > c", `n > c of ${COPPER}`, "c > d"]);
  check(!stackedIn(single), "a container with two items has no depot on top");
  const top = (b) => b.type === "CentralStorage",
    all = storageSource("storage industrial depot").factory.buildings;
  check(
    stackPart(INDUSTRIAL_BELOW).piece.space.max[1] === ON_INDUSTRIAL &&
      all.find(top).position[1] === ON_INDUSTRIAL &&
      stackPart(INDUSTRIAL_BELOW).factory.buildings.length === all.length - 1,
    "the depot is on top of the industrial container",
  );
}
// Where a belt with several items parts, a Smart Splitter sorts them. Nothing that the page draws stands in something else.
{
  const u = (rate) => ({ of: PLATE, output: { item: PLATE, rate } }),
    w = (rate) => ({ of: WIRE, output: { item: WIRE, rate } }),
    ingots = { m: { of: INGOT }, n: { of: COPPER } },
    into = ["m > c", `n > c of ${COPPER}`],
    /** What each splitter lets through, such as "item Iron Ingot > u". */
    rules = (name, places, lines, want) => {
      for (const kind of [STORAGE, INDUSTRIAL])
        for (const turn of [0, 1, 2, 3]) {
          const p = plan({ ...ingots, c: { of: kind }, ...places }, [...into, ...lines]);
          Object.assign(p, { manual: turn > 0 });
          putOnTop(p);
          const first = reflow(askOf(p, sources, work(p, sources), 0));
          let answer = first;
          for (const { id, ...spot } of first.spots)
            Object.assign(
              p.places.find((q) => q.id === id),
              structuredClone(spot),
            );
          if (turn) {
            // The same places with the container turned.
            p.places.find((q) => q.id === "c").turns = turn;
            putOnTop(p);
            makeRoom(p, sources, work(p, sources).copies);
            answer = reflow(askOf(p, sources, work(p, sources), 0));
          }
          const what = `${name}, ${kind}, turn ${turn}`,
            r = work(p, sources),
            whole = asOne(p, sources);
          looks(whole.plan, whole.sources, r, what, answer);
          const have = sortersOf(answer)
            .map(({ type, branches }) => {
              const ends = (b) => [...new Set(b.links.map((id) => answer.strands.find((l) => l.id === id).to))].sort().join("+");
              return `${type.split(" ")[0]}: ${branches.map((b) => `${rulesText(b)} > ${ends(b)}`).sort().join(", ")}`; // prettier-ignore
            })
            .sort();
          check(
            want.some((v) => v === have.join("; ")),
            `${what}: ${have.join("; ")}`,
          );
        }
    };
  // What has no place to go stops the others on the belt, and a container for each item helps.
  for (const [lines, want] of [
    [["c > u"], 1],
    [["c > u", `c > s of ${COPPER}`], 0],
  ]) {
    const p = plan({ ...ingots, c: { of: STORAGE }, u: u(20), s: { of: SINK } }, [...into, ...lines]),
      have = work(p, sources).problems.filter((q) => q.place === "c");
    check(have.length === want && have.every((q) => q.apart?.length === 2 && !q.sink), `what stops a mixed belt: ${have.map((q) => q.text)}`);
  }
  rules("two items", { u: u(20), w: w(30) }, ["c > u", `c > w of ${COPPER}`], ["Smart: Copper Ingot > w, Iron Ingot > u"]);
  rules("an item to a depot", { u: u(20), d: { of: DEPOT } }, ["c > u", `c > d of ${COPPER}`], ["Smart: Copper Ingot > d, Iron Ingot > u"]);
  rules("both to one place", { d: { of: DEPOT } }, ["c > d", `c > d of ${COPPER}`], [""]);
  rules("one item for one place", { d: { of: DEPOT }, u: u(20) }, ["c > d", `c > d of ${COPPER}`, "c > u"], ["Smart: Any > d, Iron Ingot > u"]);
  rules(
    "three places",
    { u: u(20), w: w(30), v: u(10) },
    ["c > u", `c > w of ${COPPER}`, "c > v"],
    [
      "Smart: Any > u+w, Iron Ingot > v; Smart: Copper Ingot > w, Iron Ingot > u",
      "Smart: Any > v+w, Iron Ingot > u; Smart: Copper Ingot > w, Iron Ingot > v",
      "Smart: Copper Ingot > w, Iron Ingot > u+v",
    ],
  );
  rules(
    "four items",
    {
      a: u(20),
      b: w(30),
      e: { of: Item.of("Desc_Cement"), output: { item: Item.of("Desc_Cement"), rate: 15 } },
      f: { of: Item.of("Desc_CopperSheet"), output: { item: Item.of("Desc_CopperSheet"), rate: 10 } },
      q: { of: DEPOT },
    },
    ["c > a", `c > b of ${COPPER}`, "c > e of Desc_Stone", `c > f of ${COPPER}`, "c > q of Desc_Stone"],
    [
      "Programmable: Any > a+b+e, Copper Ingot, Limestone > f+q; Smart: Any Undefined > a+b, Limestone > e; Smart: Copper Ingot > b, Iron Ingot > a; Smart: Copper Ingot > f, Limestone > q",
      "Smart: Any > e+f+q, Copper Ingot > b; Smart: Any > f+q, Limestone > e; Smart: Any Undefined > b+e+f+q, Iron Ingot > a; Smart: Copper Ingot > f, Limestone > q",
    ].map((v) => v.split("; ").sort().join("; ")),
  );
}
// A sink beside a depot gets the same. Its belt is fast enough for when the depot is full, and the sink gets all that it took.
{
  const all = ["m > c", "c > d", "c > s"],
    p = plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: { of: STORAGE }, d: { of: DEPOT }, s: { of: SINK }, u: plates(20) }, [...all, "c > u"]),
    r = carries("a depot, a sink and a machine", p, [90, 30, 30, 30], { s: 1 });
  check(p.links.map((l) => r.full[l.id]).join() === "90,0,60,30", `when the depot is full: ${p.links.map((l) => r.full[l.id])}`);
  carries(
    "a depot and a sink without a container",
    plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, d: { of: DEPOT }, s: { of: SINK } }, ["m > d", "m > s"]),
    [45, 45],
    {
      s: 1,
    },
  );
  carries("a sink after a depot with a rate", plan({ m: { of: INGOT, output: { item: INGOT, rate: 90 } }, c: { of: STORAGE }, d: { of: DEPOT, asks: new ItemMap([[INGOT, 20]]) }, s: { of: SINK } }, all), [90, 20, 70]); // prettier-ignore
  const texts = (kind, lines) =>
    work(plan({ m: { of: INGOT, output: { item: INGOT, rate: 700 } }, n: { of: COPPER, output: { item: COPPER, rate: 700 } }, c: { of: kind } }, lines), sources).problems.flatMap(
      (q) => (q.tight ? [] : [q.text]),
    );
  check(
    texts(STORAGE, ["m > c", `n > c of ${COPPER}`]).every(
      (t, _, all) => all.length === 2 && /has 100\/min of (Iron|Copper) Ingot left over, because the belt into the Storage Container carries only 1,200\/min\.$/.test(t),
    ),
    `too much for one belt: ${texts(STORAGE, ["m > c", `n > c of ${COPPER}`])}`,
  );
}
// What goes to one container or sink is on one belt as early as it can, also on a resource line.
{
  let seed = 1;
  const random = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n),
    items = [PLATE, WIRE, ...["Desc_IronRod", "Desc_Cable", "Desc_Cement", "Desc_IronScrew", "Desc_CopperSheet"].map(Item.of)];
  for (let n = 0; n < 60; n++) {
    const own = items.slice(0, 2 + random(6)),
      far = n % 2 > 0,
      p = plan(
        {
          ...Object.fromEntries(own.map((of) => [of.key, { of, output: { item: of, rate: 20 }, ...(far && { in: "o" }) }])),
          c: { of: random(2) ? STORAGE : SINK, ...(far && { in: "h" }) },
        },
        own.map((of) => `${of} > c of ${of}`),
        [
          { id: "o", name: "Site" },
          { id: "h", name: "Hub" },
        ],
      );
    p.manual = true;
    p.places.forEach((q, i) => Object.assign(q, { at: [random(7) * 8, q.at[1], i * 24 + 8 * random(3)], turns: random(4) }));
    p.places.at(-1).at = [far ? 320 : 104, p.places.at(-1).at[1], random(12) * 8];
    makeRoom(p, sources, work(p, sources).copies);
    const r = work(p, sources),
      answer = reflow(askOf(p, sources, r, 0));
    looks(p, sources, r, `${own.length} to one ${far ? "far " : ""}place, ${n}`, answer);
    if (far) check(answer.resourceLines.map((l) => l.lines).join() === "1", `${own.length} to one far place, ${n}: ${answer.resourceLines.map((l) => l.lines)} belts`);
  }
}
// A full storage stops the other items on its belt, unless a sink takes the rest. With a container for each item, nothing stops.
{
  const notes = (places, lines) =>
      work(plan({ ...{ m: { of: INGOT }, n: { of: COPPER }, c: { of: STORAGE, full: true }, ...places } }, ["m > c", `n > c of ${COPPER}`, ...lines]), sources).problems,
    d = { of: DEPOT },
    say = (name, places, lines, want) => {
      const have = notes(places, lines);
      check(have.map((q) => q.text).join("\n") === want && have.every((q) => !q.text.startsWith("When") || q.apart?.length === 2), `${name}: ${JSON.stringify(have)}`);
    },
    both = ["c > d", `c > e of ${COPPER}`],
    stops = (what) => `When the storage is full of ${what}, that stops the other items on the belt from the Storage Container.`;
  say("two depots", { d, e: d }, both, stops("Iron Ingot and Copper Ingot"));
  say("two depots and a sink", { d, e: d, s: { of: SINK } }, [...both, "c > s", `c > s of ${COPPER}`], "");
  say("a depot and a machine", { d, u: { of: WIRE, output: { item: WIRE, rate: 30 } } }, ["c > d", `c > u of ${COPPER}`], stops("Iron Ingot"));
  say(
    "a depot with a rate",
    { d: { ...d, asks: new ItemMap([[INGOT, 20]]) }, u: { of: WIRE, output: { item: WIRE, rate: 30 } } },
    ["c > d", `c > u of ${COPPER}`],
    stops("Iron Ingot"),
  );
  say("through one more container", { b: { of: STORAGE }, d, u: { of: WIRE, output: { item: WIRE, rate: 30 } } }, ["c > b", "b > d", `c > u of ${COPPER}`], stops("Iron Ingot"));
  // A container with a rate to fill it gets more than goes on.
  {
    // All copper that comes in goes on.
    const c = { of: STORAGE, fills: new ItemMap([[INGOT, 100]]), asks: new ItemMap([[COPPER, 15]]) },
      u = plates(40),
      v = { of: WIRE, output: { item: WIRE, rate: 30 } },
      lines = ["c > u", `c > v of ${COPPER}`];
    say("a container that fills", { c, u, v }, lines, stops("Iron Ingot"));
    say(
      "a container that fills, and a sink",
      { c, u, v, s: { of: SINK } },
      [...lines, "c > s"],
      "Storage Container can't fill with Iron Ingot, because all that is left goes on from it.",
    );
    say("a container that fills after another one", { b: c, u, v }, ["c > b", "b > u", lines[1]], stops("Iron Ingot"));
  }
  say("all in one container", {}, [], "");
  say("all in one more container", { b: { of: STORAGE } }, ["c > b", `c > b of ${COPPER}`], "");
  say(
    "two items in one depot",
    { d },
    ["c > d", `c > d of ${COPPER}`],
    "When the Dimensional Depot is full of one item, that item stops the others on its belt. Give each item a depot of its own.",
  );
}
// A container for each item has the connections and the numbers of that item, and then both fill.
{
  const p = plan(
      {
        m: { of: INGOT },
        n: { of: COPPER },
        c: { of: STORAGE, fills: new ItemMap([[INGOT, 10], [COPPER, 15]]), signs: { [`fills ${INGOT}`]: ">", [`fills ${COPPER}`]: ">" } }, // prettier-ignore
        u: plates(20),
        v: { of: WIRE, output: { item: WIRE, rate: 30 } },
      },
      ["m > c", `n > c of ${COPPER}`, "c > u", `c > v of ${COPPER}`],
    ),
    flowsOf = () => {
      const { flows } = work(p, sources);
      return p.links.map((l) => `${l.item.name} ${flows[l.id].toFixed(1)}`).join();
    },
    before = flowsOf(),
    c = p.places.find((q) => q.id === "c"),
    apart = work(p, sources).problems.find((q) => q.apart)?.apart ?? [],
    [q, ...more] = setApart(p, c, apart);
  check(
    !more.length &&
      JSON.stringify([c, q].map(({ fills, signs }) => [[...fills], signs])) ===
        JSON.stringify([
          [[[INGOT, 10]], { [`fills ${INGOT}`]: ">" }],
          [[[COPPER, 15]], { [`fills ${COPPER}`]: ">" }],
        ]),
    "each container has the numbers of its item",
  );
  check(
    p.links.every((l) => [l.from, l.to].includes(l.item === COPPER ? q.id : "c")),
    "each container has the connections of its item",
  );
  check(flowsOf() === before && !work(p, sources).problems.some((q) => !q.tight), `a container for each item changes no number: ${before} to ${flowsOf()}`);
}
// Many plans of containers, each with what a random choice gives: no container gives more than it gets, and each splitter lets each item go where it must.
{
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31,
    more = "Desc_CopperSheet Desc_IronRod Desc_Cement".split(" ");
  for (let n = 0; n < 250; n++) {
    const count = [random(), random()],
      places = Object.fromEntries([
        ...[INGOT, COPPER, more[2]].slice(0, 1 + Math.floor(count[0] * 3)).map((of) => [of, { of, ...(random() < 0.5 && { output: { item: of, rate: 120 } }) }]),
        ...[PLATE, WIRE, more[0], more[1]].filter(() => random() < 0.6).map((of) => [of, { of, output: { item: of, rate: 30 } }]),
        ...["c", "e"].slice(0, 1 + Math.round(count[1])).map((id) => [id, { of: random() < 0.5 ? STORAGE : INDUSTRIAL }]),
        ["d", { of: DEPOT }],
        ["s", { of: SINK }],
      ]),
      ids = Object.keys(places),
      stores = ids.filter((id) => id === "c" || id === "e"),
      lines = [];
    for (const item of [INGOT, COPPER, more[2]].filter((i) => places[i]))
      for (const box of stores.filter(() => random() < 0.7)) {
        lines.push(`${item} > ${box} of ${item}`);
        for (const id of ids)
          if (random() < 0.6 && (id === "d" || id === "s" || (![INGOT, COPPER, more[2]].includes(id) && sources.get(id)?.piece.net.get(item) < 0)))
            lines.push(`${box} > ${id} of ${item}`);
        if (box === "c" && places.e && random() < 0.3) lines.push(`c > e of ${item}`);
      }
    const p = plan(places, lines);
    putOnTop(p);
    const r = work(p, sources),
      sum = (box, end, item) => p.links.reduce((all, l) => all + (l[end] === box && l.item === item ? r.flows[l.id] : 0), 0),
      answer = reflow(askOf(p, sources, r, 0)),
      sorters = sortersOf(answer),
      itemOf = (id) => answer.strands.find((l) => l.id === id).item;
    for (const box of stores) for (const item of new Set(p.links.map((l) => l.item))) check(sum(box, "from", item) < sum(box, "to", item) + 0.01, `random ${n}: ${box} gives more ${item} than it gets`); // prettier-ignore
    check(new Set(sorters.map((s) => s.at.map(Math.round).join())).size === sorters.length, `random ${n}: two splitters at one point`);
    for (const { branches } of sorters)
      for (const b of branches)
        for (const item of b.links.map(itemOf)) {
          const others = branches.filter((o) => o !== b).flatMap((o) => o.rules),
            passes = b.rules.some((q) => q === "any" || q === "overflow" || q === item || (q === "undefined" && !others.includes(item)));
          check(passes, `random ${n}: ${item} can't pass a splitter`);
        }
  }
}
// Older plans have both as one place.
{
  const old = { composer: 1, places: [{ id: "m", source: INGOT, at: [0, 0, 0], turns: 0 }, { id: "s", source: STACK, at: [0, 0, 40], turns: 0 }], links: [{ id: "a", from: "m", fromPort: "", to: "s", toPort: "", item: INGOT }] }, // prettier-ignore
    now = readPlan(JSON.stringify(old));
  check(now.places.map((p) => p.source).join() === [INGOT, STORAGE, DEPOT].join() && now.links.length === 2 && stacked(now).size === 1, "an older plan gets a depot of its own");
}
// Full containers between the places of a factory change nothing in it.
{
  const all = new Map([[STORAGE, storageSource()]]);
  for (const item of [Item.of("Desc_ModularFrame"), Item.of("Desc_Motor"), Item.of("Desc_Computer"), Item.of("Desc_ModularFrameHeavy")]) {
    const get = (machine) => {
        const s = machineSource(machineKey(machine));
        if (s) all.set(s.key, s);
        return s;
      },
      end = get(usualMachine(item)),
      // No item needs more than one belt, because that is all that a container takes in.
      p = { places: [{ id: "p1", source: end.key, at: [0, 0, 0], turns: 0, output: { item, rate: 2 } }], links: [] };
    fill(p, all, p.places[0], (i) => (usualMachine(i) ? get(usualMachine(i)) : undefined));
    giveWork(p, all);
    const usual = work(p, all);
    [...p.links]
      .filter((l) => sinksIt(all.get(STORAGE), l.item))
      .forEach((l, i) => {
        const box = { id: "box" + i, source: STORAGE, at: [0, 0, 0], turns: 0, full: true },
          [a, b] = [l.from, l.to].map((id) => p.places.find((q) => q.id === id));
        p.places.push(box);
        p.links = p.links.filter((q) => q !== l);
        connect(p, all, a, box, l.item);
        connect(p, all, box, b, l.item);
      });
    giveWork(p, all);
    const now = work(p, all);
    for (const [id, runs] of Object.entries(usual.runs))
      check(Math.abs(now.runs[id] - runs) < 1e-3 * (1 + runs), `${item} with containers: ${id} runs ${now.runs[id]} times and not ${runs}`);
  }
}
// A power plant in an outpost: its coal comes through a container, and also by a rate of the outpost.
{
  const COAL = Item.of("Desc_Coal"),
    WATER = Item.of("Desc_Water"),
    make = (output, { asks, rates } = {}) => {
      const g = machineSource(machineKey(new Generator("GeneratorCoal", { fuel: COAL })));
      sources.set("generator", { ...g, key: "generator" });
      for (const i of [COAL, WATER]) sources.set(i.key, { ...mineSource(mineKey(i, "normal", "MinerMk2")), key: i.key });
      return plan(
        {
          m: { of: COAL },
          w: { of: WATER },
          c: { of: STORAGE, ...(asks && { asks: new ItemMap([[COAL, asks]]) }) },
          d: { of: DEPOT },
          g: { of: "generator", in: "o", ...(output && { output: { item: Item.power, rate: output } }) },
        },
        [`m > c of ${COAL}`, `c > g of ${COAL}`, `c > d of ${COAL}`, `w > g of ${WATER}`],
        [{ id: "o", name: "Power", ...(rates && { rates }) }],
      );
    };
  const power = (name, p, mw, want) => {
    const r = carries(name, p, want);
    check(Math.abs(r.load.g.makes - mw) < 1e-3, `${name}: ${r.load.g.makes} MW and not ${mw}`);
    return r;
  };
  // The depot uploads 240/min, and the mines make that too.
  power("a power plant with a container", make(300), 300, [360, 60, 240, 180]);
  power("a power plant and a depot", make(300, { asks: 100 }), 300, [100, 60, 40, 180]);
  const low = power("a power plant with too little coal", make(300, { rates: { in: new ItemMap([[COAL, 30]]) } }), 150, [360, 30, 240, 90]);
  check(
    low.problems.some((q) => /makes only 150 of 300 MW, because Power takes in only 30/.test(q.text)),
    `a power plant with too little coal: ${low.problems.map((q) => q.text)}`,
  );
}
finish("What comes out of a container is what goes in, and a depot stands on it");
