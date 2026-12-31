// What `import … from "@remotion/google-fonts/Inter"` gets. The fonts are files of the project, listed in its font lock file
// (docs/contracts/font-lock.md). Nothing comes from the network.
// Sources: https://www.remotion.dev/docs/google-fonts/load-font, and get-info and load-variable-font beside it.
import { FontFace, fontSet, keep } from "./environment.ts";
import { type Diagnostic, problem, refusal } from "./problem.ts";

/** A file from the lock file, with the URL that the bundle gives it. */
export interface ProjectFont {
  style: string;
  weight: number;
  subset: string;
  unicodeRange: string;
  url: string;
}

export interface LoadFontOptions {
  weights: string[];
  subsets: string[];
  ignoreTooManyRequestsWarning?: boolean;
}

const LOCK = "blood-video.fonts.json";
const STYLES = ["normal", "italic"];
/** With another one, a font has several files, and layout takes only one yet. */
const SUBSET = "latin";
const EXAMPLE = `loadFont("normal", { weights: ["400"], subsets: ["${SUBSET}"] })`;

/**
 * Everything here is reported in this frame and in all later ones. A component can be what loads the module that calls loadFont().
 * That runs once, and later frames use what it has kept, also after it has caught an error.
 */
const report = (found: Diagnostic): void => keep([found]);

/** `name` is the last part of the import, and `family` is null if the lock file does not have it. */
export function googleFont(name: string, family: string | null, files: readonly ProjectFont[]) {
  const module = `@remotion/google-fonts/${name}`;
  const made = new Map<ProjectFont, FontFace>();

  const unsupported = (part: string, message: string, fix: string): never => {
    const found = problem("apiPart", `${part} of ${module}`, message, fix);
    report(found);
    throw refusal(found);
  };
  const fontFamily = family ?? name;
  /** "TitanOne" is the family "Titan One", and only the lock file can say so. The bundler calls this if a project uses the name. */
  function unknownFamily(): string {
    report(problem("fontMissing", `fontFamily of ${module}`, `the name of this family is not known, because it is not in the project's ${LOCK}`, "List the family there with its files. docs/contracts/font-lock.md describes the format."));
    return name;
  }

  function listOf(option: "weights" | "subsets", value: unknown): string[] {
    const usable = Array.isArray(value) && value.length > 0 && value.every((one) => typeof one === "string");
    if (!usable) unsupported("loadFont()", `it needs a list of ${option} here. Without one, Remotion 4 loads all of them, and that is not supported yet`, `Write for example ${EXAMPLE}.`);
    return value as string[];
  }
  function missing(style: string, weight: string): void {
    const path = `fonts/${name.toLowerCase()}/${weight}${style === "normal" ? "" : `-${style}`}-${SUBSET}.woff2`;
    report(
      problem(
        "fontMissing",
        `${module}: ${style} ${weight}, ${SUBSET}`,
        `this font is not in the project's ${LOCK}, and a render never loads fonts from the network`,
        `Put the font file and its licence text into the project, for example as ${path}, and list both in ${LOCK} beside package.json. docs/contracts/font-lock.md describes the format.`,
      ),
    );
  }
  function faceOf(file: ProjectFont): FontFace {
    const known = made.get(file);
    if (known !== undefined) return known;
    const { style, weight, unicodeRange, url } = file;
    // Recorded with version 4.0.550 for Inter, Open Sans and IBM Plex Mono: each face in document.fonts has a single weight, never a range.
    const face = new FontFace(fontFamily, `url("${url}")`, { style, weight: String(weight), unicodeRange });
    made.set(file, face);
    return face;
  }

  /** What loadFont() returns has one address for each style, weight and subset, and one range for each subset. */
  function describe() {
    // Remotion lists every font of the family here, whatever the arguments are. We know only those in the project.
    const fonts: Record<string, Record<string, Record<string, string>>> = {};
    const unicodeRanges: Record<string, string> = {};
    for (const { style, weight, subset, unicodeRange, url } of files) {
      const subsets = ((fonts[style] ??= {})[weight] ??= {});
      if (subsets[subset] !== undefined) {
        unsupported("loadFont()", `${LOCK} has several files for ${style} ${weight}, ${subset}, and the returned "fonts" can name only one`, "List one file for each style and weight of a subset.");
      }
      if ((unicodeRanges[subset] ??= unicodeRange) !== unicodeRange) {
        unsupported("loadFont()", `the files for ${subset} in ${LOCK} have different ranges, "${unicodeRanges[subset]}" and "${unicodeRange}", and the returned "unicodeRanges" can name only one`, "Use files with the same unicode_range for all styles and weights of a subset, and write it the same way.");
      }
      subsets[subset] = url;
    }
    return { fontFamily, fonts, unicodeRanges };
  }

  /** Reports every font that is missing, not only the first. The frame waits for the fonts, as for any other. */
  function loadFont(style?: string, options?: LoadFontOptions) {
    if (style === undefined) unsupported("loadFont()", "it needs a style here. Without one, Remotion loads all of them, and that is not supported yet", `Write for example ${EXAMPLE}.`);
    if (!STYLES.includes(style!)) unsupported("loadFont()", `there is no style "${String(style)}"`, `Use "${STYLES.join('" or "')}".`);
    const { weights, subsets, ignoreTooManyRequestsWarning: _, ...others } = (options ?? {}) as LoadFontOptions & Record<string, unknown>;
    for (const [option, value] of Object.entries(others)) {
      if (value !== undefined) unsupported(`loadFont({ ${option} })`, "this option is not supported", option === "document" ? "Remove it. The video is the only document." : "Remove it.");
    }
    const wanted = listOf("weights", weights);
    for (const subset of listOf("subsets", subsets)) {
      if (subset !== SUBSET) report(problem("apiPart", `loadFont({ subsets: ["${subset}"] }) of ${module}`, `only the subset "${SUBSET}" is supported yet`, `Use subsets: ["${SUBSET}"], if the text needs no other characters.`));
    }
    const faces: FontFace[] = [];
    for (const weight of wanted) {
      const found = files.filter((one) => one.style === style && String(one.weight) === weight);
      if (found.length === 0) missing(style!, weight);
      faces.push(...found.map(faceOf));
    }
    const described = describe();
    // This loads them too. A font that is there already stays where it is.
    for (const face of faces) fontSet.add(face);
    return { ...described, waitUntilDone: () => Promise.all(faces.map((face) => face.loaded)).then(() => undefined) };
  }

  return {
    fontFamily,
    unknownFamily,
    loadFont,
    getInfo: () => unsupported("getInfo()", "it is not supported", "Remove it. loadFont() returns the fonts that are in the project."),
    loadVariableFont: () => unsupported("loadVariableFont()", "variable fonts are not supported yet", "Load each weight that you need with loadFont()."),
  };
}
