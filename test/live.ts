// Downloads real transcripts, to check that YouTube still answers the way this tool expects.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { format, getTranscript } from "../src/transcript.ts";

const cache = mkdtempSync(join(tmpdir(), "yt-transcript-live-"));
process.env.YT_TRANSCRIPT_CACHE = cache;
after(() => rmSync(cache, { recursive: true, force: true }));

test("live: written captions", async () => {
  assert.match(format(await getTranscript("aircAruvnKk"), "text"), /Captions: English \[en\][\s\S]*\n\nThis is a 3\./);
});

test("live: another language", async () => {
  assert.match((await getTranscript("aircAruvnKk", ["de"])).segments[0].text, /^Das ist eine Drei\./);
});

test("live: auto-generated captions", async () => {
  const { track, segments } = await getTranscript("actgZVvs_Jk");
  assert.equal(track.generated, true);
  assert.ok(segments.length > 10);
});

test("live: default captions the uploader named", async () => {
  assert.match((await getTranscript("UF8uR6Z6KLc")).segments[0].text, /^This program is brought to you by/);
});

test("live: missing video gives YouTube's reason", async () => {
  await assert.rejects(getTranscript("xxxxxxxxxxx"), /unavailable/);
});
