# yt-transcript

Gives you or your AI agent the transcript of a YouTube video. No account or API key needed.

```bash
npm install -g github:yosofbadr/yt-transcript
yt-transcript "https://www.youtube.com/watch?v=aircAruvnKk"
```

Add `--timestamps`, `--srt` or `--json` to change the format, `--lang de` for another language, or `--from 1:30 --to 5:00` for one section. Run `yt-transcript --help` for the rest.

## Give it to your agent

Install the command first, then pick one.

**Skill**, for agents that can run commands, such as Claude Code, Codex and Cursor:

```bash
npx skills add yosofbadr/yt-transcript
```

**MCP server**, for apps that can't, such as Claude Desktop. Add this to the app's MCP settings:

```json
{
  "mcpServers": {
    "youtube": { "command": "yt-transcript", "args": ["mcp"] }
  }
}
```

Then ask something like "summarize this video" with a link.

## Good to know

- It works on videos that have captions, including auto-generated ones.
- It uses the same request as YouTube's own "Show transcript" button. YouTube doesn't officially support this, so it could stop working.
- YouTube can block an address that sends too many requests. Transcripts are saved for 30 days, and new videos are requested at least two seconds apart.

## Development

```bash
npm install
npm test
npm run test:live
npm run compile
```

Commit `dist` after compiling. Installing from GitHub uses those files as they are. Don't name a script `build`, because it breaks `npm install -g` from GitHub.
