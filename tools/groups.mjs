/**
 * The groups of the visits in browser-test.mjs. On GitHub each group runs on a computer of its own, all at the same time, thus each one should
 * take about as long as the others. A visit that is in none of these lists runs in the group "page".
 */
const GROUPS = {
  /** Outposts, with their inputs and outputs. */
  outposts: ["outposts", "your outposts", "pull an outpost", "empty outpost", "outputs", "inputs", "more inputs", "inside", "waiting", "rate", "rate, exactly"],
  /** The numbers that a person sets, and the details that show them. */
  numbers: ["machine inputs", "details", "details open at the top", "sections", "every", "impossible", "signs", "lock", "built", "standby", "mix", "sloops"],
  /** Containers, depots, sinks and the Space Elevator. */
  storage: [
    "storage",
    "more",
    "mixed",
    "any item",
    "empty",
    "full",
    "full storage",
    "full belt",
    "even parts",
    "evenly",
    "use up",
    "sinks",
    "points",
    "constraints of a sink",
    "elevator",
  ],
  /** Mines and machines, and the belts and pipes between them. */
  machines: [
    "machines",
    "power",
    "mines",
    "wells",
    "junctions",
    "smart",
    "priority",
    "max belt",
    "unlocks",
    "slow",
    "shared",
    "row",
    "rows",
    "ends",
    "overlap",
    "pipes",
    "icons",
    "beside",
    "loop",
  ],
  /** Where things stand, in the graph and in 3D. */
  layout: ["layout", "reflow one", "stays", "room", "busy", "busy without a worker", "model", "both views", "last view", "slide on a computer", "slide on a phone"],
};
const REST = "page";

export const names = [...Object.keys(GROUPS), REST];
export const groupOf = (visit) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(visit)) ?? REST;
