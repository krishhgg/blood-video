// Joins the source maps of scripts that follow each other in one file.
import type { SourceMapPayload } from "node:module";

export interface Part {
  script: string;
  map: SourceMapPayload;
}

/** The path of a source, or null if it is not a file. esbuild writes the path of a file as in a URL, with "./" before a name that has a colon, but not the other names. */
export function sourcePath(source: string): string | null {
  if (source.startsWith("dataurl:")) return null;
  return source.startsWith("blood-video:") ? source : decodeURIComponent(source).replace(/^\.\//, "");
}

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALUES = new Uint8Array(128);
for (const [value, digit] of [...DIGITS].entries()) VALUES[digit.charCodeAt(0)] = value;

/** Each digit has five bits of a number, the lowest first. The sixth bit says that more follow, and the lowest of all is the sign. */
function encode(number: number): string {
  let rest = number < 0 ? (-number << 1) | 1 : number << 1;
  let text = "";
  for (; rest > 31; rest >>>= 5) text += DIGITS[(rest & 31) | 32];
  return text + DIGITS[rest];
}

const [COMMA, SEMICOLON] = [44, 59];

/**
 * The map of all scripts, one after the other. Each script must end with a line break.
 * Code from a source with one of the texts in `without` gets no position.
 */
export function joinMaps(parts: readonly Part[], without: ReadonlySet<string>): SourceMapPayload {
  const [sources, sourcesContent]: [string[], string[]] = [[], []];
  const names: string[] = [];
  let mappings = "";
  // Source, line, column and name are each the difference from the last one in the whole map. The column in the script starts again in each line.
  let [lastSource, lastLine, lastColumn, lastName] = [0, 0, 0, 0];
  for (const { script, map } of parts) {
    const sourceIndex = map.sources.map((source, index) => {
      const content = map.sourcesContent[index] ?? "";
      if (source === null || without.has(content)) return -1;
      sourcesContent.push(content);
      return sources.push(source) - 1;
    });
    const firstName = names.length;
    names.push(...map.names);

    let [column, source, line, sourceColumn, name] = [0, 0, 0, 0, 0];
    let [writtenColumn, isFirst] = [0, true];
    let [field, number, shift, lines] = [0, 0, 0, 0];
    const text = `${map.mappings};`;
    for (let at = 0; at < text.length; at++) {
      const character = text.charCodeAt(at);
      if (character !== COMMA && character !== SEMICOLON) {
        const value = VALUES[character] ?? 0;
        number |= (value & 31) << shift;
        shift += 5;
        if (value & 32) continue;
        const step = number & 1 ? -(number >>> 1) : number >>> 1;
        if (field === 0) column += step;
        else if (field === 1) source += step;
        else if (field === 2) line += step;
        else if (field === 3) sourceColumn += step;
        else name += step;
        [field, number, shift] = [field + 1, 0, 0];
        continue;
      }
      const index = field > 1 ? (sourceIndex[source] ?? -1) : -1;
      if (index !== -1) {
        mappings += (isFirst ? "" : ",") + encode(column - writtenColumn) + encode(index - lastSource) + encode(line - lastLine) + encode(sourceColumn - lastColumn);
        [writtenColumn, isFirst, lastSource, lastLine, lastColumn] = [column, false, index, line, sourceColumn];
        if (field > 4) {
          mappings += encode(firstName + name - lastName);
          lastName = firstName + name;
        }
      }
      field = 0;
      if (character === SEMICOLON) {
        [column, writtenColumn, isFirst] = [0, 0, true];
        if (at < text.length - 1) {
          mappings += ";";
          lines++;
        }
      }
    }
    mappings += ";".repeat(script.split("\n").length - 1 - lines);
  }
  return { version: 3, sources, sourcesContent, mappings, names } as unknown as SourceMapPayload;
}

/** For each line of the script, the sources that it has code of. */
export function sourcesOfLines(mappings: string): number[][] {
  let [source, field, number, shift] = [0, 0, 0, 0];
  return mappings.split(";").map((text) => {
    const found = new Set<number>();
    field = 0;
    for (let at = 0; at < text.length; at++) {
      const character = text.charCodeAt(at);
      if (character === COMMA) {
        field = 0;
        continue;
      }
      const value = VALUES[character] ?? 0;
      number |= (value & 31) << shift;
      shift += 5;
      if (value & 32) continue;
      if (field === 1) found.add((source += number & 1 ? -(number >>> 1) : number >>> 1));
      [field, number, shift] = [field + 1, 0, 0];
    }
    return [...found];
  });
}

/** A place in a line of the output, and where it comes from. All count from 0. */
export interface Mapping {
  column: number;
  source: number;
  line: number;
  sourceColumn: number;
}

/** The `mappings` of a map, from the places in each line. */
export function mapOf(lines: readonly (readonly Mapping[])[]): string {
  let [lastSource, lastLine, lastColumn] = [0, 0, 0];
  return lines
    .map((places) => {
      let last = 0;
      return [...places]
        .sort((a, b) => a.column - b.column)
        .map(({ column, source, line, sourceColumn }) => {
          const text = encode(column - last) + encode(source - lastSource) + encode(line - lastLine) + encode(sourceColumn - lastColumn);
          [last, lastSource, lastLine, lastColumn] = [column, source, line, sourceColumn];
          return text;
        })
        .join(",");
    })
    .join(";");
}
