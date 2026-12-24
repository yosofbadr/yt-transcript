// Takes the screenshots for the store listings, at the 1280x800 both stores ask for: `node store-shots.ts`.
// It opens real YouTube in the Chrome installed on this machine, with a new, empty profile, and writes to
// extension/store. The video is President Kennedy's speech at Rice University, from NASA: a work of the
// United States government, so a listing may show it.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { EXTENSION, sleep, until } from "./report.ts";

const VIDEO_URL = "https://www.youtube.com/watch?v=WZyRbnpGyzQ";
// The second to show, early in the speech. Headless Chrome gets HTTP 403 for the video data of a far jump,
// also with YouTube's own controls, so the moment has to be one the player loads by itself.
const MOMENT = 40;
const OUT = join(import.meta.dirname, "../../store");

type PageHelpers = {
  biggestVideo(): HTMLVideoElement;
  loadedUntil(video: HTMLVideoElement | undefined): number;
};
declare const biggestVideo: PageHelpers["biggestVideo"];
declare const loadedUntil: PageHelpers["loadedUntil"];

await mkdir(OUT, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  pipe: true,
  enableExtensions: true,
  defaultViewport: { width: 1280, height: 800 },
  args: ["--mute-audio"],
});

try {
  const extension = await browser.installExtension(join(EXTENSION, "chrome"));
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();

  // The content script runs in its own world. Only from there can the closed shadow root be read.
  let world: number | undefined;
  cdp.on("Runtime.executionContextCreated", ({ context }) => {
    if (context.origin === `chrome-extension://${extension.id}`) world = context.id;
  });
  await cdp.send("Runtime.enable");

  // Helpers for the functions that run in the page.
  await page.evaluateOnNewDocument(() => {
    const page = globalThis as unknown as PageHelpers;
    page.biggestVideo = () =>
      Array.from(document.querySelectorAll("video")).sort((a, b) => b.clientWidth - a.clientWidth)[0];
    page.loadedUntil = (video) => (video?.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0);
  });

  async function inRoot<T>(fn: string): Promise<T> {
    const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
      contextId: world,
      returnByValue: true,
      expression: `(${fn})(chrome.dom.openOrClosedShadowRoot(document.querySelector("yt-transcript")))`,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value as T;
  }

  /** Loads the video with the panel open, the speech at its best-known line and nothing of YouTube's in the way. */
  async function open(dark: boolean) {
    // YouTube keeps its theme in this cookie.
    await browser.setCookie({ name: "PREF", value: dark ? "f6=400" : "f6=80000", domain: ".youtube.com", path: "/" });
    world = undefined;
    await page.goto(VIDEO_URL, { waitUntil: "domcontentloaded" });

    // A new profile gets YouTube's cookie dialog. Answer it with "Reject all", as a careful person would.
    const refused = await until(
      () =>
        page.evaluate(() => {
          const button = Array.from(document.querySelectorAll("button")).find((each) =>
            /^Reject/.test(each.getAttribute("aria-label") ?? each.textContent ?? ""),
          );
          button?.click();
          return Boolean(button);
        }),
      8000,
    );
    if (refused) await sleep(4000);

    await until(async () => world !== undefined && (await page.evaluate(() => Boolean(biggestVideo()))));
    await extension.triggerAction(page);
    await until(() => inRoot<number>(`(root) => root.querySelectorAll(".line").length`));

    // Play until the moment has loaded, then stand still on it.
    await page.evaluate(
      () =>
        void biggestVideo()
          .play()
          .catch(() => {}),
    );
    await until(() => page.evaluate((moment) => loadedUntil(biggestVideo()) > moment + 3, MOMENT), 40_000);
    await page.evaluate((moment) => {
      const video = biggestVideo();
      video.pause();
      video.currentTime = moment;
    }, MOMENT);
    // Let the list glide to the line and YouTube's controls fade.
    await page.mouse.move(640, 760);
    await sleep(4000);
  }

  async function shot(name: string) {
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    console.log(`wrote store/${name}.png`);
  }

  await open(false);
  await shot("1-transcript");

  await inRoot(`(root) => {
    const search = root.querySelector("input");
    search.value = "moon";
    search.dispatchEvent(new Event("input"));
  }`);
  await sleep(500);
  await shot("2-search");

  await open(true);
  await shot("3-dark");
} finally {
  await browser.close();
}
