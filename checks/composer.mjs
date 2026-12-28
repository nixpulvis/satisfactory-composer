// Checks what the app works out, with the blueprints of the example. checks/guide.json has the numbers of the guide where they come from.
// The app only follows the belts, thus the two must agree.
import fs from "node:fs";
import path from "node:path";
import { markOf, upgraded } from "satisfactory-blueprint-viewer/blueprint";
import { RECIPES, clashes, isFluid, itemName, linesIn, markFor, pieceOf, sinkPoints } from "satisfactory-blueprint-viewer/plan";
import { EXAMPLES, exampleBlueprint } from "../src/example/index.ts";
import { SPREAD, arrange } from "../src/arrange.ts";
import { MACHINES, machineKey, machineShape, machineSource, recipeOf, recipesFor, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineSource } from "../src/mines.ts";
import { connect, fill, giveWork, layout, makersOf, work } from "../src/plan.ts";
import { innerMarks, lanesIn, marksIn, space, stackOf, upgradesFor } from "../src/stack.ts";
import { meets } from "../src/router.ts";
import { SINK, sinkSource, sinkWithRoom } from "../src/sinks.ts";
import { chooseEnds, stretches, tangled, waysOf } from "../src/ways.ts";

const GUIDE = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "guide.json"), "utf8")),
  problems = [],
  check = (ok, what) => ok || problems.push(what);
const near = (a, b) => Math.abs(a - b) < 0.02 * Math.max(1, Math.abs(b)) ** 0.5;
check(GUIDE.blueprints.length === EXAMPLES.length, "guide.json and the example are not of the same time");
for (const g of GUIDE.blueprints) {
  const { name } = EXAMPLES.find((e) => e.id === g.id),
    p = pieceOf(exampleBlueprint(g.id));
  for (const way of ["in", "out"])
    for (const pipe of [false, true]) {
      const found = p.ports.filter((q) => q.out === (way === "out") && q.pipe === pipe),
        want = g[way][+pipe];
      check(
        g.more && way === "in" ? found.length >= want : found.length === want,
        `${name}: ${want} ${pipe ? "pipes" : "belts"} ${way}, but the app finds ${found.length}: ${found.map((q) => q.id + " " + q.items.map(itemName)).join(" / ")}`,
      );
    }
  const needs = Object.values(p.net)
    .filter((v) => v < 0)
    .map((v) => -v)
    .sort((x, y) => x - y);
  check(needs.length === g.needs.length && needs.every((v, k) => near(v, g.needs[k])), `${name}: needs ${needs}, and the guide says ${g.needs}`);
  check(
    Object.values(p.net).some((v) => near(v, g.makes)),
    `${name}: does not make ${g.makes}`,
  );
  // Each item has a port.
  for (const [q, v] of Object.entries(p.net))
    check(
      p.ports.some((o) => o.out === v > 0 && o.items.includes(q)),
      `${name}: ${itemName(q)} has no port`,
    );
  check(!p.notes.some((n) => !/also needs it/.test(n)), `${name}: ${p.notes}`);
  check(
    [0, 2].every((k) => Math.abs(p.min[k] + p.max[k]) <= 8 && Math.abs(p.min[k]) % 4 < 0.01),
    `${name}: is not in the middle of its designer`,
  );
}

// The copies of a row are joined, each belt in it is fast enough, and what joins them stands in nothing else.
for (const { id, name } of EXAMPLES) {
  const blueprint = exampleBlueprint(id),
    s = { key: id, name, blueprint, piece: pieceOf(blueprint) },
    copies = 4,
    stack = stackOf({ x: 0, y: 0, z: 0, turn: 0 }, s, copies),
    joins = stack.joins(lanesIn(s)),
    touches = (port) => lanesIn(s).some((l) => l.port === port && l.next && Math.abs(Math.abs(l.next[0] - l.at[0]) - (s.piece.max[0] - s.piece.min[0])) < 0.1),
    rate = (port) => Math.abs(s.piece.net[port.items[0]] ?? 0);
  // The marks in the file tell which item each opening is for, thus one copy alone has nothing to upgrade.
  check(!lanesIn(s).some((l) => upgradesFor(s, l, 1, rate(l.port)).parts.length), `${name}: one copy alone has belts that are too slow`);
  const inner = innerMarks(s, (port) => port.items[0], 1);
  check(!blueprint.buildings.some((b) => (inner.get(b.id) ?? 0) > markOf(b)), `${name}: the belts to its machines are too slow`);
  for (const port of s.piece.ports) {
    const own = joins.filter((j) => j.port === port);
    check(own.length === copies - 1 || touches(port), `${name}: ${port.items.map(itemName)} ${port.out ? "out" : "in"} is not joined in a row`);
    const lane = lanesIn(s).find((l) => l.port === port),
      need = markFor(rate(port) * copies, port.pipe);
    if (!need || !lane.lines.size) continue;
    // The copy at the opening of the row has everything, and the one at the other end only its own.
    const at = [0, copies - 1].sort((a, b) => stack.carries(port, b) - stack.carries(port, a)),
      [first, last] = at.map((i) => upgraded(blueprint, marksIn(s, stack, i, rate)).buildings.filter((b) => lane.lines.has(b.id)));
    check(
      first.every((b) => markOf(b) >= need),
      `${name}: the first copy has no Mk.${need} for ${port.items.map(itemName)}`,
    );
    check(
      last.every((b) => markOf(b) >= markFor(rate(port), port.pipe)),
      `${name}: the last copy is too slow for ${port.items.map(itemName)}`,
    );
    const [most] = upgradesFor(s, lane, copies, rate(port)).parts,
      slow = blueprint.buildings.some((b) => lane.lines.has(b.id) && markOf(b) < need);
    check(slow ? most?.mark === need : !most, `${name}: says Mk.${most?.mark} for ${port.items.map(itemName)}, and not Mk.${need}`);
  }
  // Two copies, with what joins them.
  const moved = (i) => blueprint.buildings.map((b) => ({ ...b, position: stack.toWorld(b.position, stack.spot(i)) })),
    lines = linesIn([...moved(0), ...moved(1)]),
    here = joins.filter((j) => !j.copy),
    paths = (pipe) => here.filter((j) => j.port.pipe === pipe).map((j) => j.path),
    before = clashes(lines).length,
    all = clashes({ ...lines, belts: [...lines.belts, ...paths(false)], pipes: [...lines.pipes, ...paths(true)] });
  check(all.length === before, `${name}: what joins two copies stands in something: ${JSON.stringify(all)}`);
}

/** A belt on the ground never turns back on itself, and it goes around the blueprints. Only its two ends can be in one. */
function looks(plan, sources, r, name) {
  const boxes = plan.places.map((p) => space(p, sources.get(p.source), r.copies[p.id].copies));
  const { ways, splits, joins, overflows } = waysOf(plan, sources, r),
    // All straight parts of a belt or a pipe, with its lifts.
    partsOf = (id) => ways.get(id).path.slice(1).map((q, i) => [ways.get(id).path[i], q]), // prettier-ignore
    room = (l) => (isFluid(l.item) ? 0.65 : 1);
  // Two of them never share a place, except where they use the same opening.
  plan.links.forEach((a, i) =>
    plan.links.slice(i + 1).forEach((b) => {
      if (!ways.has(a.id) || !ways.has(b.id) || (a.from === b.from && a.fromPort === b.fromPort) || (a.to === b.to && a.toPort === b.toPort)) return;
      for (const [p, q] of partsOf(a.id))
        for (const [s, t] of partsOf(b.id)) {
          const o = { from: s, to: t, room: room(a) + room(b), over: 1.5 },
            level = p[1] === q[1];
          const m = level ? meets(p, q, o) : s[1] === t[1] ? meets(s, t, { ...o, from: p, to: q }) : 0;
          check(m < 0.2, `${name}: ${itemName(a.item)} and ${itemName(b.item)} meet: ${JSON.stringify([p, q, s, t])}`);
        }
    }),
  );
  // What the page draws: no belt, lift, splitter or pipe stands in another one, also not in the lines of the stacks.
  const nodes = [...splits, ...joins, ...overflows].map(({ at, item, first, link }) => ({ at, pipe: isFluid(item ?? plan.links.find((l) => l.id === (link ?? first[0])).item) })),
    lines = stretches(
      ways,
      nodes.map((n) => n.at),
    ).map(({ path, links: [id] }) => ({ path, pipe: isFluid(plan.links.find((l) => l.id === id).item) })),
    feeds = plan.places.flatMap((p) => stackOf(p, sources.get(p.source), r.copies[p.id].copies).feeds),
    pathsOf = (pipe) => [...lines.filter((l) => l.pipe === pipe).map((l) => l.path), ...feeds.filter((f) => f.port.pipe === pipe).flatMap((f) => f.parts.map((q) => q.path))],
    nodesOf = (pipe) => [...nodes.filter((n) => n.pipe === pipe).map((n) => n.at), ...feeds.filter((f) => f.port.pipe === pipe).flatMap((f) => f.joints)];
  for (const c of clashes({ belts: pathsOf(false), pipes: pathsOf(true), splitters: nodesOf(false), junctions: nodesOf(true) }))
    check(false, `${name}: ${c.what} in one place, at ${c.at.map((v) => +v.toFixed(1))}`);
  // Two that use the same opening part on level ground, where a splitter or a merger fits. No lift of a skyway stands in or near the other one.
  for (const a of plan.links)
    for (const b of plan.links) {
      if (a === b || !((a.from === b.from && a.fromPort === b.fromPort) || (a.to === b.to && a.toPort === b.toPort)) || !ways.get(a.id)?.sky || !ways.has(b.id)) continue;
      const deck = Math.min(...ways.get(a.id).main.map((q) => q[1]));
      for (const [p, q] of partsOf(a.id).filter((l) => l[0][1] !== l[1][1] && Math.max(l[0][1], l[1][1]) === deck))
        for (const [s, t] of partsOf(b.id)) {
          const close = [0, 2].every((k) => p[k] > Math.min(s[k], t[k]) - 2.9 && p[k] < Math.max(s[k], t[k]) + 2.9),
            high = Math.max(s[1], t[1]) > Math.min(p[1], q[1]) - 1 && Math.min(s[1], t[1]) < Math.max(p[1], q[1]) + 1;
          check(!close || !high, `${name}: the lift of ${itemName(a.item)} is too near to the other belt of its opening: ${JSON.stringify([p, q, s, t])}`);
        }
    }
  for (const { at, links } of splits)
    for (const id of links)
      for (const [p, q] of partsOf(id))
        check(
          p[1] === q[1] || at[1] < Math.min(p[1], q[1]) - 1 || at[1] > Math.max(p[1], q[1]) + 1 || [0, 2].some((k) => Math.abs(at[k] - p[k]) > 2.9),
          `${name}: a splitter at a lift: ${JSON.stringify([at, p, q])}`,
        );
  for (const [id, w] of ways) {
    const all = w.sky ? [] : w.flat;
    for (const l of all)
      for (let i = 1; i < l.length - 1; i++) {
        const [a, b] = [0, 2].map((k) => (l[i][k] - l[i - 1][k]) * (l[i + 1][k] - l[i][k]));
        check(a >= -1e-6 && b >= -1e-6, `${name}: the belt ${id} turns back: ${JSON.stringify(l)}`);
      }
    const parts = all.flatMap((l) => l.slice(1).map((q, i) => [l[i], q])).slice(1, -1);
    for (const [p, q] of parts)
      check(
        !boxes.some((b) => [0, 1, 2].every((k) => Math.min(p[k], q[k]) < b.max[k] - 0.1 && Math.max(p[k], q[k]) > b.min[k] + 0.1)),
        `${name}: the belt ${id} goes through a blueprint: ${JSON.stringify([p, q])}`,
      );
  }
}
// A mine at many places around a smelter, turned to each side.
{
  const id = EXAMPLES.find((g) => g.name === "Iron Ingot Smelter").id,
    mine = mineKey("Desc_OreIron"),
    sources = new Map([
      [id, { key: id, name: id, piece: pieceOf(exampleBlueprint(id)) }],
      [mine, mineSource(mine)],
    ]),
    [from, to] = [sources.get(mine), sources.get(id)].map((s) => s.piece.ports.find((p) => p.items.includes("Desc_OreIron")).id);
  let others = 0;
  for (let turn = 0; turn < 4; turn++)
    for (let x = -80; x <= 80; x += 8)
      for (let z = -80; z <= 80; z += 8) {
        const plan = {
          places: [
            { id: "a", source: mine, x, y: 0, z, turn },
            { id: "b", source: id, x: 0, y: 0, z: 0, turn: 0, goal: { item: "Desc_IronIngot", rate: 120 } },
          ],
          links: [{ id: "l", from: "a", fromPort: from, to: "b", toPort: to, item: "Desc_OreIron", way: "belt" }],
        };
        const r = work(plan, sources),
          [p, q] = plan.places.map((o) => space(o, sources.get(o.source), 1));
        // With less than 8 m between the two, there is no room for a belt.
        if ([0, 2].every((k) => p.min[k] < q.max[k] + 7.9 && q.min[k] < p.max[k] + 7.9)) continue;
        looks(plan, sources, r, `mine at ${x}, ${z}, turn ${turn}`);
        // The other end of the mine, where the belt is shorter.
        const before = waysOf(plan, sources, r).ways.get("l").length;
        chooseEnds(plan, sources, r);
        if (!plan.places[0].back) continue;
        looks(plan, sources, r, `mine at ${x}, ${z}, turn ${turn}, the other end`);
        check(waysOf(plan, sources, r).ways.get("l").length <= before - 4, `mine at ${x}, ${z}, turn ${turn}: the other end is not better`);
        others++;
      }
  check(others > 100, `only ${others} mines use their other end`);
}

// Each blueprint that takes more than one thing, with what brings them.
{
  const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }]));
  for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
  let scenes = 0;
  for (const s of [...all.values()]) {
    const needed = Object.entries(s.piece.net).filter(([, v]) => v < 0);
    if (needed.length < 2) continue;
    const plan = { places: [{ id: "end", source: s.key, x: 0, y: 0, z: 0, turn: 0, limit: 1 }], links: [] };
    for (const [item] of needed) {
      const from = RAW.includes(item) ? all.get(mineKey(item)) : makersOf(item, all.values())[0];
      if (!from) continue;
      const q = { id: "p" + plan.places.length, source: from.key, x: 0, y: 0, z: 0, turn: 0 };
      plan.places.push(q);
      connect(plan, all, q, plan.places[0], item);
    }
    for (const way of ["belt", undefined]) {
      for (const l of plan.links) l.way = way;
      const r = work(plan, all);
      arrange(plan, all, r.copies);
      looks(plan, all, work(plan, all), `what brings the items of ${s.name}${way ? ", on the ground" : ""}`);
      scenes++;
    }
  }
  check(scenes > 60, `only ${scenes} blueprints with more than one input`);
}

// Water that goes around: the refinery of the scrap gives it back, and a pump brings the rest.
{
  const id = (n) => EXAMPLES.find((g) => g.id === n).id,
    all = new Map([id("alumina-solution"), id("aluminum-scrap"), id("aluminum-ingot")].map((k) => [k, { key: k, name: k, piece: pieceOf(exampleBlueprint(k)) }]));
  for (const i of ["Desc_Water", "Desc_OreBauxite", "Desc_Coal"]) all.set(mineKey(i), mineSource(mineKey(i)));
  const place = (key) => ({ id: key, source: key, x: 0, y: 0, z: 0, turn: 0 }),
    make = (keys, joints) => {
      const plan = { places: keys.map(place), links: [] };
      for (const [a, b, item] of joints)
        connect(
          plan,
          all,
          plan.places.find((p) => p.id === a),
          plan.places.find((p) => p.id === b),
          item,
        );
      giveWork(plan, all);
      return plan;
    },
    pump = mineKey("Desc_Water"),
    [alumina, scrap, ingot] = ["alumina-solution", "aluminum-scrap", "aluminum-ingot"],
    loop = [
      [alumina, scrap, "Desc_AluminaSolution"],
      [scrap, alumina, "Desc_Water"],
      [pump, alumina, "Desc_Water"],
    ],
    rest = [
      [mineKey("Desc_OreBauxite"), alumina, "Desc_OreBauxite"],
      [mineKey("Desc_Coal"), scrap, "Desc_Coal"],
    ],
    end = [
      [scrap, ingot, "Desc_AluminumScrap"],
      [alumina, ingot, "Desc_Silica"],
    ];
  for (const [name, joints] of Object.entries({
    "with the ingots": [...loop, ...rest, ...end],
    "without the ingots": [...loop, ...rest],
    "the pump last": [...rest, ...end, ...loop],
  })) {
    const keys = [...new Set(joints.flatMap(([a, b]) => [a, b]))];
    for (const order of [keys, [...keys].reverse()])
      for (const way of ["belt", undefined]) {
        const plan = make(order, joints);
        for (const l of plan.links) l.way = way;
        const r = work(plan, all),
          runs = (k) => r.runs[k] * Math.abs(all.get(k).piece.net.Desc_Water),
          from = (k) => r.flows[plan.links.find((l) => l.from === k && l.item === "Desc_Water").id];
        check(runs(alumina) > 1, `water, ${name}: nothing runs`);
        check(near(from(scrap), runs(scrap)), `water, ${name}: ${from(scrap)} of ${runs(scrap)} comes back`);
        check(near(from(pump), runs(alumina) - runs(scrap)), `water, ${name}: the pump brings ${from(pump)}, and not ${runs(alumina) - runs(scrap)}`);
        check(!Object.keys(r.needs[alumina]).length, `water, ${name}: something is missing`);
        arrange(plan, all, r.copies);
        looks(plan, all, work(plan, all), `water, ${name}`);
        const { joins } = waysOf(plan, all, r);
        check(joins.length === 1 && joins[0].pipe && joins[0].first.length === 1 && joins[0].rest.length === 1, `water, ${name}: no priority for what comes back`);
        layout(plan, all, r, undefined);
        const x = (k) => plan.places.find((p) => p.id === k).node[0];
        check(x(pump) < x(alumina) && x(alumina) < x(scrap) && (!keys.includes(ingot) || x(scrap) < x(ingot)), `water, ${name}: the cards are not in the order of the flow`);
      }
  }
}

// Each product goes to a blueprint that uses it and to a sink. The sink gets only what is left, and nothing else changes.
{
  const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }]));
  all.set(SINK, sinkSource());
  let scenes = 0;
  for (const s of [...all.values()])
    for (const [item, made] of Object.entries(s.piece.net)) {
      if (made <= 0) continue;
      const user = [...all.values()].find((u) => u.piece.net[item] < 0 && u !== s),
        place = (id, source, more) => ({ id, source, x: 0, y: 0, z: 0, turn: 0, ...more }),
        // More than the other one uses.
        plan = { places: [place("a", s.key, { goal: { item, rate: made } }), place("s", SINK)], links: [] };
      if (user) {
        plan.places.push(place("b", user.key, { limit: 1 }));
        connect(plan, all, plan.places[0], plan.places[2], item);
      }
      giveWork(plan, all);
      const before = work(plan, all),
        bad = connect(plan, all, plan.places[0], plan.places[1], item);
      check(!bad === sinkPoints(item) > 0, `${s.name}: ${itemName(item)} to a sink: ${bad}`);
      if (bad) continue;
      const r = work(plan, all),
        flow = r.flows[plan.links.find((l) => l.to === "s").id];
      check(near(r.runs.a, before.runs.a) && (!user || near(r.runs.b, before.runs.b)), `${s.name}: the sink changes what works`);
      check(flow > 0 && near(flow, before.spare.a[item]) && !(r.spare.a[item] > 0.01), `${s.name}: the sink gets ${flow} of ${before.spare.a[item]}`);
      check(near(r.power, before.power + 30), `${s.name}: the sink needs ${r.power - before.power} MW`);
      check(
        sinkWithRoom(plan, all, r.flows, undefined, 1200 - flow + 1) === undefined && sinkWithRoom(plan, all, r.flows, undefined, 1200 - flow - 1)?.id === "s",
        `${s.name}: a full sink`,
      );
      arrange(plan, all, r.copies);
      const { overflows } = waysOf(plan, all, r);
      check(overflows.length === (user ? 1 : 0), `${s.name}: ${overflows.length} Smart Splitters`);
      looks(plan, all, r, `${itemName(item)} of ${s.name} to a sink`);
      scenes++;
    }
  check(scenes > 60, `only ${scenes} products go to a sink`);
}

// The ratios of each factory design. The app gets only the last blueprint, the rate, and the blueprints that the design uses.
for (const { name, end: id, item, rate, makes } of GUIDE.designs) {
  const ids = Object.keys(makes),
    sources = new Map(ids.map((k) => [k, { key: k, name: k, piece: pieceOf(exampleBlueprint(k)) }])),
    end = { id: "end", source: id, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate } },
    plan = { places: [end], links: [] };
  fill(plan, sources, end, (i) => makersOf(i, sources.values())[0]);
  const r = work(plan, sources);
  arrange(plan, sources, r.copies);
  for (const p of plan.places) {
    const net = sources.get(p.source).piece.net,
      made = Math.max(...Object.values(net).filter((v) => v > 0)) * r.runs[p.id];
    check(near(made, makes[p.source]), `${name}: ${p.source} makes ${made}, and the guide says ${makes[p.source]}`);
  }
  check(plan.places.length === ids.length, `${name}: ${plan.places.length} blueprints, not ${ids.length}`);
  const same = work(plan, sources).problems.filter((q) => /same space/.test(q.text));
  check(!same.length, `${name}: ${same.map((q) => q.text)}`);
  looks(plan, sources, work(plan, sources), name);
}

// Single machines: each recipe has its own opening for each item, and nothing in a row of machines stands in something else.
{
  const recipes = MACHINES.flatMap((m) => m.recipes),
    wanted = Object.keys(RECIPES).filter((r) => !r.startsWith("Extract "));
  check(recipes.length === wanted.length && MACHINES[0].name === "Smelter", `machines: ${recipes.length} of ${wanted.length} recipes`);
  for (const recipe of recipes) {
    const s = machineSource(machineKey(recipe)),
      { net, ports, min, max } = s.piece,
      r = RECIPES[recipe];
    check(recipeOf(s.key) === recipe, `${s.name}: the key ${s.key}`);
    for (const [item, n, sign] of [...r.in.map((q) => [...q, -1]), ...r.out.map((q) => [...q, 1])]) {
      if ([...r.in, ...r.out].filter(([i]) => i === item).length > 1) continue;
      check(near(net[item], (sign * n * 60) / r.time), `${s.name}: ${net[item]} ${itemName(item)}`);
    }
    for (const [item, v] of Object.entries(net)) {
      const own = ports.filter((p) => p.items.includes(item));
      check(
        own.length === 1 && own[0].items.length === 1 && own[0].out === v > 0 && own[0].pipe === isFluid(item) && own[0].at[0] === (v > 0 ? max[0] : 0),
        `${s.name}: the opening of ${itemName(item)}`,
      );
    }
    check(ports.length === Object.keys(net).length && min.join() === "0,0,0" && max[0] % 8 === 0 && max[2] % 8 === 0, `${s.name}: ${ports.length} openings, ${min} to ${max}`);
    const marks = Object.fromEntries([...r.in.map(([i]) => ["in " + i, 2]), ...r.out.map(([i]) => ["out " + i, 2])]),
      row = [0, 1, 2].flatMap((i) =>
        machineShape(s.blueprint, marks, !i, i === 2).buildings.map((b) => ({ ...b, id: `${i} ${b.id}`, position: [b.position[0] + i * max[0], b.position[1], b.position[2]] })),
      );
    for (const c of clashes(linesIn(row))) check(false, `${s.name}: ${c.what} in one place, at ${c.at}`);
    // All openings of the row are free at one end only.
    const ends = row.filter((b) => / (before|after)$/.test(b.id));
    check(ends.length === (r.in.length + r.out.length) * 5, `${s.name}: ${ends.length} belts along the row`);
    check(
      ends.every((b) => /(Belt|Lift)Mk2$|MK2$/.test(b.type)),
      `${s.name}: a belt of another mark`,
    );
  }
  check(machineSource("machine:Recipe_Nothing") === undefined && machineSource("machine:toString") === undefined, "machines: a recipe that is not there");
  check(recipesFor("Desc_IronPlate", true)[0].recipe === usualRecipe("Desc_IronPlate"), "machines: the usual recipe is not the first one");

  // Whole production lines from one machine, as the page adds them.
  const all = new Map(),
    get = (key) => {
      const s = all.get(key) ?? mineSource(key) ?? machineSource(key);
      if (s) all.set(key, s);
      return s;
    },
    choose = (i) => (RAW.includes(i) ? get(mineKey(i)) : usualRecipe(i) && get(machineKey(usualRecipe(i))));
  // In some larger lines, a few belts still have no good way when the copies stand in rows and floors.
  for (const [item, rate, stacks] of [
    ["Desc_Motor", 10, true],
    ["Desc_Computer", 5, true],
    ["Desc_ModularFrameHeavy", 4],
    ["Desc_AluminumIngot", 120],
  ])
    for (const stack of stacks ? [undefined, { rows: 2, floors: 2 }] : [undefined]) {
      const s = choose(item),
        end = { id: "end", source: s.key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate } },
        plan = { places: [end], links: [] };
      fill(plan, all, end, choose);
      giveWork(plan, all);
      if (stack) for (const p of plan.places) if (!mineOf(p.source)) p.stack = stack;
      const r = work(plan, all);
      check(near(r.reached.end, 1), `${s.name}: makes ${r.reached.end} of its goal`);
      if (item === "Desc_Motor") {
        const count = (i) => r.copies[plan.places.find((p) => p.source === choose(i).key).id].copies;
        check(
          [count("Desc_Motor"), count("Desc_Rotor"), count("Desc_Stator"), count("Desc_IronScrew")].join() === "2,5,4,13",
          `Motor: ${["Desc_Motor", "Desc_Rotor", "Desc_Stator", "Desc_IronScrew"].map(count)} machines`,
        );
      }
      for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
        const name = `${s.name}${stack ? " in stacks" : ""}, step ${spread}`;
        plan.spread = spread;
        arrange(plan, all, r.copies);
        check(!work(plan, all).problems.some((q) => /same space/.test(q.text)), `${name}: two are in the same space`);
        looks(plan, all, r, name);
      }
    }
}

// Stacks: each row and each floor gets its items, and the lines of a stack never meet each other or go through its blueprints.
for (const g of EXAMPLES.filter((g) => g.full && !g.alt)) {
  const s = { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) };
  for (const [copies, rows, floors, columns] of [
    [9, 3, 1, 3],
    [9, 1, 3, 3],
    [7, 2, 2, 2],
    [12, 2, 3, 2],
  ])
    for (let turn = 0; turn < 4; turn++) {
      const p = { id: "a", source: g.id, x: 0, y: 0, z: 0, turn, stack: { rows, floors } },
        name = `${g.name}, ${copies} copies in ${rows} rows and ${floors} floors, turn ${turn}`,
        stack = stackOf(p, s, copies),
        { feeds, solid: box, space: out } = stack;
      check(stack.columns === columns && stack.rows === rows && stack.floors === floors, `${name}: it is ${stack.columns} × ${stack.rows} × ${stack.floors}`);
      check(new Set(Array.from({ length: copies }, (_, i) => stack.spot(i).join())).size === copies, `${name}: two copies at one place`);
      check(feeds.length === s.piece.ports.length, `${name}: an opening has no lines`);
      const parts = feeds.map(({ port, parts }) => {
        const pieces = parts.flatMap(({ path }) => path.slice(1).map((q, i) => [path[i], q])),
          inside = (q) => [0, 2].every((k) => q[k] > box.min[k] + 0.1 && q[k] < box.max[k] - 0.1);
        for (const l of pieces) {
          check(l[0].filter((v, k) => Math.abs(v - l[1][k]) > 0.01).length < 2, `${name}: a line is not along one direction`);
          check(
            l.every((q) => [0, 2].every((k) => q[k] > out.min[k] - 0.1 && q[k] < out.max[k] + 0.1)),
            `${name}: a line is outside the space of the stack`,
          );
        }
        // Only the end of a row that is not full goes along an empty place.
        const deep = pieces.filter((l) => l.every(inside)).length;
        check(!deep, `${name}: ${deep} lines in the blueprints`);
        const ends = parts.filter(({ path }) => path.some((q) => [0, 2].some((k) => Math.abs(q[k] - box.min[k]) < 0.6 || Math.abs(q[k] - box.max[k]) < 0.6)) || path.some(inside));
        check(Math.abs(ends.reduce((sum, e) => sum + e.share, 0) - 1) < 1e-6, `${name}: the rows get ${ends.reduce((sum, e) => sum + e.share, 0)} of the items`);
        return { port, pieces };
      });
      parts.forEach((a, i) =>
        parts.slice(i + 1).forEach((b) => {
          const o = { room: (a.port.pipe ? 0.65 : 1) + (b.port.pipe ? 0.65 : 1), over: 1.5 };
          for (const [q, r] of a.pieces)
            for (const [t, u] of b.pieces) {
              const m = q[1] === r[1] ? meets(q, r, { ...o, from: t, to: u }) : t[1] === u[1] ? meets(t, u, { ...o, from: q, to: r }) : 0;
              check(m < 0.2, `${name}: ${a.port.id} and ${b.port.id} meet: ${JSON.stringify([q, r, t, u])}`);
            }
        }),
      );
    }
}

// From compact to one lane for each chain: each step takes at least as much ground as the one before, and nothing is in the way of anything.
{
  const all = new Map(EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, piece: pieceOf(exampleBlueprint(g.id)) }]));
  for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
  const small = [];
  for (const start of ["Motor Assembler", "Computer", "Heavy Modular Frame", "Aluminum Ingot"])
    for (const stack of [undefined, { rows: 2, floors: 2 }]) {
      const s = [...all.values()].find((q) => q.name.startsWith(start)),
        item = Object.keys(s.piece.net).find((i) => s.piece.net[i] > 0),
        end = { id: "end", source: s.key, x: 0, y: 0, z: 0, turn: 0, goal: { item, rate: 2 * s.piece.net[item] } },
        plan = { places: [end], links: [] };
      fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
      if (stack) for (const p of plan.places) p.stack = stack;
      const r = work(plan, all),
        areas = [];
      for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
        const name = `${s.name}${stack ? " in stacks" : ""}, step ${spread}`;
        plan.spread = spread;
        arrange(plan, all, r.copies);
        const boxes = plan.places.filter((p) => !mineOf(p.source)).map((p) => space(p, all.get(p.source), r.copies[p.id].copies)),
          size = (k) => Math.max(...boxes.map((b) => b.max[k])) - Math.min(...boxes.map((b) => b.min[k]));
        areas.push(size(0) * size(2));
        check(!work(plan, all).problems.some((q) => /same space/.test(q.text)), `${name}: two are in the same space`);
        check(!tangled(plan, all, r, waysOf(plan, all, r).ways), `${name}: the belts are in the way of each other`);
        looks(plan, all, r, name);
        for (const p of plan.places) {
          const { floors, rows } = stackOf(p, all.get(p.source), r.copies[p.id].copies);
          if (stack) check(p.stack === undefined || !p.stack.auto, `${name}: changes the rows that the person chose`);
          else {
            check(spread < 3 || rows * floors === 1, `${name}: a chain that is not in one row`);
            check(floors === 1 || (spread < 2 && !all.get(p.source).piece.ports.some((o) => o.pipe)), `${name}: ${floors} floors of ${p.source}`);
          }
        }
        if (!stack && s.name.startsWith("Motor") && spread < SPREAD.most - 1)
          check(
            plan.places.some((p) => p.stack?.auto),
            `${name}: no stacks`,
          );
        const again = JSON.stringify(plan);
        arrange(plan, all, r.copies);
        check(JSON.stringify(plan) === again, `${name}: another layout the second time`);
      }
      check(
        areas.every((a, i) => !i || a >= areas[i - 1]),
        `${s.name}: the areas ${areas}`,
      );
      small.push(areas[0]);
      check(areas[0] < 0.8 * areas[SPREAD.usual], `${s.name}${stack ? " in stacks" : ""}: compact takes ${areas[0]} of ${areas[SPREAD.usual]} m²`);
    }
  // Each second one has the rows and floors of the person.
  check(small[0] < 0.75 * small[1], `Reflow takes ${small[0]} m² with its own stacks, and ${small[1]} m² with those of the person`);
}
if (problems.length) {
  console.log(problems.join("\n"));
  console.log(problems.length + " problems");
  process.exit(1);
}
console.log(`${EXAMPLES.length} blueprints and ${GUIDE.designs.length} designs agree with the guide`);
