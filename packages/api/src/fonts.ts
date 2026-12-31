// loadFont() of @remotion/fonts. "Docs" is https://www.remotion.dev/docs/fonts-api/load-font, and "recorded" is what version 4.0.550
// asked of a page that only wrote it down: test/observed-fonts.json.
import { FontFace, fontSet } from "./environment.ts";
import { refuse } from "./problem.ts";

export interface LoadFontOptions {
  family: string;
  url: string;
  format?: "woff2" | "woff" | "opentype" | "truetype";
  weight?: string;
  style?: string;
  stretch?: string;
  unicodeRange?: string;
  display?: string;
  ascentOverride?: string;
  descentOverride?: string;
  lineGapOverride?: string;
  featureSettings?: string;
}

const EXAMPLE = 'loadFont({ family: "Inter", url: staticFile("Inter-Regular.woff2") })';
/** Recorded: capitals are fine, more can follow after ? or #, and the ending can also be behind a #. */
const hasKnownEnding = (url: string) => /\.(woff2?|otf|ttf)(?![^?#])/i.test(url);
/** Recorded: these reach the FontFace as they are. Any other option is ignored, also sizeAdjust and variationSettings. */
const PASSED_ON = ["weight", "style", "stretch", "unicodeRange", "featureSettings", "ascentOverride", "descentOverride", "lineGapOverride", "variant"];

function faceOf(options: Partial<LoadFontOptions> | null | undefined): FontFace {
  const { family, url, format, ...others } = options ?? {};
  if (typeof url !== "string" || url === "") refuse("fontSource", "loadFont() of @remotion/fonts", "it needs the url of a font", `Write for example ${EXAMPLE}.`);
  // Remotion makes a font with the name "undefined" of this. No text would find it.
  if (typeof family !== "string" || family === "") refuse("fontSource", `loadFont({ url: "${url}" })`, "it needs the family that the styles name", `Write for example ${EXAMPLE}.`);
  // Recorded: any format counts here, and it is used for nothing else. The file says itself what it is.
  if (format === undefined && !hasKnownEnding(url)) refuse("fontSource", `loadFont({ url: "${url}" })`, "its address does not end in .woff2, .woff, .otf or .ttf, so the format is not known", 'Add the format, such as format: "woff2".');
  const settings = Object.entries(others).filter(([name, value]) => PASSED_ON.includes(name) && value !== undefined);
  return new FontFace(family, `url("${url}")`, Object.fromEntries(settings));
}

/**
 * The frame waits for the font by itself. Remotion adds it when its file has arrived, so with two files for the same style, the
 * last to arrive wins. Here the last call wins, whatever the files take.
 */
export function loadFont(options: LoadFontOptions): Promise<void> {
  // Recorded: a mistake rejects and does not throw. It is reported here, whether or not the project looks at the promise.
  const done = new Promise<void>((resolve, reject) => {
    const face = faceOf(options);
    fontSet.add(face);
    face.loaded.then(() => resolve(), reject);
  });
  done.catch(() => {});
  return done;
}
