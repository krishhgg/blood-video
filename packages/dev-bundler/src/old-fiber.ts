// @react-three/fiber has a reconciler of its own, which is made for one major version of React. Those before 9 take a part of
// React that 19 no longer has, while they load. Tried with 5.3.15, 6.2.3, 7.0.29, 8.0.0, 8.18.0 and 9.8.2 on React 19.3.1: only 9 loads.
import type { Metafile } from "esbuild";
import { type Diagnostic, problem } from "./diagnostics.ts";
import { isPlainVersion } from "./not-found.ts";
import { packagesIn } from "./old-react-is.ts";

/**
 * An error if the project loads such a version at its start. One that is only behind `import()` may never load, so it is not
 * reported, and stops in the frame that needs it. `start` is the name of the input with which the bundle begins.
 */
export function oldFiber(root: string, inputs: Metafile["inputs"], sizes: ReadonlyMap<string, number>, start: string): Diagnostic[] {
  const packageOf = packagesIn(root);
  const reached = new Set([start]);
  for (const input of reached) {
    const found = (sizes.get(input) ?? 0) > 0 ? packageOf(input) : null;
    if (found?.name === "@react-three/fiber" && typeof found.version === "string" && /^[1-8]\./.test(found.version)) {
      const version = isPlainVersion(found.version) ? found.version : found.version[0];
      return [
        problem(
          "reactVersion",
          `@react-three/fiber ${version}`,
          "this version works only with the inside of an older React, and Blood Video always uses React 19",
          "Install version 9 of @react-three/fiber, which is made for React 19, and React 19 with it. The packages that use it, such as @react-three/drei, may need a newer version too.",
          null,
        ),
      ];
    }
    for (const { path, kind, external } of inputs[input]?.imports ?? []) if (kind !== "dynamic-import" && !external) reached.add(path);
  }
  return [];
}
