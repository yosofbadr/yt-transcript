// The part of yt-transcript that runs in a web page: `import { getTranscript } from "@yosofbadr/yt-transcript/web"`.
// The requests go from the visitor's browser straight to YouTube. Nothing passes through a server of ours.
import { fetchSegments, fetchVideo, findTrack, transport, videoIdFromInput } from "../youtube.ts";
import type { Segment, Track, Video } from "../youtube.ts";
import { sendThroughFrame } from "./frame.ts";

// Importing this file is what switches the requests over. Nothing touches the page until the first request.
transport.send = sendThroughFrame;
transport.readsPages = false;

export type Transcript = { video: Video; track: Track; segments: Segment[] };

/**
 * Gets a video's transcript from a link or a video ID, in the first of `languages` the video has,
 * or in the video's own language when it has none of them.
 */
export async function getTranscript(input: string, languages: string[] = []): Promise<Transcript> {
  const id = videoIdFromInput(input);
  if (!id) throw new Error("That is not a YouTube link");
  const video = await fetchVideo(id);
  const track = findTrack(video, languages) ?? video.defaultTrack;
  return { video, track, segments: await fetchSegments(video, track) };
}

export { NoAnswerError } from "./frame.ts";
export { searchPattern, searchSegments } from "../search.ts";
export type { Match } from "../search.ts";
export {
  BlockedError,
  byChapter,
  clock,
  describe,
  fetchSegments,
  fetchVideo,
  findTrack,
  toParagraphs,
  toSrt,
  toText,
  toTimestampedText,
  videoIdFromInput,
  videoIdFromLink,
} from "../youtube.ts";
export type { Chapter, Segment, Track, Video } from "../youtube.ts";
