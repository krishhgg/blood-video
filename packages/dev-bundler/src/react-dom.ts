// What an import of `react-dom` or `react-dom/client` gives: the parts from the API package. Each part that needs a page is a
// module of its own. esbuild leaves out what nobody uses, so its metafile says which parts can still be reached, however the
// names were handed on.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { Metafile, Plugin } from "esbuild";
import { type ApiPackage, importOf } from "./api-package.ts";
import { byText, toPosix } from "./assets.ts";
import { type Diagnostic, problem, type SourcePosition } from "./diagnostics.ts";
import { readable } from "./loader.ts";

/** The name, the file that the copy is for, the part, and whether it is the module that tells about the part. */
const MODULE = /^(react-dom(?:\/client)?)(\/for\/[0-9a-f]+)?(?:\/part\/(\w+)(\/used)?)?$/;
export const isPartOfReactDom = (path: string): boolean => MODULE.exec(path)?.[3] !== undefined;

/**
 * The text of such a module. A comment for esbuild lets it leave out a part that nobody uses, and then nobody needs `used` either.
 * The size of the part itself says less: if some file loads the API with require(), it always has a call that starts the API.
 */
export function reactDomText(path: string, api: ApiPackage): string {
  const [, name = "", , part, used] = MODULE.exec(path) ?? [];
  if (used !== undefined) return "export const used = (part) => part;\n";
  const file = importOf(api, name === "react-dom" ? api.reactDom : api.reactDomClient);
  if (part !== undefined) return `import { ${part} as part } from ${file};\nimport { used } from ${JSON.stringify(`${path}/used`)};\nconst own = /* @__PURE__ */ used(part);\nexport { own as ${part} };\n`;
  const parts = ["default", ...(api.needsPage[name] ?? [])];
  return `export * from ${file};\n${parts.map((one) => `export { ${one} } from ${JSON.stringify(`${path}/part/${one}`)};\n`).join("")}`;
}

/**
 * Gives each file that imports react-dom a copy of its own, so that the metafile also says who still reaches a part. Only for a
 * bundle that nobody runs: two files that pass on everything would give a third one two different createPortal, which is an error.
 * Nothing in it has side effects, so esbuild also leaves out unused parts where it otherwise keeps all: for a file that is loaded
 * later, that require() loads or that has `exports`. See lazy-files.ts for why a bundle that runs can't have that.
 */
const copies = (root: string, own: string): Plugin => ({
  name: "blood-video-react-dom-copies",
  setup(build) {
    build.onResolve({ filter: /^react-dom(\/|$)/ }, ({ path, namespace, importer }) => {
      if (namespace === own) return isPartOfReactDom(path) ? { path, namespace, sideEffects: false } : undefined;
      if (path !== "react-dom" && path !== "react-dom/client") return undefined;
      const user = namespace === "file" ? toPosix(relative(root, importer)) : `${namespace}:${importer}`;
      return { path: `${path}/for/${createHash("sha256").update(user).digest("hex").slice(0, 16)}`, namespace: own, sideEffects: false };
    });
  },
});

interface Bundled {
  inputs: Metafile["inputs"];
  sizes: ReadonlyMap<string, number>;
}
interface User {
  /** The folder of a package, or a file of the project that imports a data: URL. */
  key: string;
  name: string;
  file: string;
}

/** Who imports a module of react-dom, by its name after `own`. A null is a file of the project. */
function usersOf(inputs: Metafile["inputs"], own: string): (module: string) => (User | null)[] {
  const importers = new Map<string, string[]>();
  for (const [input, { imports }] of Object.entries(inputs)) {
    for (const { path } of imports) {
      const known = importers.get(path);
      if (known) known.push(input);
      else importers.set(path, [input]);
    }
  }
  // The files that are on disk and lead to this one, through data: URLs only.
  const filesOf = (input: string): string[] => {
    const found = new Set([input]);
    for (const one of found) if (/^<?data:/.test(one)) for (const importer of importers.get(one) ?? []) found.add(importer);
    return [...found].filter((one) => !/^(<?data:|blood-video:|\()/.test(one));
  };
  return (module) =>
    (importers.get(`${own}:${module}`) ?? []).flatMap((user) =>
      filesOf(user).map((file) => {
        const [folder, inFolder] = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)(?=\/)/.exec(file) ?? [];
        if (folder !== undefined) return { key: folder, name: `the package "${inFolder}"`, file };
        return file === user ? null : { key: file, name: "a data: URL in this file", file };
      }),
    );
}

/** The parts that are left in a bundle: the module of react-dom and the name of the part. */
function partsIn({ sizes }: Bundled, own: string): { module: string; name: string; part: string }[] {
  return [...sizes].flatMap(([input, size]) => {
    const [, name, copy = "", part, used] = MODULE.exec(input.startsWith(`${own}:`) ? input.slice(own.length + 1) : "") ?? [];
    return name === undefined || part === undefined || used === undefined || size === 0 ? [] : [{ module: `${name}${copy}`, name, part }];
  });
}

const list = (names: readonly string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * Code of a package often asks for a `window` first, finds none and draws nothing, without a call that could be reported. So each
 * package that can still reach a part that needs a page has a warning. In a file of the project, both the question for a
 * `window` and the call are reported where they are. A data: URL has no file, so it has the warning too.
 * If everything is left, esbuild may have kept it for nobody, so the other bundle has to say what is used. Without a package among
 * its users there is nothing to warn about, and no other bundle is made.
 */
export async function pageProblems(root: string, own: string, built: Bundled, again: (plugin: Plugin) => Promise<Bundled>): Promise<Diagnostic[]> {
  const left = partsIn(built, own);
  if (left.length === 0) return [];
  const users = usersOf(built.inputs, own);
  const lookAgain = () => again(copies(root, own)).then((apart) => ({ parts: partsIn(apart, own), users: usersOf(apart.inputs, own) }), () => null);
  const found = new Map<string, { name: string; parts: Set<string>; places: SourcePosition[] }>();
  const add = (key: string, name: string, module: string, part: string, files: readonly string[]) => {
    const known = found.get(key) ?? { name, parts: new Set(), places: [] };
    found.set(key, known);
    known.parts.add(part === "default" ? module : `${module}: ${part}`);
    for (const file of files) {
      const text = readable(readFileSync(resolve(root, file), "utf8"));
      const at = [part === "default" ? /(?!)/ : new RegExp(`\\b${part}\\b`), new RegExp(`(["'\`])${module}\\1`), /data:/].map((words) => text.search(words)).find((index) => index >= 0) ?? 0;
      const lines = text.slice(0, at).split("\n");
      known.places.push({ file, line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 });
    }
  };

  let exact = left.some(({ module, part }) => part === "default" && users(module).some((user) => user !== null)) ? lookAgain() : undefined;
  const used = await exact;
  for (const { module, name, part } of left) {
    if (used && !used.parts.some((one) => one.name === name && one.part === part)) continue;
    const all = users(module);
    const others = all.filter((user) => user !== null);
    if (others.length === 0) continue;
    // One file and nobody else: no question who it is.
    const [only, second] = all;
    if (only && second === undefined) {
      add(only.key, only.name, name, part, [only.file]);
      continue;
    }
    exact ??= lookAgain();
    const apart = await exact;
    const known = apart === null ? [] : apart.parts.filter((one) => one.name === name && one.part === part).flatMap(({ module }) => apart.users(module));
    if (known.length > 0) for (const user of known) user && add(user.key, user.name, name, part, [user.file]);
    else {
      // Nobody can tell, so all of them are named.
      const names = [...new Map(others.map((user) => [user.key, user.name])).entries()].sort(([a], [b]) => byText(a, b)).map(([, one]) => one);
      add(names.join(), names.length === 1 ? names.join() : `one of these: ${list(names)}. It`, name, part, others.map(({ file }) => file));
    }
  }
  return [...found].sort(([a], [b]) => byText(a, b)).map(([, { name, parts, places }]) => {
    const source = places.sort((a, b) => byText(a.file, b.file) || a.line - b.line || a.column - b.column)[0] ?? null;
    // Who takes the module as a whole keeps all of its parts.
    const kept = [...parts].filter((part) => !parts.has(part.replace(/: .*/, "")) || !part.includes(":")).sort(byText);
    const does = kept.some((part) => !part.includes(":")) ? "takes this as a whole, so it may use a part that needs a page" : "has code that needs a page";
    const message = `${name} ${does}. There is no page here, so what it shows that way, such as a dialog, a menu or a tooltip, can be missing from the picture`;
    return { ...problem("needsBrowser", kept.join(", "), message, "Look at the frames that should show it. If something is missing, build it from elements of your own.", source), severity: "warning" };
  });
}
