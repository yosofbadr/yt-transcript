// Tries the Chrome build on YouTube: `node chrome.ts` (override binary with CHROME_BIN).
// Chrome runs headless with a new, empty profile. Results go to `OUT`.
// `node chrome.ts --offline` runs the same checks against fake-youtube.ts and sends YouTube nothing.
// Add `--by-script` to click by script and not by mouse, as the test does when a dialog of YouTube's covers the page.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { runChecks } from "./checks.ts";
import { answer } from "./fake-youtube.ts";
import { createReport, EXTENSION, OUT } from "./report.ts";
import type { Sent } from "./report.ts";

const offline = process.argv.includes("--offline");
const report = createReport(offline ? "Chrome, offline with a fake YouTube" : "Chrome");
const downloads = await mkdtemp(join(tmpdir(), "yt-ext-downloads-"));

// Branded Chrome takes an extension only over the debugging pipe, hence `pipe` and `enableExtensions`.
// With no `userDataDir`, Puppeteer makes a new profile and deletes it at the end.
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  pipe: true,
  enableExtensions: true,
  defaultViewport: { width: 1280, height: 800 },
  args: ["--mute-audio"],
});

try {
  report.note(await browser.version());
  const extension = await browser.installExtension(join(EXTENSION, "chrome"));
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();
  const client = await browser.target().createCDPSession();
  await client.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });

  // The requests the extension sends, with the headers Chrome put on the wire. The page's own requests to the
  // same addresses name another app in their body.
  const sent = new Map<string, Sent>();
  const headersSent = new Map<string, Record<string, string>>();
  cdp.on("Network.requestWillBeSent", ({ requestId, request }) => {
    const ours = /youtubei\/v1\/(player|get_panel)/.test(request.url) && /"ANDROID"|PAmodern_transcript_view/.test(request.postData ?? ""); // prettier-ignore
    if (ours || request.url.includes("/api/timedtext")) sent.set(requestId, { url: request.url, cookie: false });
  });
  cdp.on("Network.requestWillBeSentExtraInfo", ({ requestId, headers }) => headersSent.set(requestId, headers));
  cdp.on("Network.responseReceived", ({ requestId, response }) => {
    const request = sent.get(requestId);
    if (request) request.status = response.status;
  });
  await cdp.send("Network.enable");

  // The content script runs in its own world. Only from there can the closed shadow root be read.
  let world: number | undefined;
  cdp.on("Runtime.executionContextCreated", ({ context }) => {
    if (context.origin === `chrome-extension://${extension.id}`) world = context.id;
  });
  await cdp.send("Runtime.enable");

  if (offline) {
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const fake = answer(request.url(), request.method(), request.postData());
      if (fake) void request.respond(fake);
      // The download of the .srt file is a request too, for a link the page made itself.
      else if (request.url().startsWith("blob:")) void request.continue();
      else void request.abort();
    });
  }

  await runChecks(
    {
      browser: "chrome",
      offline,
      byScript: process.argv.includes("--by-script"),
      async keyListeners() {
        const found: string[] = [];
        for (const name of ["window", "document", "document.documentElement", "document.body"]) {
          const { result } = await cdp.send("Runtime.evaluate", { expression: name });
          const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId! });
          for (const { type, useCapture } of listeners)
            if (type.startsWith("key")) found.push(`${name} ${type}${useCapture ? " (on the way down)" : ""}`);
        }
        return found.join(", ") || "none";
      },
      downloads,
      goto: async (url) => void (await page.goto(url, { waitUntil: "domcontentloaded" })),
      async inRoot<T>(fn: string) {
        if (world === undefined) throw new Error("The content script has not started");
        const { result, exceptionDetails } = await cdp.send("Runtime.evaluate", {
          contextId: world,
          returnByValue: true,
          expression: `(${fn})(chrome.dom.openOrClosedShadowRoot(document.querySelector("yt-transcript")))`,
        });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value as T;
      },
      inPage: <T>(fn: string) => page.evaluate(`(${fn})()`) as Promise<T>,
      click: ({ x, y }) => page.mouse.click(x, y),
      type: (text) => page.keyboard.type(text),
      press: (key) => page.keyboard.press(key),
      shot: async (name) => void (await page.screenshot({ path: join(OUT, `${offline ? "offline-" : ""}chrome-${name}.png`) })), // prettier-ignore
      toolbar: () => extension.triggerAction(page),
      async sent() {
        const all = [...sent].map(([id, request]) => {
          const headers = Object.entries(headersSent.get(id) ?? {});
          const header = (name: string) => headers.find(([key]) => key.toLowerCase() === name)?.[1];
          return { ...request, origin: header("origin"), cookie: header("cookie") !== undefined };
        });
        // The page's own player asks for caption links too, with the person's cookies. The extension sends none.
        return all.filter(({ url, cookie }) => !(url.includes("/api/timedtext") && cookie));
      },
    },
    report,
  );
} catch (error) {
  report.check("the test ran to its end", false, error);
} finally {
  await browser.close();
  await rm(downloads, { recursive: true });
  await report.save();
}
