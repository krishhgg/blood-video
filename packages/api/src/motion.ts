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
/** The provider of a context. */
const PROVIDER = 10;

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

// The packages read most props only when a component is first rendered. So a change within one frame is an error, except where they
// were seen to read the new value. Anything that is not listed here counts as a change that they miss. test/motion.test.ts checks each one.
export const READ_ANEW = ["children", "className", "id", "title", "src", "href", "alt", "d", "viewBox", "ref"];
/** In `style`, as long as the values are text or numbers. Not with `layout`, for which the packages keep some of them. */
export const STYLES_READ_ANEW = (
  "background backgroundColor backgroundImage backgroundPosition backgroundSize border borderColor borderRadius borderWidth bottom boxShadow clipPath color display fill filter " +
  "flexBasis flexGrow fontFamily fontSize fontWeight gap height inset left letterSpacing lineHeight margin marginBottom marginLeft marginRight marginTop maxHeight maxWidth " +
  "minHeight minWidth objectFit opacity outline overflow padding paddingBottom paddingLeft paddingRight paddingTop position right stroke strokeDasharray strokeDashoffset " +
  "strokeWidth textAlign textShadow top transform visibility width zIndex"
).split(" ");

type Values = Record<string, unknown>;
function isPlain(value: unknown): value is Values {
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return Array.isArray(value) || prototype === Object.prototype || prototype === null;
}
/** `open` holds the objects around this one. One that holds itself counts as changed. */
function same(a: unknown, b: unknown, open: readonly unknown[] = []): boolean {
  if (Object.is(a, b)) return true;
  if (!isPlain(a) || !isPlain(b) || open.includes(a)) return false;
  const names = Object.keys(a);
  const inside = [...open, a];
  return names.length === Object.keys(b).length && names.every((name) => Object.hasOwn(b, name) && same(a[name], b[name], inside));
}
const namesOf = (a: Values, b: Values) => [...new Set([...Object.keys(a), ...Object.keys(b)])];

/** The names of the props and styles whose new value the component may have missed. */
function missed(now: Values, first: Values): string[] {
  const hasLayout = isSet(now["layout"]) || now["layoutId"] !== undefined;
  const isRead = (name: string) => READ_ANEW.includes(name) || name.startsWith("data-") || name.startsWith("aria-");
  const found = namesOf(now, first).filter((name) => name !== "style" && !isRead(name) && !same(now[name], first[name]));
  const [style, firstStyle] = [now["style"] ?? {}, first["style"] ?? {}] as [Values, Values];
  const isStyleRead = (name: string) => !hasLayout && (STYLES_READ_ANEW.includes(name) || name.startsWith("--")) && Object(style[name]) !== style[name] && Object(firstStyle[name]) !== firstStyle[name];
  return [...found, ...namesOf(style, firstStyle).filter((name) => !isStyleRead(name) && !same(style[name], firstStyle[name]))];
}

const isSet = (value: unknown) => value !== undefined && value !== null && value !== false;
/** From useAnimation(). They start an animation later. */
const isControls = (value: unknown) => typeof value === "object" && value !== null && typeof (value as { start?: unknown }).start === "function";

/** Names of variants. A component that has one in any of these props does not take those of its parents. */
const isLabel = (value: unknown): value is string | string[] => typeof value === "string" || Array.isArray(value);
const NAMING = ["initial", "animate", "whileInView", "whileFocus", "whileHover", "whileTap", "whileDrag", "exit"];
const isNaming = (props: Values) => isControls(props["animate"]) || NAMING.some((name) => isLabel(props[name]));

/** Whether a parent moves this one to a variant that it has. */
function movesWithParent(fiber: Fiber): boolean {
  const { variants, inherit } = fiber.memoizedProps;
  if (!isPlain(variants) || isNaming(fiber.memoizedProps) || inherit === false) return false;
  for (let above = fiber.return; above !== null; above = above.return) {
    if (!isMotion(above)) continue;
    const { animate, inherit: goesOn } = above.memoizedProps;
    if (isNaming(above.memoizedProps)) return isLabel(animate) && [animate].flat().some((name) => name in variants);
    if (goesOn === false) return false;
  }
  return false;
}
/** In <MotionConfig isStatic> a component never moves, and reads everything anew each time. */
function isStatic(fiber: Fiber): boolean {
  for (let above = fiber.return; above !== null; above = above.return) {
    const value = above.tag === PROVIDER ? above.memoizedProps["value"] : null;
    if (isPlain(value) && "isStatic" in value && "reducedMotion" in value) return value["isStatic"] === true;
  }
  return false;
}

function problemsOf(fiber: Fiber): Diagnostic[] {
  const now = fiber.memoizedProps;
  const source = sourceOf(now);
  const found: Diagnostic[] = [];
  const moves = (name: string, fix: string) => found.push(problem("motionComponent", `${name} on a motion component`, "it moves by real time and not by the frame, so the video would show only its start", fix, source));
  const IN_STYLE = "Calculate the values from useCurrentFrame() and pass them in style.";
  if (isSet(now["exit"])) moves("exit", "Remove it, and calculate how the element leaves from useCurrentFrame().");
  if (isStatic(fiber)) return found;
  if (isSet(now["animate"]) && (now["initial"] !== false || isControls(now["animate"]))) {
    moves("animate", isControls(now["animate"]) ? IN_STYLE : `${IN_STYLE} They also work in animate if this component itself has initial={false}. That prop on <AnimatePresence> is not enough.`);
  }
  // Without an `initial` of its own it starts as its parent does, and the parent is reported.
  if (!isSet(now["animate"]) && now["initial"] !== undefined && now["initial"] !== false && movesWithParent(fiber)) moves("animate of a parent", `${IN_STYLE} Or remove initial here, or set it to false.`);
  if (isSet(now["whileInView"])) moves("whileInView", IN_STYLE);
  for (const name of missed(now, firstOf(fiber) ?? now)) {
    found.push(problem("motionComponent", `${name} on a motion component`, "it changed after the component was first rendered in this frame, and the component may keep the first value", "Render the component only when its values are known. Define functions outside the component, because a new one counts as a change.", source));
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
    if (isMotion(fiber)) found.push(...problemsOf(fiber));
    for (let child = fiber.child; child !== null; child = child.sibling) visit(child);
  };
  visit(top);
  return found;
}
