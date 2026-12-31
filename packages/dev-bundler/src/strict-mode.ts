// ES modules are always strict, a CommonJS file only if it says so, and one script holds both. So the loose files are
// bundled apart from all others, and only the bundle of the others is in a strict function.
// Each bundle has a stand-in for every file of the other one that it needs. A stand-in is a CommonJS file whose
// module.exports is a getter, so each require() gives exactly what the file itself gives at that moment, also in a circle.
// A file is in one of the two bundles and never in both, so it runs once.
import { posix } from "node:path";
import { type Metafile, type Plugin, type PluginBuild, transform } from "esbuild";
import type { Explanation } from "./diagnostics.ts";
import { loaderOf } from "./loader.ts";

type Inputs = Metafile["inputs"];
type Import = Inputs[string]["imports"][number];

/** Where one input of esbuild comes from. */
export interface Place {
  path: string;
  namespace: string;
  /** The folder that its imports start from. */
  folder: string;
}

const MODES = "bloodVideoModes";
const NAMESPACE = "blood-video-modes";
export const OFF = "blood-video-off";
/** What esbuild calls the start of the loose bundle. */
export const LOOSE_ENTRY = `${NAMESPACE}:entry`;

/**
 * The function around everything, and the strict one in it. `names` is what both bundles share. bundle() adds what closes the outermost
 * function and the two `try`. The project can replace Object.defineProperty, so bundle() uses the one from before.
 */
export const FRAME = {
  onlyStrict: (names: string) => ({ banner: `((bloodVideoDefine) => { try { try { (() => { "use strict"; let ${names};`, footer: "})();" }),
  loose: (names: string) => ({ banner: `((bloodVideoDefine) => { try { try { (() => { let ${names}; const ${MODES} = { loose: {}, strict: {}, off: {} };`, footer: "" }),
  strict: { banner: '(() => { "use strict";', footer: "})();})();" },
};

/** Whether esbuild reads the file as one that starts with "use strict". The file must be free of errors. */
async function saysStrict(path: string, code: string): Promise<boolean> {
  if (!code.includes("use strict")) return false;
  // Only strict code may not have this statement.
  return transform(`${code}\n;with ({}) {}`, { loader: loaderOf(path), logLevel: "silent", tsconfigRaw: {} }).then(() => false, () => true);
}

/** `format` is what esbuild found. It is missing for a script without imports or exports. */
export async function isLoose(path: string, format: "cjs" | "esm" | undefined, code: string, strictByTsconfig: boolean): Promise<boolean> {
  return format !== "esm" && !strictByTsconfig && !(await saysStrict(path, code));
}

const quote = (text: string) => JSON.stringify(text);
const standIn = (side: "loose" | "strict", input: string) => `Object.defineProperty(module, "exports", { get: () => ${MODES}.${side}[${quote(input)}]() });\n`;

/** What both bundles know from the first build, which had every file. */
export class Sides {
  readonly #inputs: Inputs;
  readonly #loose: ReadonlySet<string>;
  readonly #nameOf: (namespace: string, path: string) => string;
  readonly #placeOf: (input: string) => Place;
  /** The text of every file that is made up here. It must not be in the source map. */
  readonly made = new Set<string>();

  constructor(inputs: Inputs, loose: ReadonlySet<string>, nameOf: (namespace: string, path: string) => string, placeOf: (input: string) => Place) {
    this.#inputs = inputs;
    this.#loose = loose;
    this.#nameOf = nameOf;
    this.#placeOf = placeOf;
  }

  /** Files that the first build did not have. There must be none, because nobody would know their side. */
  unknown(bundle: Inputs): string[] {
    return Object.keys(bundle).filter((input) => !Object.hasOwn(this.#inputs, input) && !input.startsWith(`${NAMESPACE}:`) && !input.startsWith(`${OFF}:`));
  }

  /** The start of the loose bundle. It runs nothing. */
  looseEntry(): string {
    return this.#make([...this.#loose].map((input) => `${MODES}.loose[${quote(input)}] = () => require(${quote(`${NAMESPACE}:${input}`)});\n`).join(""));
  }

  /** For the bundle of the loose files. It cannot have a stand-in for the files in `refused`. */
  loosePlugin(refused: ReadonlyMap<string, Explanation>): Plugin {
    return {
      name: NAMESPACE,
      setup: (build) => {
        build.onResolve({ filter: new RegExp(`^${NAMESPACE}:`) }, ({ path }) => {
          const { path: file, namespace } = this.#placeOf(path.slice(NAMESPACE.length + 1));
          return { path: file, namespace };
        });
        this.#turnOff(build);
        build.onResolve({ filter: /.*/ }, ({ path, kind, importer, namespace }) => {
          const found = this.#inputs[this.#nameOf(namespace, importer)]?.imports.find((one) => one.original === path && one.kind === kind);
          if (found === undefined || !this.#isStrict(found.path)) return undefined;
          // The name ends in .cjs because esbuild reads .mjs as an ES module.
          return { path: `${found.path}.cjs`, namespace: NAMESPACE, pluginData: found.path };
        });
        build.onLoad({ filter: /.*/, namespace: NAMESPACE }, ({ pluginData }) => ({ contents: this.#make(standIn("strict", pluginData as string)), loader: "js" }));
        // esbuild itself finds the files for a pattern, such as require(`./${name}.js`).
        build.onLoad({ filter: /.*/ }, ({ path, namespace }) => {
          const input = this.#nameOf(namespace, path);
          const detail = refused.get(input);
          if (detail !== undefined) return { errors: [{ text: detail.message, detail }] };
          return this.#isStrict(input) ? { contents: this.#make(standIn("strict", input)), loader: "js" } : undefined;
        });
      },
    };
  }

  /** The files for which a stand-in did not work: a pattern found them, and esbuild reads them as ES modules because of their name or package. */
  unusable(looseBundle: Inputs): string[] {
    return Object.keys(looseBundle).filter((input) => this.#isStrict(input) && looseBundle[input]?.format === "esm");
  }

  /** For the bundle of all other files. */
  strictPlugin(): Plugin {
    const wanted: { importer: string; import: Import }[] = [];
    return {
      name: NAMESPACE,
      setup: (build) => {
        build.onResolve({ filter: new RegExp(`^${NAMESPACE}:`) }, async ({ path }) => {
          const one = wanted[Number(path.slice(NAMESPACE.length + 1))];
          if (one === undefined) return undefined;
          const { path: importer, namespace, folder } = this.#placeOf(one.importer);
          const { original, path: file, kind } = one.import;
          // Resolved as in the loose file itself. A file that a pattern found has no import of its own.
          const found = await build.resolve(original ?? this.#placeOf(file).path, { kind, importer, namespace, resolveDir: folder });
          return { ...found, warnings: [] };
        });
        this.#turnOff(build);
        build.onLoad({ filter: /.*/ }, ({ path, namespace }) => {
          const input = this.#nameOf(namespace, path);
          if (!this.#loose.has(input)) return undefined;
          // Every import of the file is named here in the same order, so that stylesheets keep their order.
          // The files that it reaches through other loose files come after that. Their own stand-ins may never run.
          const lines = this.#reach(input).map((one) => {
            const load = `() => require(${quote(`${NAMESPACE}:${wanted.push(one) - 1}`)});\n`;
            return this.#loose.has(one.import.path) ? load : `${MODES}.strict[${quote(one.import.path)}] = ${load}`;
          });
          return { contents: this.#make(lines.join("") + standIn("loose", input)), loader: "js", resolveDir: this.#placeOf(input).folder };
        });
      },
    };
  }

  /**
   * Gives an empty module to each import that a package turns off for browsers. esbuild would do so too, but it asks for the
   * file under its real path, and then a stand-in for that file would be there instead. As in esbuild, there is one object for
   * each file, whoever turns it off. Both bundles have such modules, so they take the object from the function around them.
   */
  #turnOff(build: PluginBuild): void {
    build.onResolve({ filter: /.*/ }, ({ path, kind, importer, namespace }) => {
      const found = this.#inputs[this.#nameOf(namespace, importer)]?.imports.find((one) => one.original === path && one.kind === kind);
      return found?.path.startsWith("(disabled):") ? { path: `${found.path}.cjs`, namespace: OFF } : undefined;
    });
    // As in esbuild, it is a CommonJS module.
    build.onLoad({ filter: /.*/, namespace: OFF }, ({ path }) => ({ contents: this.#make(`module.exports = ${MODES}.off[${quote(path)}] ??= {}; // ${OFF}\n`), loader: "js" }));
  }

  #make(text: string): string {
    this.made.add(text);
    return text;
  }

  #isStrict(input: string): boolean {
    // esbuild makes an empty file for one that a package turns off for browsers.
    return Object.hasOwn(this.#inputs, input) && !this.#loose.has(input) && !input.startsWith("(disabled):");
  }

  /** The files that esbuild finds for a pattern, such as `./parts/` + name. It does not list them itself. */
  #matches(importer: string, pattern: string): Import[] {
    if (!pattern.includes("*")) return [];
    const parts = posix.join(posix.dirname(importer), pattern).split(/(\*\*\/|\*)/);
    const text = parts.map((part) => (part === "**/" ? "(?:[^/]+/)*" : part === "*" ? "[^/]*" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
    const names = new RegExp(`^${text}$`);
    return Object.keys(this.#inputs).filter((input) => names.test(input)).sort().map((path) => ({ path, kind: "require-call" }));
  }

  /** The imports of a loose file, and of the loose files behind it. */
  #reach(start: string): { importer: string; import: Import }[] {
    const queue = [start];
    const all: { importer: string; import: Import }[] = [];
    for (const importer of queue) {
      for (const one of this.#inputs[importer]?.imports ?? []) {
        const imports = one.external === true ? this.#matches(importer, one.path) : [one];
        for (const found of imports) {
          if (!this.#loose.has(found.path) && !this.#isStrict(found.path)) continue;
          all.push({ importer, import: found });
          if (this.#loose.has(found.path) && !queue.includes(found.path)) queue.push(found.path);
        }
      }
    }
    return all;
  }
}
