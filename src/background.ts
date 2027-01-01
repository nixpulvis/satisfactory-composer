// Runs reflow in a worker. Only the answer to the newest question counts.
import { packed, received, reflow, type Answer, type Ask } from "./reflow.ts";

/** How long the worker can still work on an old question, in milliseconds. A new worker is slow at first, thus a short one can end. */
const PATIENCE = 250;

/** done gets the answer. blocks runs before the page has to do the work itself, and then stands still for a while. */
export function createBackground(done: (a: Answer) => void, blocks: () => void) {
  let worker: Worker | undefined,
    /** What the worker works on, and what comes after that. */
    now: Ask | undefined,
    next: Ask | undefined,
    timer = 0,
    /** This page can't have a worker, for example because it is a single file. */
    without = false;
  const open = () => {
      try {
        return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      } catch {
        without = true;
      }
    },
    stop = () => {
      worker?.terminate();
      worker = now = undefined;
    },
    end = (a: Answer) => {
      clearTimeout(timer);
      timer = 0;
      now = undefined;
      if (next) start(next);
      else done(a);
    },
    /** Without a worker, the page does the work itself, after the next picture. */
    here = (ask: Ask) => {
      blocks();
      requestAnimationFrame(() => setTimeout(() => ask === now && end(reflow(ask))));
    },
    start = (ask: Ask) => {
      next = undefined;
      now = ask;
      if (!worker && !without) {
        let works = false;
        const own = (worker = open());
        if (!own) return here(ask);
        own.onmessage = ({ data }: MessageEvent<Answer>) => {
          works = true;
          if (own === worker) end(received(data));
        };
        own.onerror = () => {
          if (own !== worker || !now) return;
          const ask = next ?? now;
          without = !works;
          stop();
          now = ask;
          next = undefined;
          here(ask);
        };
      }
      if (worker) worker.postMessage(packed(ask));
      else here(ask);
    };
  return (ask: Ask) => {
    if (!now) return start(ask);
    next = now.key === ask.key ? undefined : ask;
    timer ||= window.setTimeout(() => {
      timer = 0;
      if (!next) return;
      stop();
      start(next);
    }, PATIENCE);
  };
}
