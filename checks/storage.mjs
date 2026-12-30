// What comes out of a container: it goes to what needs it, then to what takes the rest, and only then does it stay.
import { sendOut, tradeOf } from "../src/outposts.ts";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { readPlan } from "../src/mend.ts";
import { connect, fill, giveWork, makeRoom, toSink, work } from "../src/plan.ts";
import { askOf, reflow } from "../src/reflow.ts";
import { BELOW, DEPOT, ONTOP, ON_TOP, SINK, STACK, STORAGE, sinkSource, sinksIt, stackPart, storageSource } from "../src/sinks.ts";
import { asOne, putOnTop, stacked } from "../src/stacked.ts";
import { check, finish } from "./looks.mjs";

const INGOT = "Desc_IronIngot",
  PLATE = "Desc_IronPlate",
  sources = new Map([...[STORAGE, DEPOT].map((k) => [k, storageSource(k)]), [SINK, sinkSource()]]);
/** A plan of places by their names, each a key of a source or the item that it makes, and lines such as "ingot > box" of ingots. */
function plan(places, lines, outposts) {
  const p = { places: [], links: [], ...(outposts && { outposts }) };
  let x = 0;
  for (const [id, { of, ...more }] of Object.entries(places)) {
    if (!sources.has(of)) {
      const s = machineSource(machineKey(usualRecipe(of)));
      sources.set(of, { ...s, key: of });
    }
    p.places.push({ id, source: of, x: (x += 100), y: 0, z: 0, turn: 0, ...more });
  }
  for (const line of lines) {
    const [ends, item = INGOT] = line.split(" of "),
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
const plates = (rate) => ({ of: PLATE, goal: { item: PLATE, rate } });

let r = carries("one user", plan({ m: { of: INGOT }, c: { of: STORAGE }, u: plates(40) }, ["m > c", "c > u"]), [60, 60], { m: 2, c: 1 });
check(!r.problems.some((q) => !q.tight), `one user: ${r.problems.map((q) => q.text)}`);
carries("the rest stays", plan({ m: { of: INGOT, goal: { item: INGOT, rate: 90 } }, c: { of: STORAGE }, u: plates(40) }, ["m > c", "c > u"]), [90, 60]);
carries("two containers", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: STORAGE }, u: plates(20) }, ["m > c", "c > d", "d > u"]), [30, 30, 30]);
carries(
  "a depot takes the rest",
  plan({ m: { of: INGOT, goal: { item: INGOT, rate: 90 } }, c: { of: STORAGE }, d: { of: DEPOT }, u: plates(40) }, ["m > c", "c > d", "c > u"]),
  [90, 30, 60],
  { d: 1 },
);
carries("only a depot", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT } }, ["m > c", "c > d"]), [30, 30]);
carries("a depot with a rate", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT, asks: { [INGOT]: 45 } } }, ["m > c", "c > d"]), [45, 45], { m: 1.5 });
carries("a depot and a sink", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT }, s: { of: SINK } }, ["m > c", "c > d", "c > s"]), [30, 15, 15]);
// The rate of a container is all that comes in, also what goes on.
carries("a container with a rate", plan({ m: { of: INGOT }, c: { of: STORAGE, asks: { [INGOT]: 75 } }, u: plates(40) }, ["m > c", "c > u"]), [75, 60], { m: 2.5 });
r = carries("a rate that is too low", plan({ m: { of: INGOT }, c: { of: STORAGE, asks: { [INGOT]: 30 } }, u: plates(40) }, ["m > c", "c > u"]), [30, 30], { u: 1 });
check(
  r.problems.some((q) => q.place === "u" && q.text.includes("Storage Container takes in only 30/min")),
  `why it is too little: ${r.problems.map((q) => q.text)}`,
);
carries("exactly enough", plan({ m: { of: INGOT }, c: { of: STORAGE, asks: { [INGOT]: 60 } }, u: plates(40) }, ["m > c", "c > u"]), [60, 60]);
// Two machines fill it, and one of them also has a line of its own.
{
  const p = plan({ a: { of: INGOT, limit: 1 }, b: { of: INGOT, limit: 1 }, c: { of: STORAGE }, u: plates(40) }, ["a > c", "b > c", "c > u"]);
  carries("two that fill it", p, [30, 30, 60]);
}
carries("beside it", plan({ m: { of: INGOT }, c: { of: STORAGE }, u: plates(20), v: plates(20) }, ["m > c", "m > u", "c > v"]), [30, 30, 30], { m: 2 });
// Without anything that fills it, what comes out is from outside the plan.
r = carries("nothing fills it", plan({ c: { of: STORAGE }, u: plates(20) }, ["c > u"]), [0]);
check(Math.abs(r.needs.u[INGOT] - 30) < 0.01, "what nothing brings comes from outside");
// A loop of containers does not stop the page.
carries("a loop", plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: STORAGE }, u: plates(20) }, ["m > c", "c > d", "d > c", "d > u"]), [30, 30, 0, 30]);
{
  const p = plan({ m: { of: INGOT }, c: { of: STORAGE }, d: { of: DEPOT } }, ["m > c", "c > d"]);
  check(toSink(p, sources, p.links[0]), "a container before a depot takes what is left");
  p.places[2].asks = { [INGOT]: 10 };
  check(!toSink(p, sources, p.links[0]), "a container before a rate does not take what is left");
}
// Out of an outpost, from the container in it.
{
  const make = (rates) => {
      const p = plan({ m: { of: INGOT, in: "o", goal: { item: INGOT, rate: 90 } }, c: { of: STORAGE, in: "o" } }, ["m > c"], [{ id: "o", name: "Site", ...(rates && { rates }) }]);
      sendOut(p, p.places[1], INGOT, "o");
      return p;
    },
    out = (p, r) => Math.round(tradeOf(p, sources, r, "o").out.get(INGOT) ?? 0);
  let p = make();
  check(out(p, carries("sent out", p, [90])) === 90, "all of it goes out");
  p = make({ out: { [INGOT]: 50 } });
  r = carries("sent out with a rate", p, [90]);
  check(out(p, r) === 50, `a rate of an output: ${out(p, r)}`);
  p.places.push({ id: "u", source: PLATE, x: 900, y: 0, z: 0, turn: 0, goal: { item: PLATE, rate: 20 } });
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
  Object.assign(c, { x: 200, z: 12, turn: 1 });
  putOnTop(p);
  check(has() === "d on c" && d.x === 200 && d.z === 12 && d.turn === 1, "the depot stands on its container");
  const one = asOne(p, sources);
  check(one.plan.places.length === 3 && one.plan.links.length === 1 && one.plan.places[1].source === STACK, "the layout has them as one thing");
  check(!work(p, sources).problems.some((q) => q.tight), "the two are not in each other's way");
  Object.assign(u, { x: 200, z: 12, y: 6 });
  check(
    work(p, sources).problems.some((q) => q.tight),
    "something else in the depot is a problem",
  );
  space();
  check(!work(p, sources).problems.some((q) => q.tight) && d.x === c.x && d.z === c.z, "the depot moves with its container");
  // Both are where they are together, and nothing stands in something else.
  const all = storageSource(STACK).blueprint.buildings,
    [below, above] = [stackPart(BELOW), stackPart(ONTOP)];
  check(below.blueprint.buildings.length + above.blueprint.buildings.length === all.length, "the two parts are the whole");
  const top = (b) => b.type === "CentralStorage";
  check(
    above.blueprint.buildings[0].position[1] + ON_TOP === all.find(top).position[1] && above.piece.max[1] + ON_TOP === storageSource(STACK).piece.max[1],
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
// Older plans have both as one place.
{
  const old = { planner: 1, places: [{ id: "m", source: INGOT, x: 0, y: 0, z: 0, turn: 0 }, { id: "s", source: STACK, x: 0, y: 0, z: 40, turn: 0 }], links: [{ id: "a", from: "m", fromPort: "", to: "s", toPort: "", item: INGOT }] }, // prettier-ignore
    now = readPlan(JSON.stringify(old));
  check(now.places.map((p) => p.source).join() === [INGOT, STORAGE, DEPOT].join() && now.links.length === 2 && stacked(now).size === 1, "an older plan gets a depot of its own");
}
// Containers between the places of a factory change nothing in it, if no machine has something left over that they can take.
{
  const all = new Map([[STORAGE, storageSource()]]);
  for (const item of ["Desc_ModularFrame", "Desc_Motor", "Desc_Computer", "Desc_ModularFrameHeavy"]) {
    const get = (key) => {
        const s = machineSource(machineKey(key));
        if (s) all.set(s.key, s);
        return s;
      },
      end = get(usualRecipe(item)),
      p = { places: [{ id: "p1", source: end.key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate: 7 } }], links: [] };
    fill(p, all, p.places[0], (i) => (usualRecipe(i) ? get(usualRecipe(i)) : undefined));
    giveWork(p, all);
    const usual = work(p, all);
    [...p.links]
      .filter((l) => sinksIt(all.get(STORAGE), l.item))
      .forEach((l, i) => {
        const box = { id: "box" + i, source: STORAGE, x: 0, y: 0, z: 0, turn: 0 },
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
finish("What comes out of a container is what goes in, and a depot stands on it");
