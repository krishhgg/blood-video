// Records what Chrome shows for the programs in cases.mjs: node record.mjs CHROME > ../../observed-canvas.json
// Every pixel is red, green, blue and alpha in hexadecimal digits, and what a program returns is beside them.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "canvas-"));
try {
  const cases = readFileSync(new URL("cases.mjs", import.meta.url), "utf8").replaceAll("export const", "const");
  writeFileSync(join(dir, "p.html"), `<!doctype html><body><script type="module">${cases}
    const out = {};
    for (const [name, run] of Object.entries(CASES)) {
      const canvas = document.body.appendChild(document.createElement("canvas"));
      canvas.setAttribute("width", "8");
      canvas.setAttribute("height", "6");
      const c = canvas.getContext("2d");
      const value = run(canvas, c);
      const { data } = c.getImageData(0, 0, 8, 6);
      const pixels = Array.from({ length: 48 }, (_, i) => [...data.slice(i * 4, i * 4 + 4)].map((n) => n.toString(16).padStart(2, "0")).join(""));
      out[name] = { pixels: Array.from({ length: 6 }, (_, y) => pixels.slice(y * 8, y * 8 + 8).join(" ")), value: value === undefined ? null : value };
    }
    const c = document.createElement("canvas").getContext("2d");
    const taken = NO_COLORS.filter((color) => { c.fillStyle = "#010203"; c.fillStyle = color; return c.fillStyle !== "#010203"; });
    document.body.innerHTML = "<pre>" + btoa(JSON.stringify({ out, taken, asked: NO_COLORS.length })) + "</pre>";
  </script>`);
  const html = execFileSync(process.argv[2], ["--headless", "--no-sandbox", "--allow-file-access-from-files", `--user-data-dir=${join(dir, "u")}`, "--dump-dom", `file://${join(dir, "p.html")}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const { out, taken, asked } = JSON.parse(atob(/<pre>(.*?)<\/pre>/s.exec(html)[1]));
  console.log(JSON.stringify(out, null, 1));
  console.error(`${asked - taken.length} of ${asked} texts that are no colours change nothing, as expected`, ...taken.map((color) => JSON.stringify(color)));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
