// Runs the installed Remotion through its documented API only. See the clean-room rule in CONTRIBUTING.md.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { arch, platform, release } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO } from "./files.mjs";
import { tree } from "./processes.mjs";

export const FIXTURES = join(REPO, "fixtures");
const require = createRequire(join(FIXTURES, "package.json"));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
export const { bundle } = await load("@remotion/bundler");
export const { ensureBrowser, openBrowser, renderFrames, renderMedia, selectComposition } = await load("@remotion/renderer");

// The version that is installed, from the lockfile that npm wrote.
const locked = JSON.parse(readFileSync(join(FIXTURES, "package-lock.json"), "utf8")).packages;
const versionsOf = (names) => Object.fromEntries(names.map((n) => [n, locked[`node_modules/${n}`].version]));
export const versions = versionsOf(["remotion", "@remotion/renderer", "react", "react-dom"]);

export const bundleProject = (project, entryPoint = join(FIXTURES, project, "src/index.ts")) =>
  bundle({ entryPoint, rootDir: join(FIXTURES, project), publicDir: existsSync(join(FIXTURES, project, "public")) ? join(FIXTURES, project, "public") : null });

// Remotion picks this value for each launch. Two runs on one machine have had 2 and 3. It concerns video
// decoding, which the title card does not use, so the record names the flag and leaves the value out.
const VARIES = /^(--video-threads)=.*$/;

/** The flags of the browser that Remotion started under this process, seen from outside. */
export function runningBrowser() {
  const main = tree(process.pid).find((p) => /chrome/i.test(p.command) && !p.command.includes("--type=") && p.command.includes(" --"));
  if (!main) throw new Error("No browser is running");
  const [, ...flags] = main.command.split(/ (?=--)/);
  return flags.filter((f) => !/^--(user-data-dir|remote-debugging-)/.test(f)).map((f) => f.replace(/ (about:blank|data:).*$/, "").replace(VARIES, "$1=(varies between launches)"));
}

export function machine() {
  const os = platform() === "linux" ? readFileSync("/etc/os-release", "utf8").match(/^PRETTY_NAME="?([^"\n]*)/m)?.[1] ?? null : null;
  return { platform: platform(), arch: arch(), osRelease: release(), linux: os, node: process.version };
}

/** Opens the one browser that a capture uses for everything. Changes to the folder of the fixtures. */
export async function openSession() {
  process.chdir(FIXTURES); // Remotion keeps its browser in the node_modules of the current folder.
  const { path: browserPath } = await ensureBrowser({ logLevel: "error" });
  // Remotion's default draws LCD text on Linux, with coloured edges. Our renderer draws grey edges, so the reference must too.
  const browser = await openBrowser("chrome", { logLevel: "error", chromiumOptions: { flags: { "disable-lcd-text": true } } });
  const shared = { puppeteerInstance: browser, logLevel: "error" };
  const serve = {};
  const composition = async (project, id, inputProps = {}) => {
    serve[project] ??= await bundleProject(project);
    return { serveUrl: serve[project], inputProps, composition: await selectComposition({ serveUrl: serve[project], id, inputProps, ...shared }) };
  };
  return {
    shared,
    composition,

    /** Renders a composition and returns what it reported, in order. `onPicture` gets each PNG and its frame. */
    async observe(project, id, inputProps = {}, onPicture = () => {}) {
      const seen = [];
      await renderFrames({
        ...(await composition(project, id, inputProps)),
        ...shared,
        outputDir: null,
        onFrameBuffer: onPicture,
        onStart: () => {},
        onFrameUpdate: () => {},
        imageFormat: "png",
        concurrency: 1,
        onBrowserLog: ({ text }) => {
          if (text.startsWith("OBSERVED ")) seen.push(text.slice("OBSERVED ".length));
        },
      });
      // A page may report the same frame twice. It must say the same thing both times.
      return [...new Set(seen)].map((text) => JSON.parse(text));
    },

    /** The content of environment.json. */
    environment(command, packages = []) {
      const browserFlags = runningBrowser();
      if (!browserFlags.includes("--disable-lcd-text")) throw new Error("The browser runs without --disable-lcd-text");
      return {
        command,
        ...machine(),
        versions: { ...versions, ...versionsOf(packages) },
        browser: execFileSync(browserPath, ["--version"], { encoding: "utf8" }).trim(),
        changedFromRemotionDefaults: ["--disable-lcd-text"],
        browserFlags,
      };
    },

    async close() {
      await browser.close({ silent: true });
      for (const dir of Object.values(serve)) rmSync(dir, { recursive: true, force: true });
    },
  };
}
