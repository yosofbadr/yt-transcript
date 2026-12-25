export type Track = {
    id: string;
    language: string;
    name: string;
    generated: boolean;
};
export type Segment = {
    start: number;
    end: number;
    text: string;
};
export type Chapter = {
    start: number;
    title: string;
};
export type Video = {
    id: string;
    title: string;
    channel: string;
    chapters: Chapter[];
    tracks: Track[];
    defaultTrack: Track;
};
type TranscriptPanel = {
    content?: {
        engagementPanelSectionListRenderer?: {
            content?: {
                sectionListRenderer?: {
                    contents?: {
                        itemSectionRenderer?: {
                            contents?: PanelItem[];
                        };
                    }[];
                };
            };
        };
    };
};
type PanelItem = {
    macroMarkersPanelItemViewModel?: {
        item?: {
            timelineItemViewModel?: {
                contentItems?: {
                    transcriptSegmentViewModel?: {
                        simpleText?: string;
                    };
                }[];
            };
        };
        onTap?: {
            innertubeCommand?: {
                watchEndpoint?: {
                    startTimeSeconds?: number;
                };
            };
        };
    };
};
/** YouTube refused the request because of this IP address, not because of the video. */
export declare class BlockedError extends Error {
}
/**
 * How every request is sent. Node uses it as it is. A browser replaces `send`, because YouTube refuses a request
 * that names another site as its sender, and sets `readsPages` to false, because it cannot read the video page.
 * src/web/index.ts does both for a web page, and extension/src/transport.ts for the browser extension.
 */
export declare const transport: {
    send: (url: string | URL, init: RequestInit) => Promise<Response>;
    readsPages: boolean;
};
/** Returns the video ID in a YouTube link, or undefined if the text is not one. */
export declare function videoIdFromLink(text: string): string | undefined;
/** Like videoIdFromLink, but also accepts a bare ID. Only for text typed as a video. */
export declare function videoIdFromInput(text: string): string | undefined;
export declare function fetchVideo(id: string): Promise<Video>;
/** Gives the download link of each caption track, by track ID. */
export declare function fetchCaptionLinks(id: string): Promise<Map<string, string>>;
/** Finds the first language the video has. Regions are ignored, so "en" also matches "en-GB". */
export declare function findTrack(video: Video, languages: string[]): Track | undefined;
/**
 * Reads the transcript that YouTube's website shows under "Show transcript".
 * Throws when it cannot be sure the text is in the requested language.
 */
export declare function fetchSegments(video: Video, track: Track): Promise<Segment[]>;
export declare function parseTranscriptPanel(panel: TranscriptPanel): Segment[];
/**
 * Reads the chapters an uploader lists in the description, one on each line, such as "1:07 Series preview".
 * As on YouTube, a list counts when it starts at 0:00, its times go up and it has at least three.
 */
export declare function parseChapters(description: string): Chapter[];
/** Splits lines at the chapters. A part of a transcript starts with the chapter it is in. */
export declare function byChapter(segments: Segment[], chapters: Chapter[]): {
    title?: string;
    segments: Segment[];
}[];
/** The lines above a transcript that say which video it is from. */
export declare function describe(video: Video, track: Track): string;
export declare function videoUrl(video: Video): string;
/** Joins caption lines into paragraphs, breaking at a pause or at a sentence end once a paragraph is long. */
export declare function toParagraphs(segments: Segment[]): Segment[];
export declare function toText(segments: Segment[], chapters?: Chapter[]): string;
export declare function toTimestampedText(segments: Segment[], chapters?: Chapter[]): string;
export declare function toSrt(segments: Segment[]): string;
export declare function clock(ms: number): string;
export declare function request(url: string | URL, init?: RequestInit): Promise<Response>;
export {};
