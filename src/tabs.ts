// The tabs with the plans, and where the browser keeps them. It knows nothing about what is in a plan.
import { el, follow, openDialog } from "./dom";

interface Tab<Visit> {
  id: string;
  name: string;
  /** All that the page had when the person left the tab. Without it, the tab comes from the storage. */
  visit?: Visit;
  /** The page can't read it. The person can still close it. */
  bad?: boolean;
}
type Names = { id: string; name: string }[];
export interface TabActions<Visit> {
  /** All that the page needs to come back to the plan. The page then shows another one. */
  leave(): Visit;
  /** Show a plan: as the person left it, from its text, or a new one. */
  enter(visit?: Visit, text?: string): Promise<void>;
  /** Another window changed the plan that shows. Show it from its new text, but not if stale says that the person changed it here in the meantime. */
  renew(text: string, stale: () => boolean): Promise<void>;
  text(): string;
  /** What the other plans show about this one, when the person leaves it. */
  outposts(): string;
  empty(): boolean;
  /** If a plan that does not show has nothing in it. */
  emptyText(text: string): boolean;
  fail(message: string): void;
  /** The plan that shows has another name now. */
  named(): void;
  /** Undo can take back a close now, or not any more. */
  undoes(): void;
}

/** key is the storage of this page. */
export function createTabs<Visit>(box: HTMLElement, key: string, page: TabActions<Visit>) {
  let tabs: Tab<Visit>[] = [],
    now: Tab<Visit> | undefined,
    /** The plan that the person closed, if they did nothing else after that. Undo brings it back. */
    gone: { t: Tab<Visit>; at: number; text: string | null; fresh?: Tab<Visit> } | undefined,
    renaming = false,
    /** The person has a tab in the hand. Until they let go, the elements stay as they are. */
    moving = false,
    /** The last press moved a tab, thus it does not open or close it. */
    moved = false,
    /** The browser did not keep the plan, and the person knows it. */
    told = false,
    /** The text of the plan that shows, as this window last saw it in the storage. */
    seen: string | null = null,
    /** Another window changed the plan that shows. Until the person changes it here, this window only reads it, so that it can't overwrite the newer one. */
    follows = false,
    wait = 0;

  // ---- The storage ----
  // The first plan has the key that it had before there were tabs.
  const nameOf = (base: string, id: string) => (id ? `${base} plan ${id}` : base),
    listOf = (base: string) => base + " plans",
    get = (k: string) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    keep = (k: string, text: string) => {
      try {
        localStorage.setItem(k, text);
        told = false;
      } catch (e) {
        // Where the storage is not permitted, the person chose that. But they don't know that it is full.
        if (!told && e instanceof DOMException && e.name === "QuotaExceededError")
          page.fail("The browser has no space left for your plans. Save this one as a file, with the button at the top left.");
        told = true;
      }
    },
    /** What a plan says about its outposts stands beside it. */
    outpostsOf = (id: string) => nameOf(key, id) + " outposts",
    drop = (id: string) => {
      try {
        localStorage.removeItem(nameOf(key, id));
        localStorage.removeItem(outpostsOf(id));
      } catch {
        // Then there is nothing to remove.
      }
    },
    textOf = (id: string) => get(nameOf(key, id)),
    readList = (text: string | null): { open?: string; tabs: Names } => {
      try {
        const { open, tabs } = JSON.parse(text ?? "{}");
        return {
          open,
          tabs: Array.isArray(tabs) ? tabs.filter((t) => typeof t?.id === "string" && typeof t.name === "string").map(({ id, name }) => ({ id, name })) : [],
        };
      } catch {
        return { tabs: [] };
      }
    },
    save = () => {
      if (!now || follows) return;
      keep(nameOf(key, now.id), page.text());
      seen = textOf(now.id);
    },
    saveOutposts = () => void (now && !follows && keep(outpostsOf(now.id), page.outposts())),
    saveList = () => {
      keep(listOf(key), JSON.stringify({ open: now?.id, tabs: tabs.map(({ id, name }) => ({ id, name })) }));
      show();
    };

  addEventListener("pagehide", saveOutposts);
  // Another window can have the same plans.
  addEventListener("storage", (e) => {
    if (!now) return;
    if (e.key === listOf(key) && e.newValue) {
      const known = tabs;
      tabs = readList(e.newValue).tabs.map((t) => Object.assign(known.find((k) => k.id === t.id) ?? { id: t.id }, { name: t.name }));
      // The plan that shows here stays, also if the other window closed it.
      if (!tabs.includes(now)) tabs.push(now);
      show();
      page.named();
    }
    for (const t of tabs) if (t !== now && e.key === nameOf(key, t.id)) delete t.visit;
    if (e.key === nameOf(key, now.id)) catchUp();
  });
  // A browser can stop a window that nobody sees. Then it hears of no change.
  document.addEventListener("visibilitychange", () => document.hidden || catchUp());
  /** Show what another window made of the plan. Many changes can come one after the other, and a window that nobody sees needs none of them. */
  function catchUp() {
    const text = now && textOf(now.id);
    if (!text || text === seen) return;
    follows = true;
    clearTimeout(wait);
    if (!document.hidden) wait = window.setTimeout(renew, 300);
  }
  async function renew() {
    const t = now,
      text = t && textOf(t.id);
    if (!text || !follows) return;
    seen = text;
    gone = undefined;
    try {
      await page.renew(text, () => t !== now || !follows || seen !== text);
    } catch (e) {
      // The plan that shows stays.
      console.error(e);
    }
  }
  /** From now on, the plan that shows is the one of this window. */
  function lead() {
    follows = false;
    clearTimeout(wait);
  }

  // ---- The plans ----
  /** Show another plan. If it can't open, the old one stays. */
  async function open(to: Tab<Visit>, text = textOf(to.id) ?? undefined) {
    const old = now;
    page.fail("");
    if (old) {
      save();
      saveOutposts();
      const visit = page.leave();
      // What another window changed comes from the storage.
      if (!follows) old.visit = visit;
    }
    lead();
    now = to;
    seen = textOf(to.id);
    try {
      await page.enter(to.visit, text);
    } catch (e) {
      console.error(e);
      now = old;
      if (old) {
        seen = textOf(old.id);
        await page.enter(old.visit, seen ?? undefined);
      }
      return false;
    }
    delete to.visit;
    gone = undefined;
    return true;
  }
  const make = (name?: string, others = tabs): Tab<Visit> => {
      let id: string,
        n = 1;
      do id = Math.random().toString(36).slice(2, 10);
      while (tabs.some((t) => t.id === id));
      while (others.some((t) => t.name === "Plan " + n)) n++;
      return { id, name: name || "Plan " + n };
    },
    cannot = (t: Tab<Visit>) => {
      t.bad = true;
      show();
      page.fail(`${t.name} can't open. The browser still has it.`);
    };

  /** A new plan in its own tab, or one from a file. That one takes the place of an empty plan. */
  async function add(name?: string, text?: string) {
    const old = now,
      bare = text !== undefined && page.empty(),
      t = make(name);
    if (!old) return false;
    if (bare) t.id = old.id;
    if (!(await open(t, text))) return false;
    if (bare) tabs[tabs.indexOf(old)] = t;
    else tabs.push(t);
    saveList();
    return true;
  }
  async function choose(t: Tab<Visit>) {
    if (!now || t === now) return;
    if (await open(t)) saveList();
    else cannot(t);
  }
  /** Nothing is lost with an empty plan. All others close only when the person says so. */
  async function close(t: Tab<Visit>) {
    const text = textOf(t.id),
      bare = t === now ? page.empty() : !text || page.emptyText(text);
    if (!now || (!bare && !(await sure(t.name)))) return;
    // Another window can close the plan while the question is open.
    if (!tabs.includes(t)) return;
    const at = tabs.indexOf(t),
      rest = tabs.filter((q) => q !== t);
    let fresh: Tab<Visit> | undefined;
    if (t === now) {
      const next = [...rest.slice(at), ...rest.slice(0, at).reverse()].find((q) => !q.bad);
      if (!next || !(await open(next))) {
        fresh = make(undefined, rest);
        await open(fresh);
        rest.splice(at, 0, fresh);
      }
    }
    tabs = rest;
    gone = bare ? undefined : { t, at, text: textOf(t.id), fresh };
    drop(t.id);
    saveList();
    page.undoes();
    current()?.focus();
  }
  /** Ask before a plan closes. */
  function sure(name: string) {
    const ask = openDialog(
      `Close ${name}?`,
      el("p", {}, "This removes the plan from your browser. Undo can bring it back only right after."),
      el("div", { className: "row" }, el("button", { value: "", autofocus: true }, "Cancel"), el("button", { value: "close", className: "primary" }, "Close plan")),
    );
    return new Promise<boolean>((done) => ask.addEventListener("close", () => done(ask.returnValue === "close")));
  }
  /** Bring back the plan that the person just closed. */
  async function unclose() {
    if (!now || !gone) return;
    const { t, at, text, fresh } = gone;
    if (text !== null) keep(nameOf(key, t.id), text);
    if (!t.bad && !(await open(t))) return cannot(t);
    gone = undefined;
    // The new plan that came in its place is still empty.
    if (fresh) {
      tabs = tabs.filter((q) => q !== fresh);
      drop(fresh.id);
    }
    tabs.splice(at, 0, t);
    saveList();
    page.undoes();
  }

  // ---- What shows ----
  const nodes = new Map<string, HTMLElement>(),
    more = el("button", { type: "button", id: "new-plan", className: "icon", title: "New plan", ariaLabel: "New plan", onclick: () => add() });
  more.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>';
  const current = () => now && nodes.get(now.id)?.querySelector<HTMLElement>(".plan-name");
  function nodeOf(t: Tab<Visit>) {
    let n = nodes.get(t.id);
    if (!n) {
      const x = el("button", { type: "button", className: "icon close" });
      x.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8"/></svg>';
      n = el("div", { className: "tab" }, el("button", { type: "button", className: "plan-name" }), x);
      n.onpointerdown = (e) => drag(e, t.id);
      nodes.set(t.id, n);
    }
    return n;
  }
  function show() {
    if (renaming || moving) return;
    const list = [...tabs.map(nodeOf), more];
    // The elements stay, so that a press that also ends a rename still finds its button.
    if (list.length !== box.children.length || list.some((n, i) => n !== box.children[i])) box.replaceChildren(...list);
    for (const id of nodes.keys()) if (!tabs.some((t) => t.id === id)) nodes.delete(id);
    for (const t of tabs) {
      const [name, x] = nodeOf(t).children as unknown as [HTMLButtonElement, HTMLButtonElement],
        on = t === now;
      name.textContent = t.name;
      name.title = on ? "Rename" : "";
      name.ariaCurrent = on ? "true" : null;
      name.onclick = (e) => {
        // A press of a key has no detail.
        if (moved && e.detail) return;
        if (t === now) rename(t);
        else choose(t);
      };
      x.onclick = (e) => {
        if (!moved || !e.detail) close(t);
      };
      x.title = x.ariaLabel = "Close " + t.name;
    }
    if (now) nodes.get(now.id)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  /** The tabs go on for a moment after a finger that scrolled them. */
  let glide = 0;
  /**
   * Move a tab with the mouse or a finger. If there are more tabs than fit, a finger that moves at once scrolls them, and one that holds a tab for
   * a moment moves it. The browser can't do that scroll: Safari decides at the first move of the finger, however small, if it scrolls, and a finger
   * that holds a tab is never quite still.
   */
  function drag(e: PointerEvent, id: string) {
    if (moving) return;
    cancelAnimationFrame(glide);
    moved = false;
    // In the field of a rename, a drag chooses text.
    if (e.button || (e.target as Element).closest("input")) return;
    const mouse = e.pointerType === "mouse",
      /** The finger can also scroll. */
      scrolls = !mouse && box.scrollWidth > box.clientWidth,
      node = nodes.get(id)!,
      startScroll = box.scrollLeft;
    let hold = 0,
      swiping = false,
      /** How fast the finger goes, in pixels for each millisecond, and when it moved last. */
      speed = 0,
      last = e.timeStamp,
      frame = 0,
      x = e.clientX,
      /** Where each tab was at the start, from the start of the list, and the one in the hand. */
      spots: { id: string; n: HTMLElement; left: number; width: number }[] = [],
      from = 0,
      to = 0,
      start = 0;
    const lift = () => {
        if (renaming || tabs.length < 2 || !node.isConnected) return;
        moving = true;
        spots = tabs.map((t) => {
          const n = nodeOf(t),
            { left, width } = n.getBoundingClientRect();
          return { id: t.id, n, left: left + box.scrollLeft, width };
        });
        from = to = spots.findIndex((s) => s.n === node);
        start = e.clientX + box.scrollLeft;
        box.classList.add("moving");
        node.classList.add("held");
      },
      place = () => {
        const { left, width } = spots[from],
          last = spots.at(-1)!,
          by = Math.max(spots[0].left - left, Math.min(last.left + last.width - left - width, x + box.scrollLeft - start));
        to = from;
        spots.forEach((s, i) => {
          const middle = s.left + s.width / 2,
            // The others make place as soon as the tab covers half of them.
            step = i < from && left + by < middle ? 1 : i > from && left + by + width > middle ? -1 : 0;
          to -= step;
          s.n.style.transform = `translateX(${i === from ? by : step * width}px)`;
        });
      },
      /** At an end of the list, the tabs that don't show come. */
      scroll = () => {
        const EDGE = 40,
          left = box.getBoundingClientRect().left + EDGE - x,
          right = x - more.getBoundingClientRect().left + EDGE,
          before = box.scrollLeft;
        if (left > 0) box.scrollLeft -= Math.ceil(Math.min(left, EDGE) / 4);
        else if (right > 0) box.scrollLeft += Math.ceil(Math.min(right, EDGE) / 4);
        if (box.scrollLeft !== before) place();
        frame = requestAnimationFrame(scroll);
      };
    if (scrolls) hold = window.setTimeout(lift, 400);
    follow(
      e,
      (q) => {
        if (scrolls && !moving) {
          // A finger that holds a tab moves a little.
          if (!swiping && Math.hypot(q.clientX - e.clientX, q.clientY - e.clientY) < 10) return;
          clearTimeout(hold);
          swiping = moved = true;
          speed = (x - q.clientX) / Math.max(1, q.timeStamp - last);
          last = q.timeStamp;
          x = q.clientX;
          box.scrollLeft = startScroll + e.clientX - x;
          return;
        }
        if (!moving && !moved) lift();
        if (!moving) return;
        moved = true;
        x = q.clientX;
        place();
        frame ||= requestAnimationFrame(scroll);
      },
      (q, _, stopped) => {
        clearTimeout(hold);
        // A finger that stopped before it let go throws nothing.
        if (swiping && !stopped && q.timeStamp - last < 50) {
          let at = box.scrollLeft,
            then = performance.now();
          const go = (now: number) => {
            const time = Math.max(0, now - then);
            then = now;
            box.scrollLeft = at += speed * time;
            speed *= Math.exp(-time / 325);
            // It also ends at an end of the list.
            if (Math.abs(speed) > 0.02 && Math.abs(box.scrollLeft - at) < 1) glide = requestAnimationFrame(go);
          };
          glide = requestAnimationFrame(go);
        }
        if (!moving) return;
        cancelAnimationFrame(frame);
        moving = false;
        box.classList.remove("moving");
        node.classList.remove("held");
        for (const s of spots) s.n.style.transform = "";
        const at = box.scrollLeft,
          focused = node.contains(document.activeElement) && (document.activeElement as HTMLElement),
          t = tabs.find((t) => t.id === id);
        if (t && to !== from && !stopped) {
          // Another window can change the list in the meantime, thus the place is in front of a tab, and not a number.
          const next = spots.filter((_, i) => i !== from)[to]?.id;
          tabs = tabs.filter((q) => q !== t);
          const i = tabs.findIndex((q) => q.id === next);
          tabs.splice(i < 0 ? tabs.length : i, 0, t);
          saveList();
        } else show();
        // The tab stays below the pointer, also if the open one is not in sight.
        box.scrollLeft = at;
        if (focused) focused.focus({ preventScroll: true });
      },
    );
  }
  // If the text of the page is selected, the browser would drag that text instead of the tab.
  box.addEventListener("dragstart", (e) => e.preventDefault());
  // A long press opens no menu.
  box.addEventListener("contextmenu", (e) => moving && e.preventDefault());
  function rename(t: Tab<Visit>) {
    if (renaming) return;
    const name = nodeOf(t).querySelector<HTMLElement>(".plan-name")!,
      // Without the word "name", see chooser.ts.
      input = el("input", { value: t.name, maxLength: 60, ariaLabel: "Title of the plan", autocomplete: "off" }),
      done = (ok: boolean, focus: boolean) => {
        if (!renaming) return;
        renaming = false;
        if (ok && input.value.trim()) t.name = input.value.trim();
        input.replaceWith(name);
        saveList();
        if (t === now) page.named();
        if (focus) name.focus();
      };
    renaming = true;
    name.replaceWith(input);
    input.select();
    input.onblur = () => done(true, false);
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key !== "Enter" && e.key !== "Escape") return;
      // Without this, the same Enter also presses the name, which then opens again.
      e.preventDefault();
      done(e.key === "Enter", true);
    };
  }

  const list = readList(get(listOf(key)));
  tabs = list.tabs.length ? list.tabs : [{ id: "", name: "Plan 1" }];
  show();

  return {
    add,
    save,
    /** The plan that shows. */
    id: () => now?.id,
    name: () => now?.name ?? "",
    /** The plans that do not show, each with its text and what it said about its outposts. */
    others: () => tabs.flatMap((t) => (t === now || t.bad ? [] : [{ id: t.id, name: t.name, text: textOf(t.id) ?? "", outposts: get(outpostsOf(t.id)) }])),
    /** Give a plan another name, as in its tab. */
    rename(id: string | undefined, name: string) {
      const t = tabs.find((t) => t.id === id);
      if (!t) return;
      t.name = name;
      saveList();
      if (t === now) page.named();
    },
    canUnclose: () => !!gone,
    unclose,
    /** The person changed the plan, thus Undo is for that now. */
    edited() {
      gone = undefined;
      lead();
    },
    /** Show the plan that was open the last time. Until then, the page keeps nothing, thus it can't lose a plan. */
    async start() {
      const t = tabs.find((t) => t.id === list.open) ?? tabs[0];
      if (await open(t)) return saveList();
      const other = make();
      await open(other);
      tabs.push(other);
      saveList();
      cannot(t);
    },
  };
}
