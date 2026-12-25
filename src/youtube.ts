// Reads video details and transcripts from the requests YouTube's own app and website make.
// raycast/src/youtube.ts is a copy of this file without the backup routes, without `describe`, and without
// `transport`, which only a browser needs. Make other fixes in both places.

export type Track = { id: string; language: string; name: string; generated: boolean };
export type Segment = { start: number; end: number; text: string };
export type Chapter = { start: number; title: string };
export type Video = {
  id: string;
  title: string;
  channel: string;
  chapters: Chapter[];
  tracks: Track[];
  defaultTrack: Track;
};

type CaptionTrack = {
  languageCode: string;
  kind?: string;
  vssId?: string;
  baseUrl?: string;
  name?: { simpleText?: string; runs?: { text: string }[] };
};
type PlayerResponse = {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { title?: string; author?: string; shortDescription?: string };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: CaptionTrack[];
      audioTracks?: { defaultCaptionTrackIndex?: number; captionTrackIndices?: number[] }[];
      defaultAudioTrackIndex?: number;
    };
  };
};
type TranscriptPanel = {
  content?: {
    engagementPanelSectionListRenderer?: {
      content?: { sectionListRenderer?: { contents?: { itemSectionRenderer?: { contents?: PanelItem[] } }[] } };
    };
  };
};
type PanelItem = {
  macroMarkersPanelItemViewModel?: {
    item?: { timelineItemViewModel?: { contentItems?: { transcriptSegmentViewModel?: { simpleText?: string } }[] } };
    onTap?: { innertubeCommand?: { watchEndpoint?: { startTimeSeconds?: number } } };
  };
};

/** YouTube refused the request because of this IP address, not because of the video. */
export class BlockedError extends Error {}

/**
 * How every request is sent. Node uses it as it is. A browser replaces `send`, because YouTube refuses a request
 * that names another site as its sender, and sets `readsPages` to false, because it cannot read the video page.
 * src/web/index.ts does both for a web page, and extension/src/transport.ts for the browser extension.
 */
export const transport = {
  send: (url: string | URL, init: RequestInit): Promise<Response> => fetch(url, init),
  readsPages: true,
};

const PLAYER_URL = "https://www.youtube.com/youtubei/v1/player";
const PANEL_URL = "https://www.youtube.com/youtubei/v1/get_panel";
const PANEL_ID = "PAmodern_transcript_view";
const WEB_CLIENT = { clientName: "WEB", clientVersion: "2.20261222.00.00" };
// Site languages of YouTube that few videos have captions in.
const RARE_LANGUAGES = ["zu", "is", "sw", "af", "eu"];
// Enough languages to recognize a wrong one, without sending a request for each of a video's 50.
const MAX_COMPARED = 5;
const CONTEXT = { client: { clientName: "ANDROID", clientVersion: "20.10.38", hl: "en" } };
// A line with a time in it, such as "1:07", or a range, such as "1:07 - 2:30".
const CHAPTER = /^(.*?)(?<![\d:])((?:\d{1,2}:)?\d{1,3}:\d{2})(?:\s*[-–—]\s*(?:\d{1,2}:)?\d{1,3}:\d{2})?(?!:?\d)(.*)$/;
// The marks between a chapter's time and its title.
const EDGES = /^[\s\-–—|:•·.)\]>]+|[\s\-–—|:•·([<]+$/g;
// Chinese and Japanese put no spaces between words, so a caption line can end in the middle of one.
const UNSPACED = "[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}\\uff01-\\uff65]";
const STARTS_UNSPACED = new RegExp(`^${UNSPACED}`, "u");
const ENDS_UNSPACED = new RegExp(`${UNSPACED}$`, "u");
const VIDEO_ID = /^[\w-]{11}$/;

/** Returns the video ID in a YouTube link, or undefined if the text is not one. */
export function videoIdFromLink(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return undefined;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (host === "youtu.be") id = path[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = ["shorts", "embed", "live", "v"].includes(path[0]) ? path[1] : url.searchParams.get("v");
  }
  return id && VIDEO_ID.test(id) ? id : undefined;
}

/** Like videoIdFromLink, but also accepts a bare ID. Only for text typed as a video. */
export function videoIdFromInput(text: string): string | undefined {
  const trimmed = text.trim();
  return VIDEO_ID.test(trimmed) ? trimmed : videoIdFromLink(trimmed);
}

export async function fetchVideo(id: string): Promise<Video> {
  let player: PlayerResponse;
  try {
    player = await requestPlayer(id);
    if (player.playabilityStatus?.status === "LOGIN_REQUIRED") throw new Error("YouTube asked for a sign-in");
  } catch (error) {
    if (!transport.readsPages) throw error;
    player = await requestPlayerWithPageKey(id);
  }

  const { status, reason } = player.playabilityStatus ?? {};
  if (/not a bot/i.test(reason ?? "")) throw new BlockedError("YouTube is asking this IP address to sign in");
  if (status && status !== "OK") throw new Error(reason || `YouTube refused this video (${status})`);

  const captions = player.captions?.playerCaptionsTracklistRenderer;
  const allTracks = (captions?.captionTracks ?? []).map((track): Track => ({
    id: trackId(track),
    language: track.languageCode,
    name: track.name?.simpleText ?? track.name?.runs?.map((run) => run.text).join("") ?? track.languageCode,
    generated: track.kind === "asr",
  }));
  if (allTracks.length === 0) throw new Error("This video has no captions");

  // YouTube gives the same text for "pt" and "pt-BR", so keep one track for each language, written captions first.
  const best = ({ language }: Track): Track => {
    const matches = allTracks.filter((track) => baseLanguage(track.language) === baseLanguage(language));
    return matches.find((track) => !track.generated) ?? matches[0];
  };
  const versions = (track: Track) =>
    new Set(allTracks.filter((other) => best(other) === track).map((other) => other.language)).size;
  const tracks = allTracks.filter((track) => track === best(track));
  // "Portuguese (Brazil)" would be a guess when the video also has another Portuguese.
  for (const track of tracks) if (versions(track) > 1) track.name = track.name.replace(/ \(.*\)$/, "");
  // YouTube's name usually says so already, but not always.
  for (const track of tracks) {
    if (track.generated && !/auto-generated/.test(track.name)) track.name += " (auto-generated)";
  }
  // Dubbed videos list many audio tracks. The original one is the default, and its own captions come first.
  const audio = captions?.audioTracks?.[captions.defaultAudioTrackIndex ?? 0];
  const defaultIndex = audio?.defaultCaptionTrackIndex ?? audio?.captionTrackIndices?.[0] ?? 0;
  const defaultTrack = allTracks[defaultIndex] ?? allTracks[0];

  return {
    id,
    title: player.videoDetails?.title ?? id,
    channel: player.videoDetails?.author ?? "",
    chapters: parseChapters(player.videoDetails?.shortDescription ?? ""),
    tracks,
    defaultTrack: best(defaultTrack),
  };
}

/** Gives the download link of each caption track, by track ID. */
export async function fetchCaptionLinks(id: string): Promise<Map<string, string>> {
  const tracks = (await requestPlayer(id)).captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  return new Map(tracks.flatMap((track) => (track.baseUrl ? [[trackId(track), track.baseUrl] as const] : [])));
}

function trackId(track: CaptionTrack): string {
  return track.vssId ?? `${track.kind ?? ""}.${track.languageCode}`;
}

/** Finds the first language the video has. Regions are ignored, so "en" also matches "en-GB". */
export function findTrack(video: Video, languages: string[]): Track | undefined {
  for (const wanted of languages.map(baseLanguage)) {
    const match = video.tracks.find((track) => baseLanguage(track.language) === wanted);
    if (match) return match;
  }
  return undefined;
}

/**
 * Reads the transcript that YouTube's website shows under "Show transcript".
 * Throws when it cannot be sure the text is in the requested language.
 */
export async function fetchSegments(video: Video, track: Track): Promise<Segment[]> {
  // The default captions are what YouTube falls back to, so they need no check. The exception is captions
  // the uploader named, with an ID like ".en.nP7-2PuUl7o", because YouTube sometimes falls back to others.
  const isDefault = track === video.defaultTrack;
  const named = /\..+\./.test(track.id);
  const trusted = isDefault && !(named && video.tracks.length > 1);

  // For a language it cannot match, YouTube returns other captions instead of an error.
  // Asking for one the video lacks shows what those captions are.
  const missing = RARE_LANGUAGES.find((rare) => video.tracks.every((other) => baseLanguage(other.language) !== rare));
  const [segments, substitute] = await Promise.all([
    requestTranscript(video.id, track.language),
    !trusted && missing ? requestTranscript(video.id, missing) : undefined,
  ]);
  if (!substitute || toText(substitute) !== toText(segments)) return segments;

  // The substitute is usually the default captions, so it is only wrong if it reads like another language's.
  if (isDefault) {
    const others = video.tracks.filter((other) => other !== track).slice(0, MAX_COMPARED);
    const texts = await Promise.all(
      others.map((other) =>
        requestTranscript(video.id, other.language).catch((error: Error): Segment[] => {
          if (error instanceof BlockedError) throw error;
          return [];
        }),
      ),
    );
    if (!texts.some((text) => sharesMostWords(text, segments))) return segments;
  }
  throw new Error("YouTube did not return this language");
}

function sharesMostWords(a: Segment[], b: Segment[]): boolean {
  const words = (segments: Segment[]) =>
    new Set(
      toText(segments)
        .toLowerCase()
        .match(/[\p{L}\p{M}]+/gu),
    );
  const [first, second] = [words(a), words(b)];
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared * 2 > Math.min(first.size, second.size);
}

function baseLanguage(language: string): string {
  return language.toLowerCase().split("-")[0];
}

async function requestTranscript(videoId: string, language: string): Promise<Segment[]> {
  const send = async () => {
    const response = await request(PANEL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The transcript comes back in the interface language, "hl".
      body: JSON.stringify({
        context: { client: { ...WEB_CLIENT, hl: language } },
        panelId: PANEL_ID,
        params: panelParams(videoId),
      }),
    });
    return parseTranscriptPanel((await response.json()) as TranscriptPanel);
  };
  try {
    return await send();
  } catch (error) {
    if (error instanceof BlockedError) throw error;
    // YouTube sometimes refuses a valid request once.
    return send();
  }
}

/** The protobuf message { 149: { 1: videoId, 3: 1 } }, as YouTube's website sends it. */
function panelParams(videoId: string): string {
  // Built as text, one character for each byte, because a browser has no Buffer. A video ID is plain ASCII.
  const message = `\x0a${String.fromCharCode(videoId.length)}${videoId}\x18\x01`;
  return btoa(`\xaa\x09${String.fromCharCode(message.length)}${message}`);
}

export function parseTranscriptPanel(panel: TranscriptPanel): Segment[] {
  const sections = panel.content?.engagementPanelSectionListRenderer?.content?.sectionListRenderer?.contents ?? [];
  const lines = sections
    .flatMap((section) => section.itemSectionRenderer?.contents ?? [])
    .flatMap(({ macroMarkersPanelItemViewModel: line }) => {
      const text = (line?.item?.timelineItemViewModel?.contentItems ?? [])
        .map((item) => item.transcriptSegmentViewModel?.simpleText ?? "")
        .join(" ")
        .replace(/[\s\u200b]+/g, " ")
        .trim();
      const seconds = line?.onTap?.innertubeCommand?.watchEndpoint?.startTimeSeconds ?? 0;
      return text ? [{ start: Math.round(seconds * 1000), text }] : [];
    });
  if (lines.length === 0) throw new Error("YouTube returned an empty transcript");

  // YouTube gives only start times, so a line ends at the next one, or sooner if it is short.
  return lines.map(({ start, text }, index) => {
    const readingTime = Math.max(2000, text.length * 100);
    return { start, end: Math.min(start + readingTime, lines[index + 1]?.start ?? Infinity), text };
  });
}

/**
 * Reads the chapters an uploader lists in the description, one on each line, such as "1:07 Series preview".
 * As on YouTube, a list counts when it starts at 0:00, its times go up and it has at least three.
 */
export function parseChapters(description: string): Chapter[] {
  const chapters: Chapter[] = [];
  for (const line of description.split(/\r?\n/)) {
    const [, before, time, after] = line.match(CHAPTER) ?? [];
    if (!time) continue;
    const start = time.split(":").reduce((total, part) => total * 60 + Number(part), 0) * 1000;
    const last = chapters.at(-1);
    if (last ? start <= last.start : start !== 0) continue;
    // The title can also come before the time, as in "Series preview (1:07)".
    const title = [after, before].map((text) => text.replace(EDGES, "")).find((text) => /[\p{L}\p{N}]/u.test(text));
    if (title) chapters.push({ start, title });
  }
  return chapters.length < 3 ? [] : chapters;
}

/** Splits lines at the chapters. A part of a transcript starts with the chapter it is in. */
export function byChapter(segments: Segment[], chapters: Chapter[]): { title?: string; segments: Segment[] }[] {
  const groups: { title?: string; segments: Segment[] }[] = [];
  let current = -1;
  for (const segment of segments) {
    const previous = current;
    // A chapter's time has whole seconds, so its first line can start just before it.
    while (chapters[current + 1]?.start < segment.start + 1000) current++;
    if (groups.length === 0 || current !== previous) groups.push({ title: chapters[current]?.title, segments: [] });
    groups[groups.length - 1].segments.push(segment);
  }
  return groups;
}

/** The lines above a transcript that say which video it is from. */
export function describe(video: Video, track: Track): string {
  const warning = track.generated ? ". Names and technical terms may be wrong." : "";
  return [
    `# ${video.title}`,
    "",
    `Channel: ${video.channel}`,
    `Video: ${videoUrl(video)}`,
    `Captions: ${track.name} [${track.language}]${warning}`,
  ].join("\n");
}

export function videoUrl(video: Video): string {
  return `https://www.youtube.com/watch?v=${video.id}`;
}

/** Joins caption lines into paragraphs, breaking at a pause or at a sentence end once a paragraph is long. */
export function toParagraphs(segments: Segment[]): Segment[] {
  const paragraphs: Segment[] = [];
  for (const segment of segments) {
    const current = paragraphs.at(-1);
    const isBreak =
      !current ||
      segment.start - current.end > 2000 ||
      (current.text.length > 400 && /[.?!…。？！]["'”’)]?$/.test(current.text)) ||
      current.text.length > 900;
    if (isBreak) paragraphs.push({ ...segment });
    else {
      const joined = ENDS_UNSPACED.test(current.text) && STARTS_UNSPACED.test(segment.text);
      current.text += joined ? segment.text : ` ${segment.text}`;
      current.end = segment.end;
    }
  }
  return paragraphs;
}

export function toText(segments: Segment[], chapters: Chapter[] = []): string {
  return withHeadings(segments, chapters, (lines) =>
    toParagraphs(lines)
      .map((paragraph) => paragraph.text)
      .join("\n\n"),
  );
}

export function toTimestampedText(segments: Segment[], chapters: Chapter[] = []): string {
  return withHeadings(segments, chapters, (lines) =>
    lines.map((segment) => `[${clock(segment.start)}] ${segment.text}`).join("\n"),
  );
}

function withHeadings(segments: Segment[], chapters: Chapter[], write: (lines: Segment[]) => string): string {
  return byChapter(segments, chapters)
    .map(({ title, segments: lines }) => (title ? `## ${title}\n\n${write(lines)}` : write(lines)))
    .join("\n\n");
}

export function toSrt(segments: Segment[]): string {
  return segments
    .map((segment, index) => {
      // Auto-generated lines overlap, because YouTube shows two at once.
      const end = Math.min(segment.end, segments[index + 1]?.start ?? Infinity);
      return `${index + 1}\n${srtTime(segment.start)} --> ${srtTime(end)}\n${segment.text}\n`;
    })
    .join("\n");
}

export function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

function srtTime(ms: number): string {
  const pad = (value: number, length = 2) => String(Math.floor(value)).padStart(length, "0");
  return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export async function request(url: string | URL, init?: RequestInit): Promise<Response> {
  const response = await transport.send(url, { ...init, signal: AbortSignal.timeout(15000) });
  if (response.status === 429) throw new BlockedError("YouTube is rate limiting your IP address");
  if (!response.ok) throw new Error(`YouTube returned HTTP ${response.status}`);
  return response;
}

async function requestPlayer(id: string, key?: string): Promise<PlayerResponse> {
  const response = await request(key ? `${PLAYER_URL}?key=${key}` : PLAYER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context: CONTEXT, videoId: id }),
  });
  return (await response.json()) as PlayerResponse;
}

/** Slower route: reads the API key from the video page first, as youtube-transcript-api does. */
async function requestPlayerWithPageKey(id: string): Promise<PlayerResponse> {
  const pageUrl = `https://www.youtube.com/watch?v=${id}`;
  let html = await (await request(pageUrl)).text();
  if (html.includes('action="https://consent.youtube.com/s"')) {
    const value = html.match(/name="v" value="(.*?)"/)?.[1];
    html = await (await request(pageUrl, { headers: { Cookie: `CONSENT=YES+${value}` } })).text();
  }
  const key = html.match(/"INNERTUBE_API_KEY":\s*"([\w-]+)"/)?.[1];
  if (!key) throw new BlockedError("YouTube blocked the request or changed its page");
  return requestPlayer(id, key);
}
