// Plays the files in a real browser and checks what comes out. Nobody has to watch.
//
//   node pkg/encode_frames/players/browsers.mjs FOLDER BROWSER...
//
// FOLDER is from `check.py PATH_TO_ENCODE_FRAMES players FOLDER`. BROWSER is chrome, edge, firefox or safari. Each needs its own WebDriver program,
// which GitHub's machines have. Exit code 1 means that a browser did something wrong.
import { spawn } from "node:child_process";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { browserProblems, closest } from "./judge.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const [folder, ...browsers] = process.argv.slice(2);
if (!folder || browsers.length === 0) throw new Error("Give the folder and at least one browser");
const colours = JSON.parse(readFileSync(join(folder, "colours.json"), "utf8"));
const SHOWN = [15, 75, 135];
const TYPES = { ".html": "text/html", ".webm": "video/webm", ".mp4": "video/mp4", ".png": "image/png" };

// Browsers ask for parts of a file when they jump.
const server = createServer((request, response) => {
  const name = basename(new URL(request.url, "http://x").pathname);
  const path = join(name === "page.html" ? here : folder, name);
  let size;
  try {
    size = statSync(path).size;
  } catch {
    response.writeHead(404).end();
    return;
  }
  const head = { "content-type": TYPES[name.slice(name.lastIndexOf("."))] ?? "application/octet-stream", "accept-ranges": "bytes" };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
  const [from, to] = range ? [Number(range[1]), Math.min(size - 1, range[2] ? Number(range[2]) : size - 1)] : [0, size - 1];
  if (from > to) {
    response.writeHead(416, { "content-range": `bytes */${size}` }).end();
    return;
  }
  response.writeHead(range ? 206 : 200, { ...head, "content-length": to - from + 1, ...(range ? { "content-range": `bytes ${from}-${to}/${size}` } : {}) });
  createReadStream(path, { start: from, end: to }).on("error", () => response.destroy()).pipe(response);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const page = `http://127.0.0.1:${server.address().port}/page.html`;

const windows = process.platform === "win32" ? ".exe" : "";
const driver = (variable, name) => (process.env[variable] ? join(process.env[variable], name + windows) : name);
const chromium = ["--headless=new", "--autoplay-policy=no-user-gesture-required", ...(process.platform === "linux" ? ["--no-sandbox"] : [])];
const DRIVERS = {
  chrome: [driver("CHROMEWEBDRIVER", "chromedriver"), (port) => [`--port=${port}`], { browserName: "chrome", "goog:chromeOptions": { args: chromium } }],
  edge: [driver("EDGEWEBDRIVER", "msedgedriver"), (port) => [`--port=${port}`], { browserName: "MicrosoftEdge", "ms:edgeOptions": { args: chromium } }],
  firefox: [driver("GECKOWEBDRIVER", "geckodriver"), (port) => ["--port", String(port)], { browserName: "firefox", "moz:firefoxOptions": { args: ["-headless"], prefs: { "media.autoplay.default": 0 } } }],
  safari: ["safaridriver", (port) => ["-p", String(port)], { browserName: "safari" }],
};

async function test(browser, port) {
  const [program, args, wanted] = DRIVERS[browser];
  const child = spawn(program, args(port), { stdio: ["ignore", "ignore", "inherit"] });
  const died = new Promise((_, fail) => child.on("error", fail).on("exit", (code) => fail(new Error(`${program} ended with ${code}`))));
  died.catch(() => {});
  // Two and a half minutes are more than the page takes for one file, also when it has to give up.
  const ask = async (method, path, body, ms = 150000) => {
    const step = `${method} ${path.replace(/^.session.[^/]+/, "")}${body?.args ? ` for ${body.args[0]}` : ""}`;
    const sent = fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) });
    const answer = await Promise.race([died, sent.then(async (a) => ({ ok: a.ok, ...(await a.json()) }))]).catch((e) => {
      throw new Error(`${step}: ${e.name === "TimeoutError" ? `no answer in ${ms / 1000} seconds` : e.message}`);
    });
    if (!answer.ok) throw new Error(`${step}: ${answer.value.error}: ${answer.value.message}`);
    return answer.value;
  };
  let session;
  try {
    for (let i = 0; ; i++) {
      try {
        await ask("GET", "/status");
        break;
      } catch (e) {
        if (i === 50) throw e;
        await new Promise((done) => setTimeout(done, 200));
      }
    }
    const made = await ask("POST", "/session", { capabilities: { alwaysMatch: wanted } });
    session = `/session/${made.sessionId}`;
    console.log(`== ${browser} ${made.capabilities.browserVersion} on ${made.capabilities.platformName}`);
    await ask("POST", `${session}/timeouts`, { script: 120000 });
    let good = true;
    for (const [file, hasSound] of [["sound.webm", true], ["silent.webm", false], ["wrong.webm", true], ["reference.webm", true], ["control.mp4", true]]) {
      // A new page each time, so that nothing is left of the file before.
      await ask("POST", `${session}/url`, { url: page });
      const m = await ask("POST", `${session}/execute/async`, {
        script: "const done = arguments[arguments.length - 1]; measure(arguments[0], arguments[1], arguments[2]).then(done, (e) => done({ error: String(e) }));",
        args: [file, hasSound, SHOWN],
      });
      if (file === "sound.webm") console.log(`canPlayType ${JSON.stringify(m.types)}`);
      const problems = browserProblems(m, colours, hasSound);
      const pictures = (m.pictures ?? []).map((p) => `${p.number}: shows ${closest(p.squares, colours, p.number).found}, squares within ${closest(p.squares, colours, p.number).worst.toFixed(1)}, mean error ${p.meanError.toFixed(2)}`);
      console.log(`${file}: ${problems.length === 0 ? "ok" : `PROBLEMS: ${problems.join("; ")}`}`);
      console.log(`    lasts ${m.duration}, played ${JSON.stringify(m.played)}, pictures ${pictures.join(" | ")}`);
      if (hasSound) console.log(`    sound ${JSON.stringify(m.sound ?? m.soundError)}`);
      if (file === "wrong.webm") {
        // Both faults have to be seen. A file that does not play at all proves nothing.
        const seen = problems.some((p) => /shows picture/.test(p)) && problems.some((p) => /tone starts/.test(p));
        if (!seen) console.log("    this browser did not show both faults of the wrong file");
        good &&= seen;
      } else if (file === "sound.webm" || file === "silent.webm") good &&= problems.length === 0;
    }
    return good;
  } finally {
    if (session) await ask("DELETE", session, undefined, 10000).catch(() => {});
    child.kill();
  }
}

let good = true;
for (const [i, browser] of browsers.entries()) {
  try {
    good = (await test(browser, 9515 + i)) && good;
  } catch (e) {
    console.log(`== ${browser}: could not be tested: ${e.message}`);
    good = false;
  }
}
server.close();
server.closeAllConnections();
process.exitCode = good ? 0 : 1;
