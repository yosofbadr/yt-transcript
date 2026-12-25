import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test, type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/mcp.ts";
import { parseCaptions } from "../src/caption-link.ts";
import { between, firstPart, format, formatMatches, getTranscript, parseTime } from "../src/transcript.ts";
import { BlockedError } from "../src/youtube.ts";

const ID = "aircAruvnKk";
const root = mkdtempSync(join(tmpdir(), "yt-transcript-test-"));
let caches = 0;

beforeEach(() => {
  process.env.YT_TRANSCRIPT_CACHE = join(root, String(++caches));
});
after(() => rmSync(root, { recursive: true, force: true }));

/** Answers like YouTube for a video with English and German captions, and counts the requests. */
function mockYouTube(
  t: TestContext,
  lines: [seconds: number, text: string][] = [
    [0, "one"],
    [60, "two"],
    [120, "three"],
  ],
  shortDescription = "",
) {
  return t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (!String(url).includes("get_panel")) {
      return Response.json({
        videoDetails: { title: "A video", author: "A channel", shortDescription },
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              { languageCode: "en", vssId: ".en", name: { simpleText: "English" } },
              { languageCode: "de", vssId: ".de", name: { simpleText: "German" } },
            ],
          },
        },
      });
    }
    const german = JSON.parse(String(init.body)).context.client.hl === "de";
    const contents = lines.map(([startTimeSeconds, text]) => ({
      macroMarkersPanelItemViewModel: {
        item: {
          timelineItemViewModel: {
            contentItems: [{ transcriptSegmentViewModel: { simpleText: german ? `${text} (de)` : text } }],
          },
        },
        onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds } } },
      },
    }));
    return Response.json({
      content: {
        engagementPanelSectionListRenderer: {
          content: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents } }] } },
        },
      },
    });
  });
}

test("saves transcripts, so a second read makes no requests", async (t) => {
  const youtube = mockYouTube(t);
  const first = await getTranscript(ID);
  const requests = youtube.mock.callCount();
  assert.deepEqual(await getTranscript(`https://youtu.be/${ID}`), first);
  assert.equal(youtube.mock.callCount(), requests);

  await getTranscript(ID, [], true);
  assert.equal(youtube.mock.callCount(), requests * 2);
});

test("lists the available languages when the wanted one is missing", async (t) => {
  mockYouTube(t);
  assert.equal((await getTranscript(ID, ["ja", "de"])).segments[0].text, "one (de)");
  await assert.rejects(getTranscript(ID, ["ja"]), /No captions in ja\. Available languages: en, de/);
});

test("tells the caller to stop when YouTube blocks the request", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 429 }));
  await assert.rejects(getTranscript(ID), (error: Error) => {
    assert.ok(error instanceof BlockedError);
    assert.match(error.message, /try again later/);
    return true;
  });
});

/** Answers like YouTube when "Show transcript" is broken, and counts the caption downloads. */
function mockBrokenPanel(t: TestContext, status: number, link: () => Response) {
  let downloads = 0;
  t.mock.method(globalThis, "fetch", async (input: string | URL) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/get_panel")) return new Response("", { status });
    if (url.pathname === "/api/timedtext") {
      downloads++;
      assert.equal(url.searchParams.get("fmt"), "json3");
      return link();
    }
    const baseUrl = "https://www.youtube.com/api/timedtext?v=x&fmt=srv3";
    const captionTracks = [{ languageCode: "en", vssId: ".en", name: { simpleText: "English" }, baseUrl }];
    return Response.json({ captions: { playerCaptionsTracklistRenderer: { captionTracks } } });
  });
  return () => downloads;
}

test("uses the caption link when the transcript panel fails", async (t) => {
  mockBrokenPanel(t, 500, () => Response.json({ events: [{ tStartMs: 0, dDurationMs: 900, segs: [{ utf8: "hi" }] }] }));
  assert.deepEqual((await getTranscript(ID)).segments, [{ start: 0, end: 900, text: "hi" }]);
});

test("does not try the caption link when YouTube blocks the request", async (t) => {
  const downloads = mockBrokenPanel(t, 429, () => Response.json({}));
  await assert.rejects(getTranscript(ID), BlockedError);
  assert.equal(downloads(), 0);
});

test("reports a block on the caption link, and otherwise the first problem", async (t) => {
  let status = 429;
  mockBrokenPanel(t, 500, () => new Response("", { status }));
  await assert.rejects(getTranscript(ID), BlockedError);
  status = 404;
  await assert.rejects(getTranscript(ID), /HTTP 500/);
});

test("reads caption files, dropping blank lines and overlaps", () => {
  const events = [
    { tStartMs: 0, dDurationMs: 5000 },
    { tStartMs: 100, dDurationMs: 4000, segs: [{ utf8: "two" }, { utf8: " words" }] },
    { tStartMs: 2000, dDurationMs: 2100, segs: [{ utf8: "\n" }] },
    { tStartMs: 2100, dDurationMs: 1000, segs: [{ utf8: "next\nline" }] },
  ];
  assert.deepEqual(parseCaptions({ events }), [
    { start: 100, end: 2100, text: "two words" },
    { start: 2100, end: 3100, text: "next line" },
  ]);
  assert.throws(() => parseCaptions({}), /empty/);
});

test("finds words and links to the moment they are said", async (t) => {
  mockYouTube(t);
  const transcript = await getTranscript(ID);
  assert.match(
    formatMatches(transcript, "TWO three"),
    new RegExp(
      `Other languages: de\n\n1 match for "TWO three"\n\n\\[1:00\\] one two three\nhttps://youtu.be/${ID}\\?t=60$`,
    ),
  );
  assert.match(formatMatches(transcript, "four"), /No matches for "four"$/);
  assert.throws(() => formatMatches(transcript, " "), /words to find/);
  assert.deepEqual(JSON.parse(formatMatches(transcript, "three", "json")).matches, [
    { start: 120, text: "one two three", url: `https://youtu.be/${ID}?t=120` },
  ]);
  assert.match(formatMatches(transcript, "e", "text", 60), /\?t=0\n\n\[More matches.*from="120"/);
});

test("prints each format", async (t) => {
  mockYouTube(t);
  const transcript = await getTranscript(ID);
  assert.equal(
    format(transcript, "timestamps"),
    `# A video

Channel: A channel
Video: https://www.youtube.com/watch?v=${ID}
Captions: English [en]
Other languages: de

[0:00] one
[1:00] two
[2:00] three`,
  );
  assert.match(format(transcript, "srt"), /^1\n00:00:00,000 --> 00:00:02,000\none\n/);
  const json = JSON.parse(format(transcript, "json"));
  assert.deepEqual(json.languages, ["en", "de"]);
  assert.deepEqual(json.segments[1], { start: 60, end: 62, text: "two" });
});

test("prints chapters, and describes automatic captions", async (t) => {
  mockYouTube(t, undefined, "0:00 Start\n1:00 Middle\n2:00 End");
  const transcript = await getTranscript(ID);
  assert.match(format(transcript, "text"), /\n\n## Start\n\none\n\n## Middle\n\ntwo\n\n## End\n\nthree$/);
  assert.deepEqual(JSON.parse(format(transcript, "json")).chapters[1], { start: 60, title: "Middle" });
  assert.doesNotMatch(format(transcript, "text"), /may be wrong/);
  const generated = { ...transcript, track: { ...transcript.track, generated: true } };
  assert.match(format(generated, "text"), /Captions: English \[en\]\. Names and technical terms may be wrong\.\n/);
});

test("downloads again when the saved copy is from before chapters", async (t) => {
  const { mock } = mockYouTube(t);
  await getTranscript(ID);
  const path = join(process.env.YT_TRANSCRIPT_CACHE!, `${ID}.json`);
  const saved = JSON.parse(readFileSync(path, "utf8"));
  delete saved.video.chapters;
  writeFileSync(path, JSON.stringify(saved));
  const calls = mock.callCount();
  assert.deepEqual((await getTranscript(ID)).video.chapters, []);
  assert.equal(mock.callCount(), calls * 2);
});

test("selects a time range", async (t) => {
  mockYouTube(t);
  const transcript = await getTranscript(ID);
  const words = (from?: string, to?: string) =>
    between(transcript, from ? parseTime(from) : undefined, to ? parseTime(to) : undefined).segments.map((s) => s.text);
  assert.deepEqual(words("1:00"), ["two", "three"]);
  assert.deepEqual(words("61", "0:02:00"), ["two"]);
  assert.throws(() => words("5:00"), /last line starts at 2:00/);
  assert.equal(parseTime("1:02:05"), 3_725_000);
  for (const text of ["", "soon", "1:99", "1:2:3:4"]) assert.throws(() => parseTime(text), /Not a time/);
});

test("the MCP server splits a long transcript without losing or repeating lines", async (t) => {
  const lines = Array.from({ length: 300 }, (_, i): [number, string] => [i * 7.13, `<${i}> ${"word ".repeat(80)}`]);
  mockYouTube(t, lines);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([createServer().connect(serverSide), client.connect(clientSide)]);
  const call = async (args: Record<string, unknown>) => {
    const result = await client.callTool({ name: "get_youtube_transcript", arguments: args });
    return { text: (result.content as { text: string }[])[0].text, isError: result.isError };
  };

  const seen: number[] = [];
  let parts = 0;
  for (let from: string | undefined = "0"; from; parts++) {
    const { text } = await call({ video: ID, from });
    assert.ok(text.length < 52_000);
    seen.push(...[...text.matchAll(/<(\d+)>/g)].map((match) => Number(match[1])));
    from = text.match(/from="([\d.]+)"/)?.[1];
  }
  assert.equal(parts, 3);
  assert.deepEqual(
    seen,
    lines.map((_, i) => i),
  );

  const { text: found } = await call({ video: ID, find: "<299>" });
  assert.match(found, /1 match for "<299>"/);
  assert.ok(found.length < 1000);

  const failure = await call({ video: "https://example.com" });
  assert.equal(failure.isError, true);
  assert.match(failure.text, /Not a YouTube video link/);
  await client.close();
});

test("a single line longer than the limit is still returned", async (t) => {
  mockYouTube(t);
  const transcript = await getTranscript(ID);
  assert.equal(firstPart(transcript, 1).part.segments.length, 1);
  assert.equal(firstPart(transcript, 1).next, 60_000);
});

test("the command explains wrong use", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...args], { encoding: "utf8" });
  const results = [
    run(),
    run("--nope"),
    run("--srt", "--json", ID),
    run("--from", "soon", ID),
    run("--find", "x", "--srt", ID),
  ];
  for (const { status, stderr } of results) {
    assert.equal(status, 2, stderr);
    assert.match(stderr, /--help/);
  }
  const wrongLink = run("https://example.com");
  assert.equal(wrongLink.status, 1);
  assert.match(wrongLink.stderr, /Not a YouTube video link/);
});
