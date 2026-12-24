const CONTEXT_BEFORE = 80;
const CONTEXT_AFTER = 160;
/**
 * Finds each caption line where the words of the query start, in that order.
 * Searches the joined text, because a phrase often runs over two lines.
 */
export function searchSegments(segments, query) {
    const words = query.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0)
        return [];
    const pattern = new RegExp(words.map(escapeWord).join("\\s+"), "giu");
    const text = segments.map((segment) => segment.text).join(" ");
    const matches = [];
    let line = 0;
    let lineEnd = segments[0]?.text.length ?? 0;
    let lastLine = -1;
    for (const { index, 0: found } of text.matchAll(pattern)) {
        while (index > lineEnd)
            lineEnd += 1 + segments[++line].text.length;
        if (line === lastLine)
            continue;
        lastLine = line;
        matches.push({ start: segments[line].start, text: excerpt(text, index, index + found.length) });
    }
    return matches;
}
function escapeWord(word) {
    return word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/['’]/g, "['’]");
}
/** Cuts the text around a match at spaces. */
function excerpt(text, from, to) {
    const start = from <= CONTEXT_BEFORE ? 0 : text.indexOf(" ", from - CONTEXT_BEFORE - 1) + 1;
    const space = text.lastIndexOf(" ", to + CONTEXT_AFTER);
    const end = to + CONTEXT_AFTER >= text.length ? text.length : Math.max(space, to);
    return `${start > 0 ? "…" : ""}${text.slice(Math.min(start, from), end)}${end < text.length ? "…" : ""}`;
}
