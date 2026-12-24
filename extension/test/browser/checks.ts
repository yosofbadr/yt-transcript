// The checks both browsers run. Each browser's script gives a `Driver`, its way to load a page, click and look.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { LOOK, sleep, until, VIDEO_URL } from "./report.ts";
import type { createReport, Look, Point, Sent } from "./report.ts";

export type Driver = {
  browser: "chrome" | "firefox";
  /** True when fake-youtube.ts answers in place of YouTube. */
  offline: boolean;
  goto(url: string): Promise<void>;
  /** Runs `fn(root)` where the panel's closed shadow root can be read. `fn` is a function as text. */
  inRoot<T>(fn: string): Promise<T>;
  /** Runs `fn()` as the page's own script would. */
  inPage<T>(fn: string): Promise<T>;
  click(point: Point): Promise<void>;
  type(text: string): Promise<void>;
  press(key: "Escape" | "Backspace"): Promise<void>;
  shot(name: string): Promise<void>;
  /** The requests the extension has sent so far. */
  sent(): Promise<Sent[]>;
  /** Clicks the extension's button in the browser's toolbar. */
  toolbar(): Promise<void>;
  /** The folder where the browser saves downloads. */
  downloads: string;
  /** Where the page listens for keys, as a line of text, if the browser can tell. */
  keyListeners?(): Promise<string>;
  /** Clicks by script even when nothing covers the page, to try that path offline. */
  byScript?: boolean;
};

// Where each thing the test clicks is in the panel: a selector, and which of its matches.
const TARGETS = { tab: [".tab", 0], line: [".line", 8], search: ["input", 0], srt: [".actions button", 2] } as const;

export async function runChecks(driver: Driver, report: ReturnType<typeof createReport>) {
  const { offline } = driver;
  // Offline, Chrome's requests are answered before they leave it, so they have no final headers to show.
  // Firefox's go over the wire to a fake server on this machine, and do.
  const faked = offline && driver.browser === "chrome";
  const look = () => driver.inRoot<Look>(LOOK);
  /** Looks until `done` says yes, and gives the last look either way. */
  const lookUntil = async (done: (seen: Look) => unknown, timeout?: number) => {
    let seen = await look();
    await until(async () => done((seen = await look())), timeout);
    return seen;
  };

  await driver.goto(VIDEO_URL);
  // Wait for the video to have a length. The fake page's video has no film, and a browser that does not start
  // the video may not load it either, so go on without one after a while.
  let now = await until(() => look().then((seen) => (offline || seen.video?.duration ? seen : undefined), () => undefined), 15_000); // prettier-ignore
  now ??= await look().catch(() => undefined);
  if (!now) throw new Error("The extension's button did not show up on the page");
  // YouTube asks a new visitor about cookies a few seconds after the page shows.
  if (!offline) await sleep(6000);
  now = await look();
  await driver.shot("page");
  report.note(`page: ${now.address}, video: ${JSON.stringify(now.video)}`);
  if (!now.address.startsWith(VIDEO_URL)) throw new Error("YouTube did not show the video page");
  report.check("button shows on a video, panel is closed", Boolean(now.tab) && !now.open);
  report.check("nothing is fetched before the panel opens", (await driver.sent()).length === 0);

  // A dialog of YouTube's, such as the one about cookies, lies over the whole page and takes every mouse click.
  // The test leaves the dialog alone. It then clicks the panel's elements from the script side instead.
  const onTop = await driver.inPage<string>(
    `() => document.elementFromPoint(${now.tab!.x}, ${now.tab!.y})?.tagName ?? ""`,
  );
  let covered = onTop !== "YT-TRANSCRIPT" || Boolean(driver.byScript);
  const noteCover = (what: string) => {
    report.note(`NOTE  ${what} The test leaves it alone.`);
    report.note(
      "NOTE  So clicks, the search text and Escape go to the panel's elements by script, not by mouse and keys.",
    );
    report.note("NOTE  Not tested in this run: where the keyboard focus goes, and typing with real keys. The offline run tests those."); // prettier-ignore
  };
  if (driver.byScript) noteCover("The test was asked to click by script.");
  else if (covered) noteCover(`YouTube shows a dialog over the page (on top: ${onTop}).`);
  if (driver.keyListeners) report.note(`page's key listeners: ${await driver.keyListeners()}`);
  const click = async (name: keyof typeof TARGETS, point: Point | undefined) => {
    if (!covered && point) return driver.click(point);
    const [selector, index] = TARGETS[name];
    await driver.inRoot(`(root) => {
      const node = root.querySelectorAll("${selector}")[${index}];
      node.focus();
      node.click();
    }`);
  };

  await click("tab", now.tab);
  if (!covered && !(await lookUntil((seen) => seen.open, 3000)).open) {
    // The dialog can come up between the look and the click, and then it takes the click.
    const nowOnTop = await driver.inPage<string>(
      `() => document.elementFromPoint(${now.tab!.x}, ${now.tab!.y})?.tagName ?? ""`,
    );
    covered = true;
    noteCover(`The mouse click on the button did not open the panel (on top now: ${nowOnTop}).`);
    await click("tab", now.tab);
  }
  now = await lookUntil((seen) => seen.lines > 0 || seen.retry);
  report.check("lines appear", now.lines > 0, `${now.lines} lines, note: "${now.note}"`);
  if (!covered) report.check("focus moves into the panel", now.focus === "INPUT", now.focus);
  report.check("panel is 380 wide and starts below the top bar", now.panel.top === 56 && now.panel.width === 380, JSON.stringify(now.panel)); // prettier-ignore
  report.check("language menu lists more than one language", now.languageShown && now.languages.length > 1, `${now.languages.length} languages, showing ${now.language}`); // prettier-ignore
  report.requests(await driver.sent(), faked);
  if (now.lines === 0) throw new Error(`No transcript: ${now.note}`);

  const line = now.line!;
  await click("line", line);
  // A video with no film reports no time passing, so the fake run says it for it.
  if (offline) await driver.inPage(`() => document.querySelector("video").dispatchEvent(new Event("timeupdate"))`);
  now = await lookUntil((seen) => Math.abs((seen.video?.time ?? -9) - line.start / 1000) < 2 && seen.current === 8, 5000); // prettier-ignore
  report.check("a click on a line moves the video", Math.abs(now.video!.time - line.start / 1000) < 2, `line at ${line.start / 1000}s, video at ${now.video!.time}s`); // prettier-ignore
  report.check("the line being said is marked", now.current === 8, `line ${now.current}`);
  await driver.shot("light");

  const word = line.text.match(/\p{L}{4,}/u)?.[0] ?? "the";
  if (covered) {
    await driver.inRoot(`(root) => {
      const input = root.querySelector("input");
      input.value = "${word}";
      input.dispatchEvent(new Event("input"));
    }`);
  } else {
    // Keys typed in the search must not reach the page, where "k" pauses the video and "f" goes full screen.
    // YouTube listens on `document` and `document.body` on the way down, so the test listens there too.
    await driver.inPage(`() => {
      window.keysSeen = 0;
      for (const type of ["keydown", "keypress", "keyup"]) {
        document.addEventListener(type, () => window.keysSeen++, true);
        document.body.addEventListener(type, () => window.keysSeen++, true);
        document.addEventListener(type, () => window.keysSeen++);
      }
    }`);
    const paused = now.video!.paused;
    await click("search", now.search);
    await driver.type("kf");
    await sleep(500);
    now = await look();
    const typed = await driver.inRoot<string>(`(root) => root.querySelector("input").value`);
    const keysSeen = await driver.inPage<number>(`() => window.keysSeen`);
    report.check("typing lands in the search field", typed === "kf", `field holds "${typed}"`);
    report.check("keys typed in the search stay in the panel", keysSeen === 0 && now.video!.paused === paused, `the page saw ${keysSeen} keys, paused ${paused} -> ${now.video!.paused}`); // prettier-ignore
    await driver.press("Backspace");
    await driver.press("Backspace");
    await driver.type(word);
  }
  await sleep(300);
  now = await look();
  report.check("search marks the word", now.marks[0]?.toLowerCase() === word.toLowerCase(), `"${word}": ${now.note}, marked ${JSON.stringify(now.marks)}`); // prettier-ignore
  await driver.shot("search");
  await driver.inRoot(`(root) => {
    const input = root.querySelector("input");
    input.value = "";
    input.dispatchEvent(new Event("input"));
  }`);

  const wasDark = now.dark;
  await driver.inPage(`() => document.documentElement.toggleAttribute("dark")`);
  await sleep(300);
  now = await look();
  report.check("the panel follows YouTube's dark theme", now.dark !== wasDark, `dark ${wasDark} -> ${now.dark}`);
  await driver.shot(now.dark ? "dark" : "light-again");
  await driver.inPage(`() => document.documentElement.toggleAttribute("dark")`);

  await click("srt", now.srt);
  // Firefox makes the file empty first and fills it a moment later, from a ".part" file next to it.
  const file = await until(async () => {
    const names = await readdir(driver.downloads);
    const name = names.find((one) => one.endsWith(".srt"));
    const done =
      name && !names.some((one) => one.endsWith(".part")) && (await stat(join(driver.downloads, name))).size > 0;
    return done ? name : undefined;
  }, 8000);
  const srt = file ? await readFile(join(driver.downloads, file), "utf8") : "";
  report.check("the .srt file downloads", srt.startsWith("1\n00:00:"), `"${file}", ${srt.length} characters`);

  // Escape closes the panel only when the focus is in it. A dialog of YouTube's may not let the focus go there.
  let focused = true;
  if (covered) {
    focused = await driver.inRoot<boolean>(`(root) => {
      const input = root.querySelector("input");
      input.focus();
      const focused = root.activeElement === input;
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
      return focused;
    }`);
  } else {
    await click("search", now.search);
    await driver.press("Escape");
  }
  await sleep(300);
  now = await look();
  if (focused) {
    report.check(
      "Escape closes the panel",
      !now.open && Boolean(now.tab),
      `open: ${now.open}, button: ${Boolean(now.tab)}`,
    );
  } else {
    report.note("NOTE  Not tested in this run: Escape. YouTube's dialog keeps the focus, so the panel cannot have it.");
    await driver.inRoot(`(root) => root.querySelector(".close").click()`);
    await sleep(300);
    now = await look();
    report.check("the close button closes the panel", !now.open && Boolean(now.tab), `open: ${now.open}, button: ${Boolean(now.tab)}`); // prettier-ignore
  }
  if (!covered) report.check("focus goes back to the button", now.focus === "tab", now.focus);

  const before = (await driver.sent()).length;
  await driver.toolbar();
  now = await lookUntil((seen) => seen.open, 5000);
  report.check(
    "the toolbar button opens the panel",
    now.open && now.lines > 0,
    `open: ${now.open}, ${now.lines} lines`,
  );
  report.check("opening again fetches nothing", (await driver.sent()).length === before);

  // Another language costs two more requests to YouTube, so only one browser asks for it there.
  if (offline || driver.browser === "chrome") {
    const first = now.line?.text;
    await driver.inRoot(`(root) => {
      const select = root.querySelector("select");
      select.selectedIndex = select.selectedIndex === 0 ? 1 : 0;
      select.dispatchEvent(new Event("change"));
    }`);
    now = await lookUntil((seen) => (seen.lines > 0 && seen.line?.text !== first) || seen.retry);
    report.check("another language loads", now.lines > 0 && now.line?.text !== first, `${now.language}: ${now.lines} lines, "${now.line?.text}", note: "${now.note}"`); // prettier-ignore
    report.requests((await driver.sent()).slice(before), faked);
  }
  if (offline) {
    // The fake gives French only through its caption link, the second route.
    await driver.inRoot(`(root) => {
      const select = root.querySelector("select");
      select.selectedIndex = 2;
      select.dispatchEvent(new Event("change"));
    }`);
    now = await lookUntil((seen) => seen.line?.text.includes("Ceci") || seen.retry);
    report.check("a language the first route lacks loads from its caption link", Boolean(now.line?.text.includes("Ceci")), `${now.language}: ${now.lines} lines, "${now.line?.text}", note: "${now.note}"`); // prettier-ignore
  }

  // The address changes with no page load and no event from YouTube: the once-a-second look has to see it.
  await driver.inPage(`() => history.pushState({}, "", "/feed/subscriptions")`);
  now = await lookUntil((seen) => !seen.open && !seen.tab, 3000);
  report.check("a page that is not a video closes the panel and hides the button", !now.open && !now.tab, `open: ${now.open}, button: ${Boolean(now.tab)}`); // prettier-ignore
  await driver.inPage(`() => {
    history.pushState({}, "", "${VIDEO_URL}");
    document.dispatchEvent(new Event("yt-navigate-finish"));
  }`);
  now = await look();
  report.check("YouTube's navigation event brings the button back at once, with an empty panel", Boolean(now.tab) && !now.open && now.lines === 0, `button: ${Boolean(now.tab)}, lines: ${now.lines}`); // prettier-ignore
}
