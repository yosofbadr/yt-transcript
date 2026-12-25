import type { Segment, Track, Video } from "../youtube.ts";
export type Transcript = {
    video: Video;
    track: Track;
    segments: Segment[];
};
/**
 * Gets a video's transcript from a link or a video ID, in the first of `languages` the video has,
 * or in the video's own language when it has none of them.
 */
export declare function getTranscript(input: string, languages?: string[]): Promise<Transcript>;
export { NoAnswerError } from "./frame.ts";
export { searchPattern, searchSegments } from "../search.ts";
export type { Match } from "../search.ts";
export { BlockedError, byChapter, clock, describe, fetchSegments, fetchVideo, findTrack, toParagraphs, toSrt, toText, toTimestampedText, videoIdFromInput, videoIdFromLink, } from "../youtube.ts";
export type { Chapter, Segment, Track, Video } from "../youtube.ts";
