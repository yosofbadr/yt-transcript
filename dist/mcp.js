import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { between, clock, firstPart, format, formatMatches, getTranscript, parseTime } from "./transcript.js";
// About 12,000 tokens of English. Claude Code refuses tool results over 25,000 tokens.
const MAX_LENGTH = 50_000;
// Apps that show an icon for each server load it from here.
const LOGO = "https://raw.githubusercontent.com/yosofbadr/yt-transcript/main/assets/logo.png";
export function createServer() {
    const server = new McpServer({
        name: "yt-transcript",
        version: "0.2.0",
        icons: [{ src: LOGO, mimeType: "image/png", sizes: ["512x512"] }],
    });
    server.registerTool("get_youtube_transcript", {
        title: "Get YouTube transcript",
        description: "Get what is said in a YouTube video, with its title, channel, chapters and caption languages. " +
            "Use it to summarize, quote or answer questions about a video. " +
            'To find where something is said, use "find", which is much shorter than the whole transcript. ' +
            "Long transcripts come in parts, and each part says how to get the next one.",
        inputSchema: {
            video: z.string().describe("YouTube link or 11-character video ID"),
            language: z
                .string()
                .optional()
                .describe('Language code, such as "en". Leave out for the video\'s default captions.'),
            find: z
                .string()
                .optional()
                .describe("Return only the places where these exact words are said, each with its time and a link"),
            timestamps: z
                .boolean()
                .optional()
                .describe("Start each line with its time, for quoting or linking to a moment"),
            from: z.string().optional().describe('Start at this time, such as "1:30" or "1:02:05"'),
            to: z.string().optional().describe("Stop at this time"),
        },
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, async ({ video, language, find, timestamps, from, to }) => {
        const start = from ? parseTime(from) : undefined;
        const end = to ? parseTime(to) : undefined;
        const transcript = await getTranscript(video, language ? [language] : []);
        const selected = between(transcript, start, end);
        if (find !== undefined) {
            return { content: [{ type: "text", text: formatMatches(selected, find, "text", MAX_LENGTH) }] };
        }
        const { part, next } = firstPart(selected, MAX_LENGTH);
        let text = format(part, timestamps ? "timestamps" : "text");
        if (next !== undefined) {
            const last = clock(transcript.segments.at(-1)?.start ?? next);
            text += `\n\n[More to come. The transcript runs to ${last}. For the next part, call again with from="${next / 1000}".]`;
        }
        return { content: [{ type: "text", text }] };
    });
    return server;
}
export async function serve() {
    await createServer().connect(new StdioServerTransport());
}
