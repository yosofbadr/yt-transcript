// Builds the extension for Chrome and Firefox from one source: `node build.ts`, or `node build.ts --watch`
// to build again on each change. The two builds differ only in manifest.json.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { context } from "esbuild";

type Target = "chrome" | "firefox";

// The oldest browsers the build runs in. Firefox 140 is the first to read `data_collection_permissions`,
// and on Android it is Firefox 142.
const OLDEST = { chrome: 120, firefox: 140, firefoxAndroid: 142 };
const ICON_SIZES = [16, 32, 48, 128];

const here = import.meta.dirname;
const { version, description } = JSON.parse(await readFile(join(here, "package.json"), "utf8")) as {
  version: string;
  description: string;
};

function manifest(target: Target) {
  const icons = Object.fromEntries(ICON_SIZES.map((size) => [size, `icons/icon-${size}.png`]));
  return {
    manifest_version: 3,
    name: "Watchless: transcripts for YouTube",
    short_name: "Watchless",
    description,
    version,
    icons,
    // No `permissions` and no `host_permissions`: the click on the toolbar button hands over the tab, and the
    // content script sends the requests from the YouTube page.
    action: { default_title: "Show or hide the transcript", default_icon: icons },
    content_scripts: [{ matches: ["https://www.youtube.com/*"], js: ["content.js"], run_at: "document_idle" }],
    ...(target === "chrome"
      ? {
          background: { service_worker: "background.js" },
          minimum_chrome_version: String(OLDEST.chrome),
        }
      : {
          background: { scripts: ["background.js"] },
          browser_specific_settings: {
            gecko: {
              id: "yt-transcript@yosofbadr.com",
              strict_min_version: `${OLDEST.firefox}.0`,
              data_collection_permissions: { required: ["none"] },
            },
            gecko_android: { strict_min_version: `${OLDEST.firefoxAndroid}.0` },
          },
        }),
  };
}

const watch = process.argv.includes("--watch");
await rm(join(here, "dist"), { recursive: true, force: true });

for (const target of ["chrome", "firefox"] satisfies Target[]) {
  const out = join(here, "dist", target);
  await mkdir(out, { recursive: true });
  await writeFile(join(out, "manifest.json"), `${JSON.stringify(manifest(target), null, 2)}\n`);
  await cp(join(here, "icons"), join(out, "icons"), { recursive: true });

  const bundle = await context({
    entryPoints: [join(here, "src/content.ts"), join(here, "src/background.ts")],
    outdir: out,
    bundle: true,
    // A content script and a Firefox background script are plain scripts, not modules.
    format: "iife",
    target: `${target}${OLDEST[target]}`,
    // Left readable, so a store reviewer and a curious person can read what runs on the page.
    minify: false,
    logLevel: "info",
  });
  if (watch) await bundle.watch();
  else {
    await bundle.rebuild();
    await bundle.dispose();
  }
}
