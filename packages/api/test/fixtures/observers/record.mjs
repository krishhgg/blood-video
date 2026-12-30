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
import { SCENES } from "./scenes.mjs";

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
const timer = setTimeout(() => answer.reject(new Error("The page has not finished in five minutes")), 300_000);
try {
  const { browser, size, out } = await answer.promise;
  if (size.join() !== "800,600") {
    console.log(`The page is ${size.join(" x ")} and not 800 x 600, so what is said about its edges does not count`);
    process.exitCode = 1;
  }
  const answers = new Map(Object.keys(SCENES).map((name) => [name, new Map()]));
  for (const [name, said] of out) answers.get(name).set(JSON.stringify(said), (answers.get(name).get(JSON.stringify(said)) ?? 0) + 1);
  // One that is marked with `varies` has other answers too, and only has to have this one among them.
  const isRight = (name, found) => found.has(JSON.stringify(SCENES[name].expected)) && (found.size === 1 || SCENES[name].varies === true);
  const wrong = [...answers].filter(([name, found]) => !isRight(name, found));
  console.log(`${browser} on ${process.platform} ${process.arch}: ${answers.size - wrong.length} of ${answers.size} scenes as expected`);
  for (const [name, found] of answers) {
    if (isRight(name, found) && found.size === 1) continue;
    console.log(`${name}${isRight(name, found) ? " (varies)" : ""}\n  expected ${JSON.stringify(SCENES[name].expected)}`);
    for (const [said, count] of found) console.log(`  ${count} times  ${said}`);
  }
  if (wrong.length > 0) process.exitCode = 1;
} finally {
  clearTimeout(timer);
  browserRun.kill();
  await closed;
  server.close();
  server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
