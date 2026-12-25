// Stands in for YouTube in `--offline` runs, so a change to the panel can be tried without sending YouTube
// anything. It answers the video page and the requests the extension makes, and nothing else.
// As on YouTube, one language (French here) does not come back from the transcript request, only from its
// caption link.

const LINES = 40;
const TEXT: Record<string, (n: number) => string> = {
  en: (n) => `This is line ${n} of a talk about captions and words`,
  de: (n) => `Das ist Zeile ${n} eines Vortrags über Untertitel`,
};

const PAGE = `<!doctype html>
<html>
  <head><title>Fake video - YouTube</title></head>
  <body style="margin: 0">
    <div style="height: 56px; background: #ddd">top bar</div>
    <video style="width: 640px; height: 360px; background: #000"></video>
  </body>
</html>`;

const PLAYER = {
  playabilityStatus: { status: "OK" },
  videoDetails: {
    title: "Fake: a video / for tests",
    author: "Nobody",
    shortDescription: "0:00 Welcome\n1:00 The middle\n2:00 The end",
  },
  captions: {
    playerCaptionsTracklistRenderer: {
      captionTracks: [
        { languageCode: "en", vssId: ".en", name: { simpleText: "English" } },
        { languageCode: "de", vssId: ".de", name: { simpleText: "German" } },
        { languageCode: "fr", vssId: ".fr", name: { simpleText: "French" }, baseUrl: "/api/timedtext?v=fake&lang=fr" },
      ],
    },
  },
};

function panel(language: string) {
  // As YouTube does, give the default captions for a language the video lacks.
  const text = TEXT[language] ?? TEXT.en;
  const contents = Array.from({ length: LINES }, (_, index) => ({
    macroMarkersPanelItemViewModel: {
      item: {
        timelineItemViewModel: { contentItems: [{ transcriptSegmentViewModel: { simpleText: text(index + 1) } }] },
      },
      onTap: { innertubeCommand: { watchEndpoint: { startTimeSeconds: index * 5 } } },
    },
  }));
  return {
    content: {
      engagementPanelSectionListRenderer: {
        content: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents } }] } },
      },
    },
  };
}

export type Answer = { status: number; contentType: string; headers?: Record<string, string>; body: string };

/** The answer to a request, or undefined for one the fake does not know, which the test then drops. */
export function answer(url: string, method: string, body = ""): Answer | undefined {
  const { pathname } = new URL(url);
  const json = (value: unknown): Answer => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(value),
  });
  if (method === "GET" && pathname === "/watch") {
    // YouTube's own page forbids setting HTML from text. The fake does too, so a slip shows up here.
    const headers = { "Content-Security-Policy": "require-trusted-types-for 'script'" };
    return { status: 200, contentType: "text/html", headers, body: PAGE };
  }
  if (method === "POST" && pathname === "/youtubei/v1/player") return json(PLAYER);
  if (method === "POST" && pathname === "/youtubei/v1/get_panel") {
    const { context } = JSON.parse(body) as { context: { client: { hl: string } } };
    return json(panel(context.client.hl));
  }
  if (method === "GET" && pathname === "/api/timedtext") {
    const events = Array.from({ length: LINES }, (_, index) => ({
      tStartMs: index * 5000,
      dDurationMs: 4000,
      segs: [{ utf8: `Ceci est la ligne ${index + 1} d'un exposé sur les sous-titres` }],
    }));
    return json({ events });
  }
  return undefined;
}
