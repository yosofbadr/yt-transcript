// Sends requests to YouTube from a web page on any site, with no server and no browser extension.
//
// YouTube refuses a request that names another site as its sender. A frame with `sandbox="allow-scripts"` has
// no site of its own, so the browser sends `Origin: null`, which YouTube accepts. The page hands each request
// to the frame, and the frame hands back the answer.
import { RELAY_PAGE } from "./relay.ts";

type Reply = { id: number; status?: number; text?: string; error?: string };

/** YouTube gave no answer the page may read. The browser does not say why. */
export class NoAnswerError extends Error {}

const START_TIMEOUT = 5000;
const waiting = new Map<number, (reply: Reply) => void>();
let relay: Promise<MessagePort> | undefined;
let lastId = 0;

/** Sends a POST request through the frame. Made to replace `transport.send` in ../youtube.ts. */
export async function sendThroughFrame(url: string | URL, init: RequestInit): Promise<Response> {
  relay ??= openRelay().catch((error: unknown) => {
    // Lets the next request try again.
    relay = undefined;
    throw error;
  });
  const port = await relay;
  const id = ++lastId;

  return new Promise<Response>((resolve, reject) => {
    init.signal?.addEventListener(
      "abort",
      () => {
        waiting.delete(id);
        reject(new NoAnswerError("YouTube took too long to answer"));
      },
      { once: true },
    );
    waiting.set(id, (reply) => {
      if (reply.error !== undefined) reject(new NoAnswerError(`YouTube did not answer (${reply.error})`));
      else resolve(new Response(reply.text, { status: reply.status }));
    });
    port.postMessage({ id, url: String(url), body: typeof init.body === "string" ? init.body : undefined });
  });
}

function openRelay(): Promise<MessagePort> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.display = "none";
    frame.srcdoc = RELAY_PAGE;

    // The frame's page takes the rules of the page around it, so a Content-Security-Policy can stop its script.
    const timer = setTimeout(() => {
      frame.remove();
      reject(new NoAnswerError("This page did not let the request frame start"));
    }, START_TIMEOUT);

    frame.addEventListener("load", () => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }: MessageEvent<Reply | { ready: true }>) => {
        if ("ready" in data) {
          clearTimeout(timer);
          resolve(port1);
          return;
        }
        waiting.get(data.id)?.(data);
        waiting.delete(data.id);
      };
      // A sandboxed frame has no address to name, so "*". The port goes only to that frame's window.
      frame.contentWindow?.postMessage("start", "*", [port2]);
    });
    document.body.append(frame);
  });
}
