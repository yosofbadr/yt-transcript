# Store listing

What to put in the Chrome Web Store and Firefox Add-ons forms. `just extension-zip` makes the two files to upload, `extension/dist/yt-transcript-chrome.zip` and `extension/dist/yt-transcript-firefox.zip`.

## Listing

**Name:** Watchless: transcripts for YouTube. The store takes it from the manifest.

**Short description:** Read, search and copy what is said in the YouTube video you are watching. The store takes it from the manifest.

**Category:** Tools, under Productivity.

**Language:** English.

**Description:**

```
Read what is said in a YouTube video, beside the video.

On any video, press the "Transcript" button at the right edge of the page, or the extension's button in the toolbar. A panel opens with every line and its time.

• Click a line to jump to that moment.
• The line being said is marked, and the list follows the video.
• Search the transcript and see each place the words are said.
• Switch between the languages the video has captions in.
• Read by chapter, when the video has chapters.
• Copy the text, with or without times, under the video's title, channel and link.
• Download it as an .srt subtitle file.

It works with the captions a video already has, including automatic ones. A video with no captions has no transcript.

Private by design:
• No account, no sign-in, no API key.
• No permissions beyond running on youtube.com.
• Nothing is collected. The extension talks only to YouTube, and only when you open the panel.
• Open source: https://github.com/yosofbadr/yt-transcript

The same project has yt-transcript, a command for the terminal and a tool for AI agents.

YouTube is a trademark of Google LLC. This extension is not made or endorsed by YouTube or Google.
```

**Images:**

- Store icon: `extension/icons/icon-128.png`.
- Screenshots, each 1280x800: `1-transcript.png`, `2-search.png` and `3-dark.png` in this folder.
- Small promo tile, 440x280: `promo-440x280.png` in this folder.

**Homepage and support:** https://watchless.yosofbadr.com, and https://github.com/yosofbadr/yt-transcript/issues for support.

## Chrome Web Store, Privacy tab

**Single purpose:**

```
Shows the transcript of the YouTube video in the current tab, so a person can read it, search it, jump to a line, copy it or download it.
```

**Permission justification:** the manifest asks for no permissions, so there is nothing to justify there.

**Host permission justification**, for the content script on `https://www.youtube.com/*`:

```
The extension adds a "Transcript" button and panel to YouTube video pages. To do that its content script runs on https://www.youtube.com/*. From the page it reads the video ID in the address and the position of the video element, and it asks YouTube for the video's captions when the person opens the panel. It runs on no other site.
```

**Are you using remote code?** No. All code is in the package. The extension fetches only caption data, as JSON, and shows it as text.

**Data usage:** tick none of the data types. The extension collects no personal data, no browsing history and no page content, and it sends nothing to its maker or to any third party. Then tick the three statements: the data is not sold, not used for purposes unrelated to the single purpose, and not used for creditworthiness or lending.

**Privacy policy URL:** https://watchless.yosofbadr.com/privacy

## Firefox Add-ons

- Upload `extension/dist/yt-transcript-firefox.zip`.
- The build bundles its source files into one, so Mozilla asks for the source too. Upload the repository as a zip and give these steps: Node 24 or newer, then `cd extension && npm ci && npm run build`. The build is in `extension/dist/firefox`.
- The manifest already says the add-on collects no data (`data_collection_permissions`).
- The add-on's ID is `yt-transcript@yosofbadr.com`. It cannot change after the first upload.

## Notes for the reviewer

```
To test: open any YouTube video with captions, for example https://www.youtube.com/watch?v=WZyRbnpGyzQ, and press the "Transcript" button at the right edge of the page. No account is needed.
```
