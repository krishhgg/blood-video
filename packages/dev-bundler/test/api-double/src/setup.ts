// Must run before React and before project code. React's scheduler looks for setTimeout once, while it loads,
// and project code may read process.env while it loads.
// The test renderer works synchronously, so timers are accepted and never fire.
Object.assign(globalThis, {
  process: { env: { REMOTION_TITLE: "from setup" } },
  setTimeout: () => 0,
  clearTimeout: () => {},
});
