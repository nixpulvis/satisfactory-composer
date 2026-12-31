// The order of the inputs and outputs on the cards of the graph: their connections cross as little as possible.
import { CARD, rowsHeight } from "../src/plan.ts";
import { orderRows } from "../src/rows.ts";
import { wiresOf } from "../src/wires.ts";
import { check, finish } from "./looks.mjs";

/** How often the lines cross on the graph. Lines of one output or one input can share their way. */
export function crossings(runs, boxes) {
  const paths = [...wiresOf(runs, boxes).values()].map((path) => path.slice(1).map((q, i) => [path[i], q])),
    between = (v, a, b) => v > Math.min(a, b) + 0.01 && v < Math.max(a, b) - 0.01,
    meet = ([a, b], [c, d]) => a[1] === b[1] && c[0] === d[0] && between(c[0], a[0], b[0]) && between(a[1], c[1], d[1]);
  let n = 0;
  runs.forEach((r, i) => {
    for (let k = i + 1; k < runs.length; k++)
      if (r.out !== runs[k].out && r.into !== runs[k].into) for (const p of paths[i]) for (const q of paths[k]) if (meet(p, q) || meet(q, p)) n++;
  });
  return n;
}
const card = (id, x, y, inputs, outputs, port) => {
    const rows = (names) => names.map((name) => ({ item: name, name, ...(port && { port: name }) }));
    return { id, x, y, inputs: rows(inputs), outputs: rows(outputs) };
  },
  names = (rows) => rows.map((r) => r.name).join(),
  lines = (list) => list.map(([from, to, item, ports]) => ({ from, to, item, ...ports })),
  /** The crossings of these cards on the graph. */
  drawn = (cards, links) => {
    const end = (id, key, item) => {
      const c = cards.find((q) => q.id === id);
      return [c.x + (key === "outputs" ? CARD.w : 0), c.y + CARD.head + CARD.row * (c[key].findIndex((r) => r.item === item) + 0.5)];
    };
    return crossings(
      links.map((l, i) => ({ id: "l" + i, out: l.from + l.item, into: l.to + l.item, from: end(l.from, "outputs", l.item), to: end(l.to, "inputs", l.item) })),
      cards.map((c) => ({ x: c.x, y: c.y, w: CARD.w, h: rowsHeight(c.inputs.length, c.outputs.length) })),
    );
  },
  permuted = (list) => (list.length < 2 ? [list] : list.flatMap((v, i) => permuted(list.filter((_, k) => k !== i)).map((rest) => [v, ...rest]))),
  far = CARD.w + CARD.gap;

// Two outposts with the same three items between them, as a person saw them, in each order and at several heights.
{
  const items = ["Iron Plate", "Screw", "Iron Rod"],
    links = lines(items.map((i) => ["a", "b", i])),
    seen = new Set();
  for (const y of [-300, 0, 10, 300])
    for (const x of [far, -far])
      for (const outs of permuted(items))
        for (const ins of permuted(items)) {
          const cards = [card("a", 0, 0, [], outs), card("b", x, y, ins, [])];
          orderRows(cards, links);
          seen.add(names(cards[0].outputs)).add(names(cards[1].inputs));
          check(!drawn(cards, links), `${x}, ${y}: ${names(cards[0].outputs)} to ${names(cards[1].inputs)} cross`);
        }
  check(seen.size === 1, `the same cards have ${seen.size} orders`);
}

// Three cards in a chain of two columns, where the order of one card can't follow from the heights of the others alone.
let seed = 7,
  cases = 0;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (let t = 0; t < 60; t++) {
  const all = ["A", "B", "C"],
    some = () => all.filter(() => random(4)).sort(() => random(3) - 1),
    cards = [card("a", 0, 0, [], some()), card("b", 0, 300, [], some()), card("c", far, random(5) * 40 - 80, some(), []), card("d", far, 300 + random(5) * 40, some(), [])],
    links = lines(
      ["a", "b"].flatMap((from) =>
        ["c", "d"].flatMap((to) =>
          all
            .filter((i) => cards.find((c) => c.id === from).outputs.some((r) => r.item === i) && cards.find((c) => c.id === to).inputs.some((r) => r.item === i) && random(3))
            .map((i) => [from, to, i]),
        ),
      ),
    );
  if (!links.length) continue;
  cases++;
  const count = (list) => {
    // Two connections at one card cross if their other ends are in another order.
    const y = (id, key, item) => {
      const c = list.find((q) => q.id === id);
      return c.y + CARD.row * c[key].findIndex((r) => r.item === item);
    };
    let n = 0;
    links.forEach((p, i) => {
      for (const q of links.slice(i + 1))
        if ((p.from === q.from || p.to === q.to) && (y(p.from, "outputs", p.item) - y(q.from, "outputs", q.item)) * (y(p.to, "inputs", p.item) - y(q.to, "inputs", q.item)) < 0)
          n++;
    });
    return n;
  };
  orderRows(cards, links);
  const n = count(cards),
    [a, b, c, d] = cards;
  let least = n;
  for (const o1 of permuted(a.outputs)) for (const o2 of permuted(b.outputs)) for (const i1 of permuted(c.inputs)) for (const i2 of permuted(d.inputs))
          least = Math.min(least, count([{ ...a, outputs: o1 }, { ...b, outputs: o2 }, { ...c, inputs: i1 }, { ...d, inputs: i2 }])); // prettier-ignore
  check(n === least, `case ${t}: ${n} crossings, and ${least} are possible`);
}
check(cases > 40, `only ${cases} cases`);

// The outputs of a Smart Splitter stay, and the inputs of the next card follow them. What is not connected is last.
{
  const cards = [card("a", 0, 0, [], ["Z", "Y", "X"], true), card("b", far, 0, ["Free", "X", "Y", "Z"], [])];
  orderRows(cards, lines(["X", "Y", "Z"].map((i) => ["a", "b", i, { port: i }])));
  check(names(cards[0].outputs) === "Z,Y,X" && names(cards[1].inputs) === "Z,Y,X,Free", `${names(cards[0].outputs)} to ${names(cards[1].inputs)}`);
}
finish(`${cases} groups of cards have the fewest crossings.`);
