// Runs a finished bundle in different JavaScript engines, all through the same few calls.
import { join } from "node:path";
import { constants, createContext, runInContext, runInThisContext } from "node:vm";
import releaseSync from "@jitl/quickjs-wasmfile-release-sync";
import { bundle } from "@blood-video/dev-bundler";
import { newQuickJSWASMModuleFromVariant, type QuickJSSyncVariant } from "quickjs-emscripten-core";
import type { Engine, Request, Result } from "../src/engine.ts";
import type { Host } from "./engine-host.ts";

const { setImmediate } = globalThis;

export async function bundled(entry: string): Promise<string> {
  const result = await bundle({ entry });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return new TextDecoder().decode(result.files["bundle.js"]);
}
/** With the table of the lines that belong to packages, made from the comment with which esbuild begins each file. */
export function withPackageLines(script: string): string {
  const lines = script.split("\n");
  const starts = lines.flatMap((line, index) => {
    const [, file] = /^ *\/\/ (\S+\.(?:[cm]?js|[jt]sx?))$/.exec(line) ?? [];
    return file === undefined ? [] : [{ first: index + 1, file }];
  });
  const table = [[1, starts[0]!.first - 1, null] as const, ...starts.flatMap(({ first, file }, index) => {
    const name = file.startsWith("blood-video:") ? null : /^.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(file)?.[1];
    return name === undefined ? [] : [[first, (starts[index + 1]?.first ?? lines.length) - 1, name] as const];
  })];
  return `${script}\nObject.defineProperty(globalThis, "__bloodVideoLines", { value: ${JSON.stringify(table)}, configurable: true });`;
}
export const fixture = (name: string) => join(import.meta.dirname, "../../../fixtures", name);

interface Realm {
  run(code: string): string;
  runJobs(): Promise<void> | void;
}
const nodeJobs = () => new Promise<void>((resolve) => void setImmediate(resolve));

/** Node itself, with everything it has. Only one bundle at a time can live here. */
export const nodeRealm = (): Realm => ({ run: (code) => String(runInThisContext(code)), runJobs: nodeJobs });

/** V8 with nothing but the language. */
export function bareRealm(): Realm {
  // An ordinary global object. In Node 22.24.0, that of other contexts lets strict code delete a fixed property without an error.
  const context = createContext(constants.DONT_CONTEXTIFY);
  // With a time limit, so that something endless is a failed test.
  return { run: (code) => String(runInContext(code, context, { timeout: 20_000 })), runJobs: nodeJobs };
}

/** Another engine, also with nothing but the language. */
export async function quickJsRealm(): Promise<Realm & { dispose: () => void }> {
  const quickjs = await newQuickJSWASMModuleFromVariant(releaseSync as unknown as QuickJSSyncVariant);
  const context = quickjs.newContext();
  return {
    run(code) {
      const handle = context.unwrapResult(context.evalCode(code, "bundle.js"));
      const text = String(context.dump(handle));
      handle.dispose();
      return text;
    },
    runJobs() {
      context.unwrapResult(context.runtime.executePendingJobs());
    },
    dispose: () => context.dispose(),
  };
}

/** Loads the bundle and gives back the calls of its engine. Everything crosses the border as JSON text. */
export async function load(realm: Realm, script: string, afterwards = ""): Promise<Host> {
  realm.run(`${script}\n;""`);
  // As the README asks of a host.
  do await realm.runJobs();
  while (realm.run("bloodVideo.fireLoadTimer()") === "true");
  realm.run(`${afterwards}\n;""`);
  const call = (method: string, ...args: unknown[]) => realm.run(`JSON.stringify(bloodVideo.${method}(${args.map((arg) => JSON.stringify(arg)).join()}), (_, value) => value instanceof Uint8Array ? Array.from(value) : value) ?? ""`);
  const engine: Pick<Engine, "start" | "poll" | "settleFont"> = {
    start: (request: Request) => void call("start", request),
    poll() {
      const result = JSON.parse(call("poll")) as Result;
      return result.status === "frame" ? { ...result, bytes: Uint8Array.from(result.bytes) } : result;
    },
    settleFont: (id, error) => void call("settleFont", id, error),
  };
  return { engine, runJobs: () => realm.runJobs() };
}
