// What both browser tests share: the test video, the place for results, and the list of checks.
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

export const VIDEO_ID = "_Awz9sOqNbw";
export const VIDEO_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;
export const OUT = "/tmp/yt-ext-test";
export const EXTENSION = join(import.meta.dirname, "../../dist");

/** One request the extension sent to YouTube, as the browser reported it. */
export type Sent = { url: string; origin?: string; cookie: boolean; status?: number };

export function createReport(browser: string) {
  const lines: string[] = [`== ${browser}, ${new Date().toISOString()} ==`];
  let failures = 0;
  const note = (text: string) => {
    lines.push(text);
    console.log(text);
  };
  return {
    note,
    check(name: string, ok: boolean, detail: unknown = "") {
      if (!ok) failures++;
      note(`${ok ? "pass" : "FAIL"}  ${name}${detail === "" ? "" : `  (${String(detail)})`}`);
    },
    requests(sent: Sent[], faked: boolean) {
      for (const { url, origin, cookie, status } of sent) {
        const path = new URL(url).pathname;
        // A request the fake answers never goes on the wire, so it has no final headers to show.
        if (faked) note(`request  ${path}  answered by the fake`);
        else note(`request  ${path}  Origin: ${origin ?? "(none)"}  cookies: ${cookie ? "sent" : "none"}  HTTP ${status ?? "?"}`); // prettier-ignore
      }
    },
    async save() {
      note(failures ? `${failures} check(s) failed` : "all checks passed");
      await mkdir(OUT, { recursive: true });
      await appendFile(join(OUT, "results.txt"), `${lines.join("\n")}\n\n`);
      process.exitCode = failures ? 1 : 0;
    },
  };
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks again until the answer is truthy, or gives the last answer after the timeout. */
export async function until<T>(ask: () => Promise<T>, timeout = 20_000): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const answer = await ask();
    if (answer || Date.now() > end) return answer;
    await sleep(250);
  }
}

/** What the panel shows right now. A function as text, to run in the page with the panel's shadow root. */
export const LOOK = `(root) => {
  const find = (selector) => root.querySelector(selector);
  const middle = (node) => {
    const box = node?.getBoundingClientRect();
    return box?.width ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
  };
  const lines = [...root.querySelectorAll(".line")];
  const video = [...document.querySelectorAll("video")].sort((a, b) => b.clientWidth - a.clientWidth)[0];
  const panel = find(".panel").getBoundingClientRect();
  const select = find("select");
  return {
    address: location.href,
    tab: middle(find(".tab")),
    open: !find(".panel").hidden,
    panel: { left: panel.left, top: panel.top, width: panel.width, height: panel.height },
    window: { width: innerWidth, height: innerHeight },
    lines: lines.length,
    line: lines[LINE] && { ...middle(lines[LINE]), start: Number(lines[LINE].dataset.start), text: lines[LINE].textContent },
    current: lines.findIndex((line) => line.hasAttribute("aria-current")),
    marks: [...root.querySelectorAll("mark")].slice(0, 3).map((mark) => mark.textContent),
    note: find("[role=status]").textContent,
    retry: !find(".note button").hidden,
    languages: [...select.options].map((option) => option.textContent),
    language: select.selectedOptions[0]?.textContent,
    languageShown: !find(".language").hidden,
    focus: root.activeElement?.className || root.activeElement?.tagName || "",
    dark: find(".ui").classList.contains("dark"),
    search: middle(find("input")),
    srt: middle(root.querySelectorAll(".actions button")[2]),
    video: video && { time: video.currentTime, paused: video.paused, duration: video.duration },
  };
}`.replaceAll("LINE", "8");

export type Look = {
  address: string;
  tab?: Point;
  open: boolean;
  panel: { left: number; top: number; width: number; height: number };
  window: { width: number; height: number };
  lines: number;
  line?: Point & { start: number; text: string };
  current: number;
  marks: string[];
  note: string;
  retry: boolean;
  languages: string[];
  language?: string;
  languageShown: boolean;
  focus: string;
  dark: boolean;
  search?: Point;
  srt?: Point;
  video?: { time: number; paused: boolean; duration: number };
};
export type Point = { x: number; y: number };
