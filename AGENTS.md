# yt-transcript

This repo holds every way to get a YouTube transcript: the `yt-transcript` command and its MCP server in `src/`, the agent skill in `skills/youtube-transcript` and the Raycast extension in `raycast/`.

## The YouTube requests

`src/youtube.ts` reads a video's details and captions from YouTube. `raycast/src/youtube.ts` is a copy without the backup routes, because the Raycast store builds the extension from its own folder alone. `search.ts` is copied the same way. Make a fix in both places, in the same commit.

`src/web/` is the same code for a web page, exported as `@yosofbadr/yt-transcript/web`. `frame.ts` sends each request from a hidden frame with `sandbox="allow-scripts"`. The browser then sends `Origin: null`, which YouTube accepts, while it answers HTTP 403 to a request that names another site. `relay.ts` is the page inside that frame, kept apart so the tests can run it. `src/web` has its own `tsconfig.json`, which checks it with browser types and no Node types.

## Commands

Run `just` to list the recipes. Run `just check` before every commit.

## Publishing

- **Command, MCP server and skill:** people install from GitHub, which runs the committed `dist/`. After a change in `src/`, run `npm run compile` and commit `dist/` with it.
- **Raycast extension:** the store publishes from the `raycast/extensions` repo. `just publish-raycast "<commit message>"` copies the committed `raycast/` folder there, without `test/`, and pushes it to the fork branch behind the store pull request.
