// Records which signs Chromium sets like the arrow U+2192, for SIGNS in script.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/font/testdata/capture_signs.mjs PYTHON > pkg/font/testdata/signs.tsv      (a Python with fonttools==4.63.0)
//
// Each line: the sign, and how many of 20 texts around it are as wide as with the arrow, to 1/64 px. First with letters of the same font,
// then with letters of Poppins, then with letter spacing. The last line is an emoji, which is set in another way: it shows that the texts
// can tell the difference. The only font of the computer is Poppins.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const signs = [..."⌘⌨⍡⏱⏸⏹⏿ⓞ╸▌☀★☎♀♂♻⚕⚙⚞⚠⛀⛗✂✉✓✔✕✗❤❷❿➡⟳⧒⪨⬆👋"];
const texts = ["#", "A#", "#A", "A#A", "A # A", "я#я", "я # я", "#я", "1#1", "1 # 1", "##", "A##A", "#👋", "👋#", "V#1 A", "я #1", "→#", "#→", "A#я", "(#)"];
const dir = mkdtempSync(join(tmpdir(), "signs-"));
mkdirSync(join(dir, "fonts"));
const poppins = `${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`;
copyFileSync(poppins, join(dir, "fonts/Poppins-Regular.ttf"));
writeFileSync(join(dir, "fonts.conf"), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(dir, "fonts.conf");
execFileSync(process.argv[2] ?? "python3", [`${REPO}/pkg/font/testdata/sign_font.py`, join(dir, "sign.ttf"), `→${signs.join("")}`]);
const face = (family, file) => `@font-face { font-family: ${family}; src: url(data:font/ttf;base64,${readFileSync(file, "base64")}) }`;

const browser = await launch(), page = await browser.newPage({ viewport: { width: 2000, height: 300 } });
await page.setContent(`<!doctype html><html lang="en"><style>${face("Sign", join(dir, "sign.ttf"))} ${face("Pop", poppins)} div { position: absolute; white-space: pre }</style><body><div></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const rows = await page.evaluate(([signs, texts]) => {
  const box = document.querySelector("div");
  const widths = (family, spacing, sign) => {
    box.style.font = `100px ${family}`;
    box.style.letterSpacing = `${spacing}px`;
    return texts.map((text) => ((box.textContent = text.replaceAll("#", sign)), box.getBoundingClientRect().width * 64));
  };
  const setups = [["Sign", 0], ["Pop, Sign", 0], ["Sign", 7]], arrows = setups.map((setup) => widths(...setup, "→"));
  return signs.map((sign) => [sign, ...setups.map((setup, i) => widths(...setup, sign).filter((w, k) => Math.abs(w - arrows[i][k]) <= 1).length)].join("\t"));
}, [signs, texts]);
console.log(rows.join("\n"));
await browser.close();
rmSync(dir, { recursive: true, force: true });
