// Reflow in an outpost: only what is in it moves, it does not stand in the way of the others, and each outpost has its own step of the slider.
import { Item, ItemMap } from "satisfactory-engine/factory";
import { pieceOf } from "../src/piece.ts";
import { arrangeIn } from "../src/arrange.ts";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import {
  GATE,
  HUES,
  SPREAD,
  addOutpost,
  anyInputs,
  bringTo,
  bundleFlow,
  bundlesAt,
  colorOf,
  copyOf,
  dissolve,
  endsFor,
  giveHues,
  isOpen,
  keepIn,
  leaveOut,
  mendOutposts,
  moveInto,
  nameInput,
  outOf,
  paste,
  pathTo,
  placesIn,
  sendOut,
  takeIn,
  tidyInputs,
  tradeOf,
} from "../src/outposts.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { connect, dropRates, fill, giveWork, makersOf, newId, work } from "../src/plan.ts";
import { readPlan } from "../src/mend.ts";
import { setRate } from "../src/gates.ts";
import { junctionSource } from "../src/junctions.ts";
import { DEPOT, MERGER, SINK, SPLITTER, STORAGE, isSink, sinkSource, storageSource } from "../src/sinks.ts";
import { space } from "../src/stack.ts";
import { reflow } from "../src/reflow.ts";
import { copied } from "../src/saved.ts";
import { clipFrom, keptRows, mainOutput, rowsOf } from "../src/your-outposts.ts";
import { check, finish, looks } from "./looks.mjs";

const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]));
for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
const end = { id: "end", source: makersOf(Item.of("Desc_Motor"), all.values())[0].key, at: [0, 0, 0], turns: 0, output: { item: Item.of("Desc_Motor"), rate: 20 } },
  plan = { places: [end], links: [], spread: 1 };
fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
giveWork(plan, all);
// The rotors, with the iron and its mine in an outpost of their own in there, and the stators with what goes in them.
const r = work(plan, all),
  makes = (p, ...items) => items.some((i) => all.get(p.source).piece.net.get(i) > 0),
  outer = addOutpost(plan, undefined),
  inner = addOutpost(plan, outer.id),
  other = addOutpost(plan, undefined);
check([outer, inner, other].map((o) => o.spread).join() === "1,1,1", "a new outpost has the step of where it is");
{
  // A copy: a later change of the one around it does not change it.
  const p = { places: [], links: [], spread: 3 },
    a = addOutpost(p, undefined);
  a.spread = 0;
  const b = addOutpost(p, a.id);
  a.spread = 4;
  a.fixed = true;
  const c = addOutpost(p, a.id);
  delete a.fixed;
  check(c.fixed && !b.fixed && !addOutpost(p, a.id).fixed, "a new outpost does not copy if Reflow is off");
  // One that comes from the clipboard has its own settings.
  a.fixed = true;
  const [d] = paste(p, copyOf(p, [b.id]), a.id, () => "x");
  check(d.name === b.name, `a copy of ${b.name} has the name ${d.name}`);
  check(d.in === a.id && !d.fixed && d.spread === 0, "a pasted outpost gets the settings of where it comes to");
  check([p, a, b].map((o) => o.spread).join() === "3,4,0", `a new outpost has not the step of the outpost around it, but ${b.spread}`);
}
// Colors: each outpost in the factory has a hue of its own, keeps it, and gives it to those in it, a little turned. None of them is blue.
const small = { places: [], links: [] },
  top = HUES.map(() => addOutpost(small, undefined)),
  color = (o) => colorOf(small, o.id),
  hueIn = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
      most = Math.max(r, g, b),
      wide = most - Math.min(r, g, b);
    return (60 * (most === r ? (g - b) / wide + 6 : most === g ? (b - r) / wide + 2 : (r - g) / wide + 4)) % 360;
  };
giveHues(small);
check(new Set(top.map(color)).size === HUES.length, "two outposts have the same color");
for (const o of top) {
  let at = o;
  for (let i = 0; i < 5; i++) {
    const next = addOutpost(small, at.id),
      [a, b] = [at, next].map((q) => hueIn(color(q))),
      far = Math.abs(((a - b + 540) % 360) - 180);
    check(color(at) !== color(next) && far < 60, `level ${i + 2} of ${o.id}: from ${color(at)} to ${color(next)}`);
    check(b < 190 || b > 250, `level ${i + 2} of ${o.id} is blue: ${color(next)}`);
    at = next;
  }
}
giveHues(small);
const kept = color(top[2]);
small.outposts = small.outposts.filter((o) => !pathTo(small, o.id).includes(top[1]));
giveHues(small);
check(color(top[2]) === kept, "an outpost gets another color when one goes away");
const fresh = addOutpost(small, undefined);
giveHues(small);
check(fresh.hue === 1, `a new outpost does not take the free hue, but ${fresh.hue}`);
// Older plans have fewer colors, each on several outposts.
fresh.hue = top[0].hue;
giveHues(small);
check(color(top[0]) !== color(fresh) && fresh.hue === 1, "two outposts share a color while another one is free");
moveInto(small, [fresh.id], top[0].id);
giveHues(small);
check(fresh.hue === undefined && Math.abs(hueIn(color(fresh)) - hueIn(color(top[0]))) < 40, "an outpost keeps its old hue in another one");
for (const p of plan.places)
  if (makes(p, Item.of("Desc_Rotor"))) p.in = outer.id;
  else if (makes(p, Item.of("Desc_IronIngot"), Item.of("Desc_OreIron"))) p.in = inner.id;
  else if (makes(p, Item.of("Desc_Stator"), Item.of("Desc_SteelPipe"), Item.of("Desc_Wire"))) p.in = other.id;
for (const o of [outer, inner, other]) check(placesIn(plan, o.id).length > 1, `${o.id} has only ${placesIn(plan, o.id).length}`);

const run = () => {
    const { spots } = reflow({ key: "", plan, sources: all, result: r });
    plan.manual = true;
    delete plan.reflow;
    for (const o of plan.outposts) delete o.reflow;
    return spots;
  },
  spots = () => new Map(plan.places.map(({ id, at, turns, stack }) => [id, JSON.stringify([...at, turns, stack])])),
  boxOf = (places) => {
    const boxes = places.map((p) => space(p, all.get(p.source), r.copies[p.id].copies));
    return [0, 2].map((k) => [Math.min(...boxes.map((b) => b.min[k])), Math.max(...boxes.map((b) => b.max[k]))]);
  },
  /** If nothing stands in the space around an outpost. */
  alone = (id) => {
    const own = placesIn(plan, id),
      box = boxOf(own);
    return plan.places.every((p) => own.includes(p) || boxOf([p]).some(([a, b], k) => a >= box[k][1] - 0.1 || b <= box[k][0] + 0.1));
  };
run();
const first = spots();
for (const o of [outer, inner, other]) {
  o.reflow = "all";
  run();
  check(JSON.stringify([...spots()]) === JSON.stringify([...first]), `${o.id}: Reflow moves what is in order already`);
}
for (const o of [inner, other, outer, inner])
  for (const spread of [4, 0, 3, 2, 1]) {
    const name = `${o.id}, step ${spread}`,
      own = new Set(placesIn(plan, o.id).map((p) => p.id)),
      old = spots(),
      others = plan.outposts.filter((q) => q !== o).map((q) => q.spread);
    Object.assign(o, { spread, reflow: spread % 2 ? "level" : "all" });
    run();
    const now = spots();
    check(
      [...old].every(([id, v]) => own.has(id) || now.get(id) === v),
      `${name}: something outside moved`,
    );
    check([...own].some((id) => old.get(id) !== now.get(id)) || own.size < 3, `${name}: nothing changed in it`);
    check(plan.outposts.filter((q) => q !== o).every((q, i) => q.spread === others[i]), `${name}: another outpost got another step`); // prettier-ignore
    check(alone(o.id), `${name}: something else stands in it`);
    check(!work(plan, all).problems.some((q) => q.tight), `${name}: two are in the same space`);
    looks(plan, all, r, name);
  }
// The slider to and fro: with enough space around, the outpost is where it was.
{
  for (const p of plan.places) if (!placesIn(plan, other.id).includes(p)) p.at = [p.at[0] - 4000, p.at[1], p.at[2]];
  other.reflow = "level";
  run();
  const start = JSON.stringify([...spots()]);
  for (let i = 0; i < 3; i++)
    for (const spread of [SPREAD.most, SPREAD.least, 1]) {
      Object.assign(other, { spread, reflow: "level" });
      run();
    }
  check(JSON.stringify([...spots()]) === start, "the outpost creeps away");
}
// Reflow of the factory gives each outpost its own step.
{
  Object.assign(outer, { spread: 4 });
  Object.assign(other, { spread: 0 });
  delete plan.manual;
  run();
  const sizes = () => boxOf(placesIn(plan, other.id)).map(([a, b]) => Math.round(b - a)).join(), // prettier-ignore
    size = sizes(),
    place = JSON.stringify([...spots()]);
  arrangeIn(plan, all, r, other.id, "all");
  check(sizes() === size && JSON.stringify([...spots()]) === place, "Reflow in the factory and in the outpost give another order");
  check(!work(plan, all).problems.some((q) => q.tight), "Reflow of the factory: two are in the same space");
}
// What the person arranged in an outpost stays when the level around it gets a new order, in the factory and in an outpost with another one in it.
{
  const shape = (o) => {
      const own = placesIn(plan, o.id),
        [a] = own;
      return JSON.stringify(own.map((p) => [p.at[0] - a.at[0], p.at[1], p.at[2] - a.at[2], p.turns, p.stack]));
    },
    byHand = (o) => {
      const [a] = placesIn(plan, o.id);
      a.at = [a.at[0], a.at[1], a.at[2] + 400];
      a.turns = (a.turns + 1) % 4;
    };
  byHand(inner);
  byHand(other);
  for (const [level, kept] of [
    [plan, [outer, inner, other]],
    [outer, [inner, other]],
  ])
    for (const spread of [4, 0, 2, 1]) {
      const name = `${level.id ?? "the factory"} around what is arranged by hand, step ${spread}`,
        was = kept.map(shape);
      Object.assign(level, { spread, reflow: "level" });
      run();
      check(kept.every((o, i) => shape(o) === was[i]), `${name}: an outpost changed inside`); // prettier-ignore
      check(!work(plan, all).problems.some((q) => q.tight), `${name}: two are in the same space`);
      looks(plan, all, r, name);
      const once = JSON.stringify([...spots()]);
      level.reflow = "level";
      run();
      check(JSON.stringify([...spots()]) === once, `${name}: another order the second time`);
    }
  const was = shape(other);
  delete plan.manual;
  run();
  check(shape(other) !== was, "Reflow all leaves what is in an outpost");
}
// An output that a person sends out of an outpost: some of it stays in there, and the rest goes out.
{
  const make = () => {
      const p = { places: [], links: [] },
        a = addOutpost(p, undefined),
        b = addOutpost(p, a.id),
        add = (item, level) => {
          const q = { id: "p" + (p.places.length + 1), source: makersOf(item, all.values())[0].key, at: [0, 0, 0], turns: 0, ...(level && { in: level }) };
          p.places.push(q);
          return q;
        };
      return { p, a, b, add };
    },
    { p, a, b, add } = make(),
    INGOT = Item.of("Desc_IronIngot"),
    smelter = add(INGOT, b.id),
    rods = add(Item.of("Desc_IronRod"), b.id),
    out = (o) => tradeOf(p, all, solved(), o.id).out.get(INGOT),
    solved = () => (giveWork(p, all), work(p, all)),
    near = (x, y) => Math.abs(x - y) < 0.01;
  connect(p, all, smelter, rods, INGOT);
  const inside = solved().flows[p.links[0].id];
  check(out(b) === undefined, "an outpost shows an output that all stays in it");
  sendOut(p, smelter, INGOT, b.id);
  check(out(b) === 0 && out(a) === undefined, `an output that goes out shows ${out(b)}, and ${out(a)} one level up`);
  check(bundlesAt(p, b.id).some((q) => q.to === GATE.out && q.sends[0] === smelter) && !bundlesAt(p, a.id).length, "the connection to the output is not at its level"); // prettier-ignore
  // More than the others need goes out, and changes nothing for them.
  rods.output = { item: Item.of("Desc_IronRod"), rate: solved().runs[rods.id] * all.get(rods.source).piece.net.get(Item.of("Desc_IronRod")) };
  smelter.output = { item: INGOT, rate: inside + 50 };
  let r = solved();
  check(near(out(b), 50) && near(r.flows[p.links[0].id], inside), `${out(b)} of 50 go out, and ${r.flows[p.links[0].id]} of ${inside} stay`);
  check(!r.problems.some((q) => /left over/.test(q.text)), "what goes out is a problem");
  sendOut(p, smelter, INGOT, a.id);
  check(near(out(a), 50) && near(out(b), 50), "it does not go out of both outposts");
  // Outside, it is one machine of the outpost, also if all of it is in use.
  delete smelter.output;
  check(endsFor(p, all, solved(), a.id, INGOT, true)[0] === smelter, "a connection does not start at what the person sent out");
  const plates = add(Item.of("Desc_IronPlate"));
  connect(p, all, smelter, plates, INGOT);
  r = solved();
  check(!isOpen(p, smelter, INGOT) && near(out(a), r.flows[p.links[1].id]) && out(a) > 1, `what is outside gets ${out(a)}`);
  p.links.pop();
  p.places.pop();
  // Copies, moves, and outposts that go away.
  const copy = make().p;
  paste(copy, copyOf(p, [a.id]), undefined, newId);
  const twin = copy.places[0];
  check(outOf(copy, twin, INGOT).length === 2, "a copy of an outpost loses what goes out of it");
  check(copyOf(p, [smelter.id]).places[0].sends === undefined, "a copy of a machine goes out of an outpost that it is not in");
  check(copyOf(p, [b.id]).places[0].sends.get(INGOT) === b.id, "a copy of the inner outpost still goes out of the outer one");
  keepIn(p, smelter, INGOT, a.id);
  check(outOf(p, smelter, INGOT).map((o) => o.id).join() === b.id, "what stays in the outer outpost does not go out of the inner one"); // prettier-ignore
  sendOut(p, smelter, INGOT, a.id);
  moveInto(p, [b.id], undefined);
  check(outOf(p, smelter, INGOT).map((o) => o.id).join() === b.id, "an outpost that moves loses its output"); // prettier-ignore
  dissolve(p, b.id);
  check(smelter.sends === undefined, "an output goes to an outpost that is gone");
  smelter.sends = new ItemMap([[INGOT, "gone"]]);
  mendOutposts(p);
  check(smelter.sends === undefined, "a damaged plan keeps an output to nowhere");
}
// A sink or a storage in an outpost gets no more than the input rate, and all of it.
for (const kind of [SINK, STORAGE, DEPOT]) {
  const INGOT = Item.of("Desc_IronIngot"),
    ROD = Item.of("Desc_IronRod"),
    sources = new Map([...all, [SINK, sinkSource()], ...[STORAGE, DEPOT].map((key) => [key, storageSource(key)])]),
    p = { places: [], links: [], upload: 240 },
    o = addOutpost(p, undefined),
    put = (source, more) => {
      const q = { id: "p" + (p.places.length + 1), source, at: [0, 0, 0], turns: 0, ...more };
      p.places.push(q);
      return q;
    },
    smelter = put(makersOf(INGOT, all.values())[0].key),
    end = put(kind, { in: o.id }),
    makes = (r) => r.runs[smelter.id] * sources.get(smelter.source).piece.net.get(INGOT),
    look = (what, want, made) => {
      giveWork(p, sources);
      const r = work(p, sources),
        now = [end, ...p.places.filter((q) => q !== end && isSink(sources.get(q.source)))].map((q) =>
          p.links.reduce((sum, l) => sum + (l.to === q.id ? (r.flows[l.id] ?? 0) : 0), 0),
        ),
        near = (a, b) => Math.abs(a - b) < 1e-3;
      check(want.every((v, i) => near(v, now[i])) && near(makes(r), made), `${kind}, ${what}: ${now} of ${makes(r)}, and not ${want} of ${made}`);
      return r;
    };
  connect(p, sources, smelter, end, INGOT);
  for (const rate of [15, 200]) {
    setRate(p, o.id, INGOT, false, rate);
    const r = look(`a rate of ${rate}`, [rate], rate);
    check(!r.tight.length && !r.problems.some((q) => !q.tight), `${kind}: a rate is a problem: ${r.problems.map((q) => q.text)}`);
  }
  // Its own rate comes first, up to the rate of the outpost.
  end.asks = new ItemMap([[INGOT, 50]]);
  look("a rate of its own", [50], 50);
  setRate(p, o.id, INGOT, false, 20);
  check(work(p, sources).tight[0]?.need > 20, `${kind}: nothing says that the input is too low`);
  delete end.asks;
  // As with a rate of its own, a set output is the most that is made. What the sink does not take goes to one outside.
  smelter.output = { item: INGOT, rate: 90 };
  look("a set output", [20], 20);
  const outside = put(kind);
  connect(p, sources, smelter, outside, INGOT);
  look("one more outside", [20, 70], 90);
  // A machine in the outpost takes its part first.
  const rods = put(makersOf(ROD, all.values())[0].key, { in: o.id });
  connect(p, sources, smelter, rods, INGOT);
  rods.output = { item: ROD, rate: 5 };
  look("beside a machine", [15, 70], 90);
  // Two of them share the rate.
  p.links = p.links.filter((l) => l.to === end.id);
  p.places = [smelter, end];
  delete smelter.output;
  connect(p, sources, smelter, put(kind, { id: "twin", in: o.id }), INGOT);
  look("two share it", [10, 10], 20);
}
// The same past containers, mergers and splitters: the sink gets the rate, and nothing makes more than that.
{
  const INGOT = Item.of("Desc_IronIngot"),
    sources = new Map([...all, [SINK, sinkSource()], [STORAGE, storageSource()], ...[MERGER, SPLITTER].map((key) => [key, junctionSource(key)])]),
    smelter = makersOf(INGOT, all.values())[0].key,
    makes = sources.get(smelter).piece.net.get(INGOT),
    IN = "o",
    // Only what is full takes in no more than what goes on.
    FULL = { full: true },
    look = (what, places, links, outposts = [{ id: IN, name: "Site", rates: { in: new ItemMap([[INGOT, 15]]) } }], rate = 15) => {
      const p = {
        outposts,
        places: Object.entries(places).map(([id, [source, level, more]]) => ({ id, source, at: [0, 0, 0], turns: 0, ...(level && { in: level }), ...more })),
        links: links.map((l) => ({ id: l, from: l.split(" ")[0], fromPort: "", to: l.split(" ")[1], toPort: "", item: INGOT })),
      };
      giveWork(p, sources);
      const r = work(p, sources),
        made = p.places.reduce((sum, q) => sum + (q.source === smelter ? r.runs[q.id] * makes : 0), 0),
        got = p.links.reduce((sum, l) => sum + (places[l.to][0] === SINK ? r.flows[l.id] : 0), 0);
      check(
        Math.abs(made - rate) < 1e-3 && Math.abs(got - rate) < 1e-3 && !r.problems.some((q) => !q.tight),
        `${what}: ${made} made and ${got} sunk, and not ${rate}: ${r.problems.map((q) => q.text)}`,
      );
    };
  look("a merger in the outpost", { a: [smelter], b: [smelter], m: [MERGER, IN], s: [SINK, IN] }, ["a m", "b m", "m s"]);
  look("a merger outside", { a: [smelter], b: [smelter], m: [MERGER], s: [SINK, IN] }, ["a m", "b m", "m s"]);
  look("a splitter", { a: [smelter], m: [SPLITTER, IN], s: [SINK, IN], t: [SINK, IN] }, ["a m", "m s", "m t"]);
  look("a container", { a: [smelter], c: [STORAGE, IN, FULL], s: [SINK, IN] }, ["a c", "c s"]);
  look("a container outside", { a: [smelter], c: [STORAGE, undefined, FULL], s: [SINK, IN] }, ["a c", "c s"]);
  look("a container for a sink outside", { a: [smelter], c: [STORAGE, IN, FULL], s: [SINK] }, ["a c", "c s"]);
  const nested = [
    { id: "out", name: "Outer", rates: { in: new ItemMap([[INGOT, 10]]) } },
    { id: IN, name: "Site", in: "out", rates: { in: new ItemMap([[INGOT, 15]]) } },
  ];
  look("an outpost in another one", { a: [smelter], s: [SINK, IN] }, ["a s"], nested, 10);
  // One in the outpost brings all that it makes, and those outside make only what may come in.
  const both = 15 + makes;
  look("a machine on both sides", { a: [smelter], b: [smelter, IN], s: [SINK, IN] }, ["a s", "b s"], undefined, both);
  look("two outside and one inside", { a: [smelter], c: [smelter], b: [smelter, IN], s: [SINK, IN] }, ["a s", "c s", "b s"], undefined, both);
  look("both sides with a merger", { a: [smelter], b: [smelter, IN], m: [MERGER, IN], s: [SINK, IN] }, ["a m", "b m", "m s"], undefined, both);
  look("both sides with a container", { a: [smelter], b: [smelter, IN], c: [STORAGE, IN], s: [SINK, IN] }, ["a c", "b c", "c s"], undefined, both);
  // The input rate slows the copper smelter, thus the plan is solved twice. What the container sends out counts only once.
  const COPPER = Item.of("Desc_CopperIngot"),
    copper = makersOf(COPPER, all.values())[0].key,
    at = (id, source, more) => ({ id, source, at: [0, 0, 0], turns: 0, ...more }),
    p = {
      outposts: [{ id: IN, name: "Site", rates: { in: new ItemMap([[COPPER, 15]]), out: new ItemMap([[INGOT, 50]]) } }],
      places: [
        at("a", smelter, { in: IN }),
        at("b", copper),
        at("c", STORAGE, {
          in: IN,
          sends: new ItemMap([
            [INGOT, IN],
            [COPPER, IN],
          ]),
        }),
      ],
      links: [
        { id: "ac", from: "a", fromPort: "", to: "c", toPort: "", item: INGOT },
        { id: "bc", from: "b", fromPort: "", to: "c", toPort: "", item: COPPER },
      ],
    };
  giveWork(p, sources);
  const r = work(p, sources);
  check(Math.abs(r.flows.ac - 50) < 1e-3 && Math.abs(r.runs.a * makes - 50) < 1e-3, `a container sends out ${r.flows.ac} of the ${r.runs.a * makes} that are made`);
}
// The rates of what goes in and out of an outpost.
{
  const p = { places: [], links: [] },
    a = addOutpost(p, undefined),
    b = addOutpost(p, a.id),
    INGOT = Item.of("Desc_IronIngot"),
    ORE = Item.of("Desc_OreIron"),
    ROD = Item.of("Desc_IronRod"),
    add = (item, level) => {
      const q = { id: "p" + (p.places.length + 1), source: makersOf(item, all.values())[0].key, at: [0, 0, 0], turns: 0, ...(level && { in: level }) };
      p.places.push(q);
      return q;
    },
    smelter = add(INGOT, b.id),
    rods = add(ROD, b.id),
    solved = () => (giveWork(p, all), work(p, all)),
    trade = (o, r = solved()) => tradeOf(p, all, r, o.id),
    near = (x, y) => Math.abs(x - y) < 0.01 * (1 + y);
  connect(p, all, smelter, rods, INGOT);
  const usual = trade(b).in.get(ORE);
  // All that comes in is used, and no more.
  for (const rate of [usual / 3, usual * 2.5]) {
    setRate(p, b.id, ORE, false, rate);
    check(near(trade(b).in.get(ORE), rate), `${trade(b).in.get(ORE)} of ${rate} ore come in`);
  }
  // Of two outposts, the smaller rate holds.
  setRate(p, a.id, ORE, false, usual);
  check(near(trade(b).in.get(ORE), usual), "an inner outpost takes more than the outer one permits");
  setRate(p, a.id, ORE, false);
  setRate(p, b.id, ORE, false);
  check(!a.rates && !b.rates && near(trade(b).in.get(ORE), usual), "a rate that is gone still counts");
  // An output gets its rate beside what the others need. Nothing else changes.
  sendOut(p, smelter, INGOT, b.id);
  setRate(p, b.id, INGOT, true, 45);
  let r = solved();
  check(near(trade(b, r).out.get(INGOT), 45) && near(r.flows[p.links[0].id], usual), `${trade(b, r).out.get(INGOT)} of 45 ingots go out`);
  check(!r.tight.length && !r.problems.some((q) => !q.tight), `a rate is a problem: ${r.problems.map((q) => q.text)}`);
  // Too little ore, thus the page says why.
  setRate(p, a.id, ORE, false, 20);
  r = solved();
  check(near(trade(a, r).in.get(ORE), 20) && trade(b, r).out.get(INGOT) < 45, "it takes more ore than there is");
  check(r.tight.length === 2 && r.problems.some((q) => q.place === b.id && /takes in only 20/.test(q.text)), `nothing says why: ${r.problems.map((q) => q.text)}`);
  setRate(p, a.id, ORE, false);
  // The end of a line.
  setRate(p, b.id, ROD, true, 12);
  r = solved();
  check(near(trade(b, r).out.get(ROD), 12) && near(trade(b, r).out.get(INGOT), 45), `${trade(b, r).out.get(ROD)} of 12 rods go out`);
  setRate(p, b.id, ROD, true);
  // With something outside, it is the most that goes there, and that uses all of it.
  const plates = add(Item.of("Desc_IronPlate"));
  connect(p, all, smelter, plates, INGOT);
  r = solved();
  check(near(r.flows[p.links[1].id], 45), `${r.flows[p.links[1].id]} of 45 go to the plates`);
  plates.output = { item: Item.of("Desc_IronPlate"), rate: 1000 };
  r = solved();
  check(near(r.flows[p.links[1].id], 45) && r.short[0]?.gates[0]?.outpost === b.id && r.tight[0]?.need > 45, "nothing says that the output is too low");
  plates.output = { item: Item.of("Desc_IronPlate"), rate: 2 };
  check(solved().flows[p.links[1].id] < 44, "it sends out more than what is needed");
  // A sink outside gets all of it.
  const sink = { id: "sink", source: SINK, at: [0, 0, 0], turns: 0 };
  const more = new Map([...all, [SINK, sinkSource()]]);
  p.places = [...p.places.filter((q) => q !== plates), sink];
  p.links.pop();
  connect(p, more, smelter, sink, INGOT);
  giveWork(p, more);
  r = work(p, more);
  check(near(r.flows[p.links[1].id], 45) && near(tradeOf(p, more, r, b.id).out.get(INGOT), 45), `${r.flows[p.links[1].id]} of 45 go to the sink`);
  // A storage in the outpost gets the rest of a set output: with a sink outside, with nothing outside, and with a place that takes only a part.
  const box = { id: "box", source: STORAGE, in: smelter.in, at: [0, 0, 0], turns: 0 },
    before = copied({ places: p.places, links: p.links }),
    goalOf = () => p.places.find((q) => q.id === smelter.id);
  more.set(STORAGE, storageSource());
  p.places.push(box);
  connect(p, more, goalOf(), box, INGOT);
  const toBox = p.links.at(-1).id,
    toSink = p.links.at(-2).id,
    look = (what, inside, outside, made) => {
      const r = work(p, more),
        got = [r.flows[toBox] ?? 0, tradeOf(p, more, r, b.id).out.get(INGOT), r.runs[smelter.id] * more.get(smelter.source).piece.net.get(INGOT)];
      check(
        [inside, outside, made].every((n, i) => near(got[i], n)),
        `${what}: ${got} and not ${[inside, outside, made]}`,
      );
      return r;
    };
  p.places = p.places.filter((q) => q.id !== rods.id);
  p.links = p.links.filter((l) => l.to !== rods.id);
  goalOf().output = { item: INGOT, rate: 90 };
  look("a storage inside and a sink outside", 45, 45, 90);
  p.links = p.links.filter((l) => l.id !== toSink);
  p.places = p.places.filter((q) => q.id !== "sink");
  look("a storage inside", 45, 45, 90);
  goalOf().output.rate = 30;
  look("a storage inside, and too little for the rate", 15, 15, 30);
  goalOf().output.rate = 90;
  p.places.push(sink, { ...plates, output: { item: Item.of("Desc_IronPlate"), rate: 20 } });
  connect(p, more, goalOf(), sink, INGOT);
  connect(p, more, goalOf(), plates, INGOT);
  look("a storage inside, a sink and a machine outside", 45, 45, 90);
  Object.assign(p, before);
  const [twin] = paste(p, copyOf(p, [b.id]), undefined, newId);
  check(twin.rates.out.get(INGOT) === 45, "a copy loses its rates");
}
// Inputs: what the person gets from the input of an outpost, what waits there, and what a copy keeps of it.
{
  const sources = new Map([...all, ...[STORAGE, DEPOT].map((key) => [key, storageSource(key)]), ...[MERGER, SPLITTER].map((key) => [key, junctionSource(key)])]),
    INGOT = Item.of("Desc_IronIngot"),
    SCREW = Item.of("Desc_IronScrew"),
    make = () => {
      const p = { places: [], links: [], outposts: [] },
        a = addOutpost(p),
        b = addOutpost(p, a.id),
        put = (source, level) => {
          const q = { id: newId(p.places), source: sources.has(source) ? source : makersOf(source, all.values())[0].key, at: [0, 0, 0], turns: 0, ...(level && { in: level }) };
          p.places.push(q);
          return q;
        };
      return { p, a, b, put, smelter: put(INGOT), box: put(STORAGE, b.id), depot: put(DEPOT, b.id) };
    },
    join = (p, from, to, item = INGOT) => check(!connect(p, sources, from, to, item), `inputs: ${from.source} to ${to.source}`),
    solved = (p) => (giveWork(p, sources), work(p, sources)),
    twinOf = (p, id) => {
      const old = new Set(p.places),
        [top] = paste(p, copyOf(p, [id]), undefined, newId);
      return { top, places: p.places.filter((q) => !old.has(q)) };
    };
  {
    // From outside to a container and its depot, in two outposts.
    const { p, a, b, smelter, box, depot } = make();
    join(p, smelter, box);
    join(p, box, depot);
    const { top, places } = twinOf(p, a.id),
      [box2, depot2] = places;
    check(p.links.length === 2 && JSON.stringify(box2.gets) === JSON.stringify({ "any 1": top.id }), `inputs: a copy gets ${JSON.stringify(box2.gets)}`);
    check(p.belts.length === 1 && p.belts[0].from === box2.id && p.belts[0].to === depot2.id, "inputs: the belt in a copy is not for any item");
    check(anyInputs(p, top.id).size === 1 && anyInputs(p, box2.in).size === 1 && !anyInputs(p, a.id).size, "inputs: it does not go through both outposts");
    check(bundlesAt(p, top.id).some((q) => q.from === GATE.in && q.to === box2.in) && bundlesAt(p, box2.in).some((q) => q.from === GATE.in && q.to === box2.id), "inputs: no line to it"); // prettier-ignore
    const again = twinOf(p, top.id).places[0];
    check([...again.gets.keys()].join() === "any 2", `inputs: a copy of a copy shares its input: ${[...again.gets.keys()]}`);
    nameInput(box2, Item.of("any 1"), INGOT);
    check(tradeOf(p, sources, solved(p), top.id).in.get(INGOT) === 0, "inputs: an item that does not come yet does not show");
    check(endsFor(p, sources, solved(p), top.id, INGOT, false)[0] === box2, "inputs: a connection does not find what waits");
    leaveOut(p, box2, INGOT, top.id);
    check(box2.gets.get(INGOT) === box2.in, "inputs: it does not come from the input of the inner outpost any more");
    // A rate is for its item.
    setRate(p, b.id, INGOT, false, 10);
    check(twinOf(p, a.id).places[0].gets.get(INGOT), "inputs: a copy with a rate loses the item");
    setRate(p, b.id, INGOT, false);
    depot.asks = new ItemMap([[INGOT, 5]]);
    check(twinOf(p, a.id).places[0].gets.get(INGOT), "inputs: a copy with a rate at the depot loses the item");
  }
  {
    // One item to two places stays one input, and two items stay two. What a machine needs keeps its item.
    const { p, b, put, smelter, box, depot } = make(),
      screws = put(SCREW);
    join(p, smelter, box);
    join(p, smelter, depot);
    join(p, screws, box, SCREW);
    const [c, d] = twinOf(p, b.id).places;
    check([...c.gets.keys()].length === 2 && [...d.gets.keys()].length === 1 && c.gets.get([...d.gets.keys()][0]), `inputs: ${[...c.gets.keys()]} and ${[...d.gets.keys()]}`);
    const rods = put(Item.of("Desc_IronRod"), b.id);
    join(p, box, rods);
    check(twinOf(p, b.id).places[0].gets.get(INGOT), "inputs: a copy does not say what the machine needs");
  }
  {
    // What nothing takes yet.
    const { p, a, b, smelter, box } = make(),
      want = -all.get(smelter.source).piece.net.get(RAW.find((i) => all.get(smelter.source).piece.net.get(i)));
    bringTo(smelter, INGOT, a.id);
    const made = solved(p).spare[smelter.id].get(INGOT);
    check(want > 0 && made > 0 && tradeOf(p, sources, solved(p), a.id).in.get(INGOT) === made, "inputs: what waits does not show at the outpost");
    check(
      bundlesAt(p).some((q) => q.from === smelter.id && q.to === a.id && q.brings.length),
      "inputs: no line to the outpost",
    );
    check(JSON.stringify(readPlan(JSON.stringify({ composer: 1, ...p })).places[0].brings) === JSON.stringify(smelter.brings), "inputs: a file loses what waits");
    bringTo(smelter, INGOT, b.id);
    tidyInputs(p);
    check(smelter.brings.get(INGOT).join() === b.id && bundlesAt(p, a.id).some((q) => q.from === GATE.in && q.to === b.id), "inputs: it does not go on to the inner outpost");
    dissolve(p, b.id);
    check(smelter.brings.get(INGOT).join() === a.id, "inputs: without the inner outpost, it does not wait in the outer one");
    join(p, smelter, box);
    tidyInputs(p);
    check(!smelter.brings, "inputs: it still waits with a connection");
  }
  {
    // The Input box of an outpost has the same rate as its card: with nothing outside, with a connection inside, and with one outside.
    const { p, a, b, put, smelter } = make(),
      plates = put(Item.of("Desc_IronPlate"), b.id),
      near = (x, y) => Math.abs(x - y) < 0.01,
      need = -all.get(plates.source).piece.net.get(INGOT),
      same = (what, rate) => {
        const r = solved(p);
        for (const o of [a, b]) {
          const box = bundlesAt(p, o.id).reduce((sum, q) => sum + (q.from === GATE.in && q.item === INGOT ? bundleFlow(q, r) : 0), 0),
            card = tradeOf(p, sources, r, o.id).in.get(INGOT);
          check(near(box, rate) && near(card, rate), `inputs, ${what}: ${box} in ${o.name}, ${card} on its card, and not ${rate}`);
        }
      };
    plates.limit = 1;
    takeIn(p, plates, INGOT, a.id);
    same("nothing outside", need);
    // This one is in the same outpost. Its Count is not enough, but the connection is what the machine waits for, and nothing comes from outside.
    const inner = put(INGOT, b.id);
    inner.limit = 1;
    inner.clock = need / 2 / all.get(inner.source).piece.net.get(INGOT);
    join(p, inner, plates);
    same("a connection inside", 0);
    p.links.pop();
    p.places.pop();
    join(p, smelter, plates);
    same("a connection outside", need);
  }
}
// What a storage asks for is made, and it gets no more than that. Another storage gets what is left over.
{
  const p = { places: [], links: [], upload: 240 },
    INGOT = Item.of("Desc_IronIngot"),
    ROD = Item.of("Desc_IronRod"),
    sources = new Map([...all, ...[STORAGE, DEPOT].map((key) => [key, storageSource(key)])]),
    put = (source) => {
      const q = { id: "p" + (p.places.length + 1), source, at: [0, 0, 0], turns: 0 };
      p.places.push(q);
      return q;
    },
    smelter = put(makersOf(INGOT, all.values())[0].key),
    rods = put(makersOf(ROD, all.values())[0].key),
    box = put(STORAGE),
    depot = put(DEPOT),
    near = (x, y) => Math.abs(x - y) < 0.01 * (1 + y),
    got = (r, to, item) => p.links.reduce((sum, l) => sum + (l.to === to.id && l.item === item ? (r.flows[l.id] ?? 0) : 0), 0),
    look = (what, ...want) => {
      giveWork(p, sources);
      const r = work(p, sources),
        now = [got(r, box, INGOT), got(r, box, ROD), got(r, depot, INGOT)];
      check(
        now.every((n, i) => near(n, want[i])),
        `${what}: ${now} and not ${want}`,
      );
      return r;
    };
  connect(p, sources, smelter, rods, INGOT);
  connect(p, sources, smelter, box, INGOT);
  connect(p, sources, rods, box, ROD);
  connect(p, sources, smelter, depot, INGOT);
  box.asks = new ItemMap([
    [INGOT, 20],
    [ROD, 45],
  ]);
  depot.full = true;
  const r = look("two rates of one storage", 20, 45, 0);
  check(
    near(r.runs[smelter.id] * sources.get(smelter.source).piece.net.get(INGOT), 65) && r.runs[box.id] === 1 && !r.problems.some((q) => !q.tight),
    "the machines make more or less than what is asked for",
  );
  delete depot.full;
  look("and a depot that fills", 20, 45, 240);
  depot.asks = new ItemMap([[INGOT, 10]]);
  look("two storages", 20, 45, 10);
  delete depot.asks;
  smelter.output = { item: INGOT, rate: 100 };
  look("the rest of a set output, which two of them share", 20, 40, 40);
  delete smelter.output;
  smelter.limit = 0.5;
  const few = work(p, sources);
  check(few.problems.some((q) => q.place === box.id && q.short) && few.short.some((q) => q.id === box.id), "nothing says that a storage gets too little");
  delete smelter.limit;
  // A copy without its connections keeps the rates, which count for nothing until something is connected.
  box.fills = new ItemMap([[INGOT, 5]]);
  const before = work(p, sources),
    [twin] = paste(p, copyOf(p, [box.id]), undefined, newId);
  dropRates(p, p.links);
  giveWork(p, sources);
  const now = work(p, sources);
  check(JSON.stringify([twin.asks, twin.fills]) === JSON.stringify([box.asks, box.fills]), "a copy of a storage loses its rates");
  check(
    p.places.every((q) => q === twin || near(now.runs[q.id], before.runs[q.id])) && !now.problems.some((q) => q.place === twin.id && !q.tight),
    "a copy of a storage changes the numbers before something is connected",
  );
  connect(p, sources, smelter, twin, INGOT);
  giveWork(p, sources);
  check(near(got(work(p, sources), twin, INGOT), 20), "the rate of a copy does not count with a connection");
  // A rate goes away with its connection.
  const old = p.links;
  p.links = p.links.filter((l) => l.item !== ROD && l.to !== twin.id);
  dropRates(p, old);
  check([...box.asks.keys()].join() === INGOT.key, "a storage asks for what is not connected any more");
  check([...twin.asks.keys()].join() === ROD.key && !twin.fills, "a copy keeps the wrong rates");
}
// A sink asks for a rate of an item, for points, or for both.
{
  const PLATE = Item.of("Desc_IronPlate"),
    ROD = Item.of("Desc_IronRod"),
    sources = new Map([...all, [SINK, sinkSource()]]),
    p = { places: [], links: [] },
    put = (source) => {
      const q = { id: "p" + (p.places.length + 1), source, at: [0, 0, 0], turns: 0 };
      p.places.push(q);
      return q;
    },
    plates = put(makersOf(PLATE, all.values())[0].key),
    rods = put(makersOf(ROD, all.values())[0].key),
    sink = put(SINK),
    look = (what, asks, points, plate, rod) => {
      Object.assign(sink, { asks, points });
      giveWork(p, sources);
      const r = work(p, sources),
        got = [PLATE, ROD].map((item) => r.flows[p.links.find((l) => l.item === item)?.id] ?? 0);
      check(
        [plate, rod].every((n, i) => Math.abs(got[i] - n) < 0.01 * (1 + n)),
        `${what}: ${got} and not ${[plate, rod]}`,
      );
    };
  // A plate gives 6 points, and a rod 4.
  connect(p, sources, plates, sink, PLATE);
  look("points of one item", undefined, 120, 20, 0);
  connect(p, sources, rods, sink, ROD);
  look("points of two items", undefined, 200, 20, 20);
  look("a rate and points", new ItemMap([[PLATE, 10]]), 200, 10, 35);
  look(
    "two rates",
    new ItemMap([
      [PLATE, 10],
      [ROD, 5],
    ]),
    undefined,
    10,
    5,
  );
  plates.limit = 0.01;
  look("points, and a limit", undefined, 200, 0.01 * sources.get(plates.source).piece.net.get(PLATE), 20);
}
// A line that leaves an outpost and comes back in counts each time, and a machine for a depot makes only what can leave it.
{
  const INGOT = Item.of("Desc_IronIngot"),
    sources = new Map([...all, [SINK, sinkSource()], ...[STORAGE, DEPOT].map((key) => [key, storageSource(key)])]),
    smelter = makersOf(INGOT, all.values())[0].key,
    IN = "o",
    look = (what, rates, upload, places, links, flows) => {
      const p = {
        upload,
        outposts: [{ id: IN, name: "Site", rates }],
        places: Object.entries(places).map(([id, [source, level, more]]) => ({ id, source, at: [0, 0, 0], turns: 0, ...(level && { in: level }), ...more })),
        links: links.map((l) => ({ id: l, from: l.split(" ")[0], fromPort: "", to: l.split(" ")[1], toPort: "", item: INGOT })),
      };
      giveWork(p, sources);
      const r = work(p, sources),
        now = links.map((l) => r.flows[l]);
      check(now.every((v, i) => Math.abs(v - flows[i]) < 0.01) && !(r.spare.a.get(INGOT) > 0.01), `${what}: ${now} and not ${flows}, with ${r.spare.a.get(INGOT) ?? 0} left over`);
    };
  const back = { a: [smelter], b: [STORAGE, IN], c: [STORAGE] };
  look("in, out and in", { in: new ItemMap([[INGOT, 40]]) }, 120, { ...back, d: [DEPOT, IN] }, ["a b", "b c", "c d"], [20, 20, 20]);
  look(
    "in, out and in, to a machine",
    { in: new ItemMap([[INGOT, 100]]) },
    120,
    { ...back, d: [makersOf(Item.of("Desc_IronPlate"), all.values())[0].key, IN] },
    ["a b", "b c", "c d"],
    [50, 50, 50],
  );
  look("out, in and out", { out: new ItemMap([[INGOT, 20]]) }, 120, { a: [smelter, IN], b: [STORAGE], c: [STORAGE, IN], d: [SINK] }, ["a b", "b c", "c d"], [10, 10, 10]);
  const fills = {
    a: [smelter],
    b: [STORAGE, IN],
    c: [smelter, undefined, { output: { item: INGOT, rate: 90 } }],
    d: [STORAGE, undefined, { fills: new ItemMap([[INGOT, 20]]) }],
    e: [DEPOT],
  };
  look("a depot after a rate", { in: new ItemMap([[INGOT, 15]]) }, 240, fills, ["a b", "b e", "c d", "d e"], [15, 15, 90, 90]);
  // The container takes all that the rate lets in, and keeps what the depot does not upload.
  look("a depot on two ways", { in: new ItemMap([[INGOT, 40]]) }, 15, { a: [smelter], b: [STORAGE, IN], c: [DEPOT] }, ["a b", "a c", "b c"], [40, 7.5, 7.5]);
}
{
  // The rows of the Add list, from a plan that shows and from the text of one that does not.
  const P = { at: [0, 0, 0], turns: 0 },
    p = {
      places: [
        { ...P, id: "a", source: "file:Mine.1", in: "o1" },
        { ...P, id: "b", source: "file:Other", in: "o2" },
        { ...P, id: "c", source: "file:Alone" },
      ],
      links: [],
      outposts: [
        { id: "o1", name: "One", spread: 3 },
        { id: "o2", name: "Two", spread: 3, in: "o1" },
        { id: "o3", name: "Empty", spread: 3 },
      ],
      files: ["Mine.1", "Other", "Alone"].map((name) => ({ name, sbp: "" })),
    },
    text = JSON.stringify({ composer: 1, ...p }),
    said = (rows) => rows.map((o) => `${[...o.path, o.name].join(" / ")}: ${o.sources}`).join("; "),
    kept = JSON.stringify([{ id: "o1", net: [["Desc_Motor", 5]] }]);
  check(said(keptRows(text, null)) === "Empty: ; One: file:Mine.1,file:Other; One / Two: file:Other", `the outposts of a kept plan: ${said(keptRows(text, null))}`);
  check(keptRows(text, kept)[1].net[0][1] === 5 && !keptRows(text, kept)[2].net, "an outpost of a kept plan has the numbers that the page kept");
  check(
    keptRows(text, kept)
      .slice(1)
      .every((o) => /^#[0-9a-f]{6}$/.test(o.color)) && keptRows(text, kept)[1].color !== keptRows(text, kept)[2].color,
    "each row has the color of its outpost",
  );
  // The icon of a row.
  const mainOf = (...net) => mainOutput(new Map(net.map(([key, v]) => [key === "power" ? Item.power : Item.of(key), v])))?.name;
  check(mainOf(["Desc_IronScrew", 20], ["Desc_Motor", 5], ["power", 900]) === "Motor", "the most points come first, and not the highest rate");
  check(
    mainOf(["Desc_LiquidFuel", 60], ["power", 900]) === "Fuel" && mainOf(["Desc_LiquidFuel", 60], ["Desc_IronScrew", 1]) === "Screws",
    "a fluid is before power, and after an item",
  );
  check(mainOf(["power", 75], ["Desc_Coal", -15]) === "Power" && !mainOf(["Desc_Coal", -15]), "power if nothing else comes out, and nothing without an output");
  check(keptRows(text, "{").length === 3 && !keptRows("{", null).length, "damaged texts do not stop the list");
  const clip = clipFrom(text, "o1");
  check(
    clip.outposts.map((o) => o.name).join() === "One,Two" && clip.files.map((f) => f.name).join() === "Mine.1,Other",
    `a copy of One has ${clip.outposts.map((o) => o.name)} and the files ${clip.files.map((f) => f.name)}`,
  );
  const small = { places: [{ ...end, in: "o1" }], links: [], outposts: [{ id: "o1", name: "One", spread: 3 }] },
    [row] = rowsOf(small, all, work(small, all), () => 500);
  check(
    row.net.some(([key, v]) => key === Item.power.key && v === 500),
    "a row has the Production of its outpost",
  );
}
finish("Outposts: Reflow in one moves nothing else.");
