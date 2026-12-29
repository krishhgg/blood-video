import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import type { TestContext } from "node:test";
import { createContext, runInContext } from "node:vm";
import releaseSync from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant, type QuickJSSyncVariant } from "quickjs-emscripten-core";

/** A new folder with these files, removed after the test. */
export function project(t: TestContext, files: Record<string, string>): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "blood-video-test-")));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), contents);
  }
  return folder;
}

export type Run = (before: string, script: string, result: string) => Promise<string>;

/** Runs `before` and the script, then waits for promises, and gives the value of the expression `result` as text. */
export const engines: Record<"V8" | "QuickJS", Run> = {
  async V8(before, script, result) {
    const context = createContext({});
    runInContext(before, context);
    runInContext(script, context, { filename: "bundle.js" });
    for (let turn = 0; turn < 5; turn++) await setImmediate();
    return String(runInContext(result, context));
  },
  async QuickJS(before, script, result) {
    const context = (await newQuickJSWASMModuleFromVariant(releaseSync as unknown as QuickJSSyncVariant)).newContext();
    try {
      const run = (code: string) => {
        const handle = context.unwrapResult(context.evalCode(code, "bundle.js"));
        const value = String(context.dump(handle));
        handle.dispose();
        return value;
      };
      run(`${before}; 0`);
      run(`${script}\n0`);
      context.unwrapResult(context.runtime.executePendingJobs());
      return run(result);
    } finally {
      context.dispose();
    }
  },
};
