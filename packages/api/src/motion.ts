// The components of the npm packages motion and framer-motion, such as <motion.div>. They animate by changing the page by real time, and
// there is no page here. So only their first render counts. Observed with version 15.0.3; test/motion.test.ts shows it.
import { BY_FRAME } from "./browser.ts";
import { hasMover } from "./environment.ts";
import { sizes, timeFollowsVideo } from "./host.ts";
import { type Diagnostic, problem } from "./problem.ts";
import { sourceOf } from "./sources.ts";

/** What we read of the internal node that React has for each element. react-reconciler is pinned to one version. */
export interface Fiber {
  tag: number;
  key: string | null;
  elementType: unknown;
  /** What a lazy component or a simple memo() turned out to be. Otherwise the same. */
  type: unknown;
  memoizedProps: Record<string, unknown>;
  subtreeFlags: number;
  memoizedState: unknown;
  alternate: Fiber | null;
  return: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
}
/** The provider of a context. */
const PROVIDER = 10;

/** An internal mark of the packages, on every component of theirs. A test fails if a new version no longer has it. */
const MOTION = Symbol.for("motionComponentSymbol");
/** The packages ask for the mark when they load. */
let isLoaded = false;
const symbolFor = Symbol.for;
// A method, so that it has the same name as the engine's own and is no constructor either.
Symbol.for = {
  for(name: string): symbol {
    const symbol = symbolFor(name);
    if (symbol === MOTION) isLoaded = true;
    return symbol;
  },
}.for;
const isMotion = ({ elementType }: Fiber): boolean => Object(elementType) === elementType && MOTION in (elementType as object);

/** The props with which each one was first rendered. */
const firstProps = new WeakMap<Fiber, Record<string, unknown>>();
const firstOf = (fiber: Fiber) => firstProps.get(fiber) ?? (fiber.alternate === null ? undefined : firstProps.get(fiber.alternate));

/** Whether it measures itself whenever it renders, to move to a new place. */
const hasOwnLayout = (fiber: Fiber): boolean => isSet(fiber.memoizedProps["layout"]) || fiber.memoizedProps["layoutId"] !== undefined;

/** Every component of a tree, from the outside in. */
function visitMotion(fiber: Fiber, meet: (fiber: Fiber) => void): void {
  if (isMotion(fiber)) meet(fiber);
  for (let child = fiber.child; child !== null; child = child.sibling) visitMotion(child, meet);
}
/**
 * To be called for each tree that React has finished. Remembers the props of components that are new in it, also of one that draws
 * nothing yet: it has read its props all the same. Returns whether there is any, and whether one measures itself.
 */
export function meetMotion(top: Fiber): { hasMotion: boolean; hasLayout: boolean } {
  const found = { hasMotion: false, hasLayout: false };
  // Projects without the packages do not pay for the search.
  if (isLoaded) {
    visitMotion(top, (fiber) => {
      found.hasMotion = true;
      found.hasLayout ||= hasOwnLayout(fiber);
      if (firstOf(fiber) === undefined) firstProps.set(fiber, fiber.memoizedProps);
    });
  }
  return found;
}

// The packages read most props only when a component is first rendered. So a change within one frame is an error, except where they
// were seen to read the new value. Anything that is not listed here counts as a change that they miss. test/motion.test.ts checks each one.
// Only text, numbers and the like: the packages keep an object, such as one from useMotionValue(). `children` may be anything.
export const READ_ANEW = (
  "className id title src href alt width height d viewBox points x y x1 y1 x2 y2 cx cy r rx ry dx dy fill fillOpacity stroke strokeWidth strokeOpacity strokeLinecap " +
  "strokeLinejoin strokeDasharray strokeDashoffset opacity transform clipPath mask offset preserveAspectRatio"
).split(" ");
/** In `style`. Not with `layout`, for which the packages keep some of them. */
export const STYLES_READ_ANEW = (
  "alignContent alignItems alignSelf aspectRatio backdropFilter background backgroundColor backgroundImage backgroundPosition backgroundRepeat backgroundSize border " +
  "borderBottom borderColor borderLeft borderRadius borderRight borderStyle borderTop borderWidth bottom boxShadow boxSizing clipPath color columnGap cursor display fill " +
  "fillOpacity filter flex flexBasis flexDirection flexGrow flexShrink flexWrap fontFamily fontSize fontStyle fontWeight gap gridArea gridColumn gridRow " +
  "gridTemplateColumns gridTemplateRows height inset justifyContent justifyItems justifySelf left letterSpacing lineHeight margin marginBottom marginLeft marginRight " +
  "marginTop maskImage maxHeight maxWidth minHeight minWidth mixBlendMode objectFit objectPosition opacity order outline overflow overflowX overflowY padding paddingBottom " +
  "paddingLeft paddingRight paddingTop pointerEvents position right rowGap stroke strokeDasharray strokeDashoffset strokeOpacity strokeWidth textAlign textDecoration " +
  "textOverflow textShadow textTransform top transform userSelect verticalAlign visibility whiteSpace width wordBreak zIndex"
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
  const isValue = (value: unknown) => Object(value) !== value;
  const isHandler = (value: unknown) => typeof value === "function" || value === undefined;
  const isRead = (name: string, a: unknown, b: unknown) =>
    name === "children" ||
    (isValue(a) && isValue(b) && (READ_ANEW.includes(name) || name.startsWith("data-") || name.startsWith("aria-"))) ||
    // Without a page nobody calls them, neither for an event nor when an animation begins or ends.
    (/^on[A-Z]/.test(name) && isHandler(a) && isHandler(b));
  const found = namesOf(now, first).filter((name) => name !== "style" && !isRead(name, now[name], first[name]) && !same(now[name], first[name]));
  const [style, firstStyle] = [now["style"] ?? {}, first["style"] ?? {}] as [Values, Values];
  const isStyleRead = (name: string) => !hasLayout && (STYLES_READ_ANEW.includes(name) || name.startsWith("--")) && isValue(style[name]) && isValue(firstStyle[name]);
  return [...found, ...namesOf(style, firstStyle).filter((name) => !isStyleRead(name) && !same(style[name], firstStyle[name]))];
}

/** The line to write in place of `animate`. With the project's own numbers if a value goes from one to another. */
function styleFor({ initial, animate }: Values): string {
  const [from, to] = [initial, animate].map((one) => (isPlain(one) ? one : {})) as [Values, Values];
  const isFinite = (value: unknown) => typeof value === "number" && Number.isFinite(value);
  const name = Object.keys(to).find((name) => /^[a-zA-Z]+$/.test(name) && isFinite(from[name]) && isFinite(to[name]));
  const line = name === undefined ? `opacity: ${BY_FRAME}` : `${name}: interpolate(frame, [0, 30], [${String(from[name])}, ${String(to[name])}])`;
  return `Calculate the values from the frame and pass them in style, for example style={{ ${line} }}, with frame from useCurrentFrame().`;
}

const isSet = (value: unknown) => value !== undefined && value !== null && value !== false;
/** From useAnimation(). They start an animation later. */
const isControls = (value: unknown) => typeof value === "object" && value !== null && typeof (value as { start?: unknown }).start === "function";

/** Names of variants. A component that has one in any of these props does not start as its parents do. */
const isLabel = (value: unknown): value is string | string[] => typeof value === "string" || Array.isArray(value);
const NAMING = ["initial", "animate", "whileInView", "whileFocus", "whileHover", "whileTap", "whileDrag", "whilePinch", "exit"];
const isNaming = (props: Values) => isControls(props["animate"]) || NAMING.some((name) => isLabel(props[name]));

/** Whether a parent moves this one to a variant that it has, from somewhere else. A browser does so if this one appears later. */
function movesWithParent(fiber: Fiber): boolean {
  const { variants, inherit, initial, animate: own } = fiber.memoizedProps;
  if (!isPlain(variants) || own !== undefined || inherit === false) return false;
  if ((initial === undefined || initial === false) && !isNaming(fiber.memoizedProps)) return false;
  for (let above = fiber.return; above !== null; above = above.return) {
    if (!isMotion(above)) continue;
    const { animate, inherit: goesOn } = above.memoizedProps;
    if (isNaming(above.memoizedProps)) return isLabel(animate) && [animate].flat().some((name) => Object.hasOwn(variants, name));
    if (goesOn === false) return false;
  }
  return false;
}
/** What a property holds. Nothing for a getter: those of the packages have none, and one of a project could throw or change something. */
const heldBy = (value: Values, name: string): unknown => Object.getOwnPropertyDescriptor(value, name)?.value;

/** Whether a context value above is of this kind. The nearest one counts, and a project may have contexts of its own with the same names. */
function answerAbove(fiber: Fiber, ask: (value: Values) => boolean | null): boolean | null {
  for (let above = fiber.return; above !== null; above = above.return) {
    if (above.tag !== PROVIDER) continue;
    try {
      const value = above.memoizedProps["value"];
      const answer = isPlain(value) ? ask(value) : null;
      if (answer !== null) return answer;
    } catch {
      // A Proxy of the project that does not want to be looked at.
    }
  }
  return null;
}
/** Only <AnimatePresence> keeps a child that has left, and lets it move. Without one, `exit` does nothing. */
const canLeaveSlowly = (fiber: Fiber): boolean => answerAbove(fiber, (value) => (typeof heldBy(value, "isPresent") === "boolean" && typeof heldBy(value, "onExitComplete") === "function" ? true : null)) !== null;
/** Whether the nearest <AnimatePresence> has lost this child and only keeps it until its `exit` is over. */
const isLeaving = (fiber: Fiber): boolean => answerAbove(fiber, (value) => (typeof heldBy(value, "isPresent") === "boolean" && typeof heldBy(value, "onExitComplete") === "function" ? !heldBy(value, "isPresent") : null)) === true;
/** In <MotionConfig isStatic> a component never moves, and reads everything anew each time. */
const isStatic = (fiber: Fiber): boolean => answerAbove(fiber, (value) => (Object.hasOwn(value, "isStatic") && Object.hasOwn(value, "reducedMotion") ? heldBy(value, "isStatic") === true : null)) === true;

/**
 * If the time follows the video, a component stays from frame to frame and moves as in a browser. These are the parts that need more of a
 * page than there is, so they are told by name, and before the package stops at something inside it that says little to a project.
 */
function gapsOf(fiber: Fiber): Diagnostic[] {
  const now = fiber.memoizedProps;
  const found: Diagnostic[] = [];
  const gap = (name: string, why: string, fix: string) => found.push(problem("motionComponent", `${name} on a motion component`, why, fix, sourceOf(now)));
  // Many components have an `exit` that no frame of the video reaches. So only one that is leaving is told, by every tree that has it.
  if (isSet(now["exit"]) && isLeaving(fiber)) gap("exit", "an element that leaves <AnimatePresence> cannot move out here yet", "Keep the element, and calculate how it leaves from useCurrentFrame().");
  if (isStatic(fiber)) return found;
  // Also while nothing moves: to find that out, the package measures the element whenever it renders again.
  const FIX = "Remove it, and move the element with animate, or calculate the way from useCurrentFrame().";
  if (isSet(now["layout"]) && sizes === null) gap("layout", "whoever renders this video does not say how large an element is, so it cannot move to a new place by itself", FIX);
  else if (isSet(now["layout"]) && !hasMover()) gap("layout", "the bundle does not say which code is that of motion, for example because another package has it inside. So its own listener for resize is not known, and with that the element would jump", FIX);
  if (isSet(now["layoutId"])) gap("layoutId", "one element cannot move to the place of another one here yet", FIX);
  if (!hasOwnLayout(fiber)) return found;
  // Parts of `layout` that were not compared with a browser. <Reorder.Item> has `drag` too.
  for (const name of ["drag", "layoutScroll", "layoutRoot"]) if (isSet(now[name])) gap(`${name} with layout`, `it is not known here how the two work together${name === "drag" ? ", also in <Reorder.Item>" : ""}`, FIX);
  return found;
}
function problemsOf(fiber: Fiber): Diagnostic[] {
  const now = fiber.memoizedProps;
  const source = sourceOf(now);
  const found: Diagnostic[] = [];
  const moves = (name: string, fix: string, why = "it moves by real time and not by the frame, so the video would show only its start") => found.push(problem("motionComponent", `${name} on a motion component`, why, fix, source));
  const IN_STYLE = styleFor(now);
  // Also while nothing leaves. A frame alone does not show that another child was here before, which a browser would still be moving out.
  if (isSet(now["exit"]) && canLeaveSlowly(fiber)) {
    moves("exit", "Remove it, and calculate how the element leaves from useCurrentFrame().", "in a browser, an element in <AnimatePresence> stays for a while after it has left, and moves by real time. Here it is gone at once, and one frame alone cannot tell whether something is leaving");
  }
  if (isStatic(fiber)) return found;
  if (isSet(now["animate"]) && (now["initial"] !== false || isControls(now["animate"]))) {
    moves("animate", isControls(now["animate"]) ? IN_STYLE : `${IN_STYLE} They also work in animate if this component itself has initial={false}. That prop on <AnimatePresence> is not enough.`);
  }
  // One that starts as its parent does is fine if the parent is.
  if (movesWithParent(fiber)) moves("animate of a parent", `${IN_STYLE} Or set inherit={false} here.`);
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
  if (!isLoaded) return found;
  visitMotion(top, (fiber) => void found.push(...(timeFollowsVideo ? gapsOf(fiber) : problemsOf(fiber))));
  return found;
}
