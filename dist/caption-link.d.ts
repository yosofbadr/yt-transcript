import { type Segment, type Track, type Video } from "./youtube.ts";
type Captions = {
    events?: {
        tStartMs?: number;
        dDurationMs?: number;
        segs?: {
            utf8?: string;
        }[];
    }[];
};
export declare function fetchSegmentsFromLink(video: Video, track: Track): Promise<Segment[]>;
export declare function parseCaptions({ events }: Captions): Segment[];
export {};
