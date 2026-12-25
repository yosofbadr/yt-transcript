// The button and the panel on the page. Everything is built node by node: YouTube forbids setting HTML from
// text (Trusted Types), and a transcript is text from a stranger.
import { clock } from "../../src/youtube.ts";
import type { Chapter, Segment } from "../../src/youtube.ts";
import { activeLine, exportOf, markParts, sections } from "./state.ts";
import type { ExportKind, Row, State } from "./state.ts";
import { styles } from "./styles.ts";

export type Actions = {
  toggle(): void;
  search(query: string): void;
  chooseTrack(trackId: string): void;
  retry(): void;
  /** Moves the page's video to a time in milliseconds. */
  seek(ms: number): void;
};

export type View = {
  /** Shows a state. Call it after every change. */
  render(state: State): void;
  /** Marks the line being said at a time in milliseconds, and keeps it in sight. */
  setTime(ms: number): void;
  focusPanel(): void;
  focusButton(): void;
};

const NO_SEGMENTS: Segment[] = [];

export function createView(actions: Actions): View {
  let state: State | undefined;
  let segments = NO_SEGMENTS;
  // The buttons in the list, one for each row shown.
  let lines: HTMLButtonElement[] = [];
  // The index of the line being said, or -1.
  let active = -1;
  // False once the person has scrolled the line being said out of sight.
  let following = true;
  // A short message such as "Copied", shown in place of the state's own.
  let flash: string | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;

  // A closed shadow root keeps YouTube's styles out and the page's scripts away from the panel.
  const host = document.createElement("yt-transcript");
  const root = host.attachShadow({ mode: "closed" });
  const ui = el("div", { className: "ui" });
  root.append(el("style", { textContent: styles }), ui);

  const tab = el("button", { type: "button", className: "tab", textContent: "Transcript" });
  tab.addEventListener("click", actions.toggle);

  const close = el("button", { type: "button", className: "button close", ariaLabel: "Close", textContent: "×" });
  close.addEventListener("click", actions.toggle);

  const language = el("select");
  language.addEventListener("change", () => actions.chooseTrack(language.value));
  const languageField = field("Language", language);
  languageField.classList.add("language");

  const searchBox = el("input", { type: "search", placeholder: "Search", autocomplete: "off", spellcheck: false });
  searchBox.addEventListener("input", () => actions.search(searchBox.value));

  // Screen readers read this line out when it changes.
  const note = el("p", { role: "status" });
  const retry = el("button", { type: "button", className: "button", textContent: "Try again" });
  retry.addEventListener("click", actions.retry);

  const list = el("ol", { className: "lines" });
  list.addEventListener("click", (event) => {
    const line = (event.target as Element).closest("button");
    if (!line) return;
    following = true;
    actions.seek(Number(line.dataset.start));
  });
  list.addEventListener("scroll", () => setFollowing(active < 0 || inSight(lines[active])), { passive: true });

  const follow = el("button", { type: "button", className: "button follow", textContent: "Go to current line" });
  follow.addEventListener("click", () => {
    setFollowing(true);
    showActive();
  });

  const exportButtons = (
    [
      ["text", "Copy text"],
      ["timestamped", "Copy with times"],
      ["srt", "Download .srt"],
    ] satisfies [ExportKind, string][]
  ).map(([kind, label]) => {
    const button = el("button", { type: "button", className: "button", textContent: label });
    button.addEventListener("click", () => void runExport(kind));
    return button;
  });

  const panel = el(
    "section",
    { className: "panel", ariaLabel: "Transcript", hidden: true },
    el("div", { className: "head" }, el("h2", { textContent: "Transcript" }), languageField, close),
    el("div", { className: "tools" }, field("Search the transcript", searchBox)),
    el("div", { className: "note" }, note, retry),
    el("div", { className: "body" }, list, follow),
    el("div", { className: "actions" }, ...exportButtons),
  );
  ui.append(tab, panel);

  // YouTube's shortcuts act on every key pressed outside a text field, and from outside the shadow root the
  // search field looks like a plain element: "k" typed there would pause the video. YouTube listens on
  // `document` on the way down, before the key reaches the panel, so the key has to stop at `window`,
  // which comes first. Stopping it there does not stop the typing itself.
  const keepKey = (event: KeyboardEvent) => {
    if (event.target !== host) return;
    event.stopPropagation();
    // The key no longer reaches the panel, so Escape is handled here.
    if (event.type === "keydown" && event.key === "Escape" && panel.contains(root.activeElement)) actions.toggle();
  };
  for (const type of ["keydown", "keyup", "keypress"] as const) window.addEventListener(type, keepKey, true);

  // YouTube's dark theme sets `dark` on <html>.
  const followTheme = () => ui.classList.toggle("dark", document.documentElement.hasAttribute("dark"));
  new MutationObserver(followTheme).observe(document.documentElement, { attributeFilter: ["dark"] });
  followTheme();

  function render(next: State) {
    // YouTube rebuilds parts of the page. Put the panel back if that removed it.
    if (!host.isConnected) document.documentElement.append(host);
    const previous = state;
    state = next;
    const { transcript, video } = next;
    const ready = transcript.status === "ready";

    tab.hidden = next.videoId === undefined || next.open;
    panel.hidden = !next.open;

    if (video !== previous?.video) {
      const options = (video?.tracks ?? []).map((track) => el("option", { value: track.id, textContent: track.name }));
      language.replaceChildren(...options);
      languageField.hidden = options.length < 2;
    }
    if (next.track) language.value = next.track.id;
    if (searchBox.value !== next.query) searchBox.value = next.query;
    for (const button of exportButtons) button.disabled = !ready;

    const nextSegments = ready ? transcript.segments : NO_SEGMENTS;
    if (nextSegments !== segments || next.query !== previous?.query) {
      segments = nextSegments;
      renderLines(next.query, video?.chapters ?? []);
    }
    retry.hidden = transcript.status !== "error";
    showNote();
  }

  function renderLines(query: string, chapters: Chapter[]) {
    const makeLine = (row: Row) => {
      const parts = markParts(row.text, query).map((part) =>
        part.marked ? el("mark", { textContent: part.text }) : part.text,
      );
      const line = el(
        "button",
        { type: "button", className: "line" },
        el("span", { className: "time", textContent: clock(row.start) }),
        el("span", { className: "text" }, ...parts),
      );
      line.dataset.start = String(row.start);
      return line;
    };
    lines = [];
    list.replaceChildren();
    for (const { title, rows } of sections(segments, chapters, query)) {
      if (title) list.append(el("li", { className: "chapter" }, el("h3", { textContent: title })));
      const made = rows.map(makeLine);
      lines.push(...made);
      list.append(...made.map((line) => el("li", {}, line)));
    }
    list.scrollTop = 0;
    active = -1;
    setFollowing(true);
  }

  function showNote() {
    const transcript = state?.transcript;
    if (flash) note.textContent = flash;
    else if (transcript?.status === "loading") note.textContent = "Loading the transcript…";
    else if (transcript?.status === "error") note.textContent = transcript.message;
    else if (transcript?.status === "ready" && state?.query.trim()) {
      note.textContent =
        lines.length === 0
          ? "No line matches"
          : `${lines.length} ${lines.length === 1 ? "line matches" : "lines match"}`;
    } else if (transcript?.status === "ready" && state?.track?.generated) {
      note.textContent = "Automatic captions. Names and technical terms may be wrong.";
    } else note.textContent = "";
  }

  function showFlash(text: string) {
    flash = text;
    showNote();
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flash = undefined;
      showNote();
    }, 2000);
  }

  function setTime(ms: number) {
    // With a search the list holds excerpts, not the lines in order, so none is marked.
    const index = state?.query.trim() ? -1 : activeLine(segments, ms);
    if (index === active) return;
    lines[active]?.removeAttribute("aria-current");
    active = index;
    lines[active]?.setAttribute("aria-current", "true");
    if (following) showActive();
  }

  /** Scrolls the list so the line being said sits a third of the way down. */
  function showActive() {
    const line = lines[active];
    if (!line) return;
    const top = line.offsetTop - list.clientHeight / 3;
    // Glide to a line that is near. Jump to one that is far, as after a seek.
    const glide = inSight(line) && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top, behavior: glide ? "smooth" : "auto" });
  }

  function inSight(line: HTMLElement): boolean {
    const top = line.offsetTop - list.scrollTop;
    return top + line.offsetHeight > 0 && top < list.clientHeight;
  }

  function setFollowing(value: boolean) {
    following = value;
    follow.hidden = value;
  }

  async function runExport(kind: ExportKind) {
    if (!state?.video || !state.track) return;
    const { text, fileName } = exportOf(kind, state.video, state.track, segments);
    if (fileName) return download(fileName, text);
    try {
      await navigator.clipboard.writeText(text);
      showFlash("Copied");
    } catch {
      showFlash("The browser did not allow the copy");
    }
  }

  function download(fileName: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/x-subrip" }));
    const link = el("a", { href: url, download: fileName, hidden: true });
    ui.append(link);
    link.click();
    link.remove();
    // The browser reads the link after the click returns, so it has to live a little longer.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return { render, setTime, focusPanel: () => searchBox.focus(), focusButton: () => tab.focus() };
}

/** Makes an element with its properties and children set. */
function el<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  properties: Partial<HTMLElementTagNameMap[Tag]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[Tag] {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

/** Wraps a control in a label that only screen readers read. */
function field(label: string, control: HTMLElement): HTMLLabelElement {
  return el("label", { className: "field" }, el("span", { className: "label", textContent: label }), control);
}
