import assert from "node:assert/strict";
import { test } from "node:test";
import { BlockedError } from "../../src/youtube.ts";
import type { Segment, Track, Video } from "../../src/youtube.ts";
import * as panel from "../src/state.ts";

const english: Track = { id: ".en", language: "en", name: "English", generated: false };
const german: Track = { id: ".de", language: "de", name: "German", generated: false };
const video: Video = { id: "aircAruvnKk", title: "What is a neural network?", channel: "3Blue1Brown", chapters: [], tracks: [english, german], defaultTrack: english }; // prettier-ignore
const other: Video = { ...video, id: "_Awz9sOqNbw" };
const segments: Segment[] = [
  { start: 4000, end: 6000, text: "This is a three." },
  { start: 6000, end: 9500, text: "It's sloppily written" },
  { start: 9500, end: 12000, text: "and rendered at a low resolution." },
];

/** The state of a panel that is open on `video` and shows its English lines. */
function ready(): panel.State {
  let state = panel.toggle(panel.navigate(panel.initial, video.id));
  state = panel.gotVideo(panel.loading(state), video);
  return panel.gotSegments(state, video, english, segments);
}

test("finds the line being said", () => {
  assert.equal(panel.activeLine(segments, 0), -1);
  assert.equal(panel.activeLine(segments, 3999), -1);
  assert.equal(panel.activeLine(segments, 4000), 0);
  assert.equal(panel.activeLine(segments, 5999), 0);
  assert.equal(panel.activeLine(segments, 6000), 1);
  assert.equal(panel.activeLine(segments, 9500), 2);
  // The last line stays marked after its end, as the first is not marked before its start.
  assert.equal(panel.activeLine(segments, 600000), 2);
  assert.equal(panel.activeLine([], 1000), -1);
});

test("gives the text of each copy action, with its source", () => {
  const source = `# What is a neural network?

Channel: 3Blue1Brown
Video: https://www.youtube.com/watch?v=aircAruvnKk
Captions: English [en]

`;
  assert.deepEqual(panel.exportOf("text", video, english, segments), {
    text: source + "This is a three. It's sloppily written and rendered at a low resolution.",
  });
  assert.deepEqual(panel.exportOf("timestamped", video, english, segments), {
    text: source + "[0:04] This is a three.\n[0:06] It's sloppily written\n[0:09] and rendered at a low resolution.",
  });
});

test("gives the text and the name of the .srt file", () => {
  const { text, fileName } = panel.exportOf("srt", video, german, segments);
  assert.equal(fileName, "What is a neural network.de.srt");
  assert.ok(text.startsWith("1\n00:00:04,000 --> 00:00:06,000\nThis is a three.\n\n2\n"));

  const named = (title: string) => panel.exportOf("srt", { ...video, title }, english, segments).fileName;
  assert.equal(named('AC/DC: "Back in Black" <live>'), "AC DC Back in Black live.en.srt");
  assert.equal(named("..hidden"), "hidden.en.srt");
  assert.equal(named(" ?? "), "aircAruvnKk.en.srt");
  assert.equal(named("x".repeat(300)), `${"x".repeat(120)}.en.srt`);
});

test("opens only on a video, and asks YouTube only once open", () => {
  assert.equal(panel.toggle(panel.initial).open, false);

  const onVideo = panel.navigate(panel.initial, video.id);
  assert.equal(panel.needsTranscript(onVideo), false);
  const open = panel.toggle(onVideo);
  assert.equal(panel.needsTranscript(open), true);
  assert.equal(panel.needsTranscript(panel.loading(open)), false);
  assert.equal(panel.toggle(open).open, false);
});

test("keeps the transcript when the panel closes and opens again", () => {
  const reopened = panel.toggle(panel.toggle(ready()));
  assert.equal(reopened.open, true);
  assert.equal(panel.needsTranscript(reopened), false);
});

test("starts again when the address shows another video", () => {
  const state = panel.search(ready(), "three");
  assert.equal(panel.navigate(state, video.id), state);

  const moved = panel.navigate(state, other.id);
  assert.deepEqual(moved, { open: true, videoId: other.id, transcript: { status: "idle" }, query: "" });
  assert.equal(panel.needsTranscript(moved), true);

  const closed = panel.navigate(panel.toggle(state), other.id);
  assert.equal(closed.open, false);
  assert.equal(panel.needsTranscript(closed), false);
});

test("closes when the address is no longer a video", () => {
  const left = panel.navigate(ready(), undefined);
  assert.deepEqual(left, { open: false, videoId: undefined, transcript: { status: "idle" }, query: "" });
});

test("ignores an answer for a video the person has left", () => {
  const moved = panel.loading(panel.navigate(ready(), other.id));
  assert.equal(panel.gotVideo(moved, video), moved);
  assert.equal(panel.gotSegments(moved, video, english, segments), moved);
  assert.equal(panel.failed(moved, video.id, undefined, "too late"), moved);

  const answered = panel.gotVideo(moved, other);
  assert.equal(answered.video, other);
  assert.equal(answered.track, english);
});

test("loads the language the person picks, and ignores the one before", () => {
  const picked = panel.chooseTrack(ready(), german.id);
  assert.equal(picked.track, german);
  assert.equal(panel.needsTranscript(picked), true);
  assert.equal(panel.chooseTrack(picked, german.id), picked);
  assert.equal(panel.chooseTrack(picked, "missing"), picked);

  const loading = panel.loading(picked);
  assert.equal(panel.gotSegments(loading, video, english, segments), loading);
  assert.equal(panel.failed(loading, video.id, english, "too late"), loading);
  assert.deepEqual(panel.gotSegments(loading, video, german, segments).transcript, { status: "ready", segments });
});

test("shows a failure and tries again on request", () => {
  const open = panel.loading(panel.toggle(panel.navigate(panel.initial, video.id)));
  const failed = panel.failed(open, video.id, undefined, "This video has no captions");
  assert.deepEqual(failed.transcript, { status: "error", message: "This video has no captions" });
  assert.equal(panel.needsTranscript(failed), false);
  assert.equal(panel.needsTranscript(panel.retry(failed)), true);
});

test("uses the error's own message", () => {
  assert.equal(panel.messageOf(new Error("This video has no captions")), "This video has no captions");
  assert.equal(
    panel.messageOf(new BlockedError("YouTube is rate limiting your IP address")),
    "YouTube is rate limiting your IP address. This is about your network, not this video.",
  );
  assert.equal(panel.messageOf({ message: "from another window" }), "from another window");
  assert.equal(panel.messageOf(undefined), "Something went wrong");
});

test("lists every line, or the lines a search finds", () => {
  const chapters = [
    { start: 0, title: "Three" },
    { start: 6000, title: "Shapes" },
  ];
  assert.deepEqual(panel.sections(segments, chapters, " "), [
    { title: "Three", rows: segments.slice(0, 1) },
    { title: "Shapes", rows: segments.slice(1) },
  ]);
  const rows = (query: string) => panel.sections(segments, chapters, query).flatMap((section) => section.rows);
  assert.deepEqual(
    rows("written and").map((row) => row.start),
    [6000],
  );
  assert.deepEqual(rows("nothing"), []);
});

test("marks the words a search found", () => {
  assert.deepEqual(panel.markParts("It's sloppily written", ""), [{ text: "It's sloppily written", marked: false }]);
  assert.deepEqual(panel.markParts("It’s sloppily written", "it's  SLOPPILY"), [
    { text: "It’s sloppily", marked: true },
    { text: " written", marked: false },
  ]);
  assert.deepEqual(panel.markParts("a (b) a", "a"), [
    { text: "a", marked: true },
    { text: " (b) ", marked: false },
    { text: "a", marked: true },
  ]);
  assert.deepEqual(panel.markParts("今日は東京 大学", "東京大学"), [
    { text: "今日は", marked: false },
    { text: "東京 大学", marked: true },
  ]);
  assert.deepEqual(panel.markParts("what? no", "what?"), [
    { text: "what?", marked: true },
    { text: " no", marked: false },
  ]);
});
