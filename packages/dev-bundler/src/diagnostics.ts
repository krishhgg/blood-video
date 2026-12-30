// Diagnostics, version 0: docs/contracts/diagnostics.md. It also lists the codes below.
import { builtinModules } from "node:module";
import type { Message } from "esbuild";
import { ONLY_THESE } from "./react-dom.ts";

export interface SourcePosition {
  /** Relative to the project root, with forward slashes. */
  file: string;
  /** Lines and columns start at 1. Columns count UTF-16 units, as editors and source maps do. */
  line: number;
  column: number;
}

export interface Diagnostic {
  code: string;
  severity: "error" | "warning";
  /** What the user wrote. */
  feature: string;
  message: string;
  source: SourcePosition | null;
  fix: string;
}

export const CODES = {
  remotionImport: "BV1001",
  remotionExport: "BV1002",
  remotionNpmPackage: "BV1003",
  notFound: "BV1004",
  nodeBuiltin: "BV1005",
  needsBrowser: "BV1006",
  fileType: "BV1007",
  importSuffix: "BV1008",
  computedImport: "BV1009",
  importMeta: "BV1010",
  topLevelAwait: "BV1011",
  customJsx: "BV1012",
  cssNeedsCompiler: "BV1013",
  cssRootUrl: "BV1014",
  reactVersion: "BV1015",
  ignoredSettings: "BV1016",
  invalidCode: "BV1017",
  badOption: "BV1018",
  suspiciousCode: "BV1019",
  outsideRoot: "BV1020",
  windowCheck: "BV1021",
  fontLock: "BV4009",
  lockedFile: "BV4010",
  bundlerFault: "BV9003",
} as const;
export type Code = keyof typeof CODES;

export function problem(code: Code, feature: string, message: string, fix: string, source: SourcePosition | null = null): Diagnostic {
  // The contract allows no backslash in a file name, and text in a data: URL is not in a file.
  const at = source === null || /^<?data:/.test(source.file) ? null : { ...source, file: source.file.replaceAll("\\", "%5C") };
  return { code: CODES[code], severity: "error", feature, message, source: at, fix };
}

/** The parts of a diagnostic without its position. Our esbuild plugin carries them in `detail`. */
export interface Explanation {
  code: Code;
  feature: string;
  message: string;
  fix: string;
}

export const BROWSER_FIX = "Return the elements from the component instead of rendering them yourself. If a dependency imports it, use one that does not need a browser.";

const isExplanation = (detail: unknown): detail is Explanation => typeof detail === "object" && detail !== null && "code" in detail && "fix" in detail;

const builtins = new Set(builtinModules);
const packageName = (specifier: string) => specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/");

function explain(message: Message): Explanation {
  if (isExplanation(message.detail)) return message.detail;
  const { text, location, id } = message;
  // esbuild counts columns and lengths in UTF-8 bytes.
  const written = location ? Buffer.from(location.lineText).subarray(location.column, location.column + location.length).toString() : "";
  const feature = written.replace(/^(["'`])(.*)\1$/, "$2") || "code";

  const unresolved = /^Could not resolve "(.*)"/.exec(text)?.[1];
  if (unresolved !== undefined) {
    if (unresolved.startsWith("node:") || builtins.has(unresolved)) {
      return {
        code: "nodeBuiltin",
        feature: unresolved,
        message: "this Node module does not exist in the engine that runs video code",
        fix: "Do this work before the render and pass the result in as props or as a file in public/.",
      };
    }
    return {
      code: "notFound",
      feature: unresolved,
      message: "this import was not found",
      fix: /^[./]/.test(unresolved)
        ? "Check that the file exists and that the path matches its name, including upper and lower case."
        : `If it is a package, run "npm install ${packageName(unresolved)}". If it is an alias, add it to compilerOptions.paths in tsconfig.json.`,
    };
  }
  const missing = (/^No matching export in "blood-video:.*" for import "(.*)"/.exec(text) ?? /^Import "(.*)" will always be undefined .* in "blood-video:/.exec(text))?.[1];
  if (missing !== undefined && text.includes('in "blood-video:react-dom"')) {
    return { code: "needsBrowser", feature: `react-dom: ${missing}`, message: ONLY_THESE, fix: BROWSER_FIX };
  }
  if (missing !== undefined) {
    return { code: "remotionExport", feature: missing, message: "this part of the API is not supported yet", fix: "Remove it or replace what it does." };
  }
  if (text.startsWith("No loader is configured")) {
    return {
      code: "fileType",
      feature,
      message: "this file type cannot be imported",
      fix: "Convert the file to a supported type (listed in packages/dev-bundler/README.md), or put it in public/ and load it with staticFile().",
    };
  }
  if (/top-level await/i.test(text)) {
    return {
      code: "topLevelAwait",
      feature: "await",
      message: "await outside a function is not supported",
      fix: "Move it into a function, such as calculateMetadata() or an effect that uses delayRender().",
    };
  }
  switch (id) {
    case "unsupported-dynamic-import":
    case "unsupported-require-call":
    case "indirect-require":
      return {
        code: "computedImport",
        feature,
        message: "the bundler cannot tell which file this loads",
        fix: "Pass the path as a string literal.",
      };
    case "empty-import-meta":
      return {
        code: "importMeta",
        feature: "import.meta",
        message: "it is not available in a bundle",
        fix: /(^|\/)node_modules\//.test(location?.file ?? "")
          ? "Use a version of this package that does not need it, or import another of its files."
          : "Import the file directly, or put it in public/ and use staticFile().",
      };
    case "unsupported-jsx-comment":
      return { code: "customJsx", feature, message: "only the standard React JSX runtime is supported", fix: "Remove the JSX comment." };
    case "":
    case "css-syntax-error":
      return { code: "invalidCode", feature, message: text, fix: "Correct the code at this position." };
    default:
      return { code: "suspiciousCode", feature, message: text, fix: "" };
  }
}

export function fromEsbuild(message: Message, severity: Diagnostic["severity"]): Diagnostic {
  const { code, feature, message: text, fix } = explain(message);
  const at = message.location;
  const source = at && { file: at.file, line: at.line, column: Buffer.from(at.lineText).subarray(0, at.column).toString().length + 1 };
  return { ...problem(code, feature, text, fix, source), severity };
}

const oneLine = (text: string) => text.replace(/\p{Cc}/gu, " ");

export function formatDiagnostic({ code, severity, feature, message, source, fix }: Diagnostic): string {
  const where = source ? `${source.file}:${source.line}:${source.column}: ` : "";
  const first = oneLine(`${where}${severity}[${code}]: ${feature}: ${message}`);
  return fix === "" ? first : `${first}\n  fix: ${oneLine(fix)}`;
}
