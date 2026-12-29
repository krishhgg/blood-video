export const flushSync = <R>(run: () => R): R => run();
export const unstable_batchedUpdates = <A, R>(run: (value: A) => R, value: A): R => run(value);
