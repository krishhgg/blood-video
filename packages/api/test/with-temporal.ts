// Imported first: not every engine has Temporal, and the setup must remove it from one that does.
(globalThis as { Temporal?: object }).Temporal ??= {};
export {};
