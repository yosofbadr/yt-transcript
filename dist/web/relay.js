/**
 * The page that runs inside the hidden frame. It is text, not a function, so a bundler cannot change it.
 *
 * It answers one sender: the first message from the page around it carries a port, and every request comes
 * through that port. It sends only to YouTube's `youtubei` addresses, without cookies and without saying which
 * page asked. The body goes as plain text, because any other type makes the browser ask YouTube for
 * permission first, and YouTube refuses that question.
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
