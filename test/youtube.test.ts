import assert from "node:assert/strict";
import { test } from "node:test";
import * as yt from "../src/youtube.ts";

const ID = "aircAruvnKk";

test("finds the ID in every link form", () => {
  for (const link of [
    `https://www.youtube.com/watch?v=${ID}&t=30s`,
    `https://www.youtube.com/watch?list=PL123&v=${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://m.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}?feature=share`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `youtube.com/watch?v=${ID}`,
    ` https://music.youtube.com/watch?v=${ID}\n`,
  ])
    assert.equal(yt.videoIdFromLink(link), ID, link);
});

test("ignores text that is not a video link", () => {
  for (const text of [
    "",
    "hello-world",
    "https://example.com/watch?v=" + ID,
    "https://www.youtube.com/@jawed",
    `see https://youtu.be/${ID}`,
  ])
    assert.equal(yt.videoIdFromLink(text), undefined, text);
  assert.equal(yt.videoIdFromInput(ID), ID);
});

test("finds the first preferred language", () => {
  const video = videoWith("de", "en-GB");
  assert.equal(yt.findTrack(video, ["en"]), video.tracks[1]);
  assert.equal(yt.findTrack(video, ["ja", "en-US"]), video.tracks[1]);
  assert.equal(yt.findTrack(video, ["ja"]), undefined);
});

test("formats times", () => {
  assert.equal(yt.clock(65_000), "1:05");
  assert.equal(yt.clock(3_725_000), "1:02:05");
  assert.equal(yt.toSrt([{ start: 3_725_042, end: 3_726_000, text: "hi" }]), "1\n01:02:05,042 --> 01:02:06,000\nhi\n");
});

const panel = (lines: [seconds: number, text: string][]) => ({
  content: {
    engagementPanelSectionListRenderer: {
      content: {
        sectionListRenderer: {
          contents: lines.map(([startTimeSeconds, simpleText]) => ({
            itemSectionRenderer: {
              contents: [
                {
                  macroMarkersPanelItemViewModel: {
                    item: { timelineItemViewModel: { contentItems: [{ transcriptSegmentViewModel: { simpleText } }] } },
                    onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds } } },
                  },
                },
              ],
            },
          })),
        },
      },
    },
  },
});

test("reads transcript lines and drops blank ones", () => {
  const segments = yt.parseTranscriptPanel(
    panel([
      [0.1, "two  words\nhere"],
      [1.5, " "],
      [1.7, "next"],
      [9, "after a pause"],
    ]),
  );
  assert.deepEqual(segments, [
    { start: 100, end: 1700, text: "two words here" },
    { start: 1700, end: 3700, text: "next" },
    { start: 9000, end: 11000, text: "after a pause" },
  ]);
  assert.equal(yt.toText(segments), "two words here next\n\nafter a pause");
  assert.throws(() => yt.parseTranscriptPanel({}), /empty/);
});

const videoWith = (...languages: string[]) => {
  const tracks = languages.map((language) => ({ id: language, language, name: language, generated: false }));
  return { id: ID, title: "", channel: "", chapters: [], tracks, defaultTrack: tracks[0] };
};

test("asks YouTube for the language and rejects a substitute", async (t) => {
  const captions: Record<string, string> = { en: "hello", de: "hallo" };
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.params, "qgkPCgthaXJjQXJ1dm5LaxgB"); // captured from YouTube's website
    asked.push(body.context.client.hl);
    return Response.json(panel([[0, captions[body.context.client.hl] ?? captions.en]]));
  });
  const video = videoWith("en", "de", "tlh");
  const [en, de, klingon] = video.tracks;

  assert.equal((await yt.fetchSegments(video, en))[0].text, "hello");
  assert.deepEqual(asked, ["en"]);
  assert.equal((await yt.fetchSegments(video, de))[0].text, "hallo");
  await assert.rejects(yt.fetchSegments(video, klingon), /did not return this language/);
});

test("checks default captions that have a custom name", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json(panel([[0, "hola"]])));
  const video = videoWith("en", "es");
  video.tracks[0].id = ".en.nP7-2PuUl7o";
  await assert.rejects(yt.fetchSegments(video, video.tracks[0]), /did not return this language/);
  video.tracks.pop();
  assert.equal((await yt.fetchSegments(video, video.tracks[0]))[0].text, "hola");
});

test("keeps named default captions when only their own text comes back", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const { hl } = JSON.parse(String(init.body)).context.client;
    if (hl === "fr") return new Response("", { status: 500 });
    return Response.json(panel([[0, hl === "es" ? "hola a todos" : "hello everyone"]]));
  });
  const video = videoWith("en", "es", "fr");
  video.tracks[0].id = ".en.eEY6OEpapPo";
  assert.equal((await yt.fetchSegments(video, video.tracks[0]))[0].text, "hello everyone");
});

test("retries once when YouTube refuses a transcript request", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++calls === 1 ? new Response("", { status: 400 }) : Response.json(panel([[0, "hello"]])),
  );
  const video = videoWith("en");
  assert.equal((await yt.fetchSegments(video, video.tracks[0]))[0].text, "hello");
});

test("keeps one track for each language, written captions first", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { languageCode: "en", kind: "asr", vssId: "a.en" },
            { languageCode: "en", vssId: ".en" },
            { languageCode: "de", kind: "asr", vssId: "a.de" },
          ],
        },
      },
    }),
  );
  const video = await yt.fetchVideo(ID);
  assert.deepEqual(
    video.tracks.map(({ id }) => id),
    [".en", "a.de"],
  );
  assert.equal(video.defaultTrack.id, ".en");
});

test("lists regional versions of a language as one", async (t) => {
  const track = (languageCode: string, name: string) => ({ languageCode, name: { simpleText: name } });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            track("de-DE", "German (Germany)"),
            track("pt-BR", "Portuguese (Brazil)"),
            track("pt", "Portuguese"),
          ],
        },
      },
    }),
  );
  const video = await yt.fetchVideo(ID);
  assert.deepEqual(
    video.tracks.map(({ name }) => name),
    ["German (Germany)", "Portuguese"],
  );
  assert.equal(yt.findTrack(video, ["pt-PT"])?.name, "Portuguese");
});

test("defaults to the original language of a dubbed video", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { languageCode: "ar", kind: "asr" },
            { languageCode: "es", kind: "asr" },
          ],
          audioTracks: [{ captionTrackIndices: [0, 1] }, { captionTrackIndices: [1, 0] }],
          defaultAudioTrackIndex: 1,
        },
      },
    }),
  );
  assert.equal((await yt.fetchVideo(ID)).defaultTrack.language, "es");
});

test("tells a block apart from a problem with the video", async (t) => {
  let reply = () => new Response("", { status: 429 });
  t.mock.method(globalThis, "fetch", async (url: string) =>
    String(url).includes("/watch?") ? new Response('"INNERTUBE_API_KEY": "k"') : reply(),
  );
  const refuse = (reason: string) => () => Response.json({ playabilityStatus: { status: "LOGIN_REQUIRED", reason } });
  const video = videoWith("en");

  await assert.rejects(yt.fetchSegments(video, video.tracks[0]), yt.BlockedError);
  await assert.rejects(yt.fetchVideo(ID), yt.BlockedError);
  reply = refuse("Sign in to confirm you’re not a bot");
  await assert.rejects(yt.fetchVideo(ID), yt.BlockedError);
  reply = refuse("Sign in to confirm your age");
  await assert.rejects(yt.fetchVideo(ID), (error) => !(error instanceof yt.BlockedError));
});

test("sends through the replaced transport and skips the video page where it cannot be read", async (t) => {
  const asked: string[] = [];
  t.mock.method(yt.transport, "send", async (url: string | URL) => {
    asked.push(String(url));
    return new Response("", { status: 403 });
  });
  t.mock.method(globalThis, "fetch", async () => assert.fail("fetch was called directly"));
  yt.transport.readsPages = false;
  t.after(() => (yt.transport.readsPages = true));

  await assert.rejects(yt.fetchVideo(ID), /HTTP 403/);
  assert.deepEqual(asked, ["https://www.youtube.com/youtubei/v1/player"]);
});

test("reads the chapters in a description", () => {
  const chapters = (...lines: string[]) =>
    yt.parseChapters(lines.join("\n")).map(({ start, title }) => `${start / 1000} ${title}`);
  assert.deepEqual(
    chapters(
      "Recorded at 10:30",
      "",
      "0:00 - Introduction",
      "(1:07) Why it's $5\r",
      "• 01:02:05 – C++ [part 2]",
      "Thanks!",
    ),
    ["0 Introduction", "67 Why it's $5", "3725 C++ [part 2]"],
  );
  assert.deepEqual(chapters("Start (0:00)", "Middle - 5:00", "🎬 9:59 End", "Again 2:00"), [
    "0 Start",
    "300 Middle",
    "599 End",
  ]);
  assert.deepEqual(chapters("0:00 - 1:00 One", "1:00–2:00: Two", "[2:00] 3 things"), [
    "0 One",
    "60 Two",
    "120 3 things",
  ]);
  // YouTube shows no chapters for these either.
  assert.deepEqual(chapters("0:00 One", "1:00 Two"), []);
  assert.deepEqual(chapters("0:30 One", "1:00 Two", "2:00 Three"), []);
  assert.deepEqual(chapters("0:00", "1:00", "2:00"), []);
});

test("puts chapters above their lines", () => {
  const segments = [0, 59.5, 70, 200].map((s) => ({ start: s * 1000, end: s * 1000 + 1000, text: `at ${s}` }));
  const chapters = [
    { start: 0, title: "One" },
    { start: 60_000, title: "Two" },
    { start: 100_000, title: "Silent" },
    { start: 150_000, title: "Three" },
  ];
  assert.equal(
    yt.toTimestampedText(segments, chapters),
    "## One\n\n[0:00] at 0\n\n## Two\n\n[0:59] at 59.5\n[1:10] at 70\n\n## Three\n\n[3:20] at 200",
  );
  // A part of a transcript starts with the chapter it is in.
  assert.equal(yt.toText(segments.slice(2, 3), chapters), "## Two\n\nat 70");
  assert.equal(yt.toText(segments.slice(2, 3)), "at 70");
});

test("joins Japanese and Chinese lines without a space", () => {
  const text = (...lines: string[]) =>
    yt.toText(lines.map((text, i) => ({ start: i * 1000, end: i * 1000 + 1000, text })));
  assert.equal(text("今日は東京", "大学で、", "AI の", "講義"), "今日は東京大学で、 AI の講義");
  assert.equal(text("안녕", "하세요"), "안녕 하세요");
});

test("says when captions are automatic", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { languageCode: "en", kind: "asr", vssId: "a.en", name: { simpleText: "English (auto-generated)" } },
            { languageCode: "de", kind: "asr", vssId: "a.de", name: { simpleText: "German" } },
          ],
        },
      },
    }),
  );
  const { tracks } = await yt.fetchVideo(ID);
  assert.deepEqual(
    tracks.map((track) => track.name),
    ["English (auto-generated)", "German (auto-generated)"],
  );
});
