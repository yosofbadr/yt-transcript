// Sets how src/youtube.ts sends its requests from the YouTube page. Import this file before any request.
//
// YouTube answers only a request whose `Origin` header is `https://www.youtube.com` or `null`. A request from the
// extension's own background script names the extension as its sender and gets HTTP 403. So the content script
// sends the requests, as the page would.
import { transport } from "../../src/youtube.ts";

// Firefox gives content scripts `content.fetch`, which sends the request as the page does.
const pageFetch: typeof fetch = (globalThis as { content?: { fetch: typeof fetch } }).content?.fetch ?? fetch;
// "omit" keeps the person's YouTube cookies out of the request.
transport.send = (url, init) => pageFetch(url, { ...init, credentials: "omit" });
// The backup route reads the video page for a key. The page a browser gets is not the one that route expects.
transport.readsPages = false;
