// The backup route: downloads captions from the link YouTube lists for them, as most other tools do.

import { fetchCaptionLinks, request, type Segment, type Track, type Video } from "./youtube.ts";

type Captions = { events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string }[] }[] };

export async function fetchSegmentsFromLink(video: Video, track: Track): Promise<Segment[]> {
  // Links expire after a few hours, so a saved one would not work.
  const link = (await fetchCaptionLinks(video.id)).get(track.id);
  if (!link) throw new Error("YouTube gave no link for these captions");
  const url = new URL(link, "https://www.youtube.com");
  if (url.protocol !== "https:" || url.hostname !== "www.youtube.com") throw new Error("Not a YouTube caption link");
  url.searchParams.set("fmt", "json3");
  return parseCaptions((await (await request(url)).json()) as Captions);
}

export function parseCaptions({ events = [] }: Captions): Segment[] {
  const lines = events.flatMap(({ tStartMs: start = 0, dDurationMs: duration = 0, segs = [] }) => {
    const text = segs
      .map(({ utf8 = "" }) => utf8)
      .join("")
      .replace(/[\s\u200b]+/g, " ")
      .trim();
    return text ? [{ start, end: start + duration, text }] : [];
  });
  if (lines.length === 0) throw new Error("YouTube returned an empty transcript");
  // Auto-generated lines overlap, because YouTube shows two at once.
  return lines.map((line, index) => ({ ...line, end: Math.min(line.end, lines[index + 1]?.start ?? Infinity) }));
}
