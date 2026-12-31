// All scenes, each with the name of its observer.
import { INTERSECTION } from "./intersection.mjs";
import { RESIZE } from "./resize.mjs";

const named = (kind, scenes) => Object.entries(scenes).map(([name, scene]) => [`${kind}: ${name}`, scene]);
export const SCENES = Object.fromEntries([...named("ResizeObserver", RESIZE), ...named("IntersectionObserver", INTERSECTION)]);
