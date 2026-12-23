---
name: youtube-transcript
description: Get the transcript of a YouTube video with the `yt-transcript` command. Use when a task depends on what a YouTube video says, or the user wants its transcript or subtitles.
---

```bash
yt-transcript "<link or video ID>"
```

This prints the title, channel and caption languages, then the transcript. `yt-transcript --help` lists the options.

- **Long videos:** an hour of talking is about 11,000 words. For anything longer than about 30 minutes, or of unknown length, write it to a file, check its size with `wc -w`, then search it or read it in parts.
- **Quotes and moments:** use `--timestamps`, and link to a moment with `https://www.youtube.com/watch?v=<ID>&t=<seconds>s`.
- **Several videos:** pass all the links in one command. It pauses between them so YouTube does not block the user.
- **Language:** the default captions are usually in the language spoken in the video. Translate those yourself. Use `--lang` when the user wants the video's own captions in another language.
- **Accuracy:** captions marked "(auto-generated)" mishear names and technical terms. Correct the obvious ones from the title and context, and tell the user when a quote relies on a doubtful word.
- **YouTube is blocking requests:** stop, and tell the user to try again later. Cloud machines are blocked more often than home connections.

If the command is not installed, ask the user before running `npm install -g github:yosofbadr/yt-transcript`.
