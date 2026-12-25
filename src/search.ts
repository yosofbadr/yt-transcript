// raycast/src/search.ts is a copy of this file that shows less text around each match. Make fixes in both places.
import type { Segment } from "./youtube.ts";

export type Match = { start: number; text: string };

const CONTEXT_BEFORE = 80;
const CONTEXT_AFTER = 160;

/**
 * Finds each caption line where the words of the query start, in that order.
 * Searches the joined text, because a phrase often runs over two lines.
 */
export function searchSegments(segments: Segment[], query: string): Match[] {
  const pattern = searchPattern(query);
  if (!pattern) return [];

  const text = segments.map((segment) => segment.text).join(" ");
  const matches: Match[] = [];
  let line = 0;
  let lineEnd = segments[0]?.text.length ?? 0;
  let lastLine = -1;
  for (const { index, 0: found } of text.matchAll(pattern)) {
    while (index > lineEnd) lineEnd += 1 + segments[++line].text.length;
    if (line === lastLine) continue;
    lastLine = line;
    matches.push({ start: segments[line].start, text: excerpt(text, index, index + found.length) });
  }
  return matches;
}

// Chinese and Japanese put no spaces between words, so a caption line can end in the middle of one.
const UNSPACED = "[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}\\uff01-\\uff65]";
const BETWEEN_UNSPACED = new RegExp(`(?<=${UNSPACED})\\s*(?=${UNSPACED})`, "u");

/** Matches the words of a query, in that order. Undefined when the query is empty. */
export function searchPattern(query: string): RegExp | undefined {
  if (!query.trim()) return undefined;
  const parts = query.trim().split(BETWEEN_UNSPACED);
  const pattern = parts.map((part) => part.split(/\s+/).map(escapeWord).join("\\s+")).join("\\s*");
  return new RegExp(pattern, "giu");
}

function escapeWord(word: string): string {
  return word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/['’]/g, "['’]");
}

/** Cuts the text around a match at spaces. */
function excerpt(text: string, from: number, to: number): string {
  const start = from <= CONTEXT_BEFORE ? 0 : text.indexOf(" ", from - CONTEXT_BEFORE - 1) + 1;
  const space = text.lastIndexOf(" ", to + CONTEXT_AFTER);
  const end = to + CONTEXT_AFTER >= text.length ? text.length : Math.max(space, to);
  return `${start > 0 ? "…" : ""}${text.slice(Math.min(start, from), end)}${end < text.length ? "…" : ""}`;
}
