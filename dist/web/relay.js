/**
 * Inline HTML for the sandboxed relay iframe. Uses `text/plain` to stay a CORS simple request
 * and sends only to `https://www.youtube.com/youtubei/` without cookies or referrer.
 */
export const RELAY_PAGE = `<!doctype html><script>
onmessage = (start) => {
  const port = start.ports[0];
  if (start.source !== parent || !port) return;
  onmessage = null;
  port.onmessage = ({ data: { id, url, body } }) => {
    if (!String(url).startsWith("https://www.youtube.com/youtubei/")) {
      port.postMessage({ id, error: "Not a YouTube address" });
      return;
    }
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    })
      .then((response) => response.text().then((text) => port.postMessage({ id, status: response.status, text })))
      .catch((error) => port.postMessage({ id, error: String((error && error.message) || error) }));
  };
  port.postMessage({ ready: true });
};
</script>`;
