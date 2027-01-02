// A Smart Splitter of the person. Each of its three outputs has one rule: an item, or one of the general rules of the game. The rules decide which
// connections there are, thus the numbers need nothing of their own for it.
import { SmartSplitter, type Factory, Item, numberFormat } from "satisfactory-engine/factory";
import { withChanged } from "./blocks.ts";
import { junctionSource, setSides, takesAll, whyFull } from "./junctions.ts";
import { connect, inputPort, newId, takes, type Joint, type Place, type Plan, type Sources } from "./plan.ts";
import { inputFor } from "./priority.ts";
import { GENERAL, PRIORITY, SMART, SPLITTER, comesTo, isGeneral, isSink, picksSides, sinksIt, sunkAt, whyNotSunk, type Rule } from "./sinks.ts";

export type Output = "left" | "center" | "right";
/** For each output, the id of an item or one of GENERAL. An output without a rule is still for any item: what is connected to it decides. */
export type Rules = Partial<Record<Output, Rule>>;
export const ruleName = (rule: Rule) => (isGeneral(rule) ? GENERAL[rule] : rule.name);
/** The outputs from left to right, as somebody sees them who looks along the belt, with their names in the blueprint. */
export const OUTPUTS: { side: Output; name: string; output: string }[] = [
  { side: "left", name: "Left", output: "Output3" },
  { side: "center", name: "Center", output: "Output1" },
  { side: "right", name: "Right", output: "Output2" },
];
let ports: Record<Output, string> | undefined;
/** The opening of an output. */
export function portOf(side: Output): string {
  if (!ports) {
    const at = (x: number, z: number) => junctionSource(SMART).piece.ports.find((q) => q.out && q.at[0] === x && q.at[2] === z)!.id;
    ports = { left: at(4, 0), center: at(8, 4), right: at(4, 8) };
  }
  return ports[side];
}
export const sideOf = (port: string) => OUTPUTS.find(({ side }) => portOf(side) === port)?.side;
const nameOf = (side: Output) => `${side} output`;

/** If an output lets an item through. Any Undefined is for what has no output of its own. */
export function lets({ rules = {} }: Place, side: Output, item: Item): boolean {
  const rule = rules[side];
  return rule === "undefined" ? !OUTPUTS.some((q) => rules[q.side] === item) : rule === "any" || rule === "overflow" || rule === item;
}
/** What comes in that an output lets through, or all of it if the output has no rule yet. */
export const itemsThrough = (plan: Plan, p: Place, side: Output) => sunkAt(plan, p.id).filter((i) => !p.rules?.[side] || lets(p, side, i));
/** The output for one more connection: the one that is for the item, then one without a rule, and then one that lets it through. */
export function outputFor(p: Place, item: Item, port?: string): Output | undefined {
  const rule = (side: Output) => p.rules?.[side],
    may = OUTPUTS.map((q) => q.side).filter((side) => (!port || portOf(side) === port) && (!rule(side) || lets(p, side, item))),
    turn = (side: Output) => (rule(side) === item ? 0 : !rule(side) ? 1 : rule(side) === "overflow" ? 3 : 2);
  return may.sort((a, b) => turn(a) - turn(b))[0];
}
/**
 * The rule that an output gets from its first connection. That is the item, unless Any Undefined already sends it to others: a rule for the item would take
 * it from them. Then both outputs have Any Undefined and share it, if the new end takes all that this lets through.
 */
export function firstRule(plan: Plan, sources: Sources, p: Place, item: Item, to?: Place): Rule {
  const s = to && sources.get(to.source),
    shared = OUTPUTS.some(({ side }) => p.rules?.[side] === "undefined" && plan.links.some((l) => l.from === p.id && l.fromPort === portOf(side) && l.item === item)),
    others = sunkAt(plan, p.id).filter((i) => i !== item && !OUTPUTS.some(({ side }) => p.rules?.[side] === i));
  return shared && others.every((i) => s && takes(s, i)) ? "undefined" : item;
}
/** Why no output is for an item. */
export const whyClosed = (p: Place, item: Item, port?: string) => {
  const side = port && sideOf(port);
  return side
    ? `The ${nameOf(side)} of the Smart Splitter only lets ${ruleName(p.rules![side]!)} through.`
    : `No output of the Smart Splitter lets ${item.name} through. Change one in its details.`;
};
/** The connections that go away together: a general rule sends all its items on one belt. */
export function withBelt(plan: Plan, links: Joint[]): Joint[] {
  const all = new Set(links);
  for (const { from, fromPort, to } of links) {
    const p = plan.places.find((q) => q.id === from),
      side = p?.source === SMART ? sideOf(fromPort) : undefined;
    if (side && isGeneral(p!.rules?.[side])) for (const l of plan.links) if (l.from === from && l.fromPort === fromPort && l.to === to) all.add(l);
  }
  return [...all];
}
/** Take connections away. A belt for all that comes does not bring them back: what else it carries stays. */
export function disconnect(plan: Plan, links: Joint[]) {
  const gone = withBelt(plan, links);
  plan.links = plan.links.filter((l) => !gone.includes(l));
  if (plan.belts)
    plan.belts = plan.belts.filter(
      (b) => !gone.some((l) => l.from === b.from && l.to === b.to && (l.fromPort === b.fromPort || picksSides(plan.places.find((p) => p.id === b.from)?.source))),
    );
}
/** Send all that comes to a place on to another one, also while nothing comes yet. This gives a reason if that can't be. */
export function sendAll(plan: Plan, sources: Sources, from: Place, to: Place, port?: string, into?: string): string | undefined {
  const s = sources.get(from.source)!;
  let out = port ?? s.piece.ports.find((q) => q.out && ![...plan.links, ...(plan.belts ?? [])].some((l) => l.from === from.id && l.fromPort === q.id))?.id ?? s.piece.ports.find((q) => q.out)!.id; // prettier-ignore
  if (from.source === SMART) {
    const rule = (side: Output) => from.rules?.[side],
      side = port ? sideOf(port)! : (OUTPUTS.find((q) => !rule(q.side)) ?? OUTPUTS.find((q) => isGeneral(rule(q.side))))?.side;
    if (!side || (rule(side) && !isGeneral(rule(side)))) return "All outputs of the Smart Splitter are for other items. Change one in its details.";
    if (!rule(side)) from.rules = { ...from.rules, [side]: "any" };
    out = portOf(side);
  }
  const old = plan.belts ?? [],
    at = to.source === PRIORITY && inputFor(plan, to, { from: from.id, fromPort: out, to: to.id }, into);
  plan.belts = [...old.filter((l) => l.from !== from.id || l.to !== to.id), { id: newId(old), from: from.id, fromPort: out, to: to.id, ...(at && { toPort: at }) }];
  const full = whyFull(plan, from) ?? whyFull(plan, to);
  if (full) {
    plan.belts = old;
    return full;
  }
  sortSmart(plan, sources);
}
/**
 * Send to a place only what the others leave of some items, as the game does it: with a Smart Splitter where that output is for Overflow. One that is
 * there already does it, and a Conveyor Splitter becomes one. This gives a reason if that can't be.
 */
export function sendOverflow(plan: Plan, sources: Sources, from: Place, to: Place, items: Item[]): string | undefined {
  const goes = () => plan.links.filter((l) => l.from === from.id && l.to !== to.id && items.includes(l.item)),
    placeOf = (id: string) => plan.places.find((p) => p.id === id)!,
    /** The output for what is left over: the one that has that rule, or a free one. */
    sideFor = (p: Place) =>
      (
        OUTPUTS.find((q) => p.rules?.[q.side] === "overflow") ??
        OUTPUTS.find((q) => !p.rules?.[q.side] && !plan.links.some((l) => l.from === p.id && l.fromPort === portOf(q.side)))
      )?.side,
    finish = (p: Place, side: Output) => {
      disconnect(plan, plan.links.filter((l) => l.to === to.id && items.includes(l.item) && l.from === p.id)); // prettier-ignore
      p.rules = { ...p.rules, [side]: "overflow" };
      for (const item of items) {
        const bad = connect(plan, sources, p, to, item, { from: sources.get(p.source)!.piece.ports.find((q) => q.id === portOf(side))! });
        if (bad) return bad;
      }
    };
  const s = sources.get(to.source)!,
    no = items.find((i) => isSink(s) && !sinksIt(s, i));
  if (no) return whyNotSunk(no, s);
  if (!goes().length) {
    for (const item of items) {
      const bad = connect(plan, sources, from, to, item);
      if (bad) return bad;
    }
    return;
  }
  if (!sources.has(SMART)) sources.set(SMART, junctionSource(SMART));
  if (from.source === SPLITTER) {
    const all = [...plan.links, ...(plan.belts ?? [])].filter((l) => l.from === from.id),
      ends = [...new Set(all.map((l) => l.to))].sort((a, b) => +(a === to.id) - +(b === to.id));
    from.source = SMART;
    from.rules = Object.fromEntries(ends.map((id, i) => [OUTPUTS[i].side, id === to.id ? "overflow" : "any"]));
    for (const l of all) l.fromPort = portOf(OUTPUTS[ends.indexOf(l.to)].side);
    sortSmart(plan, sources);
    return;
  }
  disconnect(plan, plan.links.filter((l) => l.from === from.id && l.to === to.id && items.includes(l.item))); // prettier-ignore
  const next = new Set(goes().map((l) => l.to)),
    near = from.source === SMART ? from : next.size === 1 ? placeOf([...next][0]) : undefined,
    free = near?.source === SMART ? sideFor(near) : undefined;
  if (near && free) return finish(near, free);
  // One has an output for each of two items, beside that for what is left over.
  const some = items.filter((item) => goes().some((l) => l.item === item));
  for (let i = 0; i < some.length; i += 2) {
    const now = some.slice(i, i + 2),
      p: Place = { id: newId(plan.places), source: SMART, at: [...from.at], turns: 0, ...(from.in && { in: from.in }) };
    plan.places.push(p);
    now.forEach((item, k) => {
      const { side } = OUTPUTS[k];
      p.rules = { ...p.rules, [side]: item };
      for (const l of goes().filter((q) => q.item === item)) Object.assign(l, { from: p.id, fromPort: portOf(side) });
    });
    for (const item of now) {
      const bad = connect(plan, sources, from, p, item);
      if (bad) return bad;
    }
    const bad = sendOverflow(plan, sources, p, to, now);
    if (bad) return bad;
  }
  const others = items.filter((i) => !some.includes(i));
  return others.length ? sendOverflow(plan, sources, from, to, others) : undefined;
}
/** Give an output a rule, or none. What it is connected to stays, if it takes the new item. */
export function setRule(plan: Plan, sources: Sources, p: Place, side: Output, rule?: Rule, chosen = false) {
  const rest = (p.chosen ?? []).filter((q) => q !== side);
  // Any item is what an output has anyway.
  p.chosen = chosen && rule && rule !== "any" ? [...rest, side] : rest;
  if (!p.chosen.length) delete p.chosen;
  const port = portOf(side),
    old = plan.links.filter((l) => l.from === p.id && l.fromPort === port),
    belts = (plan.belts ?? []).filter((l) => l.from === p.id && l.fromPort === port);
  p.rules = { ...p.rules, [side]: rule };
  if (!rule) delete p.rules[side];
  if (rule && isGeneral(rule)) return sortSmart(plan, sources);
  plan.links = plan.links.filter((l) => !old.includes(l));
  if (belts.length) plan.belts = plan.belts!.filter((l) => !belts.includes(l));
  if (rule)
    for (const to of new Set([...old, ...belts].map((l) => l.to))) {
      const q = plan.places.find((o) => o.id === to)!,
        s = sources.get(q.source)!,
        was = [...old, ...belts].find((l) => l.to === to),
        into = takes(s, rule) && inputPort(plan, q, s, rule, { from: p.id, fromPort: port, to }, was?.toPort);
      if (into && !plan.links.some((l) => l.from === p.id && l.to === to && l.item === rule)) {
        const way = old.find((l) => l.to === to)?.way;
        plan.links.push({ id: newId(plan.links), from: p.id, fromPort: port, to, toPort: into.id, item: rule, ...(way && { way }) });
      }
    }
  sortSmart(plan, sources);
}
/** Make the connections as the rules say: an output with a general rule brings each item that comes in to all that is connected to it and takes the item. */
export function sortSmart(plan: Plan, sources: Sources) {
  const all = plan.places.filter((p) => p.source === SMART),
    belts = plan.belts ?? [];
  // What changes at one can change what comes to the next.
  for (let turn = 0, more = true; more && turn <= all.length + belts.length; turn++) {
    more = false;
    for (const belt of belts) {
      const [p, q] = [belt.from, belt.to].map((id) => plan.places.find((o) => o.id === id));
      if (!p || !q || p.source === SMART) continue;
      const s = sources.get(q.source)!,
        came = comesTo(plan, p),
        own = plan.links.filter((l) => l.from === p.id && l.to === q.id),
        // What does not come any more goes away, unless something behind it is for that.
        gone = own.filter((l) => !came.includes(l.item) && !plan.links.some((o) => o.from === q.id && o.item === l.item));
      for (const item of came) {
        const into = !own.some((l) => l.item === item) && takes(s, item) && inputPort(plan, q, s, item, belt);
        if (!into) continue;
        plan.links.push({ id: newId(plan.links), from: p.id, fromPort: belt.fromPort, to: q.id, toPort: into.id, item });
        more = true;
      }
      if (!gone.length) continue;
      plan.links = plan.links.filter((l) => !gone.includes(l));
      more = true;
    }
    for (const p of all) {
      const came = comesTo(plan, p);
      for (const { side } of OUTPUTS) {
        const port = portOf(side),
          own = () => plan.links.filter((l) => l.from === p.id && l.fromPort === port),
          items = new Set(own().map((l) => l.item)),
          all = belts.filter((l) => l.from === p.id && l.fromPort === port).map((l) => l.to);
        if (!items.size && !all.length) {
          // Without a connection, it is for any item again, unless the person chose what it lets through.
          const rule = p.rules?.[side];
          if (!rule || p.chosen?.includes(side) || (!isGeneral(rule) && p.sends?.get(rule))) continue;
          p.rules = { ...p.rules };
          delete p.rules[side];
          continue;
        }
        // A plan from outside can have connections without a rule.
        if (!p.rules?.[side]) p.rules = { ...p.rules, [side]: items.size === 1 ? [...items][0] : "any" };
        if (isGeneral(p.rules![side]))
          for (const to of new Set([...own().map((l) => l.to), ...all])) {
            const q = plan.places.find((o) => o.id === to),
              s = q && sources.get(q.source);
            if (!s) continue;
            for (const item of came) {
              if (!lets(p, side, item) || !takes(s, item) || plan.links.some((l) => l.from === p.id && l.to === to && l.item === item)) continue;
              const into = inputPort(plan, q, s, item, { from: p.id, fromPort: port, to });
              if (!into) continue;
              plan.links.push({ id: newId(plan.links), from: p.id, fromPort: port, to, toPort: into.id, item });
              more = true;
            }
          }
        // What takes any item does not wait for one that does not come any more. A machine still shows what it needs.
        const gone = own().filter(
          (l) =>
            !lets(p, side, l.item) ||
            (isGeneral(p.rules![side]) &&
              !came.includes(l.item) &&
              isSink(sources.get(plan.places.find((q) => q.id === l.to)?.source ?? "")) &&
              own().some((q) => q.to === l.to && came.includes(q.item))),
        );
        if (!gone.length) continue;
        plan.links = plan.links.filter((l) => !gone.includes(l));
        more = true;
      }
    }
  }
  setSides(plan);
}
/** The blueprint with the rules, which the model shows as signs at the outputs. */
export const withRules = (factory: Factory, rules: Rules = {}) =>
  withChanged(factory, SmartSplitter, { left: rules.left ?? "none", center: rules.center ?? "none", right: rules.right ?? "none" });

/** What stops a Smart Splitter, or sends too much to one of its outputs. */
export function smartProblems(
  plan: Plan,
  sources: Sources,
  flows: Record<string, number>,
  short: Set<string>,
  placeName: (id: string) => string,
): { place: string; text: string }[] {
  return plan.places
    .filter((p) => p.source === SMART)
    .flatMap((p) => {
      const came = sunkAt(plan, p.id),
        linksOf = (side: Output, item?: Item) => plan.links.filter((l) => l.from === p.id && l.fromPort === portOf(side) && (!item || l.item === item)),
        say = (text: string) => [{ place: p.id, text }];
      if (!plan.links.some((l) => l.from === p.id)) return [];
      for (const item of came) {
        const open = OUTPUTS.map((q) => q.side).filter((side) => lets(p, side, item)),
          // Overflow is only for what the others do not take.
          usual = open.filter((side) => p.rules![side] !== "overflow"),
          name = item.name;
        if (p.sends?.get(item)) continue;
        if (!open.length) return say(`No output is for ${name}. Set one to ${name} or Any Undefined.`);
        for (const side of usual.length ? usual : open) {
          const to = [...new Set(linksOf(side).map((l) => l.to))].find((id) => !linksOf(side, item).some((l) => l.to === id));
          if (to) return say(`${name} can block the ${nameOf(side)}, because ${placeName(to)} does not take it.`);
        }
        if (!open.some((side) => linksOf(side, item).length)) return say(`The ${nameOf(open[0])} for ${name} is not connected.`);
        const flow = (side: Output) => linksOf(side, item).reduce((sum, l) => sum + (flows[l.id] ?? 0), 0),
          greedy = usual.filter((side) => linksOf(side, item).some((l) => takesAll(plan, sources, l))).sort((a, b) => flow(a) - flow(b))[0],
          less = greedy && short.has(`${p.id} ${item}`) && open.find((side) => side !== greedy && !linksOf(side, item).some((l) => takesAll(plan, sources, l)) && flow(side) > (usual.includes(side) ? flow(greedy) : 0) + 0.01); // prettier-ignore
        if (less)
          return say(
            `The ${nameOf(greedy)} takes too much ${name}, so the ${nameOf(less)} does not get its ${numberFormat(flow(less))}${item.unit}. ` +
              (usual.includes(less) ? `Set the ${nameOf(greedy)} to Overflow.` : `Set the ${nameOf(less)} to ${name}, and the ${nameOf(greedy)} to Overflow.`),
          );
      }
      return [];
    });
}
