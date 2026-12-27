<img src="assets/logo.png" width="96" alt="A red television with a play button on its screen, printing a transcript">

# yt-transcript

Get the transcript of a YouTube video, for you or your AI agent. No account or API key needed. Try it in your browser on [Watchless](https://watchless.yosofbadr.com), its website.

```bash
npm install -g @yosofbadr/yt-transcript
yt-transcript "https://www.youtube.com/watch?v=aircAruvnKk"
```

Find where something is said, with links to each moment:

```bash
yt-transcript "https://www.youtube.com/watch?v=aircAruvnKk" --find "sigmoid"
```

Run `yt-transcript --help` for timestamps, other languages, SRT and more.

## Use it with your agent

Install the command above, then pick one.

**Claude Code, Codex or Cursor:** add the skill.

```bash
npx skills add yosofbadr/yt-transcript
```

**Claude Desktop and similar apps:** add this to the MCP settings.

```json
{
  "mcpServers": {
    "youtube": { "command": "yt-transcript", "args": ["mcp"] }
  }
}
```

Then send your agent a link and ask for a summary.

## Good to know

- The video needs captions. Auto-generated ones work, and the output says when they are used, because they get some names and terms wrong.
- When the video's description lists chapters, they show as headings in the text.
- YouTube doesn't officially support this, so it could stop working.
- YouTube may block you for a while if you request too many videos.

## Raycast

The same transcripts in Raycast, to read, search and copy. The extension is in [raycast/](raycast/README.md).

## Browser extension

The extension is called Watchless. On a YouTube video, a "Transcript" button at the right edge opens a panel with what is said. Click a line to jump there, search the text, switch language, copy it or download it as `.srt`. It asks for no permissions and talks only to YouTube.

It is not in the Chrome Web Store or on Firefox Add-ons yet. Build it with `just setup` and `just extension-build`, then load it:

- **Chrome:** open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick `extension/dist/chrome`.
- **Firefox:** open `about:debugging`, click This Firefox, then Load Temporary Add-on, and pick `extension/dist/firefox/manifest.json`.

## In a web page

A page can read a transcript in the visitor's browser, with no server of yours in between.

```ts
import { getTranscript, toText } from "@yosofbadr/yt-transcript/web";

const { video, segments } = await getTranscript("https://youtu.be/aircAruvnKk");
console.log(video.title, toText(segments));
```

YouTube refuses a request that names another site as its sender. So the page sends each request from a hidden frame that has no site of its own. Two things to know:

- A Content Security Policy that blocks inline scripts stops the frame. `getTranscript` then fails after 5 seconds with a `NoAnswerError`.
- This depends on YouTube answering a sender it cannot name, which it could stop doing.

## Development

Install [just](https://just.systems), then run `just setup` and `just check` (run `just` to list other recipes). After a change in `src`, run `npm run compile` and commit `dist`, because installs from GitHub use it.

More tools by [Yosof Badr](https://yosofbadr.com).
