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

/** Everything that the family has, as the lock file says. The project need not have files for all of it. */
export interface Available {
  styles: Partial<Record<string, number[]>>;
  subsets: string[];
}

export interface LoadFontOptions {
  weights?: string[];
  subsets?: string[];
  ignoreTooManyRequestsWarning?: boolean;
}

const LOCK = "blood-video.fonts.json";
/** In the order in which they are loaded, as recorded with version 4.0.550 for Poppins. */
const STYLES = ["italic", "normal"];
/** Without a list of subsets, this one has to be there. The others are a warning. */
const LATIN = "latin";
const EXAMPLE = `loadFont("normal", { weights: ["400"], subsets: ["${LATIN}"] })`;

/**
 * Everything here is reported in this frame and in all later ones. A component can be what loads the module that calls loadFont().
 * That runs once, and later frames use what it has kept, also after it has caught an error.
 */
const report = (found: Diagnostic): void => keep([found]);

/** `name` is the last part of the import. `family` is null if the lock file does not have it, and `available` if it does not say that. */
export function googleFont(name: string, family: string | null, files: readonly ProjectFont[], available: Available | null = null) {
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
    if (!usable) unsupported("loadFont()", `${option} must be a list of strings with at least one in it`, `Write for example ${EXAMPLE}.`);
    return value as string[];
  }
  /** What a call without a style or without weights loads: all of them. Documented for a call without arguments, and recorded for the others. */
  function everything(): Available {
    if (family === null) unsupported("loadFont()", `without a style or without weights, it loads all that the family has, and the family is not in the project's ${LOCK}`, `List the family there with its files and with "available", or name what you need: ${EXAMPLE}.`);
    if (available === null) unsupported("loadFont()", `without a style or without weights, it loads all that the family has, and ${LOCK} does not say what that is`, `Add "available" to the family there, or name what you need: ${EXAMPLE}. docs/contracts/font-lock.md describes the format.`);
    return available!;
  }
  /** A character of a subset that is not here would come from the next font of the text, if that one has it. A browser takes it from this family. */
  function warnOf(absent: ReadonlyMap<string, string[]>): void {
    const which = [...absent].map(([subset, fonts]) => `${subset} (${fonts.join(", ")})`).join(", ");
    const said = available === null ? [`${LOCK} does not say which subsets the family has`] : [];
    if (absent.size > 0) said.push(`these are not in the project: ${which}`);
    if (said.length === 0) return;
    report(
      problem("fontMissing", `subsets of ${module}`, `without a list of subsets, loadFont() loads all of them, but ${said.join(", and ")}. Characters of a subset that is not there are an error, or come from the next font in font-family that has them`, `Write the subsets that the text needs, for example subsets: ["${LATIN}"], or list the files of all subsets in ${LOCK}, with "available".`, null, "warning"),
    );
  }
  function missing(style: string, weight: string, subset: string): void {
    const path = `fonts/${name.toLowerCase()}/${weight}${style === "normal" ? "" : `-${style}`}-${subset}.woff2`;
    report(
      problem(
        "fontMissing",
        `${module}: ${style} ${weight}, ${subset}`,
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
    if (style !== undefined && !STYLES.includes(style)) unsupported("loadFont()", `there is no style "${String(style)}"`, `Use "${STYLES.join('" or "')}".`);
    const { weights, subsets, ignoreTooManyRequestsWarning: _, ...others } = (options ?? {}) as LoadFontOptions & Record<string, unknown>;
    for (const [option, value] of Object.entries(others)) {
      if (value !== undefined) unsupported(`loadFont({ ${option} })`, "this option is not supported", option === "document" ? "Remove it. The video is the only document." : "Remove it.");
    }
    const named = weights === undefined ? null : listOf("weights", weights);
    const asked = subsets === undefined ? null : listOf("subsets", subsets);
    for (const subset of asked ?? []) {
      if (available !== null && !available.subsets.includes(subset)) unsupported("loadFont()", `${fontFamily} has no subset "${subset}"`, `It has ${available.subsets.join(", ")}.`);
    }
    const expected = asked ?? available?.subsets ?? [...new Set([LATIN, ...files.map(({ subset }) => subset)])];
    const absent = new Map<string, string[]>();
    const faces: FontFace[] = [];
    for (const one of style === undefined ? STYLES.filter((all) => everything().styles[all] !== undefined) : [style]) {
      const all = available?.styles[one];
      if (available !== null && all === undefined) unsupported("loadFont()", `${fontFamily} has no style "${one}"`, `Use "${Object.keys(available.styles).join('" or "')}".`);
      for (const weight of named ?? [...everything().styles[one]!].sort((a, b) => a - b).map(String)) {
        if (all !== undefined && !all.map(String).includes(weight)) unsupported("loadFont()", `${fontFamily} has no weight "${weight}" in style "${one}"`, `It has ${all.join(", ")}.`);
        const there = files.filter((file) => file.style === one && String(file.weight) === weight);
        const gone = expected.filter((subset) => !there.some((file) => file.subset === subset));
        if (asked !== null) for (const subset of gone) missing(one, weight, subset);
        // A family has many subsets. A weight without any file is one thing that is missing, and not one for each of them.
        else if (there.length === 0) missing(one, weight, gone.includes(LATIN) ? LATIN : gone[0]!);
        else {
          for (const subset of gone) {
            if (subset === LATIN) missing(one, weight, subset);
            else absent.set(subset, [...(absent.get(subset) ?? []), `${one} ${weight}`]);
          }
        }
        // Where two ranges overlap, the later face wins. Recorded with version 4.0.550: weight by weight, and in each the subsets
        // as the call names them, or else as Google's style sheet has them, which is the order of the lock file.
        const found = asked === null ? there : asked.flatMap((subset) => there.filter((file) => file.subset === subset));
        faces.push(...found.map(faceOf));
      }
    }
    const described = describe();
    if (asked === null) warnOf(absent);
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
