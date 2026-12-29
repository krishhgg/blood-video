// The components of the npm packages motion and framer-motion, such as <motion.div>. They animate by changing the page by real time, and
// there is no page here. So only their first render counts. Observed with version 15.0.3; test/motion.test.ts shows it.
import { type Diagnostic, problem } from "./problem.ts";
import { sourceOf } from "./sources.ts";

/** What we read of the internal node that React has for each element. react-reconciler is pinned to one version. */
export interface Fiber {
  tag: number;
  elementType: unknown;
  memoizedProps: Record<string, unknown>;
  subtreeFlags: number;
  memoizedState: unknown;
  alternate: Fiber | null;
  return: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
}
/** An element such as a <div>. */
const HOST = 5;

/** An internal mark of the packages, on every component of theirs. A test fails if a new version no longer has it. */
const MOTION = Symbol.for("motionComponentSymbol");
const isMotion = ({ elementType }: Fiber): boolean => Object(elementType) === elementType && MOTION in (elementType as object);

/** The props with which each one was first rendered. */
const firstProps = new WeakMap<Fiber, Record<string, unknown>>();
const firstOf = (fiber: Fiber) => firstProps.get(fiber) ?? (fiber.alternate === null ? undefined : firstProps.get(fiber.alternate));

/** Whether a new element belongs to such a component. Those further up have been found with the element around this one. */
export function meetMotion(element: Fiber): boolean {
  let found = false;
  for (let above = element.return; above !== null && above.tag !== HOST; above = above.return) {
    if (!isMotion(above)) continue;
    if (firstOf(above) === undefined) firstProps.set(above, above.memoizedProps);
    found = true;
  }
  return found;
}

/** Shorthands in `style` that the packages turn into transform and transform-origin. They keep their first value; other styles do not. */
const KEPT = ["x", "y", "z", "scale", "scaleX", "scaleY", "scaleZ", "rotate", "rotateX", "rotateY", "rotateZ", "skew", "skewX", "skewY", "transformPerspective", "originX", "originY", "originZ"];

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype);
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!isPlain(a) || !isPlain(b)) return false;
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => Object.hasOwn(b, name) && same(a[name], b[name]));
}

const isSet = (value: unknown) => value !== undefined && value !== null && value !== false;
/** From useAnimation(). They start an animation later. */
const isControls = (value: unknown) => typeof value === "object" && value !== null && typeof (value as { start?: unknown }).start === "function";

function problemsOf(now: Record<string, unknown>, first: Record<string, unknown>): Diagnostic[] {
  const source = sourceOf(now);
  const found: Diagnostic[] = [];
  const moves = (name: string, fix: string) => found.push(problem("motionComponent", `${name} on a motion component`, "it moves by real time and not by the frame, so the video would show only its start", fix, source));
  const IN_STYLE = "Calculate the values from useCurrentFrame() and pass them in style.";
  if (isSet(now["animate"]) && (now["initial"] !== false || isControls(now["animate"]))) {
    moves("animate", isControls(now["animate"]) ? IN_STYLE : `${IN_STYLE} They also work in animate if this component itself has initial={false}. That prop on <AnimatePresence> is not enough.`);
  }
  if (isSet(now["whileInView"])) moves("whileInView", IN_STYLE);
  if (isSet(now["exit"])) moves("exit", "Remove it, and calculate how the element leaves from useCurrentFrame().");
  const [style, firstStyle] = [now["style"] ?? {}, first["style"] ?? {}] as Record<string, unknown>[];
  const changed = same(now["animate"], first["animate"]) ? KEPT.find((name) => !same(style![name], firstStyle![name])) : "animate";
  if (changed !== undefined) {
    found.push(problem("motionComponent", `${changed} on a motion component`, "it changed after the component was first rendered in this frame, and the component keeps the first value", "Render the component only when its values are known.", source));
  }
  for (const name of ["layout", "layoutId"]) {
    if (isSet(now[name])) found.push(problem("motionComponent", `${name} on a motion component`, "in a browser it moves to a new place by real time, but here it is there at once", "Remove it, or calculate the way from useCurrentFrame().", source, "warning"));
  }
  return found;
}

/** What is wrong with the motion components in a finished tree. */
export function motionProblems(top: Fiber): Diagnostic[] {
  const found: Diagnostic[] = [];
  const visit = (fiber: Fiber) => {
    if (isMotion(fiber)) found.push(...problemsOf(fiber.memoizedProps, firstOf(fiber) ?? fiber.memoizedProps));
    for (let child = fiber.child; child !== null; child = child.sibling) visit(child);
  };
  visit(top);
  return found;
}
