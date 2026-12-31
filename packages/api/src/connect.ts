// Joins the engine to a host that offers bloodVideo.connect(), as pkg/js does. Such a host runs promise jobs and timers by itself.
import { type CompositionInfo } from "./composition.ts";
import { engine, type Request, type Result } from "./engine.ts";
import type { FontRequest } from "./environment.ts";
import type { Diagnostic } from "./problem.ts";
import { jsonOf } from "./text.ts";
import { SceneWriter } from "./wire.ts";

export interface Evaluation {
  /**
   * Whether there is a picture. If not, `diagnostics` has an error, and the tree of the caller stays as it was.
   * A picture can have an error too, and then it is wrong.
   */
  made: boolean;
  /** Always a whole SceneOps message. It changes nothing if there is no picture. */
  ops: Uint8Array;
  diagnostics: Diagnostic[];
  /**
   * The fonts that text may use. The project was told that they are ready, but nobody has loaded them.
   * The caller must load every one before it draws the frame, and must stop with an error if one fails.
   */
  fonts: FontRequest[];
  /** Of the error that the project threw, if there was one. */
  stack: string | null;
}
/** What is wrong with the project as a whole. It stands first in the list of compositions, and only if there is an error. */
export interface ProjectProblems {
  diagnostics: Diagnostic[];
  /** Of the error that the project threw, if there was one. No composition has this field. */
  stack: string | null;
}
export interface Project {
  /**
   * With the id of a composition, its calculateMetadata() runs too, and `overrides` win over what it returns. Then the first entry can also
   * have only warnings, about something that no frame would tell again.
   */
  compositions(request: { props: object; composition?: string; overrides?: object }): Promise<(ProjectProblems | CompositionInfo)[]>;
  /** `compares: false` says that this frame has been checked already: see Request in engine.ts. */
  evaluate(request: { composition: string; frame: number; props: object; compares?: boolean }): Promise<Evaluation>;
  waitingFor(): string[];
}

// Project code runs between the frames and can change every built-in object. When a promise is resolved with an object, the engine
// looks for "then" in it and in its prototypes, so a getter on Object.prototype would get the result and could change it. No
// promise here carries a result that has a prototype or could inherit "then".
const { defineProperty } = Object;
const OwnPromise = Promise;

/** `afterJobs` calls back when the engine has no promise jobs left. */
export function projectFor(afterJobs: (run: () => void) => void): Project {
  let waitingFor: string[] = [];
  type Answer = Exclude<Result, { status: "waiting" }>;
  let answer: Answer | null = null;
  const jobsDone = () => new OwnPromise<void>((resolve) => afterJobs(resolve));

  /** Puts the result in `answer`. */
  async function settle(request: Request): Promise<void> {
    // The project's timers are ours, so the host cannot run those that were set while it loaded.
    do await jobsDone();
    while (engine.fireLoadTimer());
    engine.start(request);
    for (;;) {
      await jobsDone();
      const result = engine.poll();
      if (result.status !== "waiting") {
        waitingFor = [];
        answer = result;
        return;
      }
      waitingFor = result.on;
      for (const { id } of result.fonts) engine.settleFont(id, null);
    }
  }

  /** Forgets it too, because it holds the bytes of the picture. They would take memory until the next one is done. */
  function takeAnswer(): Answer {
    const taken = answer!;
    answer = null;
    return taken;
  }

  return {
    waitingFor: () => waitingFor,
    async compositions({ props, composition, overrides }) {
      await settle({ kind: "list", props: jsonOf(props), ...(composition !== undefined && { composition }), ...(overrides !== undefined && { overrides: jsonOf(overrides) }) });
      const result = takeAnswer();
      const { diagnostics } = result;
      const list: (ProjectProblems | CompositionInfo)[] = result.status === "compositions" ? result.compositions : [];
      // Warnings alone come again with each frame, but not those from calculateMetadata().
      if (result.status !== "compositions" || (composition !== undefined && diagnostics.length > 0) || diagnostics.some(({ severity }) => severity === "error")) list.unshift({ diagnostics, stack: result.status === "failed" ? result.stack : null });
      defineProperty(list, "then", { __proto__: null, value: undefined } as PropertyDescriptor);
      return list;
    },
    async evaluate({ composition, frame, props, compares }) {
      await settle({ kind: "frame", composition, frame, props: jsonOf(props), compares: compares !== false });
      const result = takeAnswer();
      if (result.status === "frame") return { __proto__: null, made: true, ops: result.bytes, diagnostics: result.diagnostics, fonts: result.fonts, stack: null };
      return { __proto__: null, made: false, ops: new SceneWriter(frame).finish()!, diagnostics: result.diagnostics, fonts: [], stack: result.status === "failed" ? result.stack : null };
    },
  };
}
