// Finds a video's transcript, saves it on disk, and formats it for the command line and the MCP server.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  BlockedError,
  clock,
  fetchSegments,
  fetchVideo,
  findTrack,
  type Segment,
  toSrt,
  toText,
  toTimestampedText,
  type Track,
  type Video,
  videoIdFromInput,
} from "./youtube.ts";

export type Transcript = { video: Video; track: Track; segments: Segment[] };
export type Format = "text" | "timestamps" | "srt" | "json";
type Saved = { savedAt: number; video: Video; transcripts: Record<string, Segment[]> };

const DAY = 24 * 60 * 60 * 1000;
const SAVED_FOR = 30 * DAY;
const PAUSE_BETWEEN_VIDEOS = 2000;

function cacheDir(): string {
  return (
    process.env.YT_TRANSCRIPT_CACHE ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "yt-transcript")
  );
}

/** Uses the first language the video has, or its default captions if no language is given. */
export async function getTranscript(input: string, languages: string[] = [], fresh = false): Promise<Transcript> {
  const id = videoIdFromInput(input);
  if (!id) throw new Error(`Not a YouTube video link or ID: ${input}`);

  let saved = fresh ? undefined : await readSaved(id);
  if (!saved) {
    await waitForTurn();
    saved = { savedAt: Date.now(), video: await explainBlock(fetchVideo(id)), transcripts: {} };
  }
  const { video, transcripts } = saved;

  const track = languages.length > 0 ? findTrack(video, languages) : video.defaultTrack;
  if (!track) {
    throw new Error(`No captions in ${languages.join(", ")}. Available languages: ${languageCodes(video.tracks)}`);
  }

  let segments = transcripts[track.id];
  if (!segments) {
    segments = await explainBlock(fetchSegments(video, track)).catch((error: Error) => {
      if (error instanceof BlockedError) throw error;
      const others = video.tracks.filter((other) => other !== track);
      const hint = others.length > 0 ? ` Other languages to try: ${languageCodes(others)}` : "";
      throw new Error(`Could not get the ${track.name} captions. ${error.message}.${hint}`);
    });
    transcripts[track.id] = segments;
    await writeSaved(saved);
  }
  return { video, track, segments };
}

/** Keeps the lines between two times, given in milliseconds. */
export function between(transcript: Transcript, from = 0, to = Infinity): Transcript {
  const segments = transcript.segments.filter(({ start, end }) => end > from && start < to);
  if (segments.length === 0) {
    throw new Error(
      `Nothing is said in that time range. The last line starts at ${clock(transcript.segments.at(-1)!.start)}`,
    );
  }
  return { ...transcript, segments };
}

export function format({ video, track, segments }: Transcript, as: Format): string {
  const url = `https://www.youtube.com/watch?v=${video.id}`;
  if (as === "srt") return toSrt(segments);
  if (as === "json") {
    return JSON.stringify({
      id: video.id,
      url,
      title: video.title,
      channel: video.channel,
      language: track.language,
      generated: track.generated,
      languages: video.tracks.map(({ language }) => language),
      segments: segments.map(({ start, end, text }) => ({ start: start / 1000, end: end / 1000, text })),
    });
  }

  const others = video.tracks.filter((other) => other.id !== track.id);
  const header = [
    `# ${video.title}`,
    "",
    `Channel: ${video.channel}`,
    `Video: ${url}`,
    `Captions: ${track.name} [${track.language}]`,
    ...(others.length > 0 ? [`Other languages: ${languageCodes(others)}`] : []),
  ].join("\n");
  return `${header}\n\n${as === "timestamps" ? toTimestampedText(segments) : toText(segments)}`;
}

/** Cuts a transcript to about this many characters. "next" is where the rest starts, in milliseconds. */
export function firstPart(transcript: Transcript, maxLength: number): { part: Transcript; next?: number } {
  let length = 0;
  const cut = transcript.segments.findIndex(({ text }, index) => (length += text.length + 12) > maxLength && index > 0);
  if (cut === -1) return { part: transcript };
  return { part: { ...transcript, segments: transcript.segments.slice(0, cut) }, next: transcript.segments[cut].start };
}

/** Reads "90", "1:30" or "1:02:05" as milliseconds. */
export function parseTime(text: string): number {
  if (!/^\d+(:[0-5]?\d){0,2}(\.\d+)?$/.test(text))
    throw new Error(`Not a time: ${text}. Use a form like 1:30 or 1:02:05`);
  return Math.round(text.split(":").reduce((total, part) => total * 60 + Number(part), 0) * 1000);
}

export { clock };

function languageCodes(tracks: Track[]): string {
  return tracks.map(({ language }) => language).join(", ");
}

async function explainBlock<T>(request: Promise<T>): Promise<T> {
  return request.catch((error: unknown) => {
    if (!(error instanceof BlockedError)) throw error;
    throw new BlockedError(
      `${error.message}. Stop here and try again later, because more requests can extend the block.`,
    );
  });
}

async function readSaved(id: string): Promise<Saved | undefined> {
  try {
    const saved = JSON.parse(await readFile(join(cacheDir(), `${id}.json`), "utf8")) as Saved;
    if (Date.now() - saved.savedAt > SAVED_FOR) return undefined;
    // JSON makes a copy of the default track, but it has to be the one in the list.
    const { tracks, defaultTrack } = saved.video;
    saved.video.defaultTrack = tracks.find(({ id }) => id === defaultTrack.id) ?? defaultTrack;
    return saved;
  } catch {
    return undefined;
  }
}

async function writeSaved(saved: Saved): Promise<void> {
  await writeWhole(`${saved.video.id}.json`, JSON.stringify(saved));
}

/** Spaces out new videos, including between separate runs, so a long list does not trigger YouTube's rate limit. */
async function waitForTurn(): Promise<void> {
  const last = Number(await readFile(join(cacheDir(), "next-request"), "utf8").catch(() => 0));
  const now = Date.now();
  // A time far ahead means the clock changed.
  const turn = last - now > 5 * 60 * 1000 ? now : Math.max(now, last || 0);
  await writeWhole("next-request", String(turn + PAUSE_BETWEEN_VIDEOS));
  await sleep(turn - now);
}

/** Saving is optional, so a read-only disk is not an error. */
async function writeWhole(name: string, content: string): Promise<void> {
  const path = join(cacheDir(), name);
  const temporary = `${path}.${process.pid}`;
  try {
    await mkdir(cacheDir(), { recursive: true });
    await writeFile(temporary, content);
    await rename(temporary, path);
  } catch {
    // Not saved.
  }
}
