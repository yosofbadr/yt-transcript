# yt-transcript

This repo holds every way to get a YouTube transcript: the `yt-transcript` command and its MCP server in `src/`, the agent skill in `skills/youtube-transcript` and the Raycast extension in `raycast/`.

## The YouTube requests

`src/youtube.ts` reads a video's details and captions from YouTube. `raycast/src/youtube.ts` is a copy without the backup routes, because the Raycast store builds the extension from its own folder alone. `search.ts` is copied the same way. Make a fix in both places, in the same commit.

## Commands

Run `just` to list the recipes. Run `just check` before every commit.

## Publishing

- **Command, MCP server and skill:** people install from GitHub, which runs the committed `dist/`. After a change in `src/`, run `npm run compile` and commit `dist/` with it.
- **Raycast extension:** the store publishes from the `raycast/extensions` repo. `just publish-raycast "<commit message>"` copies the committed `raycast/` folder there, without `test/`, and pushes it to the fork branch behind the store pull request.
