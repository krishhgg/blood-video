import { undoAfterFrame } from "./environment.ts";
import { note, problem } from "./problem.ts";

/** What must finish before a frame is complete. */
interface Hold {
  name: string;
  /** Made by a frame, not while the project loaded. */
  mounted: boolean;
}
const holds = new Map<number, Hold>();
let lastHandle = 0;
let mounted = false;
let cancelled = false;

export interface DelayRenderOptions {
  retries?: number;
  timeoutInMilliseconds?: number;
}

/** Keeps the frame waiting until continueRender() gets the returned handle. The options only concern real time, so they have no effect here. */
export function delayRender(label?: string, _options?: DelayRenderOptions): number {
  holds.set(++lastHandle, { name: label ? String(label) : "delayRender() without a label", mounted });
  return lastHandle;
}

export function continueRender(handle: number): void {
  if (typeof handle !== "number") throw new TypeError(`continueRender() needs the handle that delayRender() returned, but got ${JSON.stringify(handle) ?? "undefined"}`);
  const hold = holds.get(handle);
  if (hold === undefined) return;
  holds.delete(handle);
  // Another frame, or the same one alone, would still wait for a hold from loading.
  if (!hold.mounted) undoAfterFrame(() => holds.set(handle, hold));
}

export function cancelRender(reason: unknown): never {
  const error = reason instanceof Error ? reason : new Error(typeof reason === "string" ? reason : (JSON.stringify(reason) ?? "undefined"));
  note(problem("cancelled", "cancelRender()", error.message || error.name, ""));
  cancelled = true;
  throw error;
}

const ALL = Object.freeze({ delayRender, continueRender, cancelRender });
/** Docs, use-delay-render: the three functions. There is only one render here, so they are the same ones, and the same in every frame. */
export const useDelayRender = (): Readonly<typeof ALL> => ALL;

export const openHolds = (): string[] => [...holds.values()].map(({ name }) => name);
export const wasCancelled = (): boolean => cancelled;
/** Called when a composition is mounted or thrown away. Every hold after the first call belongs to a frame. */
export function resetHolds(): void {
  for (const [handle, hold] of holds) if (hold.mounted) holds.delete(handle);
  mounted = true;
  cancelled = false;
}
