// Must run before React and before project code. React's scheduler looks for setTimeout once, while it loads,
// and project code may read process.env while it loads.
// The test renderer works synchronously, so timers are accepted and never fire.
// What the host already provides stays.
const host = globalThis as unknown as { process?: { env: object }; setTimeout?: unknown; clearTimeout?: unknown };
Object.assign(globalThis, {
  process: { env: { ...host.process?.env, REMOTION_TITLE: "from setup" } },
  setTimeout: host.setTimeout ?? (() => 0),
  clearTimeout: host.clearTimeout ?? (() => {}),
});
export {};
