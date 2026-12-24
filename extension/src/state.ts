// What the panel knows and how that changes. Nothing here touches the page, so the tests can import it.
import { searchSegments } from "../../src/search.ts";
import { BlockedError, toSrt, toText, toTimestampedText } from "../../src/youtube.ts";
import type { Segment, Track, Video } from "../../src/youtube.ts";

export type Transcript =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; segments: Segment[] }
  | { status: "error"; message: string };

export type State = {
  /** The video in the address, if the page is a video. */
  videoId?: string;
  open: boolean;
  /** Known once YouTube has answered the first request. Holds the languages. */
  video?: Video;
  /** The language shown. */
  track?: Track;
  transcript: Transcript;
  query: string;
};

export const initial: State = { open: false, transcript: { status: "idle" }, query: "" };

/** The address changed. Another video starts empty, and a page without a video closes the panel. */
export function navigate(state: State, videoId: string | undefined): State {
  if (videoId === state.videoId) return state;
  return { ...initial, videoId, open: state.open && videoId !== undefined };
}

/** Opens or closes the panel. It opens only on a video. */
export function toggle(state: State): State {
  return { ...state, open: !state.open && state.videoId !== undefined };
}

/** True when the panel is open and has not asked YouTube yet. Nothing is fetched before that. */
export function needsTranscript(state: State): boolean {
  return state.open && state.videoId !== undefined && state.transcript.status === "idle";
}

export function loading(state: State): State {
  return { ...state, transcript: { status: "loading" } };
}

/** YouTube sent the video's details. Ignored if the person has moved to another video since. */
export function gotVideo(state: State, video: Video): State {
  if (video.id !== state.videoId || state.video) return state;
  return { ...state, video, track: video.defaultTrack };
}

/** YouTube sent the lines. Ignored if the person has picked another video or language since. */
export function gotSegments(state: State, video: Video, track: Track, segments: Segment[]): State {
  if (state.video !== video || state.track !== track) return state;
  return { ...state, transcript: { status: "ready", segments } };
}

/** A request failed. `track` is the language it was for, or undefined if it was for the video's details. */
export function failed(state: State, videoId: string, track: Track | undefined, message: string): State {
  if (state.videoId !== videoId || state.track !== track) return state;
  return { ...state, transcript: { status: "error", message } };
}

export function retry(state: State): State {
  return { ...state, transcript: { status: "idle" } };
}

export function chooseTrack(state: State, trackId: string): State {
  const track = state.video?.tracks.find((other) => other.id === trackId);
  if (!track || track === state.track) return state;
  return { ...state, track, transcript: { status: "idle" } };
}

export function search(state: State, query: string): State {
  return { ...state, query };
}

/** The text to show for a failed request: the error's own message, plus a hint when YouTube refuses this network. */
export function messageOf(error: unknown): string {
  const own = (error as { message?: unknown } | null)?.message;
  const message = typeof own === "string" && own ? own : "Something went wrong";
  return error instanceof BlockedError ? `${message}. This is about your network, not this video.` : message;
}

/** The index of the line being said at a time, or -1 before the first line. */
export function activeLine(segments: Segment[], ms: number): number {
  let low = 0;
  let high = segments.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (segments[middle].start <= ms) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export type Row = { start: number; text: string };

/** The lines to list: every line, or with a search the lines where the words were found, with the text around them. */
export function rows(segments: Segment[], query: string): Row[] {
  return query.trim() ? searchSegments(segments, query) : segments;
}

/** Cuts a text into the parts that match the search and the parts between, in order. */
export function markParts(text: string, query: string): { text: string; marked: boolean }[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [{ text, marked: false }];
  // The same pattern as searchSegments in src/search.ts, which keeps its own to itself.
  const word = (value: string) => value.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/['’]/g, "['’]");
  const pattern = new RegExp(words.map(word).join("\\s+"), "giu");

  const parts: { text: string; marked: boolean }[] = [];
  let end = 0;
  for (const { index, 0: found } of text.matchAll(pattern)) {
    if (index > end) parts.push({ text: text.slice(end, index), marked: false });
    parts.push({ text: found, marked: true });
    end = index + found.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), marked: false });
  return parts;
}

export type ExportKind = "text" | "timestamped" | "srt";

/** The text of one of the three actions. Only the `.srt` one is a file, so only it has a name. */
export function exportOf(
  kind: ExportKind,
  video: Video,
  track: Track,
  segments: Segment[],
): { text: string; fileName?: string } {
  if (kind === "text") return { text: toText(segments) };
  if (kind === "timestamped") return { text: toTimestampedText(segments) };
  return { text: toSrt(segments), fileName: srtFileName(video, track) };
}

/** "Title.en.srt", the form video players match to a video file. */
function srtFileName(video: Video, track: Track): string {
  const title = video.title
    // Characters a file name may not hold on Windows, macOS or Linux.
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // A leading dot would hide the file.
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return `${title || video.id}.${track.language}.srt`;
}
