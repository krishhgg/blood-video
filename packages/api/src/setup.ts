// Runs before every module of the project. See "bloodVideo" in package.json.
// The order counts. React's scheduler keeps the timers and the clock that it finds when it loads, and those are only for React.
// reconciler.ts loads React and then puts the timers and the clock for the project in place. A module of the project must never
// see the first ones, even if the project imports it before "remotion".
import { onFailedLoad } from "./host.ts"; // Takes what the host offers before anything else.
import "./install.ts";
import "./reconciler.ts";
import { takePackageLines } from "./caller.ts";
import { explainFailedLoad } from "./environment.ts";

onFailedLoad?.(explainFailedLoad); // Before any module of the project can throw.

// Promise jobs run in order and only after the whole script. So this one finds the table, and comes before every job of the project.
void Promise.resolve().then(takePackageLines);
