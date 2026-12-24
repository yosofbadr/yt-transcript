// Runs on every YouTube page. Shows the "Transcript" button on a video and fetches the transcript when the
// panel opens, never before.
import "./transport.ts";
import { fetchSegmentsFromLink } from "../../src/caption-link.ts";
import { BlockedError, fetchSegments, fetchVideo, videoIdFromLink } from "../../src/youtube.ts";
import type { Segment, Track, Video } from "../../src/youtube.ts";
import { TOGGLE } from "./message.ts";
import * as panel from "./state.ts";
import { createView } from "./view.ts";

let state = panel.initial;

const view = createView({
  toggle: () => set(panel.toggle(state)),
  search: (query) => set(panel.search(state, query)),
  chooseTrack: (trackId) => set(panel.chooseTrack(state, trackId)),
  retry: () => set(panel.retry(state)),
  seek: (ms) => {
    const video = pageVideo();
    if (video) video.currentTime = ms / 1000;
  },
});

function set(next: panel.State) {
  if (next === state) return;
  const wasOpen = state.open;
  state = next;
  view.render(state);
  if (state.open && !wasOpen) view.focusPanel();
  if (!state.open && wasOpen) view.focusButton();
  if (panel.needsTranscript(state)) void load();
  else showTime();
}

async function load() {
  const { videoId } = state;
  if (!videoId) return;
  set(panel.loading(state));
  try {
    const video = state.video ?? (await fetchVideo(videoId));
    set(panel.gotVideo(state, video));
    // The person moved to another video while YouTube answered.
    if (state.video !== video) return;
    const track = state.track ?? video.defaultTrack;
    try {
      set(panel.gotSegments(state, video, track, await download(video, track)));
    } catch (error) {
      set(panel.failed(state, videoId, track, panel.messageOf(error)));
    }
  } catch (error) {
    set(panel.failed(state, videoId, undefined, panel.messageOf(error)));
  }
}

/**
 * Tries the route YouTube's own "Show transcript" uses, then the caption link, as src/transcript.ts does for
 * the command line. The first route often cannot give a language other than the video's own.
 */
async function download(video: Video, track: Track): Promise<Segment[]> {
  try {
    return await fetchSegments(video, track);
  } catch (error) {
    // Another route would only add requests to a block.
    if (error instanceof BlockedError) throw error;
    return fetchSegmentsFromLink(video, track).catch((backupError: Error) => {
      throw backupError instanceof BlockedError ? backupError : error;
    });
  }
}

/** The page's video: the biggest one, because YouTube keeps small ones around for previews. */
function pageVideo(): HTMLVideoElement | undefined {
  let biggest: HTMLVideoElement | undefined;
  let biggestArea = 0;
  for (const video of document.querySelectorAll("video")) {
    const area = video.clientWidth * video.clientHeight;
    if (area > biggestArea) [biggest, biggestArea] = [video, area];
  }
  return biggest;
}

function showTime() {
  if (!state.open || state.transcript.status !== "ready") return;
  const video = pageVideo();
  if (video) view.setTime(video.currentTime * 1000);
}

// "timeupdate" does not bubble, so catch it on its way down. That works for any <video>, also one YouTube swaps in.
document.addEventListener("timeupdate", showTime, true);

function readAddress() {
  set(panel.navigate(state, videoIdFromLink(location.href)));
}

// YouTube changes video without loading a new page, and says so with this event.
document.addEventListener("yt-navigate-finish", readAddress);
// In case YouTube renames that event, also look at the address once a second.
let address = location.href;
setInterval(() => {
  if (location.href === address) return;
  address = location.href;
  readAddress();
}, 1000);

chrome.runtime.onMessage.addListener((message) => {
  if (message === TOGGLE) set(panel.toggle(state));
});

view.render(state);
readAddress();
