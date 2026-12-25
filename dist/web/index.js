// The part of yt-transcript that runs in a web page: `import { getTranscript } from "@yosofbadr/yt-transcript/web"`.
// The requests go from the visitor's browser straight to YouTube. Nothing passes through a server of ours.
import { fetchSegments, fetchVideo, findTrack, transport, videoIdFromInput } from "../youtube.js";
import { sendThroughFrame } from "./frame.js";
// Importing this file is what switches the requests over. Nothing touches the page until the first request.
transport.send = sendThroughFrame;
transport.readsPages = false;
/**
 * Gets a video's transcript from a link or a video ID, in the first of `languages` the video has,
 * or in the video's own language when it has none of them.
 */
export async function getTranscript(input, languages = []) {
    const id = videoIdFromInput(input);
    if (!id)
        throw new Error("That is not a YouTube link");
    const video = await fetchVideo(id);
    const track = findTrack(video, languages) ?? video.defaultTrack;
    return { video, track, segments: await fetchSegments(video, track) };
}
export { NoAnswerError } from "./frame.js";
export { searchPattern, searchSegments } from "../search.js";
export { BlockedError, byChapter, clock, describe, fetchSegments, fetchVideo, findTrack, toParagraphs, toSrt, toText, toTimestampedText, videoIdFromInput, videoIdFromLink, } from "../youtube.js";
