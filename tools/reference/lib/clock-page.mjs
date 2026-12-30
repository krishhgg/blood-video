// Makes a page for driven-page.mjs out of a video project: its own files, React DOM, our writing API and the clock of page-clock.mjs.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { REPO } from "./files.mjs";
import { clockScript } from "./page-clock.mjs";
import { serve } from "./page-server.mjs";

const API = join(REPO, "packages/api");
const ASSETS = Object.fromEntries(["png", "jpg", "jpeg", "webp", "gif", "svg", "ttf", "otf", "woff", "woff2"].map((type) => [`.${type}`, "file"]));

/** What `import … from "remotion"` gives in the page: all of packages/api, apart from what page-tools.mjs does in another way. */
function apiModule() {
  const lines = readFileSync(join(API, "src/index.ts"), "utf8").match(/^export \{[^}]*\} from "[^"]+";$/gm) ?? [];
  if (lines.length === 0) throw new Error("packages/api/src/index.ts has no line that exports something");
  return lines.map((line) => line.replace(/"\.\/(composition|delay)\.ts"/, '"blood-video-tools"').replace(/"\.\/(.+)\.ts"/, '"blood-video-api/$1"')).join("\n");
}

/** `entry` is the file that calls registerRoot(). `publicFolder` holds what staticFile() names. */
export async function clockPages({ entry, publicFolder }) {
  if (!existsSync(entry)) throw new Error(`There is no file ${entry}`);
  let esbuild;
  try {
    esbuild = createRequire(join(REPO, "packages/dev-bundler/package.json"))("esbuild");
    createRequire(join(API, "package.json")).resolve("react-dom/client");
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error;
    throw new Error("Run `npm ci` in the root of the repository first");
  }
  const virtual = {
    remotion: apiModule(),
    // The order counts. React and the API come first, so that they do not get the clock of the project.
    start: `import "blood-video-tools"; import "remotion"; import "hand-over"; import ${JSON.stringify(resolve(entry))}; import { show } from "blood-video-tools"; show(new URLSearchParams(location.search).get("composition"));`,
    "hand-over": "window.reference.handOver();",
    // What our components make of a feature that is not supported yet. Nothing may be drawn without it, so the capture stops.
    problems: "export function PROBLEM({ problem }) { if (problem.severity === 'error') window.reference.fail(`${problem.feature}: ${problem.message}`); return null; }",
  };
  const own = {
    name: "reference-page",
    setup(build) {
      build.onResolve({ filter: /^(remotion|hand-over)$/ }, ({ path }) => ({ path, namespace: "reference" }));
      build.onResolve({ filter: /^\.\/tree\.ts$/ }, ({ resolveDir }) => (resolveDir === join(API, "src") ? { path: "problems", namespace: "reference" } : undefined));
      build.onResolve({ filter: /^blood-video-tools$/ }, () => ({ path: join(import.meta.dirname, "page-tools.mjs") }));
      build.onResolve({ filter: /^blood-video-api\// }, ({ path }) => ({ path: join(API, "src", `${path.slice("blood-video-api/".length)}.ts`) }));
      // One React for all, the one that our renderer uses too. esbuild looks it up, because Node would give its own files for react-dom/server.
      build.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, ({ path, kind, pluginData }) => (pluginData === "found" ? undefined : build.resolve(path, { resolveDir: API, kind, pluginData: "found" })));
      build.onLoad({ filter: /.*/, namespace: "reference" }, ({ path }) => ({ contents: virtual[path], resolveDir: API, loader: "js" }));
    },
  };
  const { outputFiles, warnings } = await esbuild.build({
    stdin: { contents: virtual.start, resolveDir: API, loader: "js", sourcefile: "start.js" },
    bundle: true,
    write: false,
    outdir: "/bundle",
    entryNames: "page",
    assetNames: "[name]-[hash]",
    publicPath: "/bundle",
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"development"' },
    banner: { js: "globalThis.process ??= { env: {} };" },
    loader: ASSETS,
    plugins: [own],
    logLevel: "silent",
  });
  const files = new Map(outputFiles.map(({ path, contents }) => [path.replaceAll("\\", "/").replace(/^[A-Z]:/i, ""), Buffer.from(contents)]));
  const html = (fps) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><style>:where(*) { box-sizing: border-box } :where(body) { margin: 0 }</style>${files.has("/bundle/page.css") ? '<link rel="stylesheet" href="/bundle/page.css">' : ""}
<script>${clockScript(fps)}</script></head>
<body style="background: transparent"><div id="video-container"></div><script src="/bundle/page.js"></script></body></html>`;
  const server = await serve((path) => {
    const page = path.match(/^\/at\/([\d.]+)\/$/);
    if (page) return html(Number(page[1]));
    if (path === "/favicon.ico") return "";
    if (files.has(path)) return files.get(path);
    if (!path.startsWith("/public/") || publicFolder === undefined) return null;
    const file = resolve(publicFolder, path.slice("/public/".length));
    return file.startsWith(resolve(publicFolder)) && existsSync(file) ? readFileSync(file) : null;
  });
  const address = (composition, fps) => `${server.url}/at/${fps}/?composition=${encodeURIComponent(composition ?? "")}`;
  return {
    warnings: warnings.map(({ text }) => text),
    close: server.close,
    /** The compositions of the project by their id. */
    async list(browser) {
      const page = await browser.open(address(null, 30), { width: 640, height: 360 });
      await page.next({ keep: false });
      const found = await page.evaluate("reference.compositions()");
      await page.close();
      return found;
    },
    open: (browser, composition, { width, height, fps }) => browser.open(address(composition, fps), { width, height, fps }),
  };
}
