import { note, problem } from "./problem.ts";

/** What must finish before a frame is complete. */
interface Hold {
  name: string;
  /** Made by the mounted composition, not while the project loaded. */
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
  holds.delete(handle);
}

export function cancelRender(reason: unknown): never {
  const error = reason instanceof Error ? reason : new Error(typeof reason === "string" ? reason : (JSON.stringify(reason) ?? "undefined"));
  note(problem("cancelled", "cancelRender()", error.message || error.name, ""));
  cancelled = true;
  throw error;
}

export const openHolds = (): string[] => [...holds.values()].map(({ name }) => name);
export const wasCancelled = (): boolean => cancelled;
/** Called when a composition is mounted or thrown away. */
export function resetHolds(nowMounted: boolean): void {
  for (const [handle, hold] of holds) if (hold.mounted) holds.delete(handle);
  mounted = nowMounted;
  cancelled = false;
}
