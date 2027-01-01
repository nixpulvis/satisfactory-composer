// A blueprint whose machines stand still, because the item on a belt is the wrong one: its connections stay, and it makes nothing.
import { Belt, Factory, Item, Machine, Recipe } from "satisfactory-engine/factory";
import { mineKey, mineSource } from "../src/mines.ts";
import { pieceOf } from "../src/piece.ts";
import { mendLinks, work } from "../src/plan.ts";
import { insideOf } from "../src/inside.ts";
import { check, finish } from "./looks.mjs";

const sourceOf = (key, smelts) => {
  const smelter = new Machine("SmelterMk1", { recipe: Recipe.of(smelts) }),
    rods = new Machine("ConstructorMk1", { at: [0, 0, 24], recipe: Recipe.of("Recipe_IronRod"), clock: 2 }),
    factory = new Factory({ name: key, buildings: [smelter, rods, new Belt(smelter, rods)] });
  return { key, name: key, factory, piece: pieceOf(factory) };
};
const ROD = Item.of("Desc_IronRod");
for (const [name, smelts, ore, made] of [
  ["good", "Recipe_IngotIron", "Desc_OreIron", 30],
  ["bad", "Recipe_IngotCopper", "Desc_OreCopper", 0],
]) {
  const own = sourceOf(name, smelts),
    item = Item.of(ore),
    mine = mineSource(mineKey(item)),
    sources = new Map([own, mine].map((s) => [s.key, s])),
    at = { at: [0, 0, 0], turns: 0 },
    [from, to] = [mine.piece.ports.find((p) => p.out), own.piece.ports.find((p) => !p.out)],
    plan = {
      places: [{ id: "mine", source: mine.key, ...at, at: [0, 0, -200] }, { id: "own", source: name, ...at, output: { item: ROD, rate: 30 } }], // prettier-ignore
      links: [{ id: "ore", from: "mine", fromPort: from.id, to: "own", toPort: to.id, item }],
    };
  mendLinks(plan, sources);
  const r = work(plan, sources);
  check((own.piece.net.get(ROD) ?? 0) === made, `${name}: makes ${own.piece.net.get(ROD)}`);
  check(plan.links[0]?.toPort === to.id, `${name}: its connection is gone`);
  check((r.flows.ore ?? 0) === made, `${name}: gets ${r.flows.ore} ore`);
  check(own.piece.notes.some((n) => n.includes("Copper Ingot")) === (made === 0), `${name}: ${own.piece.notes}`);
  check(insideOf(own).plan.links.some((l) => l.item === item), `${name}: the ore is not in its graph`); // prettier-ignore
}
finish("A blueprint with a wrong item on a belt makes nothing");
