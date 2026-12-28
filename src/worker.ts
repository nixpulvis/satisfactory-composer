// Works out a layout beside the page, so that the page never waits for it.
import { reflow, type Ask } from "./reflow.ts";

addEventListener("message", ({ data }: MessageEvent<Ask>) => postMessage(reflow(data)));
