// The factory as a graph: a card for each blueprint, with its inputs on the left and its outputs on the right.
// It knows only what it draws. The page says what a drop or a press does.
import { Item } from "satisfactory-engine/factory";
import { along } from "satisfactory-engine/model";
import { bent, el, follow, isRight, noMenu, padlock, pullLine, svg } from "./dom";
import { iconOf } from "./icons";
import { CARD } from "./plan";
import { labelsOf, wideOf, wiresOf } from "./wires";

export interface Side {
  item?: Item;
  name: string;
  /** The text of the rate. */
  rate: string;
  /** The person set this rate. If it makes less than that, this is the text of what the person set. */
  set?: boolean | string;
  /** Why the rate that the person set is too low. */
  held?: string;
  fluid: boolean;
  joined: boolean;
  /** Nothing can connect here, such as at the power of a generator. */
  free?: boolean;
  /** An input or an output that can carry several items, or that has the same item as another one. */
  port?: string;
  /** More about it than its name says. */
  hint?: string;
}
export interface Card {
  id: string;
  /** A mine is a machine too. A part is a machine in a blueprint: it only shows what is there. A gate stands for what is outside the open outpost. It stays where it is. */
  kind: "blueprint" | "machine" | "part" | "outpost" | "gate" | "sink";
  /** The color of an outpost. */
  color?: string;
  title: string;
  x: number;
  y: number;
  /** The width of the card, and the height of its title. Without them, those of all cards. */
  w?: number;
  head?: number;
  h: number;
  count: string;
  /** How fast its copies are. */
  speed?: string;
  /** How much a container keeps to fill it. If that is less than the person set, set is the text of what the person set. */
  fill?: { rate: string; set?: string };
  /** How much of it the person built. */
  built?: string;
  /** Which of the two the person set. If the copies don't need all of the speed that is set, it is a text of its own. */
  set?: { count: boolean | string; speed: boolean | string };
  /** Why the limit is too low. */
  held?: string;
  warn?: string;
  inputs: Side[];
  outputs: Side[];
  /** Its connections come from a file, thus a person can't change them. */
  fixed?: boolean;
  /** It makes nothing, because the person put it on standby. */
  standby?: boolean;
  /** It is locked at the numbers that it has. */
  locked?: boolean;
  /** The part of the time that its copies work, if they have to wait, and why. */
  efficiency?: { text: string; why: string };
  /** The plan has only its name, thus there is nothing to open. */
  missing?: boolean;
  /** What shows in place of the inputs and outputs while there are none. */
  empty?: string;
  /** A sink also takes items that it does not have yet, and so do an outpost and its output. */
  accepts?(item: Item): boolean;
  /** A container also gives items that nothing brings to it yet, and so does the input of an outpost. */
  gives?(item: Item): boolean;
}
export interface Wire {
  id: string;
  from: string;
  to: string;
  item?: Item;
  /** What it carries. It shows only if the card does not say the same. */
  text: string;
  idle: boolean;
  /** The output where it starts, and the input where it ends, if the card has them by their ports. */
  port?: string;
  toPort?: string;
}
export interface End {
  id: string;
  /** Without a text, it is the input of a sink for any item that it takes. */
  item?: Item;
  out: boolean;
  /** The input or the output, if the card has them by their ports. */
  port?: string;
}
export interface Spot {
  /** On the window. */
  at: [number, number];
  /** On the graph. */
  to: [number, number];
}
export interface GraphActions {
  choose(ids: string[]): void;
  chooseWire(id: string): void;
  /** A right click on a card. */
  details(id: string): void;
  /** A right click on a connection. */
  cut(id: string): void;
  move(cards: { id: string; x: number; y: number }[]): void;
  /** The person let go of cards on an outpost. */
  into(ids: string[], outpost: string): void;
  open(id: string): void;
  /** The person let go of a connection on a card, and maybe on the input or output of this item. */
  join(end: End, id: string, at: [number, number], item?: Item, port?: string): void;
  /** The person let go of a connection where nothing is, or pressed an input or an output. */
  pull(end: End, spot: Spot): void;
  /** Add a blueprint here. */
  add(spot: Spot): void;
  /** The room that the buttons above the cards need. */
  above(): number;
  /** What gives the views their size, without the details. While it is the same, the graph keeps its zoom. */
  frame(): string;
}

/** Blueprints and outposts have something inside to open. Thus they have a second line around them, each kind in its color. */
const opens = (c?: Card) => c?.kind === "outpost" || c?.kind === "blueprint",
  /** The line around a card. */
  edge = (two: boolean) => {
    const s = svg("svg", { class: "edge", "aria-hidden": "true" });
    s.append(svg("rect", {}), ...(two ? [svg("rect", { class: "outer" })] : []));
    return s;
  },
  inputY = (i: number, head = CARD.head) => head + CARD.row * (i + 0.5),
  widthOf = (c: Card) => c.w ?? CARD.w;

export function createGraph(box: HTMLElement, act: GraphActions) {
  const wires = svg("svg", { class: "wires" }),
    layer = el("div", { className: "layer" }),
    dots = el("canvas", { className: "dots" });
  layer.append(wires);
  box.append(dots, layer);
  let cards: Card[] = [],
    links: Wire[] = [],
    X = 0,
    Y = 0,
    K = 1,
    /** The person has not moved the view, thus it shows all cards. */
    whole = true,
    /** The size of the graph without the details, what gave it that size, and the space that the cards took when it last showed all of them. */
    base = { size: [0, 0], frame: "", cards: "" },
    /** The last size of the graph, and how far the cards slid to the left and up because of the details. */
    last = [0, 0],
    slid = [0, 0],
    /** The last cards have a new one. */
    added = false,
    chosen: string[] = [];
  const nodes = new Map<string, HTMLElement>(),
    card = (id: string) => cards.find((c) => c.id === id)!;

  /** Where the graph starts in its box, on a full pixel of the screen. The cards and the dots both start there. */
  const start = () => {
    const { left, top } = box.getBoundingClientRect(),
      onPixel = (v: number, from: number) => Math.round((v + from) * devicePixelRatio) / devicePixelRatio - from;
    return [onPixel(X, left), onPixel(Y, top)];
  };
  const size = () => [box.clientWidth, box.clientHeight],
    /** The details take nothing from the graph. */
    full = () => base.size.join() === size().join(),
    /** The space that the cards take. */
    space = (of = cards) => [Math.min(...of.map((c) => c.x)), Math.min(...of.map((c) => c.y)), Math.max(...of.map((c) => c.x + widthOf(c))), Math.max(...of.map((c) => c.y + c.h))],
    ends = () => space().join(),
    /** The lengths of a graph of this size across and down, without the buttons above and below the cards. */
    rooms = ([w, h]: number[]) => [w, h - act.above() - 52];
  /** The zoom that the cards have now. */
  let settled = "";
  /**
   * The dots keep their places among the cards. They are not a CSS background, because browsers move each tile of one to a full pixel.
   * With a smaller view, every second dot goes away little by little before the dots come too near to each other.
   */
  const drawDots = () => {
      const [w, h, d] = [box.clientWidth, box.clientHeight, devicePixelRatio],
        [X, Y] = start(),
        [W, H] = [Math.round(w * d), Math.round(h * d)];
      if (dots.width !== W) dots.width = W;
      if (dots.height !== H) dots.height = H;
      if (!W || !H) return;
      const g = dots.getContext("2d")!;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = getComputedStyle(dots).color;
      let gap = 28 * K;
      while (gap < 10) gap *= 2;
      const [i0, j0] = [Math.floor(-X / gap), Math.floor(-Y / gap)],
        [i1, j1] = [Math.ceil((w - X) / gap), Math.ceil((h - Y) / gap)];
      // First the dots that also stay in a smaller view, then the ones between them.
      for (const stay of [true, false]) {
        g.globalAlpha = stay ? 1 : Math.min(1, gap / 5 - 2);
        g.beginPath();
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            if (!(i % 2 || j % 2) !== stay) continue;
            const [x, y] = [X + i * gap, Y + j * gap];
            g.moveTo(x + 1.25, y);
            g.arc(x, y, 1.25, 0, 2 * Math.PI);
          }
        g.fill();
      }
    },
    /** The nearest length on the screen with full pixels, for a length in the graph. */
    onScreen = (v: number) => Math.round(v * K * devicePixelRatio) / devicePixelRatio,
    /**
     * A card stands on full pixels of the screen, and so does its edge. Between two pixels, a thin line is blurred, or some of its sides go away.
     * The browser rounds the size of a card before the zoom, but not a shape in SVG, thus the edge is one. All this moves a card by less than one
     * pixel, and only on the screen.
     */
    settle = (c: Card) => {
      const n = nodes.get(c.id)!,
        [w, h] = [onScreen(widthOf(c)), onScreen(c.h)],
        edge = n.querySelector<SVGElement>(".edge")!;
      edge.style.setProperty("--w", w / K + "px");
      edge.style.setProperty("--h", h / K + "px");
      // The card itself ends below its edge.
      n.style.width = Math.ceil(w / K - 1e-6) + "px";
      n.style.height = Math.ceil(h / K - 1e-6) + "px";
      n.style.translate = `${onScreen(c.x) / K}px ${onScreen(c.y) / K}px`;
    },
    look = () => {
      const d = devicePixelRatio,
        [x, y] = start();
      layer.style.transform = `translate(${x}px,${y}px) scale(${K})`;
      if (settled !== `${K} ${d}`) {
        settled = `${K} ${d}`;
        for (const n of [1, 2, 3, 4]) layer.style.setProperty(`--edge-${n}`, Math.max(Math.round(d), Math.round(n * K * d)) / (K * d) + "px");
        for (const c of cards) if (nodes.has(c.id)) settle(c);
      }
      drawDots();
      box.dataset.whole = String(whole && full());
      box.dataset.look = [X, Y, K].map((v) => v.toFixed(3)).join();
    },
    spot = (x: number, y: number): Spot => {
      const q = box.getBoundingClientRect();
      return { at: [x, y], to: [(x - q.left - X) / K, (y - q.top - Y) / K] };
    },
    zoom = (f: number, x: number, y: number) => {
      const q = box.getBoundingClientRect(),
        k = Math.max(0.15, Math.min(2, K * f));
      X = x - q.left - ((x - q.left - X) * k) / K;
      Y = y - q.top - ((y - q.top - Y) * k) / K;
      K = k;
      whole = false;
      look();
    },
    fit = () => {
      whole = true;
      // A graph that is not on the page does this when it comes back.
      base.frame = "";
      if (!cards.length || !box.clientWidth) return;
      const [x0, y0, x1, y1] = space(),
        [w, h] = [x1 - x0, y1 - y0],
        [W, H] = rooms(size());
      K = Math.max(0.15, Math.min(1, (W - 48) / w, H / h));
      X = (W - w * K) / 2 - x0 * K;
      Y = act.above() + (H - h * K) / 2 - y0 * K;
      last = size();
      base = { size: last, frame: act.frame(), cards: ends() };
      slid = [0, 0];
      look();
    };
  /** The least space between a card that comes into sight and the end of the graph. */
  const EDGE = 16;
  /** Where the chosen cards are, and their size. */
  const chosenAt = () => {
      const those = cards.filter((c) => chosen.includes(c.id)),
        [x0, y0, x1, y1] = space(those);
      if (!those.length) return;
      return { at: [X + x0 * K, Y + y0 * K - act.above()], size: [(x1 - x0) * K, (y1 - y0) * K] };
    },
    /**
     * The graph has a new size. When the details open, it keeps its zoom, and slides so that the chosen cards or its middle stay in sight.
     * When they close, it slides back.
     */
    resize = () => {
      if (!box.clientWidth) return;
      if (base.frame !== act.frame()) {
        if (whole) return fit();
        base = { ...base, size: size(), frame: act.frame() };
        slid = [0, 0];
      }
      const now = size(),
        it = chosenAt(),
        to = full() ? [0, 0] : rooms(last).map((room, i) => slid[i] + (last[i] - now[i]) * (it ? along(it.at[i], it.size[i], room) : 0.5));
      X += slid[0] - to[0];
      Y += slid[1] - to[1];
      slid = to;
      last = now;
      look();
    };
  new ResizeObserver(resize).observe(box);

  /** The point of an input or an output on the graph. */
  function point(end: End): [number, number] {
    const c = card(end.id);
    return [c.x + (end.out ? widthOf(c) : 0), c.y + inputY(rowOf(end), c.head)];
  }
  /** Which one of the inputs or the outputs of its card it is. */
  function rowOf({ id, item, out, port }: End) {
    const c = card(id);
    return Math.max(
      0,
      (out ? c.outputs : c.inputs).findIndex((s) => (port ? s.port === port : s.item === item)),
    );
  }
  /** Where a connection starts, or where it ends. */
  const endOf = (l: Wire, out: boolean): End => (out ? { id: l.from, item: l.item, out, port: l.port } : { id: l.to, item: l.item, out, port: l.toPort });
  /** All connections of an input or an output. */
  const wiresAt = (end: End) => links.filter((l) => endOf(l, end.out).id === end.id && rowOf(endOf(l, end.out)) === rowOf(end));
  /** Highlight these connections, with their rates and the inputs and outputs at both ends, and no others. */
  function highlight(its: Wire[]) {
    const ids = new Set(its.map((l) => l.id)),
      ends = new Set(its.flatMap((l) => [true, false].map((out) => nodes.get(endOf(l, out).id)!.querySelectorAll(out ? ".end.out" : ".end.in")[rowOf(endOf(l, out))])));
    for (const e of layer.querySelectorAll<HTMLElement | SVGElement>(".wire, .flow")) e.classList.toggle("near", ids.has(e.dataset.wire!));
    for (const e of layer.querySelectorAll(".end")) e.classList.toggle("near", ends.has(e));
  }
  /** Highlight them while the pointer is on this. */
  const highlightAt = (e: HTMLElement | SVGElement, its: () => Wire[]) => {
    e.onpointerenter = () => highlight(its());
    e.onpointerleave = () => highlight([]);
  };
  let chosenWires: string[] = [];
  let paths = new Map<string, [number, number][]>(),
    /** What the paths are for. */
    drawn = "";
  /** A chosen connection is on, and so is one between two chosen cards. The others of a chosen card are in or out. */
  const markOf = ({ id, from, to }: Wire) => {
    const [out, into] = [chosen.includes(from), chosen.includes(to)];
    return chosenWires.includes(id) || (out && into) ? "on" : out ? "out" : into ? "in" : "";
  };
  function drawWires() {
    wires.replaceChildren();
    layer.querySelectorAll(".flow").forEach((e) => e.remove());
    const runs = links.map((l) => ({
        id: l.id,
        out: l.from + " " + (l.port ?? l.item),
        into: l.to + " " + (l.toPort ?? l.item),
        from: point(endOf(l, true)),
        to: point(endOf(l, false)),
        wide: l.text ? wideOf(l.text) : undefined,
        idle: l.idle,
      })),
      boxes = cards.map((c) => ({ x: c.x, y: c.y, w: widthOf(c), h: c.h })),
      key = JSON.stringify([runs, boxes]);
    // The same in a drag and after it: the lines depend only on where the cards are.
    if (key !== drawn) paths = wiresOf(runs, boxes);
    drawn = key;
    const labels = labelsOf(paths, new Map(links.filter((l) => l.text).map((l) => [l.id, wideOf(l.text)])), boxes);
    const marks = new Map(links.map((l) => [l.id, markOf(l)]));
    // Those with a mark come last, thus no other line hides them.
    for (const l of links.toSorted((a, b) => Number(!!marks.get(a.id)) - Number(!!marks.get(b.id)))) {
      const d = bent(paths.get(l.id)!),
        hit = svg("path", { d, class: "hit" }),
        line = svg("path", { d, class: ["wire", marks.get(l.id), l.idle ? "idle" : ""].join(" ") });
      highlightAt(hit, () => [l]);
      hit.onpointerdown = (e) => {
        if (isRight(e)) return rightClick(e, () => act.cut(l.id));
        if (e.button) return;
        e.stopPropagation();
        if (e.pointerType !== "touch") return act.chooseWire(l.id);
        // A second finger can still make a pinch of it.
        hold(
          e,
          () => {},
          (_, moved, stopped) => moved || stopped || act.chooseWire(l.id),
        );
      };
      hit.dataset.wire = line.dataset.wire = l.id;
      wires.append(line, hit);
      if (l.text) {
        const t = el("span", { className: "flow" }, l.text);
        t.dataset.wire = l.id;
        const [x, y] = labels.get(l.id)!;
        t.style.cssText = `left:${x}px;top:${y}px`;
        layer.append(t);
      }
    }
  }

  /** The cards that can take the other end of a connection. */
  const takes = (end: End, c: Card) =>
    c.id !== end.id &&
    // What only comes in and goes out again has nothing to do in the outpost.
    !(c.kind === "gate" && card(end.id)?.kind === "gate") &&
    ((end.out ? c.inputs : c.outputs).some((s) => fits(end, s)) || (!!end.item && !!(end.out ? c.accepts : c.gives)?.(end.item)) || any(end, c));
  /** If both ends are for any item. */
  const any = (end: End, c: Card) => {
    const o = card(end.id);
    // The output of an outpost has an own row for each item.
    return !end.item && !!(end.out ? o.gives && c.accepts && c.kind !== "gate" : o.accepts && c.gives);
  };
  const itemOf = ({ dataset: { item } }: HTMLElement) => (item ? Item.of(item) : undefined);
  /** If an input or an output is for the item of a connection. */
  const fits = (end: End, { item }: { item?: Item }) => !!item && (item === end.item || (!end.item && !!(end.out ? card(end.id).gives : card(end.id).accepts)?.(item)));
  function pull(e: PointerEvent, end: End) {
    if (e.button) return;
    e.stopPropagation();
    const q = box.getBoundingClientRect(),
      [x, y] = point(end);
    let line: ReturnType<typeof pullLine> | undefined,
      over: HTMLElement[] = [];
    const at = (p: PointerEvent, what: string) => document.elementFromPoint(p.clientX, p.clientY)?.closest<HTMLElement>(what) ?? undefined,
      under = (p: PointerEvent) => at(p, ".card")?.dataset.id,
      /** If the connection can go to this input or output of a card. */
      takesAt = (id: string, h: HTMLElement) =>
        takes(end, card(id)) && (h.dataset.out === "1") !== end.out && (fits(end, { item: itemOf(h) }) || (!h.dataset.item && (!!end.item || any(end, card(id))))),
      /** What is connected to this sink or this container already. An output or an input with a port of its own can still move, or go away. */
      has = (id: string, h: HTMLElement) =>
        !end.item &&
        !end.port &&
        links.some(
          (l) =>
            l[end.out ? "to" : "from"] === id &&
            l[end.out ? "from" : "to"] === end.id &&
            l.item === itemOf(h) &&
            (!h.dataset.port || l[end.out ? "toPort" : "port"] === h.dataset.port),
        ),
      /** What the connection goes to if the person lets go here: one input or output, or else the whole card. */
      target = (p: PointerEvent) => {
        const id = under(p),
          h = at(p, ".end");
        if (!id || id === end.id || !takes(end, card(id))) return;
        if (!h || !takesAt(id, h)) return at(p, ".card");
        return has(id, h) ? undefined : h;
      },
      /** What lights up for that: the card, and the input or output that the connection goes to, if that is clear. */
      lit = (goal?: HTMLElement) => {
        const c = goal?.closest<HTMLElement>(".card");
        if (!goal || !c) return [];
        const rows = [...c.querySelectorAll<HTMLElement>(".end")].filter((h) => !h.dataset.port && takesAt(c.dataset.id!, h) && !has(c.dataset.id!, h)),
          all = rows.find((h) => !h.dataset.item),
          same = rows.find((h) => end.item && h.dataset.item),
          // An output for any item brings all that comes, thus it goes to the input for any item. Of a Smart Splitter, it does so on each row.
          general = !end.item && end.out ? all : undefined;
        if (goal !== c) return [c, (end.port && general) || goal];
        const one = same ?? general ?? (rows.length === 1 ? rows[0] : undefined);
        return one ? [c, one] : [c];
      };
    hold(
      e,
      (p) => {
        if (!line) {
          line = pullLine(q.left + X + x * K, q.top + Y + y * K, end.out);
          box.classList.add("pulls");
          for (const c of cards) {
            nodes.get(c.id)!.classList.toggle("no", c.id !== end.id && !takes(end, c));
          }
        }
        line.to(p.clientX, p.clientY);
        for (const e of over) e.classList.remove("over");
        over = lit(target(p));
        for (const e of over) e.classList.add("over");
      },
      (p, moved, stopped) => {
        line?.end();
        box.classList.remove("pulls");
        for (const e of over) e.classList.remove("over");
        for (const n of nodes.values()) n.classList.remove("no");
        if (!moved || stopped) return;
        const id = under(p),
          r = box.getBoundingClientRect();
        if (id) {
          const goal = target(p);
          return goal && act.join(end, id, [p.clientX, p.clientY], itemOf(goal), goal.dataset.port);
        }
        if (p.clientX > r.left && p.clientX < r.right && p.clientY > r.top && p.clientY < r.bottom) act.pull(end, spot(p.clientX, p.clientY));
      },
    );
  }
  /** Choose one card, or with Shift or Ctrl one more or one less. */
  const pick = (id: string, e: MouseEvent) => act.choose(e.shiftKey || e.ctrlKey || e.metaKey ? (chosen.includes(id) ? chosen.filter((q) => q !== id) : [...chosen, id]) : [id]);
  /** A right click opens the details of a card at once, and takes a connection away. */
  function rightClick(e: PointerEvent, run: () => void) {
    e.stopPropagation();
    noMenu();
    follow(
      e,
      () => {},
      (_, moved, stopped) => moved || stopped || run(),
    );
  }
  function drag(e: PointerEvent, c: Card) {
    if (isRight(e) && !down.size && !held && !(c.kind === "gate" && c.fixed) && c.kind !== "part") return rightClick(e, () => act.details(c.id));
    // A second finger belongs to the pinch, also on a card.
    if (down.size || e.button || (e.target as Element).closest("input, .dot, .open")) return;
    e.stopPropagation();
    if (held) return;
    // It stays where it is, but a click on it opens its rates.
    if (c.kind === "gate") {
      if (!c.fixed)
        hold(
          e,
          () => {},
          (_, moved, stopped) => {
            if (!moved && !stopped) act.choose([c.id]);
          },
        );
      return;
    }
    held = true;
    // The second press of a double click. It can also be a drag of what the first one chose, thus the card opens only when it ends.
    const p = pressed,
      twice = !!p && p.id === c.id && opens(c) && e.timeStamp - p.time < 400 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8;
    pressed = undefined;
    // All chosen cards move together.
    const all = (chosen.includes(c.id) ? cards.filter((q) => chosen.includes(q.id)) : [c]).map((q) => ({ q, x: q.x, y: q.y }));
    const fitted = whole;
    let over: string | undefined;
    hold(
      e,
      (p) => {
        for (const { q, x, y } of all) {
          q.x = Math.round(x + (p.clientX - e.clientX) / K);
          q.y = Math.round(y + (p.clientY - e.clientY) / K);
          settle(q);
          nodes.get(q.id)!.classList.add("moves");
        }
        whole = false;
        drawWires();
        const [x, y] = spot(p.clientX, p.clientY).to;
        if (over) nodes.get(over)!.classList.remove("over");
        over = cards.find((o) => o.kind === "outpost" && !all.some(({ q }) => q === o) && x > o.x && x < o.x + CARD.w && y > o.y && y < o.y + o.h)?.id;
        if (over) nodes.get(over)!.classList.add("over");
      },
      (p, moved, stopped) => {
        held = false;
        if (stopped) {
          if (!moved) return;
          // All goes back to where it was.
          for (const { q, x, y } of all) {
            [q.x, q.y] = [x, y];
            settle(q);
            nodes.get(q.id)?.classList.remove("moves");
          }
          if (over) nodes.get(over)?.classList.remove("over");
          whole = fitted;
          return drawWires();
        }
        const ids = all.map(({ q }) => q.id);
        if (!moved && twice) {
          opened = true;
          act.open(c.id);
        } else if (!moved) {
          pressed = { id: c.id, time: e.timeStamp, x: e.clientX, y: e.clientY };
          pick(c.id, p);
        } else if (over) act.into(ids, over);
        else act.move(all.map(({ q }) => ({ id: q.id, x: q.x, y: q.y })));
      },
    );
  }
  /** A box around the cards to choose. */
  function area() {
    const box = el("div", { className: "lasso" });
    let [x0, y0, x1, y1] = [0, 0, 0, 0];
    return {
      /** Put two opposite corners here, in the graph. */
      span(a: [number, number], b: [number, number]) {
        [x0, y0, x1, y1] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        layer.append(box);
        box.style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`;
      },
      remove: () => box.remove(),
      choose: () => act.choose(cards.filter((c) => c.kind !== "gate" && c.x < x1 && c.x + CARD.w > x0 && c.y < y1 && c.y + c.h > y0).map((c) => c.id)),
    };
  }
  /** Pull a box with the mouse. */
  function lasso(e: PointerEvent) {
    if (e.button === 2) noMenu();
    const box = area(),
      from = spot(e.clientX, e.clientY).to,
      to = (p: PointerEvent) => box.span(from, spot(p.clientX, p.clientY).to);
    hold(e, to, (p, moved, stopped) => {
      if (moved && !stopped) to(p);
      box.remove();
      if (stopped) return;
      if (moved) box.choose();
      else if (e.button) act.add(spot(p.clientX, p.clientY));
      else act.choose([]);
    });
  }

  function draw(c: Card, on: boolean) {
    const end = (s: Side, out: boolean) => {
        const e: End = { id: c.id, item: s.item, out, ...(s.port && { port: s.port }) },
          title = c.fixed
            ? s.name
            : s.hint
              ? s.hint
              : !s.item
                ? `Drag to choose what ${out ? "goes out" : "comes in"}`
                : out
                  ? `Drag to choose where the ${s.name} goes`
                  : `Drag to choose where the ${s.name} comes from`,
          // Only the square starts a connection. The rest moves the card.
          dot = el(
            "button",
            {
              type: "button",
              disabled: !!c.fixed,
              className: "dot",
              title,
              ariaLabel: title,
              onclick() {
                const q = box.getBoundingClientRect(),
                  [x, y] = point(e),
                  to: [number, number] = [x + (out ? 1 : -1) * CARD.gap, y];
                act.pull(e, { at: [q.left + X + x * K + 16, q.top + Y + y * K], to });
              },
            },
            el("i"),
          ),
          icon = iconOf(s.item?.key),
          b = el(
            "div",
            { className: ["end", out ? "out" : "in", icon ? "pictured" : "", s.fluid ? "fluid" : "", s.joined ? "joined" : ""].join(" ") },
            ...(s.free ? [] : [dot]),
            ...(icon ? [icon] : []),
            el("span", { title: s.name }, s.name),
            el(
              "small",
              { className: s.held ? "held" : s.set === true ? "set" : "", title: s.held ?? "" },
              s.rate,
              ...(typeof s.set === "string" ? [" of ", el("span", { className: "set" }, s.set)] : []),
            ),
          );
        b.dataset.item = s.item?.key ?? "";
        if (s.port) b.dataset.port = s.port;
        b.dataset.out = out ? "1" : "0";
        dot.onpointerdown = (p) => pull(p, e);
        highlightAt(dot, () => wiresAt(e));
        return b;
      },
      n = el(
        "div",
        { className: `card ${c.kind}` + (on ? " on" : "") + (c.warn ? " warned" : "") + (c.standby ? " standby" : "") + (c.locked ? " locked" : ""), title: c.warn ?? "" },
        edge(opens(c)),
        el(
          "button",
          { type: "button", className: "name", title: c.title, onclick: (e: MouseEvent) => e.detail || pick(c.id, e) },
          el("span", {}, c.title),
          ...(c.locked ? [padlock()] : []),
        ),
        ...(c.empty ? [el("p", { className: "soft" }, c.empty)] : []),
        el("div", { className: "ends" }, el("div", {}, ...c.inputs.map((s) => end(s, false))), el("div", {}, ...c.outputs.map((s) => end(s, true)))),
        ...(c.kind === "gate"
          ? []
          : [
              el(
                "div",
                { className: "foot" },
                el("b", { className: c.held ? "held" : c.set?.count === true ? "set" : "", title: c.held ?? "" }, c.count),
                ...(typeof c.set?.count === "string" ? [el("span", { className: "count-set" }, "of ", el("span", { className: "set" }, c.set.count))] : []),
                ...(c.built ? [el("span", { className: "is-built", title: "Built" }, c.built)] : []),
                ...(c.fill
                  ? [
                      el(
                        "span",
                        { className: "speed fill" },
                        el("span", { className: c.fill.set ? "held" : "set" }, c.fill.rate),
                        ...(c.fill.set ? [" of ", el("span", { className: "set" }, c.fill.set)] : []),
                        " fill",
                      ),
                    ]
                  : []),
                ...(c.speed
                  ? [
                      el(
                        "span",
                        { className: "speed" + (c.set?.speed === true ? " set" : "") },
                        c.speed,
                        ...(typeof c.set?.speed === "string" ? [" of ", el("span", { className: "set" }, c.set.speed)] : []),
                      ),
                    ]
                  : []),
                ...(c.efficiency ? [el("span", { className: "held", title: `Efficiency. ${c.efficiency.why}` }, c.efficiency.text)] : []),
                // A blueprint has Open in its details too, for when there is no space here.
                ...(c.kind === "outpost" || (c.kind === "blueprint" && !c.missing && !c.built && !c.efficiency && typeof c.set?.speed !== "string")
                  ? [el("button", { type: "button", className: "open", ariaLabel: `Open ${c.title}`, onclick: () => act.open(c.id) }, "Open")]
                  : []),
              ),
            ]),
      );
    n.dataset.id = c.id;
    if (c.color) n.style.setProperty("--tone", c.color);
    n.onpointerdown = (e) => drag(e, c);
    return n;
  }

  /** The fingers that move the view, and whether the person holds a card. */
  const down = new Map<number, [number, number]>();
  let held = false;
  let pressed: { id: string; time: number; x: number; y: number } | undefined,
    /** The last press opened something, thus the double click that it ends does not mean the background that shows now. */
    opened = false;
  box.addEventListener(
    "pointerdown",
    (e) => {
      opened = false;
      // The first finger. A browser may not say that an earlier one went up.
      if (e.isPrimary) held = false;
    },
    true,
  );
  // A press on anything else between two presses on a card means that they are no double click.
  addEventListener(
    "pointerdown",
    (e) => {
      if (pressed && !nodes.get(pressed.id)?.contains(e.target as Node)) pressed = undefined;
    },
    true,
  );

  /** A second finger that comes down within this time, in milliseconds, makes a pinch also of a card that the first one has moved a little. */
  const TOGETHER = 250,
    /** Two fingers that stay still for this time, in milliseconds, start a box. */
    HOLD = 667,
    /** A finger that rests is never quite still. From this many pixels on it moves. */
    STILL = 10;
  /** The first finger on the graph, also on a card: where it is, and how to stop what it does there. */
  type Finger = { e: PointerEvent; at: [number, number]; moved: boolean; stop?: () => void };
  let first: Finger | undefined;
  /** Follow a pointer that does something else than move the view. A pinch stops it. */
  function hold(...to: Parameters<typeof follow>) {
    const stop = follow(...to);
    if (first?.e === to[0]) first.stop = stop;
  }
  // This comes before the cards and the lines get the finger.
  box.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "touch") return;
      if (e.isPrimary) first = undefined;
      if (!first && !down.size) {
        const f: Finger = { e, at: [e.clientX, e.clientY], moved: false };
        first = f;
        follow(
          e,
          (q) => {
            f.at = [q.clientX, q.clientY];
            f.moved = true;
          },
          () => first === f && (first = undefined),
        );
        return;
      }
      const onView = down.size > 0;
      // The person moves a card, or pulls a connection, and another finger does not stop that.
      if (!onView && first!.moved && e.timeStamp - first!.e.timeStamp >= TOGETHER) return;
      e.stopImmediatePropagation();
      if (down.size > 1) return;
      if (!onView) {
        first!.stop?.();
        move(first!.e, first!.at);
      }
      move(e, [e.clientX, e.clientY]);
    },
    true,
  );

  /** What two fingers do. They move the view and change its size, wherever they are. If both stay still at the start, there is a box between them. */
  let two: { from: [number, number][]; does?: "box" | "pinch"; area?: ReturnType<typeof area>; stopped?: boolean } | undefined;
  const middle = ([a, b]: [number, number][]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    between = ([a, b]: [number, number][]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function twoFingers() {
    // The browser tells the moves of the two one after the other, thus this waits for both.
    if (!two || down.size < 2) return;
    const { from } = two,
      now = [...down.values()];
    if (!two.does) {
      if (now.every(([x, y], i) => Math.hypot(x - from[i][0], y - from[i][1]) < STILL)) return;
      two.does = "pinch";
    }
    if (two.area) return two.area.span(spot(...now[0]).to, spot(...now[1]).to);
    const [a, b] = [middle(from), middle(now)];
    // The view goes along with the middle of the two fingers, and changes its size around it.
    X += b[0] - a[0];
    Y += b[1] - a[1];
    zoom(between(now) / Math.max(1, between(from)), ...b);
    two.from = now;
  }

  // The background: one pointer moves the view, two change its size or make a box. While a card is held, the view stays still.
  box.addEventListener("pointerdown", (e) => {
    if (held || e.button === 1 || down.size > 1 || !(down.size || e.target === box || e.target === wires || e.target === layer)) return;
    (document.activeElement as HTMLElement | null)?.blur();
    if (e.button === 2 || e.shiftKey) return lasso(e);
    move(e, [e.clientX, e.clientY]);
  });
  /** Let a pointer move the view from here on. */
  function move(e: PointerEvent, at: [number, number]) {
    down.set(e.pointerId, at);
    if (down.size === 2) {
      two?.area?.remove();
      const both: typeof two = (two = { from: [...down.values()] });
      setTimeout(() => {
        if (two !== both || down.size < 2) return;
        // The last moves can still wait for their frame, and they can make it a pinch.
        twoFingers();
        if (both.does) return;
        both.does = "box";
        both.area = area();
        twoFingers();
      }, HOLD);
    }
    follow(
      e,
      (q) => {
        const old = down.get(q.pointerId)!;
        down.set(q.pointerId, [q.clientX, q.clientY]);
        if (down.size > 1) return void requestAnimationFrame(twoFingers);
        // One finger is up, and the box waits for the other one.
        if (two?.area) return;
        X += q.clientX - old[0];
        Y += q.clientY - old[1];
        whole = false;
        look();
      },
      (_, moved, stopped) => {
        // The last moves can still wait for their frame.
        twoFingers();
        down.delete(e.pointerId);
        if (two && stopped) two.stopped = true;
        if (down.size) return;
        const last = two;
        two = undefined;
        last?.area?.remove();
        if (last?.area && !last.stopped) last.area.choose();
        else if (!moved && !last) act.choose([]);
      },
    );
  }
  const free = (e: Event) => !(e.target as Element).closest(".card, .hit");
  box.addEventListener("dblclick", (e) => !opened && free(e) && act.add(spot(e.clientX, e.clientY)));
  box.addEventListener("contextmenu", (e) => {
    // The press itself did the work: a right click adds, and a pull chooses.
    // The phone's own menu would stop two fingers that rest.
    if (free(e) || two) e.preventDefault();
  });
  box.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (held) return;
      const steps = (e.deltaY * [1, 33, 400][e.deltaMode]) / 100;
      zoom(Math.exp(-Math.max(-1, Math.min(1, steps * (e.ctrlKey && Math.abs(steps) < 0.5 ? 1 : 0.16)))), e.clientX, e.clientY);
    },
    { passive: false },
  );

  return {
    show(c: Card[], l: Wire[], on: string[], wiresOn: string[]) {
      const focus = box.contains(document.activeElement) ? document.activeElement!.id : "",
        more = c.some((q) => !cards.some((o) => o.id === q.id));
      [cards, links, chosen, chosenWires] = [c, l, on, wiresOn];
      for (const n of nodes.values()) n.remove();
      nodes.clear();
      for (const q of cards) {
        const n = draw(q, chosen.includes(q.id));
        nodes.set(q.id, n);
        settle(q);
        layer.append(n);
      }
      drawWires();
      if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
      added ||= more;
    },
    /** Look at the cards again if they changed. Call this when the details are there too, because they take a part of the page. */
    follow() {
      resize();
      const c = added && cards.findLast((q) => q.kind !== "gate"),
        seen = box.clientWidth;
      added = false;
      if (whole) {
        // While the details cut off a part of the graph, only a new card moves it.
        if (c || (base.cards !== ends() && (full() || !seen))) fit();
      } else if (c && seen) {
        // A new card must be in sight.
        const [x, y] = [X + c.x * K, Y + c.y * K];
        if (x < 0 || y < 0 || x + CARD.w * K > seen || y + c.h * K > box.clientHeight) fit();
      }
    },
    fit,
    /** Keep the view where it is when the cards change, also if it shows all of them now. */
    hold: () => void (whole = false),
    /** Slide the chosen cards into sight, if they are not. */
    reveal() {
      const it = chosenAt();
      if (!it || !box.clientWidth) return;
      const [x, y] = rooms(size()).map((room, i) => Math.max(EDGE - it.at[i], Math.min(0, room - EDGE - it.at[i] - it.size[i])));
      if (!x && !y) return;
      X += x;
      Y += y;
      whole = false;
      look();
    },
    /** Remember what is in sight. The answer shows it again. */
    look() {
      const old = [X + slid[0], Y + slid[1], K, whole] as const;
      return () => {
        [X, Y, K, whole] = old;
        X -= slid[0];
        Y -= slid[1];
        if (whole) fit();
        else look();
      };
    },
    /** The point of the graph in the middle of the view. */
    middle: () => spot(box.getBoundingClientRect().left + box.clientWidth / 2, box.getBoundingClientRect().top + box.clientHeight / 2).to,
  };
}
