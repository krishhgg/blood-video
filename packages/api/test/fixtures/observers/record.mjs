// Compares what the scenes say in Chrome, with react-dom, with what is expected. It writes nothing.
//   node packages/api/test/fixtures/observers/record.mjs path/to/chrome
// Everything here is react, react-dom, esbuild and the browser. Nothing of ours is measured.
// The browser takes its own time, because it makes no animation frames with --virtual-time-budget and --dump-dom.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { INTERSECTION } from "./intersection.mjs";
import { RESIZE } from "./resize.mjs";

const SCENES = { ...RESIZE, ...INTERSECTION };
const [chrome] = process.argv.slice(2);
if (chrome === undefined) throw new Error("Give the path of Chrome");
const { outputFiles } = await build({ entryPoints: [join(import.meta.dirname, "page.mjs")], bundle: true, write: false, format: "esm", define: { "process.env.NODE_ENV": '"production"' } });
const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><body><script type="module">${outputFiles[0].text.replaceAll("</script", "<\\/script")}</script>`;

const answer = Promise.withResolvers();
const server = createServer(async (request, response) => {
  if (request.method !== "POST") return void response.setHeader("content-type", "text/html").end(html);
  const parts = [];
  for await (const part of request) parts.push(part);
  response.end();
  answer.resolve(JSON.parse(Buffer.concat(parts).toString()));
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.on("listening", resolve));
const profile = mkdtempSync(join(tmpdir(), "blood-video-observers-"));
const browserRun = spawn(chrome, ["--headless", "--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, "--window-size=800,600", "--hide-scrollbars", `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore" });
const closed = new Promise((resolve) => browserRun.on("close", resolve));
browserRun.on("error", answer.reject);
const timer = setTimeout(() => answer.reject(new Error("The page has not finished in two minutes")), 120_000);
try {
  const { browser, size, out } = await answer.promise;
  if (size.join() !== "800,600") {
    console.log(`The page is ${size.join(" x ")} and not 800 x 600, so what is said about its edges does not count`);
    process.exitCode = 1;
  }
  const wrong = out.filter(([name, said]) => JSON.stringify(said) !== JSON.stringify(SCENES[name].expected));
  console.log(`${browser} on ${process.platform} ${process.arch}: ${out.length - wrong.length} of ${Object.keys(SCENES).length} scenes as expected`);
  for (const [name, said] of wrong) console.log(`${name}\n  expected ${JSON.stringify(SCENES[name].expected)}\n  got      ${JSON.stringify(said)}`);
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  clearTimeout(timer);
  browserRun.kill();
  await closed;
  server.close();
  server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
