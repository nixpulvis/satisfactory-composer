// What a person can add, and the order in which each list shows it: the one of Add, and the one at the end of a connection.
import type { Facts, Group } from "./chooser";
import type { Source } from "./plan";

export const MACHINERY = "Machines",
  ALTERNATES = "Machines, with alternate recipes",
  BLUEPRINTS = "Blueprints";
const EXAMPLE = "Example: the blueprint guide",
  /** All lists have this order, and these headings. The part is the tab in Add. */
  KINDS = {
    mine: { part: MACHINERY, title: "Extractors" },
    machine: { part: MACHINERY, title: MACHINERY },
    sink: { part: MACHINERY, title: "Sinks and storage" },
    alternate: { part: ALTERNATES, title: ALTERNATES },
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
  makes?: string[];
  /** What it needs, if that is known without its blueprint. */
  needs?: string[];
  /** Only when it is necessary, because it takes time to read a blueprint. */
  source(): Source;
}

/** The groups of a list, with the offers that have this text. */
export function groupsOf<O extends Offer>(offers: O[], text: string, run: (offer: O) => void): Group[] {
  const found = offers.filter((o) => `${o.name}\n${o.words}`.toLowerCase().includes(text));
  return Object.entries(KINDS).flatMap(([kind, { part, title }]) => {
    const all = found.filter((o) => o.kind === kind),
      titleOf = (o: O) => o.title ?? title;
    return [...new Set(all.map(titleOf))].map((title) => ({
      part,
      title,
      choices: all.filter((o) => titleOf(o) === title).map((o) => ({ name: o.name, facts: () => o.facts(), run: () => run(o) })),
    }));
  });
}
