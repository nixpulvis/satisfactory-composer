// What a person can add, and the order in which each list shows it: the one of Add, and the one at the end of a connection.
import { Item } from "satisfactory-engine/factory";
import type { Facts, Group } from "./chooser";
import type { Source } from "./plan";
import type { Unlockable } from "./unlocks";

export const MACHINERY = "Machines",
  ALTERNATES = "Machines, with alternate recipes",
  LOGISTICS = "Logistics",
  BLUEPRINTS = "Blueprints",
  /** They are in no list for an item, because a new one is empty. */
  OUTPOSTS = "Outposts";
const EXAMPLE = "Example: the blueprint guide",
  /** All lists have this order, and these headings. The part is the tab in Add. */
  KINDS = {
    mine: { part: MACHINERY, title: "Extractors", icon: "MinerMk1" },
    machine: { part: MACHINERY, title: MACHINERY },
    alternate: { part: ALTERNATES, title: ALTERNATES },
    // All that has no recipe.
    sink: { part: LOGISTICS, title: "Sinks and storage" },
    elevator: { part: LOGISTICS, title: "Project Assembly" },
    own: { part: BLUEPRINTS, title: "Your blueprints" },
    example: { part: BLUEPRINTS, title: EXAMPLE },
    exampleAlternate: { part: BLUEPRINTS, title: EXAMPLE + ", with alternate recipes" },
  };

export interface Offer {
  kind: keyof typeof KINDS;
  /** A heading in place of the one of its kind. */
  title?: string;
  /** The building of that heading. */
  building?: string;
  name: string;
  /** The item or the building of its icon. Only when it is necessary, as source. */
  icon(): string | undefined;
  /** More words to find it with, such as its products. */
  words: string;
  facts(): Facts;
  /** What it makes, its main product first, if that is known without its blueprint. */
  makes?: Item[];
  /** What it needs, if that is known without its blueprint. */
  needs?: Item[];
  /** Only when it is necessary, because it takes time to read a blueprint. */
  source(): Source;
  /** What it is at the end of a connection for an item, which goes there or comes from there. Nothing, if it does not fit. */
  forItem(item: Item, out: boolean): Offer | undefined;
  /** What a person has to unlock for it. Without this, the source says it. */
  parts?: Unlockable[];
  /** Its place between the others of its kind that fit an item. */
  order?: Order;
}
/** The first one that is different counts, and the lower one comes first. */
export type Order = (number | string)[];
export function compare(a: Order, b: Order) {
  const i = a.findIndex((v, n) => v !== b[n]),
    [v, w] = [a[i], b[i]];
  return i < 0 ? 0 : typeof v === "number" ? v - (w as number) : v.localeCompare(w as string);
}

/** What of a list fits at the end of a connection for an item. Each list for a known item comes from here. */
export const offersFor = (offers: Offer[], item: Item, out: boolean) =>
  Object.keys(KINDS).flatMap((kind) =>
    offers
      .filter((o) => o.kind === kind)
      .flatMap((o) => o.forItem(item, out) ?? [])
      .sort((a, b) => compare(a.order ?? [], b.order ?? [])),
  );

/** The groups of a list. */
export function groupsOf<O extends Offer>(offers: O[], run: (offer: O) => void): Group[] {
  return Object.entries<{ part: string; title: string; icon?: string }>(KINDS).flatMap(([kind, { part, title, icon }]) => {
    const all = offers.filter((o) => o.kind === kind),
      titleOf = (o: O) => o.title ?? title;
    return [...new Set(all.map(titleOf))].map((title) => ({
      part,
      title,
      icon: all.find((o) => titleOf(o) === title)!.building ?? icon,
      choices: all.filter((o) => titleOf(o) === title).map((o) => ({ name: o.name, icon: () => o.icon(), words: o.words, facts: () => o.facts(), run: () => run(o) })),
    }));
  });
}
