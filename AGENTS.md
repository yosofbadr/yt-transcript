# yt-transcript

This repo holds every way to get a YouTube transcript: the `yt-transcript` command and its MCP server in `src/`, the agent skill in `skills/youtube-transcript`, the Raycast extension in `raycast/` and the browser extension in `extension/`.

## The YouTube requests

`src/youtube.ts` reads a video's details and captions from YouTube. `raycast/src/youtube.ts` is a copy without the backup routes, because the Raycast store builds the extension from its own folder alone. `search.ts` is copied the same way. Make a fix in both places, in the same commit.

`src/web/` is the same code for a web page, exported as `@yosofbadr/yt-transcript/web`. `frame.ts` sends each request from a hidden frame with `sandbox="allow-scripts"`. The browser then sends `Origin: null`, which YouTube accepts, while it answers HTTP 403 to a request that names another site. `relay.ts` is the page inside that frame, kept apart so the tests can run it. `src/web` has its own `tsconfig.json`, which checks it with browser types and no Node types.

## The browser extension

`extension/` is the Chrome and Firefox extension. People see it as Watchless, the same name as the website. The command, package, MCP server, skill and repo stay `yt-transcript`, and so do the internal names in `extension/`, such as the Firefox add-on ID. One source builds both, into `extension/dist/chrome` and `extension/dist/firefox`. It imports `src/youtube.ts`, `src/search.ts` and `src/caption-link.ts` and does not copy them, so a fix in `src/` reaches it on the next build.

Keep these rules when you change it:

- Requests run in the content script, through `extension/src/transport.ts`, with `credentials: "omit"`. YouTube answers HTTP 403 to a request from the extension's own origin.
- Ask for no permissions. The content script matches `https://www.youtube.com/*` only.
- Fetch only when the panel opens, never on page load.
- All UI lives in one closed shadow root on `<html>`. Never use `innerHTML`, `outerHTML` or `insertAdjacentHTML`.
- Read only the `<video>` element, the address and the `dark` attribute on `<html>`. Do not depend on YouTube's element IDs or class names.
- Keys pressed in the panel stop at `window`, so YouTube's shortcuts do not fire.

`extension/test/browser` tries the build in the installed Chrome and Firefox: `node chrome.ts` and `node firefox.ts` after `npm ci` there. Add `--offline` to run against a fake YouTube and send YouTube nothing. `just check` does not run these.

The icons in `extension/icons` are the logo at 16, 32, 48 and 128 pixels. In the 128 one the artwork is 96 pixels wide with a clear margin, as the Chrome Web Store asks.

`extension/store` holds what the store listings need: `listing.md` with the text and the answers for the privacy forms, the screenshots and the promo tile. `node store-shots.ts` in `extension/test/browser` takes the screenshots again. `just extension-zip` makes the two files to upload.

## Commands

Run `just` to list the recipes. Run `just check` before every commit.

## Publishing

- **Command and MCP server:** people install `@yosofbadr/yt-transcript` from npm. To release, raise the version in `package.json` and `src/mcp.ts`, run `npm run compile`, commit, then run `npm publish`. The committed `dist/` still serves installs from GitHub, so commit it with every change in `src/`.
- **Skill:** `npx skills add` reads `skills/` from GitHub, so a push publishes it.
- **Raycast extension:** the store publishes from the `raycast/extensions` repo. `just publish-raycast "<commit message>"` copies the committed `raycast/` folder there, without `test/`, and pushes it to the fork branch behind the store pull request.
