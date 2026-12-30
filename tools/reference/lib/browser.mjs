import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { arch, platform, release } from "node:os";
import { chromium } from "playwright";
import pngjs from "pngjs";
import { sha256 } from "./files.mjs";

const require = createRequire(import.meta.url);

/** Flags we add to the ones Playwright always passes. */
export const FLAGS = [
  "--font-render-hinting=none",
  "--force-device-scale-factor=1",
  "--force-color-profile=srgb",
  "--disable-lcd-text",
  "--enable-automation", // lets us read back the full command line
];

export const launch = (more = []) => chromium.launch({ headless: true, args: [...FLAGS, ...more] });

/** Everything about the machine and the browser that could change a pixel. No machine names or paths. */
export async function environment(browser) {
  const session = await browser.newBrowserCDPSession();
  const { arguments: argv } = await session.send("Browser.getBrowserCommandLine");
  const version = await session.send("Browser.getVersion");
  await session.detach();
  const commandLine = argv.slice(1).filter((arg) => !/^--(user-data-dir|remote-debugging-)/.test(arg));
  const flag = (name) => commandLine.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1] ?? null;

  return {
    platform: platform(),
    arch: arch(),
    osRelease: release(),
    linux: platform() === "linux" ? readFileSync("/etc/os-release", "utf8").match(/^PRETTY_NAME="?([^"\n]*)/m)?.[1] ?? null : null,
    node: process.version,
    playwright: require("playwright/package.json").version,
    browser: version.product,
    browserRevision: version.revision,
    deviceScaleFactor: 1,
    flags: FLAGS,
    commandLine,
    text: {
      // null means that the browser default applied, because no flag set it.
      contrastFlag: flag("text-contrast"),
      gammaFlag: flag("text-gamma"),
      observed: await probeText(browser),
    },
  };
}

/**
 * Observes how the browser blends text. Draws the same words black on white and white on black, and
 * compares the coverage of each pixel. Plain linear blending of coverage would give equal values.
 */
async function probeText(browser) {
  const page = await browser.newPage({ viewport: { width: 400, height: 80 }, deviceScaleFactor: 1 });
  const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url));
  const shot = async (ink, paper) => {
    await page.setContent(`<style>@font-face{font-family:Probe;src:url(data:font/ttf;base64,${font.toString("base64")})}</style>
      <body style="margin:0;background:${paper}"><div style="font:24px/40px Probe;color:${ink}">Hamburg 0123 every word</div>`);
    await page.evaluate(() => document.fonts.load("24px Probe").then(() => document.fonts.ready));
    const png = await page.screenshot({ animations: "disabled" });
    return { png, pixels: pngjs.PNG.sync.read(png).data };
  };
  const dark = await shot("#000000", "#ffffff");
  const light = await shot("#ffffff", "#000000");
  await page.close();

  let colouredPixels = 0;
  const byCoverage = new Map();
  for (let i = 0; i < dark.pixels.length; i += 4) {
    const [r, g, b] = dark.pixels.subarray(i, i + 3);
    if (r !== g || g !== b) colouredPixels++;
    const coverage = light.pixels[i];
    if (coverage === 0 && r === 255) continue;
    const seen = byCoverage.get(coverage) ?? [];
    seen.push(255 - r);
    byCoverage.set(coverage, seen);
  }
  const nearest = (target) => [...byCoverage.keys()].reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  return {
    subpixelColour: colouredPixels > 0,
    // For a pixel this strong in white on black, how strong black on white is. Both 0 to 255.
    whiteOnBlackToBlackOnWhite: [32, 64, 96, 128, 160, 192, 224].map((target) => {
      const key = nearest(target);
      const seen = byCoverage.get(key);
      return { whiteOnBlack: key, blackOnWhiteMin: Math.min(...seen), blackOnWhiteMax: Math.max(...seen) };
    }),
    blackOnWhiteSha256: sha256(dark.png),
    whiteOnBlackSha256: sha256(light.png),
  };
}
