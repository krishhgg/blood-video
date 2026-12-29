// Small projects with random files of every kind that import each other, also in circles. Each file writes down when it
// runs, what it gets from the others, and its mode.
import { posix } from "node:path";

const KINDS = ["module", "module", "commonjs", "commonjs", "strict commonjs", "script", "package module", "package commonjs", "package script"] as const;

export const BEFORE = "globalThis.log = []; globalThis.later = []; globalThis.wrong = [];";
/** Runs what the files left for later, one after the other. */
export const runLater = async (log: string[], later: (() => unknown)[]): Promise<void> => {
  for (const run of later) {
    try {
      await run();
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      log.push(`later: ${code ?? message}`);
    }
  }
};

/** The same files for the same seed. The entry is src/0.mjs. */
export function moduleGraph(seed: number): Record<string, string> {
  let state = Math.imul(seed, 2654435761) >>> 0 || 1;
  const random = (count: number) => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % count;
  };
  const strictTsconfig = random(2) === 1;
  const all = Array.from({ length: 3 + random(7) }, (_, index) => {
    const kind = index === 0 ? "module" : (KINDS[random(KINDS.length)] ?? "module");
    const isPackage = kind.startsWith("package");
    const isModule = kind.endsWith("module");
    return { index, kind, isPackage, isModule, isScript: kind.endsWith("script"), path: `${isPackage ? `node_modules/p${index}` : "src"}/${index}.${isModule ? "mjs" : "js"}` };
  });

  const files: Record<string, string> = { "package.json": "{}", "tsconfig.json": JSON.stringify({ compilerOptions: { strict: strictTsconfig } }) };
  for (const { index, kind, isPackage, isModule, isScript, path } of all) {
    if (isPackage) files[posix.join(path, "../package.json")] = JSON.stringify({ name: `p${index}` });
    const isStrict = isModule || kind === "strict commonjs" || (strictTsconfig && !isPackage);
    const imports: string[] = [];
    const body: string[] = [];
    const log = (what: string) => `log.push("${index} " + ${what});`;

    const targets = new Set(Array.from({ length: isScript ? 0 : random(4) + (index === 0 ? 3 : 0) }, () => (random(4) === 0 ? random(all.length) : index + 1 + random(all.length))));
    for (const target of all.filter((other) => other.index !== 0 && other.index !== index && targets.has(other.index))) {
      const from = JSON.stringify(posix.relative(posix.dirname(path), target.path).replace(/^(?!\.)/, "./"));
      const name = `f${target.index}`;
      const way = random(5);
      if (isModule && (target.isScript || way === 0)) imports.push(`import ${from};`);
      else if (way === 1) body.push(`later.push(() => ${isModule || target.isModule ? `import(${from})` : `Promise.resolve(require(${from}))`}.then((found) => { ${log(`"later finds ${target.index} " + typeof (found.f ?? found.default?.f)`)} }));`);
      else if (isModule) {
        imports.push(target.isModule ? `import { f as ${name} } from ${from};` : `import all${target.index} from ${from};\nconst ${name} = () => all${target.index}.f?.();`);
        body.push(`later.push(() => { ${log(`"later calls ${target.index} " + ${name}()`)} });`);
      } else {
        body.push(`const ${name} = require(${from});`, log(`"gets ${target.index} " + typeof ${name}.f`), `later.push(() => { ${log(`"later calls ${target.index} " + ${name}.f?.()`)} });`);
      }
    }
    files[path] = [
      ...(kind === "strict commonjs" ? ['"use strict";'] : []),
      ...imports,
      log('"starts"'),
      `if ((function () { return this === undefined; })() !== ${isStrict}) wrong.push(${JSON.stringify(path)});`,
      ...(isScript ? [] : [isModule ? `export function f() { return value; }` : "exports.f = () => value;", `var value = "value ${index}";`]),
      ...body,
      log('"ends"'),
      "",
    ].join("\n");
  }
  return files;
}
