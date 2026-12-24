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

## Development

```bash
npm install
npm test
npm run compile
```

Commit `dist` after compiling, because installs from GitHub use it.
