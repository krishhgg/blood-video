// Takes away what a plain engine does not have. Node's test runner needs process and console, so those stay.
process.env["NODE_ENV"] = "production";
const { setImmediate } = globalThis;
for (const name of ["setImmediate", "MessageChannel", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "performance"]) {
  Reflect.deleteProperty(globalThis, name);
}

/** Node runs all promise jobs before the next immediate. */
export const runJobs = () => new Promise<void>((resolve) => void setImmediate(resolve));
