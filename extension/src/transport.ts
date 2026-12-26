// Runs requests in the content script context so requests originate from the page origin without user cookies.
import { transport } from "../../src/youtube.ts";

// Firefox gives content scripts `content.fetch`, which sends the request as the page does.
const pageFetch: typeof fetch = (globalThis as { content?: { fetch: typeof fetch } }).content?.fetch ?? fetch;
// "omit" keeps the person's YouTube cookies out of the request.
transport.send = (url, init) => pageFetch(url, { ...init, credentials: "omit" });
// The backup route reads the video page for a key. The page a browser gets is not the one that route expects.
transport.readsPages = false;
