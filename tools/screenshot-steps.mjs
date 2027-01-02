/**
 * What screenshots.mjs does on the page. The same steps run in two versions of the app, thus they find each thing by the name that a person sees or a
 * screen reader says, and never by an id or a class.
 */
import path from "node:path";

const touch = { isMobile: true, hasTouch: true };
export const SIZES = {
  wide: { width: 1400, height: 900 },
  /** All of the details are in sight. */
  tall: { width: 1400, height: 1700 },
  tablet: { width: 760, height: 900, hasTouch: true },
  phone: { width: 360, height: 640, ...touch },
  /** A phone on its side. */
  low: { width: 740, height: 360, ...touch },
};
const ALL = ["wide", "tablet", "phone", "low"];

/** What a person does, each time until the page stands still again. */
const handsOf = ({ page, still }) => {
  const button = (name, exact = true) => page.getByRole("button", { name, exact }).filter({ visible: true }).first(),
    then = async (f) => (await f, still());
  return {
    button,
    sees: (name) => button(name).isVisible(),
    press: (name, options) => then(button(name).click(options)),
    /** The title of a card opens its details with a right click. */
    details: (name) => then(button(name, false).click({ button: "right" })),
    /** The same for what is not a button, or has no name of its own. */
    click: (what) => then(what.click()),
    hover: (what) => then(what.hover()),
    key: (k) => then(page.keyboard.press(k)),
    type: (text) => then(page.keyboard.type(text)),
    /** Press on something, and hold it after a move by this much. */
    drag: async (what, dx, dy) => {
      const q = await what.boundingBox(),
        [x, y] = [q.x + q.width / 2, q.y + q.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 5 });
      await still();
    },
    drop: () => then(page.mouse.up()),
  };
};

/** The name of the open plan or outpost, at the top left of the views. A press opens its details. */
const place = (page) => page.getByRole("navigation", { name: "Where you are" }).getByRole("button").last();

const ORE = "Desc_OreIron",
  INGOT = "Desc_IronIngot",
  COPPER_ORE = "Desc_OreCopper",
  COPPER = "Desc_CopperIngot",
  BIOMASS = "Desc_GenericBiomass";
const at = (id, source, x, y, more) => ({ id, source, x: x * 60, y: 0, z: y * 60, turn: 0, node: [x * 330, y * 230], ...more }),
  link = (from, to, item, more) => ({ id: `${from} ${to}`, from, fromPort: "", to, toPort: "", item, ...more });
/** One of each kind, with numbers that hold something back, signs, a mix, a lock and standby. */
const EVERY = {
  composer: 1,
  drawn: true,
  outposts: [
    { id: "works", name: "Copper Works", node: [660, 230], rates: { in: { [COPPER_ORE]: 120 }, out: { [COPPER]: 45 } } },
    { id: "store", name: "Store", node: [990, 690], rates: { in: { [INGOT]: 1 } }, signs: { [`in ${INGOT}`]: ">" } },
    { id: "later", name: "Later", node: [990, 920], standby: true },
  ],
  places: [
    at("copper", `mine:${COPPER_ORE} normal MinerMk2`, 0, 0),
    at("ingots", "machine:Recipe_IngotCopper", 1, 0, { in: "works" }),
    at("box", "storage", 2, 0, { fills: { [COPPER]: 15 }, asks: { [COPPER]: 45 } }),
    at("sink", "sink", 3, 0, { points: 180 }),
    at("iron", `mine:${ORE} normal MinerMk2`, 0, 2, { limit: 1 }),
    at("smelter", "machine:Recipe_IngotIron", 1, 2, { goal: { item: INGOT, rate: 120 }, limit: 4, clock: 2.5 }),
    at("plates", "machine:Recipe_IronPlate", 2, 2, { clock: 1, signs: { clock: "=" } }),
    at("rods", "machine:Recipe_IronRod", 2, 3, { limit: 2, goal: { item: "Desc_IronRod", rate: 100 } }),
    at("elevator", "elevator 1", 3, 2, { minutes: 480 }),
    at("plating", "machine:Recipe_SpaceElevatorPart_1", 2, 4),
    at("kept", "storage", 0, 0, { in: "store" }),
    at("depot", "depot", 1, 0, { in: "store" }),
    at("spare", "storage", 0, 0, { in: "later" }),
    at("wood", "machine:Recipe_Biomass_Wood", 0, 5),
    at("leaves", "machine:Recipe_Biomass_Leaves", 0, 6),
    at("biofuel", "machine:Recipe_Biofuel", 1, 5, { goal: { item: "Desc_Biofuel", rate: 100 }, mix: { [BIOMASS]: { "leaves biofuel": 0.5 } } }),
  ],
  links: [
    link("copper", "ingots", COPPER_ORE),
    link("ingots", "box", COPPER),
    link("box", "sink", COPPER),
    link("iron", "smelter", ORE),
    link("smelter", "plates", INGOT),
    link("smelter", "rods", INGOT),
    link("smelter", "kept", INGOT),
    link("kept", "depot", INGOT),
    link("smelter", "spare", INGOT),
    link("plates", "plating", "Desc_IronPlate"),
    link("plating", "elevator", "Desc_SpaceElevatorPart_1"),
    link("wood", "biofuel", BIOMASS),
    link("leaves", "biofuel", BIOMASS),
  ],
};

export const STORIES = [
  {
    name: "example",
    sizes: ALL,
    async steps(on) {
      const { shot } = on,
        { sees, press, details } = handsOf(on);
      await shot("start");
      await press("Open the example");
      await shot("example");
      await press("Graph");
      await shot("graph");
      await details("Stator Assembler");
      await shot("blueprint");
      await press("Build");
      await shot("blueprint, build");
      for (const size of ["Minimize", "Maximize"])
        if (await sees(size)) {
          await press(size);
          await shot(`details, ${size}`);
          await press("Restore");
        }
      await press("Close");
      await details("Steel Works");
      await shot("outpost");
      await press("Open Steel Works");
      await shot("inside");
      await press("3D");
      await press("Top");
      await shot("3D from the top");
      await press("Labels");
      await shot("3D with labels");
    },
  },
  {
    name: "plan",
    sizes: ["tall", "phone"],
    async steps(on) {
      const { page, shot } = on,
        { press, click, key } = handsOf(on);
      await press("Open the example");
      await click(place(page));
      await shot("plan");
      await press("Build");
      await shot("plan, build");
      await press("Plan");
      for (const fold of await page.getByRole("region", { name: "Details" }).locator("summary").all()) if (await fold.isVisible()) await click(fold);
      await shot("plan, unfolded");
      await key("Escape");
    },
  },
  {
    name: "add",
    sizes: ALL,
    async steps(on) {
      const { page, shot } = on,
        { press, click, key, type } = handsOf(on);
      await press("Open the example");
      await press("Add");
      await shot("list");
      const tabs = page.getByRole("dialog").getByRole("group").first().getByRole("button");
      for (let i = 1; i < (await tabs.count()); i++) {
        await click(tabs.nth(i));
        await shot(`list, tab ${i + 1}`);
      }
      await type("iron");
      await shot("search");
      await key("ArrowDown");
      await shot("search, next");
      await type("xyz");
      await shot("search, nothing");
    },
  },
  {
    name: "numbers",
    sizes: ["tall", "phone"],
    plan: EVERY,
    async steps(on) {
      const { page, size, shot } = on,
        { button, sees, press, click, details, drag, drop } = handsOf(on);
      await press("Graph");
      if (await sees("Show all")) await press("Show all");
      await shot("graph");
      if (size === "phone") {
        await details("Smelter: Iron Ingot");
        await shot("machine");
        return;
      }
      for (const name of [
        "Copper Ore Mine",
        "Storage Container",
        "AWESOME Sink",
        "Iron Ore Mine",
        "Smelter: Iron Ingot",
        "Constructor: Iron Rod",
        "Space Elevator",
        "Constructor: Solid Biofuel",
        "Copper Works",
        "Later",
      ]) {
        await details(name);
        await shot(name);
      }
      await press("Close");
      await click(place(page));
      await shot("plan");
      await press("Close");
      await drag(button("Drag to choose where the Copper Ore goes"), 40, 300);
      await drop();
      await shot("list with the cards to connect to");
    },
  },
  {
    name: "states",
    sizes: ["tall"],
    plan: EVERY,
    async steps(on) {
      const { page, shot } = on,
        { press, click, details, hover, key } = handsOf(on);
      await press("Graph");
      await details("Smelter: Iron Ingot");
      await key("l");
      await shot("locked");
      await key("l");
      await key("s");
      await shot("standby");
      await key("s");
      await page.getByRole("spinbutton", { name: "Clock" }).fill("9999");
      await key("Tab");
      await shot("a number that is not possible");
      await hover(page.getByRole("combobox", { name: "At most, exactly or at least" }).first());
      await shot("mouse on a sign");
      await page.getByRole("combobox", { name: "At most, exactly or at least" }).first().focus();
      await shot("sign with the focus");
      await press("Build");
      await press("Smelter: Iron Ingot: One more is built");
      await shot("built");
      await press("Plan");
      await details("Storage Container");
      await key("f");
      await shot("full");
      await press("Open Copper Works");
      await shot("inside");
      await details("Input");
      await shot("input of the outpost");
      await key("ControlOrMeta+a");
      await shot("all chosen");
      await key("Escape");
      await click(page.getByRole("navigation", { name: "Where you are" }).getByRole("button").first());
      await press("Open Store");
      await shot("inside, without outputs");
    },
  },
  {
    name: "outposts",
    sizes: ["tall"],
    plan: EVERY,
    async steps(on) {
      const { page, shot } = on,
        { press, click, hover, key, type } = handsOf(on),
        /** Press the first row of the list that opens with Add. */
        add = async (text) => {
          await press("Add");
          await type(text);
          await key("ArrowDown");
          await key("Enter");
        };
      await press("Graph");
      await add("coal generator");
      await press(/Details$/);
      await shot("generator");
      await press("Open Copper Works");
      await press("Add");
      await press("Outposts");
      await shot("list of outposts");
      await press(/^New outpost/);
      await press("Add");
      await shot("list with an outpost in another one");
      await type("copper");
      await shot("search for an outpost");
      await key("Escape");
      await press(/^Open Outpost/);
      await shot("empty outpost");
      await click(place(page));
      await hover(page.getByRole("textbox", { name: "Title of the outpost" }));
      await shot("mouse on the title");
      await click(page.getByRole("textbox", { name: "Title of the outpost" }));
      await shot("title with the focus");
    },
  },
  {
    name: "blueprint",
    sizes: ["tall"],
    async steps(on) {
      const { page, shot } = on,
        { button, press, details, hover, key, drag, drop } = handsOf(on);
      await press("Open the example");
      await press("Graph");
      await details("Rotor Assembler");
      await hover(button("What this needs"));
      await shot("text about the layout");
      await page.getByRole("spinbutton", { name: "Clock" }).fill("250");
      await key("Tab");
      await press("Build");
      await hover(button("What the rows mean"));
      await shot("blueprint changes");
      await press("Plan");
      await page.getByRole("spinbutton", { name: "Rows" }).fill("2");
      await key("Tab");
      await shot("own number of rows");
      await press("Close");
      await drag(button("Rotor Assembler"), -250, 95);
      await shot("drag a card on an outpost");
      await drop();
      await shot("in the outpost");
      await page.evaluate(() => document.body.dispatchEvent(new DragEvent("dragover", { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true })));
      await shot("drag a file on the page");
    },
  },
  {
    name: "dialogs",
    sizes: ["wide", "phone"],
    async steps(on) {
      const { page, size, shot } = on,
        { button, sees, press, click, hover, key } = handsOf(on);
      await press("Open the example");
      await press("App info");
      await shot("info");
      await key("Escape");
      await press("Share plan");
      await shot("share");
      await key("Escape");
      await press("Close Plan 1");
      await shot("close");
      await key("Escape");
      if (await sees("Reflow settings")) {
        await press("Reflow settings");
        await shot("reflow settings");
        await page.getByRole("checkbox", { name: "Disable reflow" }).check();
        await shot("reflow disabled");
        await key("Escape");
      }
      for (let i = 0; i < 3; i++) await press("New plan");
      await shot("plans");
      await hover(button("New plan with only Tier 0 unlocked"));
      await shot("mouse on Start");
      await press("New plan with only Tier 0 unlocked");
      await click(place(page));
      await shot("little unlocked");
      await press("Close");
      await press("Add");
      await shot("list with little unlocked");
      if (size === "phone") return;
      await key("Escape");
      await press("Plan 1");
      await press("Add");
      await page
        .getByRole("dialog")
        .getByLabel("Files")
        .first()
        .setInputFiles(path.join(import.meta.dirname, "../test/fixtures/My Plant.sbp"));
      await shot("list with an own blueprint");
      await press(/^My Plant/);
      await press("Share plan");
      await shot("share with an own blueprint");
    },
  },
  {
    name: "mouse",
    sizes: ["wide"],
    async steps(on) {
      const { page, shot } = on,
        { button, press, details, hover, key, drag, drop } = handsOf(on);
      await key("Tab");
      await shot("focus in the top bar");
      for (let i = 0; i < 3; i++) await key("Tab");
      await shot("focus on a tab");
      await press("Open the example");
      await key("Tab");
      await shot("focus");
      await page.getByLabel("Open plan").setInputFiles({ name: "broken.sfcpl", mimeType: "", buffer: Buffer.from("{") });
      await shot("error");
      await press("New plan");
      await drag(button("Plan 2"), -60, 0);
      await shot("drag a tab");
      await drop();
      await page.getByRole("button", { name: "Plan 2", exact: true }).dblclick();
      await shot("rename a tab");
      await key("Escape");
      await press("Plan 1");
      await hover(page.getByRole("separator", { name: "Size of the graph" }));
      await shot("on the line between the views");
      await press("Graph");
      const goes = button("Drag to choose where the Iron Ore goes");
      await hover(goes);
      await shot("on an output");
      await drag(goes, 300, 200);
      await shot("drag an output");
      await drop();
      await shot("list at the end of a drag");
      await key("Escape");
      await drag(button("Rotor Assembler"), 0, 250);
      await shot("drag a card");
      await drop();
      await shot("after the drag");
      await details("Steel Works");
      await hover(button("Disconnect", false));
      await shot("on Disconnect");
      await press("Close");
      await page.mouse.move(700, 700);
      await page.keyboard.down("Shift");
      await page.mouse.down();
      await page.mouse.move(300, 300, { steps: 5 });
      await shot("box around cards");
      await drop();
      await page.keyboard.up("Shift");
      await shot("several chosen");
      await press(/Details$/);
      await shot("details of several");
    },
  },
  {
    name: "touch",
    sizes: ["phone"],
    async steps(on) {
      const { page, shot } = on,
        { press, details, hover, drag, drop } = handsOf(on);
      await press("Open the example");
      await details("Stator Assembler");
      const grip = page.getByRole("separator", { name: "Size of the details" });
      await hover(grip);
      await shot("on the handle of the details");
      await drag(grip, 0, -150);
      await drop();
      await shot("taller details");
      await press("Close");
      await press("Undo");
      await shot("undone");
    },
  },
];
