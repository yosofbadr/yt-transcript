import type { Segment } from "./youtube.ts";
export type Match = {
    start: number;
    text: string;
};
/**
 * Finds each caption line where the words of the query start, in that order.
 * Searches the joined text, because a phrase often runs over two lines.
 */
export declare function searchSegments(segments: Segment[], query: string): Match[];
/** Matches the words of a query, in that order. Undefined when the query is empty. */
export declare function searchPattern(query: string): RegExp | undefined;
