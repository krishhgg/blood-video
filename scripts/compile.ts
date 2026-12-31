// Makes the npm package from packages/starter, packages/api and packages/dev-bundler, as JavaScript: node scripts/compile.ts <new folder>
// Node runs no TypeScript below node_modules. The name of the package is not decided, so it is a placeholder and cannot be published.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { SYSTEMS } from "../packages/starter/src/system.ts";

const root = resolve(import.meta.dirname, "..");
export const PARTS = ["api", "dev-bundler", "starter"] as const;
export const NAME = "blood-video-placeholder";
type Json = Record<string, unknown>;
const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Json;
const write = (path: string, value: Json) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

/** The same with the names of the compiled files. */
const compiled = (value: unknown): unknown => JSON.parse(JSON.stringify(value).replaceAll('.ts"', '.js"'));

/** Without our own parts, which are inside. */
const others = (dependencies: unknown): Json => Object.fromEntries(Object.entries(dependencies ?? {}).filter(([name]) => !name.startsWith("@blood-video/")));

/** In the workspace the parts find each other by name. In the one package they are folders beside each other. */
function joinParts(out: string): void {
  for (const part of PARTS) {
    for (const name of readdirSync(join(out, part, "src"), { recursive: true, encoding: "utf8" })) {
      const file = join(out, part, "src", name);
      if (!file.endsWith(".js")) continue;
      const text = readFileSync(file, "utf8");
      const joined = text.replaceAll(/^(import|export)( [^"]*? from)? "@blood-video\/([\w-]+)(\/[^"\n]*)?";$/gm, (line, kind: string, names: string | undefined, other: string, path: string | undefined) => {
        const to = PARTS.some((known) => known === other) ? (read(join(out, other, "package.json"))["exports"] as Record<string, string>)[`.${path ?? ""}`] : undefined;
        if (to === undefined) throw new Error(`packages/${part}/src/${name}: nothing in the package is meant by ${line}`);
        const beside = relative(dirname(file), join(out, other, to)).replaceAll("\\", "/");
        return `${kind}${names ?? ""} "${beside}";`;
      });
      if (joined !== text) writeFileSync(file, joined);
    }
  }
}

export function compile(out: string): void {
  if (existsSync(out)) throw new Error(`${out} exists. Give the name of a new folder.`);
  const tsc = join(dirname(createRequire(import.meta.url).resolve("typescript/package.json")), "bin", "tsc");
  const dependencies: Json = {};
  for (const part of PARTS) {
    const from = join(root, "packages", part);
    const to = join(out, part);
    const options = ["--noEmit", "false", "--rewriteRelativeImportExtensions", "--rootDir", join(from, "src"), "--outDir", join(to, "src")];
    const { status, stdout, stderr } = spawnSync(process.execPath, [tsc, "-p", from, ...options], { encoding: "utf8" });
    if (status !== 0) throw new Error(`packages/${part} cannot be compiled:\n${stdout}${stderr}`);
    const manifest = read(join(from, "package.json"));
    Object.assign(dependencies, others(manifest["dependencies"]));
    // The bundler reads the versions that the API needs from here.
    const kept = Object.entries(manifest).filter(([name]) => ["type", "exports", "bloodVideo", "dependencies"].includes(name));
    write(join(to, "package.json"), { private: true, ...Object.fromEntries(kept.map(([name, value]) => [name, name === "dependencies" ? others(value) : compiled(value)])) });
  }
  joinParts(out);
  mkdirSync(out, { recursive: true });
  cpSync(join(root, "LICENSE"), join(out, "LICENSE"));
  cpSync(join(root, "packages/THIRD-PARTY-NOTICES.md"), join(out, "THIRD-PARTY-NOTICES.md"));
  const { version, license } = read(join(root, "packages/dev-bundler/package.json"));
  const { engines } = read(join(root, "package.json"));
  // npm installs the one that fits this system. They have the same version, so that no program meets another bundler.
  const optionalDependencies = Object.fromEntries(SYSTEMS.map((system) => [`${NAME}-${system}`, version]));
  write(join(out, "package.json"), { name: NAME, version, private: true, license, type: "module", bin: { [NAME]: "starter/src/start.js" }, engines, dependencies, optionalDependencies });
}

if (import.meta.main) {
  const [out, ...rest] = process.argv.slice(2);
  if (out === undefined || rest.length > 0) {
    console.error("Usage: node scripts/compile.ts <new folder>");
    process.exitCode = 2;
  } else compile(resolve(out));
}
