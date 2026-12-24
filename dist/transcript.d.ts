import { clock, type Segment, type Track, type Video } from "./youtube.ts";
export type Transcript = {
    video: Video;
    track: Track;
    segments: Segment[];
};
export type Format = "text" | "timestamps" | "srt" | "json";
/** Uses the first language the video has, or its default captions if no language is given. */
export declare function getTranscript(input: string, languages?: string[], fresh?: boolean): Promise<Transcript>;
/** Keeps the lines between two times, given in milliseconds. */
export declare function between(transcript: Transcript, from?: number, to?: number): Transcript;
export declare function format(transcript: Transcript, as: Format): string;
/** Finds words in a transcript, and lists each match with its time and a link to that moment. */
export declare function formatMatches(transcript: Transcript, query: string, as?: "text" | "json", maxLength?: number): string;
/** Cuts a transcript to about this many characters. "next" is where the rest starts, in milliseconds. */
export declare function firstPart(transcript: Transcript, maxLength: number): {
    part: Transcript;
    next?: number;
};
/** Reads "90", "1:30" or "1:02:05" as milliseconds. */
export declare function parseTime(text: string): number;
export { clock };
