#!/usr/bin/env node
import { parseArgs } from "node:util";
import { between, format, formatMatches, getTranscript, parseTime } from "./transcript.js";
import { BlockedError } from "./youtube.js";
const HELP = `Get the transcript of a YouTube video.

Usage:
  yt-transcript <link or ID>...   Print one or more transcripts
  yt-transcript mcp               Run as an MCP server

Options:
  -l, --lang <codes>   Languages in order of preference, such as "en" or "de,en".
                       Without this, you get the video's default captions.
  -f, --find <words>   Print only the places where these words are said, with links
  -t, --timestamps     Start each line with its time
      --from <time>    Start at this time, such as 1:30 or 1:02:05
      --to <time>      Stop at this time
      --srt            Print as SRT subtitles
      --json           Print as JSON, one line for each video, with times in seconds
      --fresh          Download again instead of using the saved copy
  -h, --help           Show this help

Transcripts are saved for 30 days in ~/.cache/yt-transcript.
The exit code is 1 if a transcript could not be read, and 2 if the command is wrong.
`;
async function main() {
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: {
            lang: { type: "string", short: "l" },
            find: { type: "string", short: "f" },
            timestamps: { type: "boolean", short: "t" },
            from: { type: "string" },
            to: { type: "string" },
            srt: { type: "boolean" },
            json: { type: "boolean" },
            fresh: { type: "boolean" },
            help: { type: "boolean", short: "h" },
        },
    });
    if (values.help) {
        process.stdout.write(HELP);
        return 0;
    }
    if (positionals.length === 0)
        throw new Error("Give a YouTube link or video ID");
    if (positionals[0] === "mcp") {
        const { serve } = await import("./mcp.js");
        await serve();
        return 0;
    }
    const formats = ["timestamps", "srt", "json"].filter((name) => values[name]);
    if (formats.length > 1)
        throw new Error(`Use only one of ${formats.map((name) => `--${name}`).join(" and ")}`);
    const as = formats[0] ?? "text";
    const { find } = values;
    if (find !== undefined && !find.trim())
        throw new Error("Give some words to find");
    if (find !== undefined && as === "srt")
        throw new Error("Use only one of --find and --srt");
    const languages = (values.lang ?? "").split(",").flatMap((code) => code.trim() || []);
    const from = values.from === undefined ? undefined : parseTime(values.from);
    const to = values.to === undefined ? undefined : parseTime(values.to);
    let failed = false;
    for (const [index, input] of positionals.entries()) {
        try {
            const transcript = between(await getTranscript(input, languages, values.fresh), from, to);
            const output = find === undefined ? format(transcript, as) : formatMatches(transcript, find, as === "json" ? "json" : "text");
            const separator = index > 0 && as !== "json" ? "\n" : "";
            process.stdout.write(`${separator}${output.trimEnd()}\n`);
        }
        catch (error) {
            failed = true;
            console.error(`yt-transcript: ${input}: ${error.message}`);
            if (error instanceof BlockedError)
                break;
        }
    }
    return failed ? 1 : 0;
}
// The reader closed early, as "head" does.
process.stdout.on("error", (error) => {
    if (error.code !== "EPIPE")
        throw error;
    process.exit();
});
main().then((code) => {
    process.exitCode = code;
}, (error) => {
    console.error(`yt-transcript: ${error.message}\nRun "yt-transcript --help" for the options.`);
    process.exitCode = 2;
});
