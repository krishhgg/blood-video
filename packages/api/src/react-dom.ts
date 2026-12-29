// The part of react-dom that packages need without a page. The bundler refuses every other name.
export { flushSync } from "./reconciler.ts";

/** React puts all updates into batches by itself. */
export const unstable_batchedUpdates = <A, R>(change: (value: A) => R, value: A): R => change(value);
