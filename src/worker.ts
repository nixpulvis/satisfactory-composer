// Works out a layout beside the page, so that the page never waits for it.
import { reflow, unpacked } from "./reflow.ts";

addEventListener("message", ({ data }: MessageEvent<string>) => postMessage(reflow(unpacked(data))));
