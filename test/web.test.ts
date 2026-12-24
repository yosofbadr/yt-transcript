import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { RELAY_PAGE } from "../src/web/relay.ts";

type Sent = { url: string; init: RequestInit };
type Port = { posted: unknown[]; postMessage: (data: unknown) => void; onmessage?: (event: { data: unknown }) => void };

// The frame's script runs in its own context, so its objects are compared by content, not by kind.
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** Runs the frame's script with a stand-in page around it, and gives what it sent and what it answered. */
function startRelay(source: "parent" | "other" = "parent") {
  const sent: Sent[] = [];
  const port: Port = { posted: [], postMessage: (data) => port.posted.push(data) };
  const parent = {};
  const frame: { parent: object; onmessage?: ((event: unknown) => void) | null; fetch: unknown } = {
    parent,
    fetch: async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return { status: 200, text: async () => '{"ok":true}' };
    },
  };
  runInNewContext(RELAY_PAGE.match(/<script>([\s\S]*)<\/script>/)![1], frame);
  frame.onmessage?.({ source: source === "parent" ? parent : {}, ports: [port] });
  return { sent, port };
}

test("the frame sends a request as plain text, without cookies or the page's address", async () => {
  const { sent, port } = startRelay();
  assert.deepEqual(plain(port.posted), [{ ready: true }]);

  port.onmessage?.({ data: { id: 7, url: "https://www.youtube.com/youtubei/v1/player", body: '{"videoId":"x"}' } });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://www.youtube.com/youtubei/v1/player");
  assert.equal(sent[0].init.method, "POST");
  assert.equal(sent[0].init.body, '{"videoId":"x"}');
  // Any other content type makes the browser send a preflight, which YouTube answers with 403.
  assert.deepEqual(plain(sent[0].init.headers), { "Content-Type": "text/plain;charset=UTF-8" });
  assert.equal(sent[0].init.credentials, "omit");
  assert.equal(sent[0].init.referrerPolicy, "no-referrer");
  assert.deepEqual(plain(port.posted[1]), { id: 7, status: 200, text: '{"ok":true}' });
});

test("the frame sends nothing to an address that is not YouTube's", () => {
  const { sent, port } = startRelay();
  for (const url of [
    "https://example.com/youtubei/v1/player",
    "https://www.youtube.com.example.com/youtubei/v1/player",
    "http://www.youtube.com/youtubei/v1/player",
    "https://www.youtube.com/watch?v=x",
    undefined,
  ])
    port.onmessage?.({ data: { id: 1, url, body: "{}" } });

  assert.equal(sent.length, 0);
  assert.equal(port.posted.length, 6);
  assert.deepEqual(plain(port.posted[1]), { id: 1, error: "Not a YouTube address" });
});

test("the frame ignores a sender that is not the page around it", () => {
  const { port } = startRelay("other");
  assert.deepEqual(port.posted, []);
  assert.equal(port.onmessage, undefined);
});
