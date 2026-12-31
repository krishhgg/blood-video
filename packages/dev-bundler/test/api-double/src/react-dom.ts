export const flushSync = <R>(run: () => R): R => run();
export const unstable_batchedUpdates = <A, R>(run: (value: A) => R, value: A): R => run(value);
/** As in the API itself, the call is no error. */
export const createPortal = () => "a portal";
export default { flushSync, unstable_batchedUpdates, createPortal };
