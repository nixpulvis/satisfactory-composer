// Arrange gives the same factory the same picture, whatever the person added or connected first.
import { Item } from "satisfactory-engine/factory";
import { machineKey, machineSource, usualMachine } from "../src/machines.ts";
import { RAW, mineKey, mineSource } from "../src/mines.ts";
import { connect, fill, giveWork, layout, work } from "../src/plan.ts";
import { check, finish } from "./looks.mjs";

// The same random numbers each time.
let seed = 7;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n,
  shuffled = (list) => list.map((v) => [random(1e6), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v), // prettier-ignore
  all = new Map(),
  get = (item) => {
    const s = RAW.includes(item) ? mineSource(mineKey(item)) : usualMachine(item) && machineSource(machineKey(usualMachine(item)));
    if (s) all.set(s.key, s);
    return s;
  },
  place = (id, source, output) => ({ id, source, x: 0, y: 0, z: 0, turn: 0, ...(output && { output }) }),
  /** The cards from the first column to the last one, from top to bottom, by name. */
  picture = (plan) => {
    layout(plan, all, work(plan, all), undefined);
    const [x, y] = [0, 1].map((k) => Math.min(...plan.places.map((p) => p.node[k])));
    return plan.places
      .map((p) => ({ name: all.get(p.source).name, at: [p.node[0] - x, p.node[1] - y] }))
      .sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1])
      .map(({ name, at }) => `${name} ${at}`)
      .join("\n");
  },
  /** The same factory, as if the person made it in another order. The ids are in the order in which the cards came. */
  again = (plan) => {
    const places = shuffled(plan.places),
      id = new Map(places.map((p, i) => [p.id, "p" + i]));
    return {
      places: places.map((p) => ({ ...p, id: id.get(p.id), node: undefined })),
      links: shuffled(plan.links).map((l, i) => ({ ...l, id: "l" + i, from: id.get(l.from), to: id.get(l.to) })),
    };
  },
  same = (name, plan) => {
    const seen = new Set([picture(plan)]);
    for (let i = 0; i < 30; i++) seen.add(picture(again(plan)));
    check(seen.size === 1, `${name}: ${seen.size} pictures of the same factory`);
    return [...seen][0];
  };

const lines = ["AluminumIngot", "Computer", "Motor", "ModularFrame", "ModularFrameHeavy", "CircuitBoard", "SpaceElevatorPart_2", "IronPlateReinforced"];
for (const name of lines) {
  const item = Item.of("Desc_" + name),
    end = place("end", get(item).key, { item, rate: 20 }),
    plan = { places: [end], links: [] };
  fill(plan, all, end, get);
  giveWork(plan, all);
  const first = same(name, plan);
  // The water of the scrap goes back over the top, thus nothing is above that machine.
  if (name === "AluminumIngot")
    check(
      first.indexOf("Aluminum Scrap") < first.indexOf("Silica"),
      `the water goes back around another machine:
${first}`,
    );
  // Nothing else decides here, thus the names do.
  if (name === "IronPlateReinforced")
    check(
      first.indexOf(": Iron Plate") < first.indexOf(": Screw"),
      `not in the order of the names:
${first}`,
    );
}
// Machines with the same name, which only their connections tell apart: two lines of iron rods, and one of them goes on to screws.
const rod = get(Item.of("Desc_IronRod")).key,
  screw = get(Item.of("Desc_IronScrew")).key,
  ingot = get(Item.of("Desc_IronIngot")).key,
  twins = { places: [place("a", rod), place("b", rod), place("c", screw), place("d", ingot), place("e", ingot)], links: [] },
  of = (id) => twins.places.find((p) => p.id === id);
for (const [from, to, item] of [["d", "a", "IronIngot"], ["e", "b", "IronIngot"], ["b", "c", "IronRod"]]) check(!connect(twins, all, of(from), of(to), Item.of("Desc_" + item)), `no ${item}`); // prettier-ignore
giveWork(twins, all);
same("two lines of iron rods", twins);
finish(`${lines.length + 1} production lines look the same in any order.`);
