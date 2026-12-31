// Runs before every module of the project. See "bloodVideo" in package.json.
// The order counts. React's scheduler keeps the timers and the clock that it finds when it loads, and those are only for React.
// reconciler.ts loads React and then puts the timers and the clock for the project in place. A module of the project must never
// see the first ones, even if the project imports it before "remotion".
import { onFailedLoad } from "./host.ts"; // Takes what the host offers before anything else.
import "./install.ts";
import "./reconciler.ts";
import { explainLoadError } from "./browser.ts";
import { takePackageLines } from "./caller.ts";
import { explainFailedLoad, tellIfPageStoppedLoad } from "./environment.ts";

// Before any module of the project can throw. Such a host gets the whole report as a diagnostic, so the error keeps its own text.
if (onFailedLoad !== null) onFailedLoad(explainFailedLoad);
// The bundle calls this if a module throws. No promise job has run then, so without such a host the table is taken here.
const failed = onFailedLoad !== null ? tellIfPageStoppedLoad : (error: unknown) => (takePackageLines(), explainLoadError(error));
Object.defineProperty(globalThis, "__bloodVideoLoadFailed", { value: failed, configurable: true });

// Promise jobs run in order and only after the whole script. So this one finds the table, and comes before every job of the project.
void Promise.resolve().then(takePackageLines);
