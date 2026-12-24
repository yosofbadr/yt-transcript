/**
 * The page that runs inside the hidden frame. It is text, not a function, so a bundler cannot change it.
 *
 * It answers one sender: the first message from the page around it carries a port, and every request comes
 * through that port. It sends only to YouTube's `youtubei` addresses, without cookies and without saying which
 * page asked. The body goes as plain text, because any other type makes the browser ask YouTube for
 * permission first, and YouTube refuses that question.
 */
export declare const RELAY_PAGE = "<!doctype html><script>\nonmessage = (start) => {\n  const port = start.ports[0];\n  if (start.source !== parent || !port) return;\n  onmessage = null;\n  port.onmessage = ({ data: { id, url, body } }) => {\n    if (!String(url).startsWith(\"https://www.youtube.com/youtubei/\")) {\n      port.postMessage({ id, error: \"Not a YouTube address\" });\n      return;\n    }\n    fetch(url, {\n      method: \"POST\",\n      headers: { \"Content-Type\": \"text/plain;charset=UTF-8\" },\n      body,\n      credentials: \"omit\",\n      referrerPolicy: \"no-referrer\",\n    })\n      .then((response) => response.text().then((text) => port.postMessage({ id, status: response.status, text })))\n      .catch((error) => port.postMessage({ id, error: String((error && error.message) || error) }));\n  };\n  port.postMessage({ ready: true });\n};\n</script>";
