<img src="assets/logo.png" width="96" alt="A red television with a play button on its screen, printing a transcript">

# yt-transcript

Get the transcript of a YouTube video, for you or your AI agent. No account or API key needed.

```bash
npm install -g github:yosofbadr/yt-transcript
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

- The video needs captions. Auto-generated ones work.
- YouTube doesn't officially support this, so it could stop working.
- YouTube may block you for a while if you request too many videos.

## Raycast

The same transcripts in Raycast, to read, search and copy. The extension is in [raycast/](raycast/README.md).

## Development

Install [just](https://github.com/casey/just), then:

```bash
just setup
just check
```

Run `just` to list the other recipes. After a change in `src`, run `npm run compile` and commit `dist`, because installs from GitHub use it.
