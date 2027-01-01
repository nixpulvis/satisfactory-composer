// What a person can add, and the order in which each list shows it: the one of Add, and the one at the end of a connection.
import { Item } from "satisfactory-engine/factory";
import type { Facts, Group } from "./chooser";
import type { Source } from "./plan";

export const MACHINERY = "Machines",
  ALTERNATES = "Machines, with alternate recipes",
  LOGISTICS = "Logistics",
  BLUEPRINTS = "Blueprints";
const EXAMPLE = "Example: the blueprint guide",
  /** All lists have this order, and these headings. The part is the tab in Add. */
  KINDS = {
    mine: { part: MACHINERY, title: "Extractors" },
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
  name: string;
  /** More words to find it with, such as its products. */
  words: string;
  facts(): Facts;
  /** What it makes, its main product first, if that is known without its blueprint. */
  makes?: Item[];
  /** What it needs, if that is known without its blueprint. */
  needs?: Item[];
  /** Only when it is necessary, because it takes time to read a blueprint. */
  source(): Source;
}

/** The groups of a list. */
export function groupsOf<O extends Offer>(offers: O[], run: (offer: O) => void): Group[] {
  return Object.entries(KINDS).flatMap(([kind, { part, title }]) => {
    const all = offers.filter((o) => o.kind === kind),
      titleOf = (o: O) => o.title ?? title;
    return [...new Set(all.map(titleOf))].map((title) => ({
      part,
      title,
      choices: all.filter((o) => titleOf(o) === title).map((o) => ({ name: o.name, words: o.words, facts: () => o.facts(), run: () => run(o) })),
    }));
  });
}
