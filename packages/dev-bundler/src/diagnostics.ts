// Diagnostics, version 0: docs/contracts/diagnostics.md. It also lists the codes below.
import { builtinModules } from "node:module";
import type { Location, Message } from "esbuild";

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
  browserCheck: "BV1021",
  oldReactIs: "BV1022",
  sourceTextLeftOut: "BV1023",
  envVariable: "BV1024",
  otherTailwind: "BV1025",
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

/** The names of settings that esbuild reads, of tsconfig.json and then of package.json. Any other key could be a secret too. */
const SETTINGS = new Set([
  ...["extends", "compilerOptions", "target", "jsx", "jsxFactory", "jsxFragmentFactory", "jsxImportSource", "baseUrl", "paths", "strict", "alwaysStrict"],
  ...["experimentalDecorators", "useDefineForClassFields", "importsNotUsedAsValues", "preserveValueImports", "verbatimModuleSyntax"],
  ...["name", "type", "main", "module", "browser", "exports", "imports", "sideEffects"],
]);

/**
 * esbuild quotes what is wrong in a package.json or tsconfig.json. That can be an address with a password, and a message ends up
 * in logs. The position says where to look.
 */
function explainSettings({ file, lineText, column }: Location, id: string): Explanation {
  const key = /"(\w+)"\s*:\s*$/.exec(Buffer.from(lineText).subarray(0, column).toString())?.[1] ?? "";
  const feature = SETTINGS.has(key) ? key : file.slice(file.lastIndexOf("/") + 1);
  if (id === "" || id === "js-comment-in-json") return { code: "invalidCode", feature, message: "this file is not valid JSON", fix: "Correct it at this position." };
  const message = id === "duplicate-object-key" ? "the same key is there twice" : "this setting cannot be used as it is written";
  return { code: "suspiciousCode", feature, message, fix: "Look at this position in the file." };
}

/** Without a name, for an import that is not in the code: its path may come from tsconfig.json. */
export const customJsx = (feature = "the JSX runtime"): Explanation => ({
  code: "customJsx",
  feature,
  message: "only the standard React JSX runtime is supported",
  fix: "Remove jsxImportSource from tsconfig.json, or the @jsxImportSource comment from this file.",
});

function explain(message: Message): Explanation {
  const { text, location, id } = message;
  // esbuild counts columns and lengths in UTF-8 bytes.
  const written = location ? Buffer.from(location.lineText).subarray(location.column, location.column + location.length).toString() : "";
  const feature = written.replace(/^(["'`])(.*)\1$/, "$2") || "code";
  // The import that JSX needs is not in the code. Its path is from tsconfig.json or a comment.
  const isMadeUp = (path: string) => location !== null && !location.file.endsWith(".css") && !/^["'`]/.test(written) && written !== path;
  const fromJsx = () => customJsx();
  if (isExplanation(message.detail)) {
    const { code, feature: path } = message.detail;
    return ["customJsx", "remotionImport", "notFound", "needsBrowser"].includes(code) && isMadeUp(path) ? fromJsx() : message.detail;
  }

  const unresolved = /^Could not resolve "(.*)"/.exec(text)?.[1];
  if (unresolved !== undefined) {
    if (isMadeUp(unresolved)) return fromJsx();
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
        : "Check how the name is written. If it is an alias, add it to compilerOptions.paths in tsconfig.json.",
    };
  }
  const missing = (/^No matching export in "blood-video:.*" for import "(.*)"/.exec(text) ?? /^Import "(.*)" will always be undefined .* in "blood-video:/.exec(text))?.[1];
  const reactDom = /in "blood-video:(react-dom(?:\/client)?)"/.exec(text)?.[1];
  if (missing !== undefined && reactDom !== undefined) {
    return { code: "needsBrowser", feature: `${reactDom}: ${missing}`, message: "this is not in the React version that Blood Video uses", fix: BROWSER_FIX };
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
      return { ...customJsx(feature), fix: "Remove the JSX comment." };
    case "":
    case "css-syntax-error":
      return { code: "invalidCode", feature, message: text, fix: "Correct the code at this position." };
    default:
      return { code: "suspiciousCode", feature, message: text, fix: "" };
  }
}

/** `isCode` is false for a message about a file with settings, and for JSON. */
export function fromEsbuild(message: Message, severity: Diagnostic["severity"], isCode: boolean): Diagnostic {
  const { code, feature, message: text, fix } = message.location === null || isCode ? explain(message) : explainSettings(message.location, message.id);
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

/** Finds `pattern` in `text` and says where. */
export function locate(file: string, text: string, pattern: RegExp): { found: string; at: SourcePosition } | null {
  // Without a byte order mark, which editors do not count.
  text = text.replace(/^\uFEFF/, "");
  const match = pattern.exec(text);
  if (!match) return null;
  return { found: match[0], at: positionAt(file, text, match.index) };
}

export function positionAt(file: string, text: string, index: number): SourcePosition {
  const before = text.slice(0, index).split("\n");
  return { file, line: before.length, column: (before.at(-1) ?? "").length + 1 };
}
