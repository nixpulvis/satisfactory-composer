// Checks what the app works out, with the blueprints of the example. checks/guide.json has the numbers of the guide where they come from.
// The app only follows the belts, thus the two must agree.
import { pieceOf } from "../src/piece.ts";
import fs from "node:fs";
import path from "node:path";
import { Belt, Factory, Generator, Pipe, Item, Recipe, clashes } from "satisfactory-engine/factory";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { fuelKey, fuelled, fuelsOf } from "../src/fuels.ts";
import { insideOf } from "../src/inside.ts";
import { SPREAD } from "../src/outposts.ts";
import { MACHINES, machineKey, machineShape, machineSource, machineOf, machinesFor, usualMachine } from "../src/machines.ts";
import { RAW, mineKey, mineOf, mineShape, mineSource } from "../src/mines.ts";
import { connect, fill, giveWork, layout, mainItem, makersOf, topSpeed, mendLinks, rotate, useBeside, work } from "../src/plan.ts";
import { changesFor, innerMarks, lanesIn, marksIn, space, stackOf, turnedOf } from "../src/stack.ts";
import { meets } from "../src/router.ts";
import { SINK, SMART, sinkSource, sinkWithRoom, storageSource, DEPOT, INDUSTRIAL, INDUSTRIAL_STACK, STACK, STORAGE } from "../src/sinks.ts";
import { chooseEnds, tangled, waysOf } from "../src/ways.ts";
import { sendOverflow } from "../src/smart.ts";
import { check, finish, looks, near, tidy } from "./looks.mjs";

const GUIDE = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "guide.json"), "utf8"));
check(GUIDE.blueprints.length === EXAMPLES.length, "guide.json and the example are not of the same time");
for (const g of GUIDE.blueprints) {
  const { name } = EXAMPLES.find((e) => e.id === g.id),
    // The files of the generators do not say what they burn.
    p = pieceOf(fuelled(exampleFactory(g.id)));
  for (const way of ["in", "out"])
    for (const pipe of [false, true]) {
      const found = p.ports.filter((q) => q.out === (way === "out") && q.pipe === pipe),
        want = g[way][+pipe];
      check(
        g.more && way === "in" ? found.length >= want : found.length === want,
        `${name}: ${want} ${pipe ? "pipes" : "belts"} ${way}, but the app finds ${found.length}: ${found.map((q) => q.id + " " + q.items.map((i) => i.name)).join(" / ")}`,
      );
    }
  const needs = [...p.net.values()]
    .filter((v) => v < 0)
    .map((v) => -v)
    .sort((x, y) => x - y);
  check(needs.length === g.needs.length && needs.every((v, k) => near(v, g.needs[k])), `${name}: needs ${needs}, and the guide says ${g.needs}`);
  check(g.power ? near(p.production, g.power) : [...p.net.values()].some((v) => near(v, g.makes)), `${name}: does not make ${g.power ? `${g.power} MW` : g.makes}`);
  // Each item has a port.
  for (const [q, v] of p.net)
    check(
      p.ports.some((o) => o.out === v > 0 && o.items.includes(q)),
      `${name}: ${Item.of(q).name} has no port`,
    );
  check(!p.notes.some((n) => !/also needs it/.test(n)), `${name}: ${p.notes}`);
  check(
    [0, 2].every((k) => Math.abs(p.space.min[k] + p.space.max[k]) <= 8 && Math.abs(p.space.min[k]) % 1 < 0.01),
    `${name}: is not in the middle of its designer`,
  );
}

// Inside each blueprint, every machine gets all that it needs and has a place for all that it makes, and the openings carry what the plan counts.
for (const g of EXAMPLES) {
  const factory = fuelled(exampleFactory(g.id)),
    piece = pieceOf(factory),
    { plan, parts, sources } = insideOf({ key: g.id, name: g.name, factory, piece }),
    joined = (id, item, out) => plan.links.some((l) => l.item === item && l[out ? "from" : "to"] === id);
  check(parts.size === piece.machines.reduce((n, m) => n + m.count, factory.buildings.filter((b) => b.type === "ResourceSink").length), `${g.name}: ${parts.size} machines inside`);
  for (const [id, { name, net }] of parts) for (const [item, v] of net) check(joined(id, item, v > 0), `${g.name}: ${item.name} of the ${name} has no connection inside`);
  for (const [item, v] of piece.net) {
    check(joined(v > 0 ? "outside out" : "outside in", item, v < 0), `${g.name}: ${item.name} does not come through an opening`);
    const sum = [...parts.values()].reduce((n, p) => n + (p.net.get(item) ?? 0), 0);
    check(near(sum, v), `${g.name}: the machines inside make ${sum} ${item.name}, and the blueprint ${v}`);
  }
  check(sources.size === plan.places.length, `${g.name}: a machine inside has no source`);
}

// A saved plan keeps its connections when a blueprint gets a new version with its openings at other places.
{
  const sources = new Map(["iron-ingot", "iron-plate:1"].map((id) => [id, { key: id, factory: exampleFactory(id), piece: pieceOf(exampleFactory(id)) }])),
    places = [...sources.keys()].map((source, i) => ({ id: "p" + i, source, at: [i * 64, 0, 0], turns: 0 })),
    plan = { places, links: [] };
  check(!connect(plan, sources, places[0], places[1], Item.of("Desc_IronIngot")), "the plates do not take ingots");
  const [link] = plan.links.map((l) => ({ ...l }));
  Object.assign(plan.links[0], { fromPort: "out ConveyorBeltMk1 0 99 0", toPort: "in ConveyorBeltMk1 0 99 0" });
  mendLinks(plan, sources);
  check(link.fromPort === plan.links[0].fromPort && link.toPort === plan.links[0].toPort, "a saved connection is lost when its blueprint has a new version");
}

// The copies of a row are joined, each belt in it is fast enough, and what joins them stands in nothing else.
for (const { id, name } of EXAMPLES) {
  const factory = exampleFactory(id),
    s = { key: id, name, factory, piece: pieceOf(factory) },
    copies = 4,
    stack = stackOf({ at: [0, 0, 0], turns: 0 }, s, copies),
    joins = stack.joins(lanesIn(s)),
    touches = (port) => lanesIn(s).some((l) => l.port === port && l.next && Math.abs(Math.abs(l.next[0] - l.at[0]) - (s.piece.space.max[0] - s.piece.space.min[0])) < 0.1),
    rate = (port) => Math.abs(s.piece.net.get(port.items[0]) ?? 0);
  // The marks in the file tell which item each opening is for, thus one copy alone has nothing to upgrade.
  check(!lanesIn(s).some((l) => changesFor(s, l, 1, rate(l.port)).parts.some((q) => !q.down)), `${name}: one copy alone has belts that are too slow`);
  const inner = innerMarks(s, (port) => port.items[0], 1);
  check(!factory.buildings.some((b) => (inner.get(b.id) ?? 0) > b.mark), `${name}: the belts to its machines are too slow`);
  // The files for the game have the slowest belts. At a low rate they are right, and those of a file with faster ones must go down.
  const few = marksIn(s, stack, 0, (port) => rate(port) / 100),
    low = new Map([...innerMarks(s, (port) => port.items[0], 0.01), ...few]);
  check(
    factory.withMarks((b) => low.get(b.id), { exact: true }).buildings.every((b) => !low.has(b.id) || b.mark === 1),
    `${name}: has fast belts at a low rate`,
  );
  for (const l of lanesIn(s)) {
    const [slow, fast] = [1, 5].map((built) => changesFor({ ...s, built }, l, 1, rate(l.port) / 100).parts);
    check(!slow.length && (!l.lines.size || !rate(l.port) || (fast[0].mark === 1 && fast[0].down)), `${name}: does not say which belts to downgrade`);
  }
  for (const port of s.piece.ports) {
    const own = joins.filter((j) => j.port === port);
    check(own.length === copies - 1 || touches(port), `${name}: ${port.items.map((i) => i.name)} ${port.out ? "out" : "in"} is not joined in a row`);
    const lane = lanesIn(s).find((l) => l.port === port),
      need = (port.pipe ? Pipe : Belt).markFor(rate(port) * copies);
    if (!need || !lane.lines.size) continue;
    // The copy at the opening of the row has everything, and the one at the other end only its own.
    const at = [0, copies - 1].sort((a, b) => stack.carries(port, b) - stack.carries(port, a)),
      [first, last] = at.map((i) => {
        const marks = marksIn(s, stack, i, rate);
        return factory.withMarks((b) => marks.get(b.id), { exact: true }).buildings.filter((b) => lane.lines.has(b.id));
      });
    check(
      first.every((b) => b.mark >= need),
      `${name}: the first copy has no Mk.${need} for ${port.items.map((i) => i.name)}`,
    );
    check(
      last.every((b) => b.mark >= (port.pipe ? Pipe : Belt).markFor(rate(port))),
      `${name}: the last copy is too slow for ${port.items.map((i) => i.name)}`,
    );
    const [most] = changesFor(s, lane, copies, rate(port)).parts,
      slow = factory.buildings.some((b) => lane.lines.has(b.id) && b.mark < need);
    check(slow ? most?.mark === need : !most, `${name}: says Mk.${most?.mark} for ${port.items.map((i) => i.name)}, and not Mk.${need}`);
  }
  // Two copies, with what joins them.
  const moved = (i) => new Factory({ buildings: factory.buildings.map((b) => ({ ...b, position: stack.toWorld(b.position, stack.spot(i)) })) }).layout.lines,
    [one, two] = [moved(0), moved(1)],
    lines = Object.fromEntries(Object.keys(one).map((kind) => [kind, [...one[kind], ...two[kind]]])),
    here = joins.filter((j) => !j.copy),
    paths = (pipe) => here.filter((j) => j.port.pipe === pipe).map((j) => j.path),
    before = clashes(lines).length,
    all = clashes({ ...lines, belts: [...lines.belts, ...paths(false)], pipes: [...lines.pipes, ...paths(true)] });
  check(all.length === before, `${name}: what joins two copies stands in something: ${JSON.stringify(all)}`);
}

// A mine at many places around a smelter, turned to each side.
{
  const id = EXAMPLES.find((g) => g.name === "Iron Ingot Smelter").id,
    mine = mineKey(Item.of("Desc_OreIron"), "normal", "MinerMk2"),
    sources = new Map([
      [id, { key: id, name: id, factory: exampleFactory(id), piece: pieceOf(exampleFactory(id)) }],
      [mine, mineSource(mine)],
    ]),
    [from, to] = [sources.get(mine), sources.get(id)].map((s) => s.piece.ports.find((p) => p.items.includes(Item.of("Desc_OreIron"))).id);
  let [others, fronts] = [0, 0];
  // One node, and a row of two.
  for (const rate of [120, 240])
    for (let turn = 0; turn < 4; turn++)
      for (let x = -80; x <= 80; x += 8)
        for (let z = -80; z <= 80; z += 8) {
          const plan = {
            places: [
              { id: "a", source: mine, at: [x, 0, z], turns: turn },
              { id: "b", source: id, at: [0, 0, 0], turns: 0, output: { item: Item.of("Desc_IronIngot"), rate } },
            ],
            links: [{ id: "l", from: "a", fromPort: from, to: "b", toPort: to, item: Item.of("Desc_OreIron"), way: "belt" }],
          };
          const r = work(plan, sources),
            [p, q] = plan.places.map((o) => space(o, sources.get(o.source), r.copies[o.id].copies));
          // With less than 8 m between the two, there is no room for a belt.
          if ([0, 2].every((k) => p.min[k] < q.max[k] + 7.9 && q.min[k] < p.max[k] + 7.9)) continue;
          // The other end of the mine, or its front, where the belt is shorter.
          const usual = waysOf(plan, sources, r),
            before = usual.ways.get("l").length;
          looks(plan, sources, r, `mine at ${x}, ${z}, turn ${turn}`, usual);
          chooseEnds(plan, sources, r);
          const { back, front } = plan.places[0];
          if (!back && !front) continue;
          const other = waysOf(plan, sources, r);
          looks(plan, sources, r, `mine at ${x}, ${z}, turn ${turn}, the other end`, other);
          check(other.ways.get("l").length < before, `mine at ${x}, ${z}, turn ${turn}: the other end is not better`);
          if (front) fronts++;
          else others++;
        }
  check(others > 100, `only ${others} mines use their other end`);
  check(fronts > 100, `only ${fronts} mines use their front`);
}

// A mine right in front of a row of smelters, down to no space at all between the two, and another row that shares its opening.
{
  const [mine, smelter] = [mineKey(Item.of("Desc_OreIron"), "normal", "MinerMk3"), machineKey(usualMachine(Item.of("Desc_IronIngot")))],
    sources = new Map([
      [mine, mineSource(mine)],
      [smelter, machineSource(smelter)],
    ]),
    port = sources.get(smelter).piece.ports.find((p) => !p.out),
    out = sources.get(mine).piece.ports[0],
    link = (to) => ({ id: "to " + to, from: "a", fromPort: out.id, to, toPort: port.id, item: Item.of("Desc_OreIron"), way: "belt" }),
    row = (id, more) => ({ id, source: smelter, at: [0, 0, 0], turns: 0, output: { item: Item.of("Desc_IronIngot"), rate: 240 }, ...more });
  for (const gap of [8, 4, 2, 0])
    for (const aside of [0, 8])
      for (const rows of [1, 2])
        for (const other of [undefined, -80, 80]) {
          // With no space, nothing else can use the opening.
          if (other && !gap) continue;
          const a = { id: "a", source: mine, at: [0, 0, 0], turns: 0 },
            b = row("b", { stack: { rows, floors: 1 } }),
            plan = { manual: true, places: [a, b, ...(other ? [row("c", { at: [80, 0, other] })] : [])], links: ["b", ...(other ? ["c"] : [])].map(link) },
            r = work(plan, sources),
            of = (p) => stackOf(p, sources.get(p.source), r.copies[p.id].copies);
          b.at = [b.at[0] + of(a).space.max[0] + gap - of(b).space.min[0], b.at[1], b.at[2]];
          b.at = [b.at[0], b.at[1], b.at[2] + of(a).gate(out).at[2] - of(b).gate(port).at[2] + aside];
          const ways = waysOf(plan, sources, r),
            name = `mine ${gap} m before ${rows} rows, ${aside} m aside${other ? `, another one at ${other}` : ""}`;
          looks(plan, sources, r, name, ways);
          // Between two that are nearer than 4 m, there is no room for a belt to go to the side.
          if (gap >= 4 || !aside) check(near(ways.ways.get("to b").length, gap + aside), `${name}: the belt has ${ways.ways.get("to b").length} m`);
        }
  // A mine at each place that is less than 4 m from the smelters, turned to each side: its belt never crosses itself on the way to the input.
  let close = 0;
  for (let turn = 0; turn < 4; turn++)
    for (let x = -60; x <= 60; x += 2)
      for (let z = -40; z <= 40; z += 2) {
        const plan = { manual: true, places: [{ id: "a", source: mine, at: [x, 0, z], turns: turn }, row("b")], links: [link("b")] },
          r = work(plan, sources),
          [p, q] = plan.places.map((o) => space(o, sources.get(o.source), r.copies[o.id].copies)),
          apart = Math.max(...[0, 2].map((k) => Math.max(p.min[k] - q.max[k], q.min[k] - p.max[k])));
        if (apart < -0.1 || apart > 4) continue;
        chooseEnds(plan, sources, r);
        const { path } = waysOf(plan, sources, r).ways.get("to b"),
          parts = path.slice(1).map((v, i) => [path[i], v]);
        close++;
        check(
          !parts.some(([s, t], i) =>
            parts.slice(i + 2).some(([v, w]) => [0, 1, 2].every((k) => Math.min(s[k], t[k]) < Math.max(v[k], w[k]) + 0.9 && Math.max(s[k], t[k]) > Math.min(v[k], w[k]) - 0.9)),
          ),
          `mine at ${x}, ${z}, turn ${turn}: the belt crosses itself: ${JSON.stringify(path)}`,
        );
      }
  check(close > 500, `only ${close} mines are close to the smelters`);
}

// An input takes its items at the other end of its row if that is shorter, wherever the blueprint that brings them stands.
{
  let turned = 0;
  for (const [from, to, item, stack] of [
    ["Wire Constructor x2", "Stator Assembler x2", Item.of("Desc_Wire")],
    ["Wire Constructor x2", "Stator Assembler x2", Item.of("Desc_Wire"), { rows: 2, floors: 2 }],
  ]) {
    const [a, b] = [from, to].map((name) => EXAMPLES.find((e) => e.name === name)),
      sources = new Map([a, b].map(({ id, name }) => [id, { key: id, name, factory: exampleFactory(id), piece: pieceOf(exampleFactory(id)) }]));
    for (let turn = 0; turn < 4; turn++)
      for (let x = -80; x <= 80; x += 16)
        for (let z = -80; z <= 80; z += 16) {
          const end = { id: "b", source: b.id, at: [0, 0, 0], turns: 0, limit: stack ? stack.rows * stack.floors : 1, stack },
            plan = { manual: true, places: [{ id: "a", source: a.id, at: [x, 0, z], turns: turn }, end], links: [] };
          connect(plan, sources, plan.places[0], end, item);
          const r = work(plan, sources),
            [p, q] = plan.places.map((o) => space(o, sources.get(o.source), r.copies[o.id].copies));
          if ([0, 2].every((k) => p.min[k] < q.max[k] + 7.9 && q.min[k] < p.max[k] + 7.9)) continue;
          const length = ({ ways }) => [...ways.values()].reduce((sum, w) => sum + w.length, 0),
            before = length(waysOf(plan, sources, r)),
            found = chooseEnds(plan, sources, r),
            name = `${from} at ${x}, ${z}, turn ${turn}, for ${to}${stack ? ` with ${stack.rows} rows and ${stack.floors} floors` : ""}`;
          looks(plan, sources, r, name, found);
          if (!end.turned) continue;
          turned++;
          check(length(found) < before, `${name}: the other end is not better`);
        }
  }
  // All inputs of a stack are nearer at the other end, but there is no room for all of their lines in front of its rows.
  for (const rows of [1, 2])
    for (const floors of [2, 3]) {
      const names = ["Computer Manufacturer", "Cable Constructor", "Circuit Board Assembler x2", "Plastic Refinery"],
        found = names.map((name) => EXAMPLES.find((e) => e.name === name)),
        sources = new Map(found.map(({ id, name }) => [id, { key: id, name, factory: exampleFactory(id), piece: pieceOf(exampleFactory(id)) }])),
        end = { id: "0", source: found[0].id, at: [0, 0, 0], turns: 0, limit: 2 * rows * floors, stack: { rows, floors } },
        plan = { manual: true, places: [end, ...found.slice(1).map(({ id }, i) => ({ id: String(i + 1), source: id, at: [320, 0, 160 * (i - 1)], turns: 2 }))], links: [] };
      [Item.of("Desc_Cable"), Item.of("Desc_CircuitBoard"), Item.of("Desc_Plastic")].forEach((item, i) => connect(plan, sources, plan.places[i + 1], end, item));
      const r = work(plan, sources),
        ways = chooseEnds(plan, sources, r);
      check(end.turned, `computers in ${rows} rows and ${floors} floors: no input uses the other end`);
      looks(plan, sources, r, `computers in ${rows} rows and ${floors} floors`, ways);
    }
  check(turned > 200, `only ${turned} inputs use the other end`);
  // The blueprint for it takes the same items there, and nothing in it stands in something else.
  for (const { id, name } of EXAMPLES) {
    const factory = exampleFactory(id),
      s = { factory, piece: pieceOf(factory) },
      ports = s.piece.ports.filter((p) => p.turns);
    if (!ports.length) continue;
    const other = turnedOf({ turned: ports.map((p) => p.id) }, s),
      piece = pieceOf(other),
      inputs = (p, way) => p.ports.filter((q) => !q.out && !q.pipe).map((q) => [q.at[0] * way, q.at[1], q.at[2], ...[...q.items].sort()].join()).sort().join(" "); // prettier-ignore
    check(
      near(s.piece.space.min[0], -s.piece.space.max[0]) ? inputs(piece, -1) === inputs(s.piece, 1) : piece.ports.length === s.piece.ports.length,
      `${name}: the turned inputs are not at the other end`,
    );
    check(JSON.stringify(piece.net) === JSON.stringify(s.piece.net), `${name}: another rate with turned inputs`);
    check(other.layout.clashes.length <= factory.layout.clashes.length, `${name}: turned inputs clash`);
  }
}

// Each blueprint that takes more than one thing, with what brings them.
{
  const all = new Map(
    EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]),
  );
  for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
  let scenes = 0;
  for (const s of [...all.values()]) {
    const needed = [...s.piece.net].filter(([, v]) => v < 0);
    if (needed.length < 2) continue;
    const plan = { places: [{ id: "end", source: s.key, at: [0, 0, 0], turns: 0, limit: 1 }], links: [] };
    for (const [item] of needed) {
      const from = RAW.includes(item) ? all.get(mineKey(item)) : makersOf(item, all.values())[0];
      if (!from) continue;
      const q = { id: "p" + plan.places.length, source: from.key, at: [0, 0, 0], turns: 0 };
      plan.places.push(q);
      connect(plan, all, q, plan.places[0], item);
    }
    for (const way of ["belt", undefined]) {
      for (const l of plan.links) l.way = way;
      const r = work(plan, all);
      tidy(plan, all, r);
      looks(plan, all, work(plan, all), `what brings the items of ${s.name}${way ? ", on the ground" : ""}`);
      scenes++;
    }
  }
  check(scenes > 60, `only ${scenes} blueprints with more than one input`);
}

// Water that goes around: the refinery of the scrap gives it back, and a pump brings the rest.
{
  const id = (n) => EXAMPLES.find((g) => g.id === n).id,
    all = new Map(
      [id("alumina-solution"), id("aluminum-scrap"), id("aluminum-ingot")].map((k) => [k, { key: k, name: k, factory: exampleFactory(k), piece: pieceOf(exampleFactory(k)) }]),
    );
  for (const i of [Item.of("Desc_Water"), Item.of("Desc_OreBauxite"), Item.of("Desc_Coal")]) all.set(mineKey(i), mineSource(mineKey(i)));
  const place = (key) => ({ id: key, source: key, at: [0, 0, 0], turns: 0 }),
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
    pump = mineKey(Item.of("Desc_Water")),
    [alumina, scrap, ingot] = ["alumina-solution", "aluminum-scrap", "aluminum-ingot"],
    loop = [
      [alumina, scrap, Item.of("Desc_AluminaSolution")],
      [scrap, alumina, Item.of("Desc_Water")],
      [pump, alumina, Item.of("Desc_Water")],
    ],
    rest = [
      [mineKey(Item.of("Desc_OreBauxite")), alumina, Item.of("Desc_OreBauxite")],
      [mineKey(Item.of("Desc_Coal")), scrap, Item.of("Desc_Coal")],
    ],
    end = [
      [scrap, ingot, Item.of("Desc_AluminumScrap")],
      [alumina, ingot, Item.of("Desc_Silica")],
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
        // The silica that is left over stops them. This is about how they share the water before that.
        const r = work(plan, all, { stops: false }),
          runs = (k) => r.runs[k] * Math.abs(all.get(k).piece.net.get(Item.of("Desc_Water"))),
          from = (k) => r.flows[plan.links.find((l) => l.from === k && l.item === Item.of("Desc_Water")).id];
        check(runs(alumina) > 1, `water, ${name}: nothing runs`);
        check(near(from(scrap), runs(scrap)), `water, ${name}: ${from(scrap)} of ${runs(scrap)} comes back`);
        check(near(from(pump), runs(alumina) - runs(scrap)), `water, ${name}: the pump brings ${from(pump)}, and not ${runs(alumina) - runs(scrap)}`);
        check(!r.needs[alumina].size, `water, ${name}: something is missing`);
        tidy(plan, all, r);
        looks(plan, all, work(plan, all, { stops: false }), `water, ${name}`);
        const { joins } = waysOf(plan, all, r);
        check(joins.length && joins.every((j) => j.pipe && j.first.length && j.rest.length), `water, ${name}: no priority for what comes back`);
        layout(plan, all, r, undefined);
        const x = (k) => plan.places.find((p) => p.id === k).node[0];
        check(x(pump) < x(alumina) && x(alumina) < x(scrap) && (!keys.includes(ingot) || x(scrap) < x(ingot)), `water, ${name}: the cards are not in the order of the flow`);
      }
  }
}

// A loop that gives back less than it uses, and a machine whose second product decides how much it makes. The page says how much is missing.
{
  const refinery = (r) => machineSource("machine:Recipe_" + r),
    mine = (item) => mineSource(mineKey(Item.of("Desc_" + item))),
    from = {
      solution: refinery("AluminaSolution"),
      scrap: refinery("AluminumScrap"),
      pump: mine("Water"),
      coal: mine("Coal"),
      ingot: refinery("IngotAluminum"),
      casing: refinery("AluminumCasing"),
      silica: refinery("Silica"),
    },
    all = new Map(Object.values(from).map((s) => [s.key, s])),
    texts = (joints) => {
      const ids = [...new Set(joints.flatMap(([a, b]) => [a, b]))],
        plan = { places: ids.map((id, i) => ({ id, source: from[id].key, at: [200 * i, 0, 0], turns: 0 })), links: [] },
        at = (id) => plan.places.find((p) => p.id === id);
      for (const [a, b, item] of joints) connect(plan, all, at(a), at(b), Item.of("Desc_" + item));
      giveWork(plan, all);
      return work(plan, all).problems.map((q) => `${q.place}: ${q.text}`);
    },
    loop = [
      ["solution", "scrap", "AluminaSolution"],
      ["scrap", "solution", "Water"],
    ],
    pump = ["pump", "solution", "Water"],
    line = [...loop, pump, ["coal", "scrap", "Coal"], ["scrap", "ingot", "AluminumScrap"], ["solution", "ingot", "Silica"], ["ingot", "casing", "AluminumIngot"]],
    one = (l, start, ...parts) => l.length === 1 && l[0].startsWith(start) && parts.every((t) => l[0].includes(t));
  let l = texts(loop);
  check(one(l, "solution:", "needs 360 m³/min of Water", "only 120 m³/min comes back", "other 240 m³/min"), `water: a loop without a pump says ${JSON.stringify(l)}`);
  l = texts([...loop, pump]);
  check(!l.length, `water: a loop with a pump says ${JSON.stringify(l)}`);
  l = texts(loop.slice(0, 1));
  check(!l.length, `water: an input without a connection says ${JSON.stringify(l)}`);
  l = texts(line);
  check(one(l, "solution:", "180 m³/min of Alumina Solution left over", "get 75/min of the Silica"), `silica: a line with too little says ${JSON.stringify(l)}`);
  l = texts([...line, ["silica", "ingot", "Silica"]]);
  check(!l.length, `silica: a line with a second source says ${JSON.stringify(l)}`);
  // "Add automatically" brings a pump too, and what comes back is still in use.
  {
    const end = { id: "end", source: from.scrap.key, at: [0, 0, 0], turns: 0 },
      plan = { places: [end], links: [] };
    fill(plan, all, end, (i) => Object.values(from).find((s) => mainItem(s) === i));
    giveWork(plan, all);
    const r = work(plan, all),
      water = plan.links.filter((q) => q.item === Item.of("Desc_Water")).map((q) => r.flows[q.id]);
    check(water.length === 2 && near(Math.max(...water), 240) && near(Math.min(...water), 120), `water: all that a loop needs brings ${water}`);
    check(!r.problems.some((q) => q.text.includes("comes back")), `water: all that a loop needs says ${JSON.stringify(r.problems)}`);
  }
  // With a sink for the scrap, all of the solution becomes scrap, and the casings stay the same. A count of the scrap refineries is a limit for that.
  for (const count of [undefined, 1]) {
    const joints = [...line, ["scrap", "sink", "AluminumScrap"]],
      ids = [...new Set(joints.flatMap(([a, b]) => [a, b]))],
      withSink = new Map([...all, [SINK, sinkSource()]]),
      plan = { places: ids.map((id, i) => ({ id, source: from[id]?.key ?? SINK, at: [200 * i, 0, 0], turns: 0 })), links: [] },
      at = (id) => plan.places.find((p) => p.id === id);
    for (const [a, b, item] of joints) connect(plan, withSink, at(a), at(b), Item.of("Desc_" + item));
    if (count) {
      at("scrap").limit = count;
      at("casing").output = { item: Item.of("Desc_AluminumCasing"), rate: 60 };
    }
    giveWork(plan, withSink);
    const r = work(plan, withSink, { stops: false }),
      sunk = r.flows[plan.links.find((q) => q.to === "sink").id];
    check(near(r.runs.casing, 1) && near(r.runs.solution, 2.25), `sink: scrap in a sink changes the casings: ${JSON.stringify(r.runs)}`);
    check(near(sunk, count ? 225 : 270), `sink: ${sunk} scrap goes to the sink`);
    check(r.problems.length === (count ? 1 : 0), `sink: scrap in a sink says ${JSON.stringify(r.problems)}`);
  }
}

// "Add automatically" for aluminum ingots: the refineries make all of the silica if that needs fewer machines, and a sink takes the scrap that is too much.
for (const [rate, machines, sunk] of [
  [60, 4, 180],
  [240, 13, 0],
]) {
  const all = new Map(),
    choose = (i) => {
      const s = RAW.includes(i) ? mineSource(mineKey(i)) : machineSource(machineKey(usualMachine(i)));
      if (!all.has(s.key)) all.set(s.key, s);
      return all.get(s.key);
    },
    item = Item.of("Desc_AluminumIngot"),
    end = { id: "end", source: choose(item).key, at: [0, 0, 0], turns: 0, output: { item, rate } },
    plan = { places: [end], links: [] };
  fill(plan, all, end, choose);
  useBeside(plan, all, new Set(["end"]), () => {
    if (!all.has(SINK)) all.set(SINK, sinkSource());
    return all.get(SINK);
  });
  for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
    plan.spread = spread;
    tidy(plan, all, work(plan, all));
    const r = work(plan, all),
      count = plan.places.filter((p) => !mineOf(p.source) && p.source !== SINK).reduce((n, p) => n + r.load[p.id].machines, 0),
      name = `all for ${rate} aluminum ingots, step ${spread}`,
      scrap = plan.links.filter((l) => all.get(plan.places.find((p) => p.id === l.to).source).key === SINK).reduce((n, l) => n + r.flows[l.id], 0);
    check(count === machines && near(scrap, sunk) && !r.problems.length, `${name}: ${count} machines, ${scrap} scrap in a sink, ${JSON.stringify(r.problems)}`);
    check(plan.places.includes(end) && near(r.runs.end, rate / 60), `${name}: the end is not the same`);
    // The scrap goes to the ingots first: a Smart Splitter sends only what they leave to the sink.
    const found = waysOf(plan, all, r),
      smart = plan.places.filter((p) => p.source === SMART);
    check(smart.length === (sunk ? 1 : 0) && smart.every((p) => Object.values(p.rules).join() === "Desc_AluminumScrap,overflow"), `${name}: ${smart.length} Smart Splitters`);
    looks(plan, all, r, name, found);
  }
}

// Each product goes to a blueprint that uses it and to a sink, past a Smart Splitter. The sink gets only what is left, and nothing else changes.
{
  const all = new Map(
    EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]),
  );
  all.set(SINK, sinkSource());
  let scenes = 0;
  for (const s of [...all.values()])
    for (const [item, made] of s.piece.net) {
      if (made <= 0) continue;
      const user = [...all.values()].find((u) => u.piece.net.get(item) < 0 && u !== s),
        place = (id, source, more) => ({ id, source, at: [0, 0, 0], turns: 0, ...more }),
        // More than the other one uses.
        rate1 = made - (user?.piece.net.get(item) ?? 0),
        plan = { places: [place("a", s.key, { output: { item, rate: rate1 } }), place("s", SINK)], links: [] };
      if (user) {
        plan.places.push(place("b", user.key, { limit: 1 }));
        connect(plan, all, plan.places[0], plan.places[2], item);
      }
      giveWork(plan, all);
      const before = work(plan, all),
        bad = sendOverflow(plan, all, plan.places[0], plan.places[1], [item]);
      check(!bad === item.sinkPoints > 0, `${s.name}: ${item.name} to a sink: ${bad}`);
      if (bad) continue;
      const r = work(plan, all),
        flow = r.flows[plan.links.find((l) => l.to === "s").id];
      const used = r.flows[plan.links.find((l) => l.to === "b")?.id] ?? 0;
      check(near(r.runs.a, rate1 / made) && (!user || near(r.runs.b, before.runs.b)), `${s.name}: the sink changes what works`);
      check(flow > 0 && near(flow, rate1 - used) && !(r.spare.a.get(item) > 0.01), `${s.name}: the sink gets ${flow} of ${rate1 - used}`);
      if (!user) check(near(r.power, before.power + 30), `${s.name}: the sink needs ${r.power - before.power} MW`);
      check(
        sinkWithRoom(plan, all, r.flows, undefined, 1200 - flow + 1) === undefined && sinkWithRoom(plan, all, r.flows, undefined, 1200 - flow - 1)?.id === "s",
        `${s.name}: a full sink`,
      );
      tidy(plan, all, r);
      const found = waysOf(plan, all, r);
      check(plan.places.filter((p) => p.source === SMART).length === (user ? 1 : 0), `${s.name}: the Smart Splitter`);
      looks(plan, all, r, `${item.name} of ${s.name} to a sink`, found);
      scenes++;
    }
  check(scenes > 60, `only ${scenes} products go to a sink`);
}

// The ratios of each factory design. The app gets only the last blueprint, the rate, and the blueprints that the design uses.
for (const { name, end: id, item: key, rate, makes } of GUIDE.designs) {
  const item = Item.of(key),
    ids = Object.keys(makes),
    sources = new Map(ids.map((k) => [k, { key: k, name: k, factory: exampleFactory(k), piece: pieceOf(exampleFactory(k)) }])),
    end = { id: "end", source: id, at: [0, 0, 0], turns: 0, output: { item, rate } },
    plan = { places: [end], links: [] };
  fill(plan, sources, end, (i) => makersOf(i, sources.values())[0]);
  const r = work(plan, sources);
  tidy(plan, sources, r);
  for (const p of plan.places) {
    const net = sources.get(p.source).piece.net,
      made = Math.max(...[...net.values()].filter((v) => v > 0)) * r.runs[p.id];
    check(near(made, makes[p.source]), `${name}: ${p.source} makes ${made}, and the guide says ${makes[p.source]}`);
  }
  check(plan.places.length === ids.length, `${name}: ${plan.places.length} blueprints, not ${ids.length}`);
  const same = work(plan, sources).problems.filter((q) => /same space/.test(q.text));
  check(!same.length, `${name}: ${same.map((q) => q.text)}`);
  looks(plan, sources, work(plan, sources), name);
}

// The row of a mine moves its items to the end that it uses, or to its front. There the output of each merger is, and everything else comes into it.
// Resource wells have a check of their own.
for (const item of RAW.filter((i) => !mineOf(mineKey(i)).nodes))
  for (const back of [false, true])
    for (const [first, front] of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ]) {
      const { factory } = mineSource(mineKey(item)),
        [W, L] = factory.designer.map((v) => v * 8),
        { buildings } = mineShape(factory, 1, { first, back, front }),
        belt = !item.isFluid,
        name = `${item.name}${back ? ", the other end" : ""}${front ? ", the front" : ""}${first ? ", first node" : ""}`,
        joint = buildings.find((b) => /^(ConveyorAttachment|PipelineJunction)/.test(b.type)),
        miner = buildings.find((b) => b.item),
        lines = buildings.filter((b) => b.path).map((b) => [b.position, b.position.map((v, k) => v + b.path.at(-1)[k])]),
        // The place where the items go out: x and z.
        exit = (at, z) => (front ? at[0] === W / 2 && at[2] === L : at[0] === (back ? 0 : W) && at[2] === z);
      // At the first node, there is only the belt of the miner. It needs no merger, and turns.
      if (belt && first) {
        const [turn] = buildings.filter((b) => b.path);
        check(
          !joint && lines.length === 1 && turn.path.length === 3 && exit(lines[0][1], lines[0][0][2] + turn.path[1][2]),
          `${name}: the belt does not go from the miner to the end of the row`,
        );
        check(miner.ends.some((e) => e.to?.[0] === turn.id) && turn.ends.length === 2, `${name}: the belt does not start at the miner`);
        continue;
      }
      const near = (at) => Math.hypot(at[0] - joint.position[0], at[2] - joint.position[2]) < 2.1,
        leaves = lines.filter(([at]) => near(at)),
        // The output of a merger is at its +x. It only turns around y.
        [, sin, , cos] = joint.rotation,
        out = [cos ** 2 - sin ** 2, -2 * sin * cos],
        way = leaves[0] && [0, 2].map((k) => Math.sign(Math.round(leaves[0][1][k] - joint.position[k])));
      check(lines.length === (first ? 2 : 3), `${name}: ${lines.length} belts or pipes`);
      check(leaves.length === 1 && exit(leaves[0][1], joint.position[2]), `${name}: the items do not go out where they should`);
      check(
        out.every((v, k) => Math.abs(v - way[k]) < 0.01),
        `${name}: the output of the merger is not where the items go`,
      );
      check(first || lines.some(([from, to]) => from[0] === (back ? W : 0) && Math.abs(to[0] - joint.position[0]) < 2.1), `${name}: nothing comes from the node before it`);
    }

// Two blueprints can share a foundation, but their buildings can't share a place.
{
  const id = "steel-ingot",
    source = { key: id, name: "Foundry", factory: exampleFactory(id), piece: pieceOf(exampleFactory(id)) },
    {
      built: tight,
      space: { min, max },
    } = source.piece,
    deep = tight.max[2] - tight.min[2],
    warns = (by) =>
      work({ places: [0, by].map((z, i) => ({ id: "p" + i, source: id, at: [0, 0, z], turns: 0, limit: 1 })), links: [] }, new Map([[id, source]])).problems.some((q) =>
        /same space/.test(q.text),
      );
  check(deep < max[2] - min[2] && !warns(deep) && warns(deep - 1), "two blueprints on one foundation");
}

// A blueprint with a generator: its power, without a fuel and with one.
{
  const generator = (more) =>
      new Factory({
        name: "Coal",
        buildings: [{ id: "g", type: "GeneratorCoal", position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], ends: [{ name: "Input0", pipe: false }], ...more }],
      }),
    sources = new Map([{}, { fuel: Item.of("Desc_Coal") }].map((m, i) => [`g${i}`, { key: `g${i}`, name: "Coal", factory: generator(m), piece: pieceOf(generator(m)) }])),
    r = work({ places: [...sources.keys()].map((id, i) => ({ id, source: id, at: [100 * i, 0, 0], turns: 0, limit: 2 })), links: [] }, sources);
  check(near(r.load.g1.makes, 150) && r.load.g1.power === 0, `two generators make ${r.load.g1.makes} MW`);
  check(near(r.needs.g1.get(Item.of("Desc_Coal")), 30), `two generators burn ${r.needs.g1.get(Item.of("Desc_Coal"))} coal`);
}

// Power plants have a size of their own: from the power that the person asks for, or one copy.
{
  const all = new Map(),
    get = (key) => {
      const s = mineSource(key) ?? machineSource(key);
      if (s) all.set(key, s);
      return s;
    },
    plant = (machine, more = {}) => {
      const plan = { places: [{ id: "p1", source: get(machineKey(machine)).key, at: [0, 0, 0], turns: 0, ...more }], links: [] };
      fill(plan, all, plan.places[0], (i) => (RAW.includes(i) ? get(mineKey(i)) : usualMachine(i) && get(machineKey(usualMachine(i)))));
      giveWork(plan, all);
      return { plan, r: work(plan, all) };
    },
    coal = new Generator("GeneratorCoal", { fuel: Item.of("Desc_Coal") }),
    of = ({ plan }, item) => plan.places.find((p) => mineOf(p.source)?.item === item).id;
  const one = plant(coal);
  check(one.plan.places[0].output?.item === Item.power && near(one.r.load.p1.makes, 75) && one.r.copies.p1.copies === 1, `one coal generator makes ${one.r.load.p1.makes} MW`);
  const big = plant(coal, { output: { item: Item.power, rate: 1000 } });
  check(near(big.r.load.p1.makes, 1000) && big.r.copies.p1.copies === 14, `${big.r.copies.p1.copies} coal generators make ${big.r.load.p1.makes} MW`);
  check(near(big.r.runs[of(big, Item.of("Desc_Coal"))] * 60, 200) && near(big.r.runs[of(big, Item.of("Desc_Water"))] * 120, 600), "1,000 MW need 200 coal and 600 m³ of water");
  check(!big.r.problems.some((q) => !q.tight), `1,000 MW: ${big.r.problems.map((q) => q.text)}`);
  const fast = plant(coal, { output: { item: Item.power, rate: 1000 }, clock: 2.5 });
  check(fast.r.copies.p1.copies === 6 && near(fast.r.load.p1.makes, 1000), `${fast.r.copies.p1.copies} fast coal generators make ${fast.r.load.p1.makes} MW`);
  const few = plant(coal, { output: { item: Item.power, rate: 1000 }, limit: 4 });
  check(near(few.r.load.p1.makes, 300) && few.r.problems.some((q) => /only 300 of 1,000 MW/.test(q.text)), `4 of 14 coal generators: ${few.r.problems.map((q) => q.text)}`);
  // Oil, fuel, power.
  const fuel = plant(new Generator("GeneratorFuel", { fuel: Item.of("Desc_LiquidFuel") }), { output: { item: Item.power, rate: 2500 } });
  check(near(fuel.r.load.p1.makes, 2500) && fuel.plan.places.length > 2, `10 fuel generators make ${fuel.r.load.p1.makes} MW`);
  // The waste goes on, and it does not say how large the plant is.
  const uranium = plant(new Generator("GeneratorNuclear", { fuel: Item.of("Desc_NuclearFuelRod") }), { output: { item: Item.power, rate: 5000 } }),
    s = get("machine:Recipe_NonFissileUranium");
  uranium.plan.places.push({ id: "waste", source: s.key, at: [0, 0, 400], turns: 0 });
  check(!connect(uranium.plan, all, uranium.plan.places[0], uranium.plan.places.at(-1), Item.of("Desc_NuclearWaste")), "nuclear waste does not connect");
  giveWork(uranium.plan, all);
  const after = work(uranium.plan, all);
  check(near(after.load.p1.makes, 5000), `2 nuclear power plants make ${after.load.p1.makes} MW`);
  check(
    near(after.flows[uranium.plan.links.at(-1).id], 20) && !after.problems.some((q) => !q.tight),
    `nuclear waste: ${after.problems.filter((q) => !q.tight).map((q) => q.text)}`,
  );

  // Their belts and pipes find a way, with the copies in one row and in more of them.
  for (const [name, { plan }] of [
    ["coal power", big],
    ["fuel power", fuel],
  ])
    for (const stack of [undefined, { rows: 2, floors: 1 }])
      for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
        plan.places[0].stack = stack;
        plan.spread = spread;
        const r = work(plan, all),
          where = `${name}${stack ? " in two rows" : ""}, step ${spread}`;
        tidy(plan, all, r);
        check(!work(plan, all).problems.length, `${where}: ${work(plan, all).problems.map((q) => q.text)}`);
        looks(plan, all, r, where);
      }

  // The file of a generator does not say what it burns, and the person can choose it.
  const file = exampleFactory("fuel-generator"),
    fuels = fuelsOf(file),
    turbo = pieceOf(fuelled(file, Item.of("Desc_LiquidTurboFuel")));
  check(fuels[0] === Item.of("Desc_LiquidFuel") && fuels.length === 5, `fuels: ${fuels}`);
  check(near(turbo.net.get(Item.of("Desc_LiquidTurboFuel")), -7.5) && near(turbo.production, 250), "a fuel generator with turbofuel");
  check(fuelKey("a", file, fuels[0]) === "a" && fuelKey("a", file, fuels[1]) !== "a" && !fuelsOf(exampleFactory("iron-ingot")).length, "the keys of the fuels");
}

// Single machines: each recipe has its own opening for each item, and nothing in a row of machines stands in something else.
{
  const recipes = MACHINES.flatMap((m) => m.choices);
  check(recipes.filter((m) => m.recipe).length === Recipe.all.length && MACHINES[0].name === "Smelter", `machines: ${recipes.length} for ${Recipe.all.length} recipes`);
  for (const machine of recipes) {
    const s = machineSource(machineKey(machine)),
      {
        net,
        ports,
        space: { min, max },
      } = s.piece,
      r = machine.rates;
    check(machineOf(s.key) === machine, `${s.name}: the key ${s.key}`);
    for (const [item, n, sign] of [...r.in.map((q) => [...q, -1]), ...r.out.map((q) => [...q, 1])]) {
      if ([...r.in, ...r.out].filter(([i]) => i === item).length > 1) continue;
      check(near(net.get(item), sign * n), `${s.name}: ${net.get(item)} ${item.name}`);
    }
    for (const [item, v] of net) {
      const own = ports.filter((p) => p.items.includes(item));
      check(
        own.length === 1 && own[0].items.length === 1 && own[0].out === v > 0 && own[0].pipe === item.isFluid && own[0].at[0] === (v > 0 ? max[0] : 0),
        `${s.name}: the opening of ${item.name}`,
      );
    }
    check(ports.length === net.size && min.join() === "0,0,0" && max[0] % 8 === 0 && max[2] % 8 === 0, `${s.name}: ${ports.length} openings, ${min} to ${max}`);
    const marks = Object.fromEntries([...r.in.map(([i]) => ["in " + i, 2]), ...r.out.map(([i]) => ["out " + i, 2])]),
      row = [0, 1, 2].flatMap((i) =>
        machineShape(s.factory, marks, !i, i === 2).buildings.map((b) => ({ ...b, id: `${i} ${b.id}`, position: [b.position[0] + i * max[0], b.position[1], b.position[2]] })),
      );
    for (const c of clashes(new Factory({ buildings: row }).layout.lines)) check(false, `${s.name}: ${c.what} in one place, at ${c.at}`);
    // Only a merger with one more machine before it stays.
    const mergers = row.filter((b) => b.type === "ConveyorAttachmentMerger").map((b) => b.id);
    check(mergers.length === r.out.filter(([i]) => !i.isFluid).length * 2 && !mergers.some((id) => id.startsWith("0 ")), `${s.name}: mergers ${mergers}`);
    // All openings of the row are free at one end only.
    const ends = row.filter((b) => / (before|after)$/.test(b.id));
    check(ends.length === (r.in.length + r.out.length) * 5, `${s.name}: ${ends.length} belts along the row`);
    check(
      ends.every((b) => /(Belt|Lift)Mk2$|MK2$/.test(b.type)),
      `${s.name}: a belt of another mark`,
    );
  }
  check(machineSource("machine:Recipe_Nothing") === undefined && machineSource("machine:toString") === undefined, "machines: a recipe that is not there");
  check(machinesFor(Item.of("Desc_IronPlate"), true)[0] === usualMachine(Item.of("Desc_IronPlate")), "machines: the usual recipe is not the first one");

  // Whole production lines from one machine, as the page adds them.
  const all = new Map(),
    get = (key) => {
      const s = all.get(key) ?? mineSource(key) ?? machineSource(key);
      if (s) all.set(key, s);
      return s;
    },
    choose = (i) => (RAW.includes(i) ? get(mineKey(i)) : usualMachine(i) && get(machineKey(usualMachine(i))));
  // In some larger lines, a few belts still have no good way when the copies stand in rows and floors.
  for (const [item, rate, stacks] of [
    [Item.of("Desc_Motor"), 10, true],
    [Item.of("Desc_Computer"), 5, true],
    [Item.of("Desc_ModularFrameHeavy"), 4],
    [Item.of("Desc_AluminumIngot"), 120],
  ])
    for (const stack of stacks ? [undefined, { rows: 2, floors: 2 }] : [undefined]) {
      const s = choose(item),
        end = { id: "end", source: s.key, at: [0, 0, 0], turns: 0, output: { item, rate } },
        plan = { places: [end], links: [] };
      fill(plan, all, end, choose);
      giveWork(plan, all);
      if (stack) for (const p of plan.places) if (!mineOf(p.source)) p.stack = stack;
      const r = work(plan, all);
      check(near(r.reached.end, 1), `${s.name}: makes ${r.reached.end} of its output`);
      if (item === Item.of("Desc_Motor")) {
        const count = (i) => r.copies[plan.places.find((p) => p.source === choose(i).key).id].copies;
        check(
          [count(Item.of("Desc_Motor")), count(Item.of("Desc_Rotor")), count(Item.of("Desc_Stator")), count(Item.of("Desc_IronScrew"))].join() === "2,5,4,13",
          `Motor: ${[Item.of("Desc_Motor"), Item.of("Desc_Rotor"), Item.of("Desc_Stator"), Item.of("Desc_IronScrew")].map(count)} machines`,
        );
      }
      for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
        const name = `${s.name}${stack ? " in stacks" : ""}, step ${spread}`;
        plan.spread = spread;
        tidy(plan, all, r);
        check(!work(plan, all).problems.some((q) => /same space/.test(q.text)), `${name}: two are in the same space`);
        looks(plan, all, r, name);
      }
    }
  // Each fuel that a machine can make brings all of its line, also if only an alternate recipe makes a part of it. A person
  // finds the wood and the leaves, and has to choose a recipe for Ficsite Ingots.
  const open = new Set([Item.of("Desc_GenericBiomass"), Item.of("Desc_Wood"), Item.of("Desc_Leaves"), Item.of("Desc_Mycelia"), Item.of("Desc_FicsiteIngot")]);
  for (const machine of MACHINES.filter((m) => m.type.startsWith("Generator")).flatMap((m) => m.choices)) {
    const s = get(machineKey(machine)),
      end = { id: "end", source: s.key, at: [0, 0, 0], turns: 0, output: { item: Item.power, rate: 1000 } },
      plan = { places: [end], links: [] };
    fill(plan, all, end, choose);
    for (const p of plan.places)
      for (const [i, v] of all.get(p.source).piece.net)
        check(v >= 0 || open.has(i) || plan.links.some((l) => l.to === p.id && l.item === i), `${s.name}: nothing brings ${i.name} for ${all.get(p.source).name}`);
    giveWork(plan, all);
    const { reached } = work(plan, all);
    check(near(reached.end, 1), `${s.name}: makes ${reached.end} of its output`);
  }
  check(usualMachine(Item.of("Desc_CompactedCoal")).recipe === Recipe.of("Recipe_Alternate_EnrichedCoal"), `Compacted Coal: ${usualMachine(Item.of("Desc_CompactedCoal")).recipe}`);
  check(usualMachine(Item.of("Desc_CrystalShard")).recipe === Recipe.of("Recipe_SyntheticPowerShard"), `Power Shard: ${usualMachine(Item.of("Desc_CrystalShard")).recipe}`);
  check(usualMachine(Item.of("Desc_Fabric")).recipe === Recipe.of("Recipe_Fabric"), `Fabric: ${usualMachine(Item.of("Desc_Fabric")).recipe}`);
  check(!usualMachine(Item.of("Desc_IronScrew")).recipe.isAlternate, "Screw: an alternate recipe comes first");
}

// Stacks: each row and each floor gets its items, and the lines of a stack never meet each other or go through its blueprints.
for (const g of EXAMPLES.filter((g) => g.full && !g.alt)) {
  const s = { key: g.id, name: g.name, factory: fuelled(exampleFactory(g.id)), piece: pieceOf(fuelled(exampleFactory(g.id))) };
  for (const [copies, rows, floors, columns] of [
    [9, 3, 1, 3],
    [9, 1, 3, 3],
    [7, 2, 2, 2],
    [12, 2, 3, 2],
  ])
    for (let turn = 0; turn < 4; turn++) {
      const p = { id: "a", source: g.id, at: [0, 0, 0], turns: turn, stack: { rows, floors } },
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
        const ends = parts.filter(({ path }) => path.some((q) => [0, 2].every((k) => q[k] > box.min[k] - 0.6 && q[k] < box.max[k] + 0.6)));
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
  const all = new Map(
    EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]),
  );
  for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
  const small = [];
  for (const start of ["Motor Assembler", "Computer", "Heavy Modular Frame", "Aluminum Ingot"])
    for (const stack of [undefined, { rows: 2, floors: 2 }]) {
      const s = [...all.values()].find((q) => q.name.startsWith(start)),
        item = [...s.piece.net.keys()].find((i) => s.piece.net.get(i) > 0),
        end = { id: "end", source: s.key, at: [0, 0, 0], turns: 0, output: { item, rate: 2 * s.piece.net.get(item) } },
        plan = { places: [end], links: [] };
      fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
      if (stack) for (const p of plan.places) p.stack = stack;
      const r = work(plan, all),
        areas = [];
      for (let spread = SPREAD.least; spread <= SPREAD.most; spread++) {
        const name = `${s.name}${stack ? " in stacks" : ""}, step ${spread}`;
        plan.spread = spread;
        tidy(plan, all, r);
        const boxes = plan.places.filter((p) => !mineOf(p.source)).map((p) => space(p, all.get(p.source), r.copies[p.id].copies)),
          size = (k) => Math.max(...boxes.map((b) => b.max[k])) - Math.min(...boxes.map((b) => b.min[k]));
        areas.push(size(0) * size(2));
        check(!work(plan, all).problems.some((q) => /same space/.test(q.text)), `${name}: two are in the same space`);
        const found = waysOf(plan, all, r);
        check(!tangled(plan, all, r, found), `${name}: the belts are in the way of each other`);
        looks(plan, all, r, name, found);
        for (const p of plan.places) {
          const { floors, rows } = stackOf(p, all.get(p.source), r.copies[p.id].copies);
          if (stack) check(p.stack === undefined || !p.stack.auto, `${name}: changes the rows that the person chose`);
          else {
            check(spread < 3 || rows * floors === 1 || p.most, `${name}: a chain that is not in one row`);
            check(floors === 1 || (spread < 2 && !all.get(p.source).piece.ports.some((o) => o.pipe)), `${name}: ${floors} floors of ${p.source}`);
          }
        }
        if (!stack && s.name.startsWith("Motor") && spread < SPREAD.most - 1)
          check(
            plan.places.some((p) => p.stack?.auto),
            `${name}: no stacks`,
          );
        const again = JSON.stringify(plan);
        tidy(plan, all, r);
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
// Places that rotate together keep their places to each other, stay on the foundations, and come back after four times. The belts still find their ways.
{
  const all = new Map(
    EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]),
  );
  for (const i of RAW) all.set(mineKey(i), mineSource(mineKey(i)));
  for (const start of ["Motor Assembler", "Computer", "Aluminum Ingot"]) {
    const s = [...all.values()].find((q) => q.name.startsWith(start)),
      item = [...s.piece.net.keys()].find((i) => s.piece.net.get(i) > 0),
      end = { id: "end", source: s.key, at: [0, 0, 0], turns: 0, output: { item, rate: 2 * s.piece.net.get(item) } },
      plan = { places: [end], links: [] };
    fill(plan, all, end, (i) => (RAW.includes(i) ? all.get(mineKey(i)) : makersOf(i, all.values())[0]));
    const r = work(plan, all);
    tidy(plan, all, r);
    // All of it, and parts of it with another size and first turn.
    for (let from = 0; from < plan.places.length; from++) {
      const some = plan.places.slice(from),
        spots = () => some.map(({ at, turns }) => [...at, turns]),
        middle = () =>
          [0, 2].map((k) =>
            ((b) => (Math.min(...b.map((q) => q.min[k])) + Math.max(...b.map((q) => q.max[k]))) / 2)(some.map((p) => space(p, all.get(p.source), r.copies[p.id].copies))),
          ),
        first = spots();
      for (let i = 1; i <= 4; i++) {
        const old = spots(),
          was = middle(),
          name = `${s.name} from ${from}, rotated ${i} times`;
        rotate(some, all, r.copies);
        const now = spots(),
          [dx, dz] = [now[0][0] - old[0][2], now[0][2] + old[0][0]];
        check(
          now.every(([x, y, z, turn], k) => x === old[k][2] + dx && z === dz - old[k][0] && y === old[k][1] && turn === (old[k][3] + 1) % 4),
          `${name}: the places to each other change`,
        );
        check(dx % 8 === 0 && dz % 8 === 0, `${name}: not on the foundations: ${dx}, ${dz}`);
        check(
          middle().every((v, k) => Math.abs(v - was[k]) <= 8),
          `${name}: the middle goes from ${was} to ${middle()}`,
        );
        if (!from) {
          check(!work(plan, all).problems.some((q) => /same space/.test(q.text)), `${name}: two are in the same space`);
          looks(plan, all, r, name);
        }
      }
      check(JSON.stringify(spots()) === JSON.stringify(first), `${s.name} from ${from}: four times is not all the way round`);
    }
  }
}
// With a rate of the person, fewer or more nodes change nothing after the mine: the nodes go faster. Without a rate, the factory uses all of them.
{
  const all = new Map(
      [Item.of("Desc_SteelPipe"), Item.of("Desc_SteelPlate"), Item.of("Desc_SteelIngot")].map((i) => machineSource(machineKey(usualMachine(i)))).map((s) => [s.key, s]),
    ),
    key = (item) => machineKey(usualMachine(item)),
    coal = mineSource(mineKey(Item.of("Desc_Coal"), "normal", "MinerMk2")),
    at = (id, source, more) => ({ id, source, at: [0, 0, 0], turns: 0, ...more }),
    plan = { places: [at("coal", coal.key), at("steel", key(Item.of("Desc_SteelIngot"))), at("pipe", key(Item.of("Desc_SteelPipe")), { output: { item: Item.of("Desc_SteelPipe"), rate: 160 } }), at("beam", key(Item.of("Desc_SteelPlate")), { output: { item: Item.of("Desc_SteelPlate"), rate: 15 } })], links: [] }, // prettier-ignore
    of = (id) => plan.places.find((p) => p.id === id),
    size = () => {
      giveWork(plan, all);
      return work(plan, all);
    },
    after = ({ copies, runs }) => JSON.stringify(["steel", "pipe", "beam"].map((id) => [copies[id], +runs[id].toFixed(6)]));
  all.set(coal.key, coal);
  connect(plan, all, of("coal"), of("steel"), Item.of("Desc_Coal"));
  connect(plan, all, of("steel"), of("pipe"), Item.of("Desc_SteelIngot"));
  connect(plan, all, of("steel"), of("beam"), Item.of("Desc_SteelIngot"));
  const free = size(),
    need = free.flows[plan.links[0].id];
  check(free.copies.coal.copies === Math.ceil(need / 120), `mines: ${free.copies.coal.copies} nodes for ${need}`);
  for (const limit of [1, 2, 3, 6]) {
    of("coal").limit = limit;
    const r = size();
    check(after(r) === after(free), `mines: a limit of ${limit} changes ${after(free)} to ${after(r)}`);
    check(near(r.copies.coal.copies * r.copies.coal.speed * 120, need) && r.copies.coal.copies <= limit, `mines: ${JSON.stringify(r.copies.coal)} with ${limit} nodes`);
  }
  // The second end has no rate, thus it takes all that is left.
  delete of("beam").output;
  const two = size();
  check(near(two.runs.coal, 6 * 2.5) && near(two.runs.pipe, free.runs.pipe), `mines: ${JSON.stringify(two.runs)} do not use all`);
  // A number that the page chose in a plan from before stays, if the factory would change without it.
  of("beam").output = { item: Item.of("Desc_SteelPlate"), rate: 15, auto: true };
  const old = size();
  check(after(old) === after(free) && !of("beam").output.most, `mines: a plan from before changes to ${after(old)}`);
  delete of("coal").limit;
  check(after(size()) === after(free) && of("beam").output.most, "mines: without a limit, the number of a plan from before must go");
  of("beam").output = { item: Item.of("Desc_SteelPlate"), rate: 15 };
  // Without an output that is set, the nodes of a mine go no faster than 100%, as all other machines.
  const set = ["pipe", "beam"].map((id) => of(id).output);
  for (const id of ["pipe", "beam"]) delete of(id).output;
  of("coal").limit = 6;
  const calm = size();
  check(calm.copies.coal.copies === 6 && near(calm.copies.coal.speed, 1), `mines: ${JSON.stringify(calm.copies.coal)} without an output`);
  delete of("coal").limit;
  ["pipe", "beam"].forEach((id, i) => (of(id).output = set[i]));
  // Without more speed, there is less, and the page says so.
  Object.assign(of("coal"), { limit: 1, clock: 1 });
  const less = size();
  check(less.copies.coal.speed === 1 && less.problems.some((q) => /because .* limited to 1 node at 100%/.test(q.text)), "mines: too little coal is no problem");
  // A clock speed without a limit needs fewer nodes.
  Object.assign(of("coal"), { limit: undefined, clock: 2.5 });
  const fast = size();
  check(near(fast.copies.coal.copies, Math.ceil(fast.runs.coal / 2.5)), `mines: ${JSON.stringify(fast.copies.coal)} at the highest speed`);

  // An output is the most that a place makes in all, with what goes to the others.
  {
    const p = {
        places: [at("steel", key(Item.of("Desc_SteelIngot")), { output: { item: Item.of("Desc_SteelIngot"), rate: 90 } }), at("pipe", key(Item.of("Desc_SteelPipe")))],
        links: [],
      },
      [ingot, pipe] = p.places,
      ingots = (output) => {
        Object.assign(pipe, { output });
        giveWork(p, all);
        const r = work(p, all);
        return { r, made: r.runs.steel * all.get(ingot.source).piece.net.get(Item.of("Desc_SteelIngot")) };
      };
    connect(p, all, ingot, pipe, Item.of("Desc_SteelIngot"));
    const open = ingots();
    check(
      near(open.made, 90) && open.r.problems.every((q) => q.tight) && !(open.r.spare.steel.get(Item.of("Desc_SteelIngot")) > 0.01),
      `output: an open end takes ${open.made} of 90`,
    );
    const less = ingots({ item: Item.of("Desc_SteelPipe"), rate: 20 });
    check(near(less.made, 30) && !less.r.short.length, `output: 20 pipes need 30 ingots, not ${less.made}`);
    const more = ingots({ item: Item.of("Desc_SteelPipe"), rate: 80 });
    check(
      near(more.made, 90) &&
        near(more.r.short[0]?.can, 60) &&
        near(more.r.short[0].by[0].rate, 120) &&
        /limited to 90\/min of Steel Ingot/.test(more.r.problems.map((q) => q.text).join()),
      `output: 80 pipes get ${more.made} ingots: ${JSON.stringify([more.r.short, more.r.problems])}`,
    );
  }
  // Two refineries can make the plastic of a computer. All of the output that is set at one of them is used, although the other one has no limit.
  {
    const ids = ["Alternate_HeavyOilResidue", "Alternate_DilutedFuel", "Alternate_RecycledRubber", "Alternate_Plastic_1", "ResidualPlastic", "CircuitBoard", "Computer"],
      from = new Map(ids.map((r) => machineSource("machine:Recipe_" + r)).map((s) => [s.key, s])),
      p = { places: [...from.keys()].map((k, i) => at(ids[i], k)), links: [] },
      [oil, fuel, rubber, recycled, residual, board, computer] = p.places;
    for (const [a, b, item] of [
      [oil, fuel, "HeavyOilResidue"],
      [oil, residual, "PolymerResin"],
      [fuel, rubber, "LiquidFuel"],
      [fuel, recycled, "LiquidFuel"],
      [rubber, recycled, "Rubber"],
      [recycled, rubber, "Plastic"],
      [recycled, board, "Plastic"],
      [residual, rubber, "Plastic"],
      [residual, board, "Plastic"],
      [residual, computer, "Plastic"],
      [board, computer, "CircuitBoard"],
    ])
      connect(p, from, a, b, Item.of(`Desc_${item}`));
    recycled.output = { item: Item.of("Desc_Plastic"), rate: 1000 };
    giveWork(p, from);
    const r = work(p, from, { stops: false }),
      made = r.runs[recycled.id] * from.get(recycled.source).piece.net.get(Item.of("Desc_Plastic"));
    check(near(made, 1000) && r.grown[computer.id] === recycled.id && p.links.length === 11, `output: beside another source, it makes ${made} of 1000: ${JSON.stringify(r.runs)}`);
  }
  // Plastic and rubber that make each other: a clock speed that is set in the loop is used, and the end grows with it.
  {
    const loop = new Map(["Recipe_Alternate_Plastic_1", "Recipe_Alternate_RecycledRubber", "Recipe_CircuitBoard"].map((r) => machineSource("machine:" + r)).map((s) => [s.key, s])),
      [plastic, rubber, board] = [...loop.keys()].map((k, i) => at("abc"[i], k)),
      p = { places: [plastic, rubber, board], links: [] };
    connect(p, loop, plastic, board, Item.of("Desc_Plastic"));
    connect(p, loop, plastic, rubber, Item.of("Desc_Plastic"));
    connect(p, loop, rubber, plastic, Item.of("Desc_Rubber"));
    giveWork(p, loop);
    const usual = work(p, loop);
    plastic.clock = 2;
    const full = work(p, loop);
    check(
      full.copies.a.speed > 1.9999 && full.grown.c === "a" && near(full.runs.c / usual.runs.c, full.runs.a / usual.runs.a),
      `clock: a loop gives ${JSON.stringify([usual.copies, full.copies, full.grown])}`,
    );
    plastic.output = { item: Item.of("Desc_Plastic"), rate: 1000 };
    const made = () => work(p, loop).runs.a * loop.get(plastic.source).piece.net.get(Item.of("Desc_Plastic"));
    check(near(made(), 1000), `output: a loop makes ${made()} of 1000`);
    // Without another end, it makes all of it too.
    p.places.pop();
    p.links.shift();
    giveWork(p, loop);
    check(near(made(), 1000), `output: a loop without an end makes ${made()} of 1000`);
  }

  // Blueprints can go faster too. A limit that is too low says what is missing, and a speed that is high enough repairs it.
  const output = { item: Item.of("Desc_SteelIngot"), rate: 450 },
    steel = of("steel");
  plan.links = plan.links.filter((l) => l.to === "steel");
  plan.places = plan.places.filter((p) => ["coal", "steel"].includes(p.id));
  Object.assign(steel, { output, limit: undefined, clock: undefined });
  const usual = size();
  steel.clock = 2;
  const over = size();
  check(
    topSpeed(all.get(steel.source)) >= 2 && over.copies.steel.copies === Math.ceil(usual.runs.steel / 2 - 1e-6),
    `clock: ${JSON.stringify([usual.copies.steel, over.copies.steel])}`,
  );
  check(near(over.runs.steel, usual.runs.steel) && over.power > usual.power, "clock: the same steel must need more power");
  Object.assign(steel, { limit: 1, clock: undefined });
  const held = size();
  check(
    held.short.length === 1 && held.short[0].by.length === 1 && held.short[0].by[0].copies === usual.copies.steel.copies,
    `clock: a limit of 1 gives ${JSON.stringify(held.short)}`,
  );
  steel.clock = held.short[0].by[0].speed;
  check(steel.clock > topSpeed(all.get(steel.source)) || !size().short.length, "clock: the speed that the page offers is not enough");
}
// Each kind of storage has its own buildings. On a container, one lift joins the Dimensional Depot to it.
for (const [key, openings, high, depots, lifts] of [
  [STORAGE, 2, 4, 0, 0],
  [INDUSTRIAL, 4, 8, 0, 0],
  [DEPOT, 1, 0, 1, 0],
  [STACK, 1, 4, 1, 1],
  [INDUSTRIAL_STACK, 3, 8, 1, 1],
]) {
  const { name, factory, piece } = storageSource(key),
    count = (type) => factory.buildings.filter((b) => b.type.startsWith(type)).length,
    at = (type) => factory.buildings.find((b) => b.type.startsWith(type))?.position;
  check(piece.ports.length === openings && piece.space.min.join() === "0,0,0" && piece.space.max[0] % 8 === 0 && piece.space.max[2] % 8 === 0, `${name}: its opening and its size`);
  check(!piece.notes.length && !factory.layout.clashes.length, `${name}: clashes`);
  check(count("StorageContainer") === Number(high > 0) && count("CentralStorage") === depots && count("ConveyorLift") === lifts, `${name}: its buildings`);
  if (depots) check(at("CentralStorage")[1] === 1 + high && piece.space.max[1] > at("CentralStorage")[1] + 4, `${name}: where the depot is`);
}
finish(`${EXAMPLES.length} blueprints and ${GUIDE.designs.length} designs agree with the guide`);
