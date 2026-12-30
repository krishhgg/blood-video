// Makes the npm package from packages/api and packages/dev-bundler, as JavaScript: node scripts/compile.ts <new folder>
// Node runs no TypeScript below node_modules. The name of the package is not decided, so it is a placeholder and cannot be published.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
export const PARTS = ["api", "dev-bundler"] as const;
type Json = Record<string, unknown>;
const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Json;
const write = (path: string, value: Json) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

/** The same with the names of the compiled files. */
const compiled = (value: unknown): unknown => JSON.parse(JSON.stringify(value).replaceAll('.ts"', '.js"'));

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
    Object.assign(dependencies, manifest["dependencies"]);
    // The bundler reads the versions that the API needs from here.
    const kept = Object.entries(manifest).filter(([name]) => ["type", "exports", "bloodVideo", "dependencies"].includes(name));
    write(join(to, "package.json"), { private: true, ...Object.fromEntries(kept.map(([name, value]) => [name, compiled(value)])) });
  }
  mkdirSync(out, { recursive: true });
  cpSync(join(root, "LICENSE"), join(out, "LICENSE"));
  cpSync(join(root, "packages/THIRD-PARTY-NOTICES.md"), join(out, "THIRD-PARTY-NOTICES.md"));
  const { version, license } = read(join(root, "packages/dev-bundler/package.json"));
  const { engines } = read(join(root, "package.json"));
  write(join(out, "package.json"), { name: "blood-video-placeholder", version, private: true, license, type: "module", engines, dependencies });
}

if (import.meta.main) {
  const [out, ...rest] = process.argv.slice(2);
  if (out === undefined || rest.length > 0) {
    console.error("Usage: node scripts/compile.ts <new folder>");
    process.exitCode = 2;
  } else compile(resolve(out));
}
