// Joins the engine to a host that offers bloodVideo.connect(), as pkg/js does. Such a host runs promise jobs and timers by itself.
import { type CompositionInfo } from "./composition.ts";
import { engine, type Request } from "./engine.ts";
import type { FontRequest } from "./environment.ts";
import type { Diagnostic } from "./problem.ts";
import { SceneWriter } from "./wire.ts";

export interface Evaluation {
  /** Always a whole SceneOps message. It changes nothing if there is no picture, and then `diagnostics` has an error. */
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
export interface Project {
  /** The props change nothing until calculateMetadata is supported. */
  compositions(request: { props: object }): Promise<CompositionInfo[]>;
  evaluate(request: { composition: string; frame: number; props: object }): Promise<Evaluation>;
  waitingFor(): string[];
}

/** `afterJobs` calls back when the engine has no promise jobs left. */
export function projectFor(afterJobs: (run: () => void) => void): Project {
  let waitingFor: string[] = [];
  const jobsDone = () => new Promise<void>((resolve) => afterJobs(resolve));

  async function settled(request: Request) {
    // The project's timers are ours, so the host cannot run those that were set while it loaded.
    do await jobsDone();
    while (engine.fireLoadTimer());
    engine.start(request);
    for (;;) {
      await jobsDone();
      const result = engine.poll();
      if (result.status !== "waiting") {
        waitingFor = [];
        return result;
      }
      waitingFor = result.on;
      for (const { id } of result.fonts) engine.settleFont(id, null);
    }
  }

  return {
    waitingFor: () => waitingFor,
    async compositions() {
      const result = await settled({ kind: "list" });
      if (result.status !== "compositions") throw new Error(texts(result.diagnostics));
      const errors = result.diagnostics.filter(({ severity }) => severity === "error");
      if (errors.length > 0) throw new Error(texts(errors));
      return result.compositions;
    },
    async evaluate({ composition, frame, props }) {
      const result = await settled({ kind: "frame", composition, frame, props: JSON.stringify(props) });
      if (result.status === "frame") return { ops: result.bytes, diagnostics: result.diagnostics, fonts: result.fonts, stack: null };
      return { ops: new SceneWriter(frame).finish()!, diagnostics: result.diagnostics, fonts: [], stack: result.status === "failed" ? result.stack : null };
    },
  };
}

const texts = (diagnostics: Diagnostic[]) => diagnostics.map(({ code, feature, message }) => `${code}: ${feature}: ${message}`).join("\n");
