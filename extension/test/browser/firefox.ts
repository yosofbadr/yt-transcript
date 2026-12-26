// Tries the Firefox build on YouTube: `node firefox.ts` (override binary with FIREFOX_BIN).
// Firefox runs headless with a new, empty profile. Results go to `OUT`.
// `node firefox.ts --offline` runs the same checks against fake-youtube.ts and sends YouTube nothing.
// Add `--by-script` to click by script and not by mouse, as the test does when a dialog of YouTube's covers the page.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runChecks } from "./checks.ts";
import { startFakeServer } from "./fake-server.ts";
import { connectMarionette } from "./marionette.ts";
import { createReport, EXTENSION, OUT, sleep } from "./report.ts";
import type { Sent } from "./report.ts";

const FIREFOX = process.env.FIREFOX_BIN ?? "/Applications/Firefox.app/Contents/MacOS/firefox";
// The ID from the manifest, and the name Firefox gives the toolbar button of an add-on with that ID.
const ADDON_ID = "yt-transcript@yosofbadr.com";
const BUTTON_ID = "yt-transcript_yosofbadr_com-browser-action";

const offline = process.argv.includes("--offline");
const report = createReport(offline ? "Firefox, offline with a fake YouTube" : "Firefox");
const profile = await mkdtemp(join(tmpdir(), "yt-ext-firefox-"));
const downloads = await mkdtemp(join(tmpdir(), "yt-ext-downloads-"));
const fake = offline ? await startFakeServer(profile) : undefined;
const port = await freePort();

const prefs: Record<string, string | number | boolean> = {
  "marionette.port": port,
  // Save a download without asking where.
  "browser.download.folderList": 2,
  "browser.download.dir": downloads,
  "browser.download.useDownloadDir": true,
  "browser.download.always_ask_before_handling_new_types": false,
  "browser.download.alwaysOpenPanel": false,
  "media.volume_scale": "0.0",
  // Headless Firefox says it prefers dark, and YouTube then loads the page a second time to switch theme.
  "layout.css.prefers-color-scheme.content-override": 1,
  // Nothing a new profile does on its own: no welcome page, no update, no default-browser question.
  "browser.startup.page": 0,
  "browser.startup.homepage": "about:blank",
  "browser.aboutwelcome.enabled": false,
  "browser.newtabpage.enabled": false,
  "browser.shell.checkDefaultBrowser": false,
  "datareporting.policy.dataSubmissionPolicyBypassNotification": true,
  "app.update.disabledForTesting": true,
  "extensions.update.enabled": false,
};
if (fake) {
  // Every request goes to the fake server, and none goes out when that fails.
  Object.assign(prefs, {
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": fake.port,
    "network.proxy.ssl": "127.0.0.1",
    "network.proxy.ssl_port": fake.port,
    "network.proxy.no_proxies_on": "",
    "network.proxy.failover_direct": false,
    "network.dns.disablePrefetch": true,
    "network.trr.mode": 5,
  });
}
const lines = Object.entries(prefs).map(
  ([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});`,
);
await writeFile(join(profile, "user.js"), `${lines.join("\n")}\n`);

// `--no-remote` and `--profile` keep this Firefox apart from one the person has open, and from their profiles.
// Without MOZ_REMOTE_ALLOW_SYSTEM_ACCESS, Firefox refuses the scripts that run with the browser's rights.
const firefox = spawn(FIREFOX, ["--headless", "--no-remote", "--profile", profile, "--marionette"], {
  stdio: "ignore",
  env: { ...process.env, MOZ_HEADLESS_WIDTH: "1280", MOZ_HEADLESS_HEIGHT: "900", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
});
const exited = once(firefox, "exit");

// Notes every request to the addresses the extension uses, with the headers Firefox put on the wire. The page
// asks the same addresses for other things, so the request's body is kept to tell the two apart.
const WATCH_REQUESTS = `
  const { NetUtil } = ChromeUtils.importESModule("resource://gre/modules/NetUtil.sys.mjs");
  const sent = (window.ytTestSent = []);
  const bodies = new Map();
  window.ytTestObserver = {
    observe(subject, topic) {
      const channel = subject.QueryInterface(Ci.nsIHttpChannel);
      const url = channel.URI.spec;
      if (!/youtubei\\/v1\\/(player|get_panel)|\\/api\\/timedtext/.test(url)) return;
      if (topic === "http-on-modify-request") {
        let body = "";
        try {
          const stream = channel.QueryInterface(Ci.nsIUploadChannel).uploadStream;
          if (stream instanceof Ci.nsISeekableStream) {
            // Read the body, then put the stream back where it was, so the request still sends it.
            const at = stream.tell();
            body = NetUtil.readInputStreamToString(stream, stream.available());
            stream.seek(Ci.nsISeekableStream.NS_SEEK_SET, at);
          }
        } catch {}
        bodies.set(channel.channelId, body);
        return;
      }
      const header = (name) => {
        try {
          return channel.getRequestHeader(name);
        } catch {
          return undefined;
        }
      };
      sent.push({
        url,
        body: bodies.get(channel.channelId) ?? "",
        origin: header("Origin"),
        cookie: header("Cookie") !== undefined,
        status: channel.responseStatus,
      });
    },
  };
  Services.obs.addObserver(window.ytTestObserver, "http-on-modify-request");
  Services.obs.addObserver(window.ytTestObserver, "http-on-examine-response");
`;

const KEY_LISTENERS = `
  const found = [];
  const targets = { window, document, "document.documentElement": document.documentElement, "document.body": document.body };
  for (const [name, target] of Object.entries(targets))
    for (const { type, capturing } of Services.els.getListenerInfoFor(target))
      if (type?.startsWith("key")) found.push(name + " " + type + (capturing ? " (on the way down)" : ""));
  return found.join(", ") || "none";
`;

const KEYS = { Escape: "\uE00C", Backspace: "\uE003" };

let marionette: Awaited<ReturnType<typeof connectMarionette>> | undefined;
try {
  const m = (marionette = await connectMarionette(port));
  // "eager" stops waiting when the page's HTML is read, as the Chrome test does.
  // Only the offline run accepts the fake server's certificate.
  const session = await m.send<{ capabilities: Record<string, unknown> }>("WebDriver:NewSession", {
    pageLoadStrategy: "eager",
    acceptInsecureCerts: offline,
  });
  report.note(`Firefox/${String(session.capabilities.browserVersion)}`);
  await m.send("Addon:Install", { path: join(EXTENSION, "firefox"), temporary: true });
  report.note(`sites the add-on may run on after install: ${await m.run<string>("browser", `return WebExtensionPolicy.getByID("${ADDON_ID}").allowedOrigins.patterns.map((one) => one.pattern).join(", ") || "none"`)}`); // prettier-ignore
  await m.run("browser", WATCH_REQUESTS);

  const inRoot = <T>(fn: string) =>
    // `openOrClosedShadowRoot` is there for the browser's own scripts, which "privileged" runs as.
    m.run<T>("privileged", `return (${fn})(document.querySelector("yt-transcript").openOrClosedShadowRoot)`);
  const act = async (actions: object) => {
    await m.toTab();
    await m.send("WebDriver:PerformActions", { actions: [actions] });
    await m.send("WebDriver:ReleaseActions");
  };
  const keys = (values: string[]) =>
    act({ type: "key", id: "keys", actions: values.flatMap((value) => [{ type: "keyDown", value }, { type: "keyUp", value }]) }); // prettier-ignore

  await runChecks(
    {
      browser: "firefox",
      offline,
      byScript: process.argv.includes("--by-script"),
      downloads,
      keyListeners: () => m.run<string>("privileged", KEY_LISTENERS),
      async goto(url) {
        await m.toTab();
        await m.send("WebDriver:Navigate", { url });
      },
      inRoot,
      inPage: <T>(fn: string) => m.run<T>("page", `return (${fn})()`),
      click: ({ x, y }) =>
        act({
          type: "pointer",
          id: "mouse",
          parameters: { pointerType: "mouse" },
          actions: [
            { type: "pointerMove", x: Math.round(x), y: Math.round(y), duration: 0 },
            { type: "pointerDown", button: 0 },
            { type: "pointerUp", button: 0 },
          ],
        }),
      type: (text) => keys([...text]),
      press: (key) => keys([KEYS[key]]),
      async shot(name) {
        await m.toTab();
        const { value } = await m.send<{ value: string }>("WebDriver:TakeScreenshot", { full: false });
        await writeFile(join(OUT, `${offline ? "offline-" : ""}firefox-${name}.png`), Buffer.from(value, "base64"));
      },
      async toolbar() {
        const isOpen = () => inRoot<boolean>(`(root) => !root.querySelector(".panel").hidden`);
        const wasOpen = await isOpen();
        // The button sits in the toolbar's "Extensions" menu until the person pins it. A click on it there counts.
        const where = await m.run<string>(
          "browser",
          `const button = CustomizableUI.getWidget("${BUTTON_ID}")?.forWindow(window)?.node;
           if (!button) return "is missing";
           (button.querySelector("toolbarbutton") ?? button).click();
           return "is in " + CustomizableUI.getPlacementOfWidget("${BUTTON_ID}")?.area;`,
        );
        await sleep(1000);
        if ((await isOpen()) !== wasOpen) return report.note(`toolbar: the add-on's button ${where}; a click on it by script worked`); // prettier-ignore
        // Second way: ask Firefox to do what a click on the button does.
        await m.run(
          "browser",
          `const { extension } = WebExtensionPolicy.getByID("${ADDON_ID}");
           return extension.apiManager.global.browserActionFor(extension).triggerAction(window);`,
        );
        report.note(`toolbar: the add-on's button ${where}; a click by script did nothing, so the test asked Firefox to trigger it`); // prettier-ignore
      },
      async sent() {
        const all = await m.run<(Sent & { body: string })[]>("browser", "return window.ytTestSent");
        return (
          all
            // The page's own player asks for caption links too, with the person's cookies. The extension sends none.
            .filter(
              ({ url, body, cookie }) =>
                (url.includes("/api/timedtext") && !cookie) || /"ANDROID"|PAmodern_transcript_view/.test(body),
            ) // prettier-ignore
            .map(({ body: _, ...request }) => request)
        );
      },
    },
    report,
  );
  if (fake) for (const { url, origin, cookie } of fake.sent) report.note(`the fake server got  ${new URL(url).pathname}  Origin: ${origin ?? "(none)"}  cookies: ${cookie ? "sent" : "none"}`); // prettier-ignore
} catch (error) {
  report.check("the test ran to its end", false, error);
} finally {
  // Ask Firefox to quit. If it does not, stop this one process, the one started above.
  await marionette?.send("Marionette:Quit", { flags: ["eForceQuit"] }).catch(() => {});
  marionette?.close();
  const timer = setTimeout(() => firefox.kill("SIGKILL"), 8000);
  await exited;
  clearTimeout(timer);
  fake?.close();
  await rm(profile, { recursive: true, force: true });
  await rm(downloads, { recursive: true, force: true });
  await report.save();
}

/** A port nothing listens on, for Firefox to take commands on. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
