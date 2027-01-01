// Whole production lines as cards and connections of the graph, from the blueprints of the example and from single machines, after Arrange.
import { pieceOf } from "../src/keyed.ts";
import { Item } from "satisfactory-engine/plan";
import { EXAMPLES, exampleFactory } from "../src/example/index.ts";
import { machineKey, machineSource, usualRecipe } from "../src/machines.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { bundlesAt } from "../src/outposts.ts";
import { CARD, cardHeight, connect, fill, layout, makersOf, work } from "../src/plan.ts";
import { orderRows } from "../src/rows.ts";
import { wideOf } from "../src/wires.ts";

const blueprints = new Map(
    EXAMPLES.filter((g) => g.full && !g.alt).map((g) => [g.id, { key: g.id, name: g.name, factory: exampleFactory(g.id), piece: pieceOf(exampleFactory(g.id)) }]),
  ),
  machines = new Map(),
  get = (key) => {
    if (!machines.has(key)) machines.set(key, mineSource(key) ?? machineSource(key));
    return machines.get(key);
  };
for (const i of RAW) blueprints.set(mineKey(i), mineSource(mineKey(i)));

/** What the graph shows for a plan: the cards and the connections. */
function graphOf(plan, sources, r) {
  const boxes = plan.places.map((p) => ({ x: p.node[0], y: p.node[1], w: CARD.w, h: cardHeight(plan, sources, r, p.id) })),
    cards = plan.places.map((p, i) => {
      const { net } = sources.get(p.source).piece,
        rows = (out) => Object.keys(net).filter((k) => net[k] > 0 === out).map((item) => ({ item, name: Item.of(item).name })); // prettier-ignore
      return { id: p.id, x: boxes[i].x, y: boxes[i].y, inputs: rows(false), outputs: rows(true) };
    }),
    side = (id, item, out) => {
      const c = cards.find((q) => q.id === id);
      return [c.x + (out ? CARD.w : 0), c.y + CARD.head + CARD.row * ((out ? c.outputs : c.inputs).findIndex((q) => q.item === item) + 0.5)];
    };
  orderRows(cards, bundlesAt(plan, undefined));
  const runs = plan.links.map((l) => ({
    id: `${Item.of(l.item).name} ${l.from} to ${l.to}`,
    out: `${l.from} ${l.item}`,
    into: `${l.to} ${l.item}`,
    from: side(l.from, l.item, true),
    to: side(l.to, l.item, false),
    wide: plan.links.some((q) => q !== l && q.item === l.item && (q.from === l.from || q.to === l.to)) ? wideOf("112.5") : undefined,
    idle: r.flows[l.id] < 0.001,
  }));
  return { runs, boxes, places: plan.places.map((p) => p.id), links: plan.links };
}

export function productionLines(items = ["Desc_Motor", "Desc_Computer", "Desc_ModularFrameHeavy", "Desc_AluminumIngot"]) {
  const all = [];
  for (const item of items)
    for (const [kind, sources, choose] of [
      ["blueprints", blueprints, (i) => (RAW.includes(i) ? blueprints.get(mineKey(i)) : makersOf(i, blueprints.values())[0])],
      ["machines", machines, (i) => (RAW.includes(i) ? get(mineKey(i)) : usualRecipe(i) && get(machineKey(usualRecipe(i))))],
    ]) {
      const end = { id: "end", source: choose(item).key, x: 0, y: 0, z: 0, turn: 0, output: { item, rate: 7 } },
        plan = { places: [end], links: [] };
      fill(plan, sources, end, choose);
      const r = work(plan, sources);
      layout(plan, sources, r, undefined);
      all.push({ name: `${Item.of(item).name} from ${kind}`, ...graphOf(plan, sources, r) });
    }
  return all;
}

/** A plan of a person, with a loop of two machines, connections that bring nothing, and long ways past other cards. Its cards are where the person put them, or in order. */
export function computerPlan(tidy) {
  const machine = (recipe) => machineKey("Recipe_" + recipe),
    all = [
      ["oil", mineKey("Desc_LiquidOil"), 124, 41],
      ["residue", machine("Alternate_HeavyOilResidue"), 479, 41],
      ["fuel", machine("Alternate_DilutedFuel"), 857, 40],
      ["plastic", machine("Alternate_Plastic_1"), 1372, 40],
      ["rubber", machine("Alternate_RecycledRubber"), 1369, 220],
      ["residual", machine("ResidualPlastic"), 805, 336],
      ["board", machine("CircuitBoard"), 1940, 431],
      ["computer", machine("Computer"), 2286, 427],
      ["pump", mineKey("Desc_Water"), 66, 756],
      ["ore", mineKey("Desc_OreCopper"), 114, 1215],
      ["ingot", machine("IngotCopper"), 747, 1230],
      ["sheet", machine("CopperSheet"), 1302, 1076],
      ["wire", machine("Wire"), 1304, 1211],
      ["cable", machine("Cable"), 1669, 1199],
    ],
    sources = new Map(all.map(([, key]) => [key, get(key)])),
    plan = { places: all.map(([id, source, x, y]) => ({ id, source, x: 0, y: 0, z: 0, turn: 0, node: [x, y].map((v) => Math.round((v * CARD.w) / 240)) })), links: [] },
    of = (id) => plan.places.find((p) => p.id === id);
  of("computer").output = { item: "Desc_Computer", rate: 2.5 };
  for (const [from, to, item] of [
    ["oil", "residue", "LiquidOil"],
    ["residue", "fuel", "HeavyOilResidue"],
    ["residue", "residual", "PolymerResin"],
    ["pump", "residual", "Water"],
    ["pump", "fuel", "Water"],
    ["fuel", "plastic", "LiquidFuel"],
    ["fuel", "rubber", "LiquidFuel"],
    ["rubber", "plastic", "Rubber"],
    ["plastic", "rubber", "Plastic"],
    ["plastic", "board", "Plastic"],
    ["residual", "rubber", "Plastic"],
    ["residual", "board", "Plastic"],
    ["residual", "computer", "Plastic"],
    ["ore", "ingot", "OreCopper"],
    ["ingot", "sheet", "CopperIngot"],
    ["ingot", "wire", "CopperIngot"],
    ["wire", "cable", "Wire"],
    ["sheet", "board", "CopperSheet"],
    ["board", "computer", "CircuitBoard"],
    ["cable", "computer", "Cable"],
  ]) {
    const bad = connect(plan, sources, of(from), of(to), "Desc_" + item);
    if (bad) throw new Error(`${from} to ${to}: ${bad}`);
  }
  const r = work(plan, sources);
  if (tidy) layout(plan, sources, r, undefined);
  return { name: `Computer ${tidy ? "after Arrange" : "as a person put it"}`, ...graphOf(plan, sources, r), flows: r.flows };
}
