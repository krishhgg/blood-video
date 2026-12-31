// Lets the tests of the packages run against the compiled files, without a change to any test:
//   node scripts/compile.ts dist
//   NODE_OPTIONS="--import=$PWD/scripts/use-compiled.mjs" node --test "packages/*/test/*.test.ts"
// NODE_OPTIONS and not an argument, because some tests start the bundler as a program of its own.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = /^packages\/((?:api|dev-bundler|starter)\/src\/.*)\.ts$/;

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    if (!found.url.startsWith("file:")) return found;
    const [, part] = SOURCE.exec(fileURLToPath(found.url).slice(root.length)) ?? [];
    if (part === undefined) return found;
    const file = `${root}dist/${part}.js`;
    if (!existsSync(file)) throw new Error(`${file} is missing. Run: node scripts/compile.ts dist`);
    return { ...found, url: pathToFileURL(file).href + new URL(found.url).search, format: "module" };
  },
});
