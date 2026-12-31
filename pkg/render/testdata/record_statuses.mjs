// Records whether Chrome draws an <img> whatever the status of the answer is, and which `accept` it sends.
//
//   node pkg/render/testdata/record_statuses.mjs CHROME > pkg/render/testdata/statuses.txt
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const png = readFileSync(join(import.meta.dirname, "../../../fixtures/harbour-notes/public/lantern.png"));
const CASES = ["200", "404", "403", "500", "503", "302", "304", "206", "410", "200-as-html", "404-with-text"];
const page = `<body><script>
(async () => {
  for (const name of ${JSON.stringify(CASES)}) {
    const image = new Image();
    const event = await new Promise((done) => { image.onload = () => done("load"); image.onerror = () => done("error"); image.src = "/" + name; });
    document.body.append(name + ": " + event + " " + image.naturalWidth + "x" + image.naturalHeight + "\\n");
  }
})();
</script>`;
const accepts = new Set();
const server = createServer((request, response) => {
  const name = request.url.slice(1);
  if (!CASES.includes(name)) return response.writeHead(name === "" ? 200 : 404, { "content-type": "text/html" }).end(name === "" ? page : "");
  accepts.add(request.headers.accept);
  response.writeHead(parseInt(name), { "content-type": name === "200-as-html" ? "text/html" : "image/png" }).end(name === "404-with-text" ? "<p>no" : png);
});
server.listen(0, "127.0.0.1", () =>
  execFile(process.argv[2], ["--no-sandbox", "--virtual-time-budget=5000", "--dump-dom", `http://127.0.0.1:${server.address().port}/`], (error, dom) => {
    if (error) throw error;
    process.stdout.write(`${dom.match(/^\S+: (load|error) .*$/gm).map((line) => line.replace(/^.*<\/script>/, "")).join("\n")}\naccept: ${[...accepts].join(" and ")}\n`);
    server.close();
  }),
);
