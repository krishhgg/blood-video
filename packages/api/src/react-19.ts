// What React 19 took away without an error, so that a project for React 18 may look different and nobody would know. It gets React 19 here.
// From https://react.dev/blog/2024/04/25/react-19-upgrade-guide, read on 2026-12-29. For the others in its list React throws by itself:
// string refs, module pattern factories and createFactory(). propTypes never changed a picture.
import React from "react";
import runtime from "react/jsx-runtime";
import type { Fiber } from "./motion.ts";
import { type Diagnostic, note, problem, type SourcePosition } from "./problem.ts";
import { sourceOf } from "./sources.ts";

interface Type {
  /** Of memo(): the component inside. */
  type?: unknown;
  defaultProps?: Record<string, unknown>;
  contextTypes?: object;
  childContextTypes?: object;
  $$typeof?: symbol;
  displayName?: unknown;
  name?: unknown;
  render?: Type;
  /** Of lazy(): in the pinned version of React, `_result` is the module once it has loaded. */
  _payload?: { _result?: { default?: unknown } };
}
type Props = Record<string, unknown>;
const LAZY = Symbol.for("react.lazy");
const MEMO = Symbol.for("react.memo");
const FUNCTIONS = [0, 11, 14, 15];
const CLASS = 1;
/** In React 18, a function got it as its second argument. */
const READS_CONTEXT = [0, 15, CLASS];

interface Lacking {
  type: Type;
  names: string[];
  /** Of the first element and the last one. Their place in the source is only known a little after they are made. */
  first: Props;
  last: Props;
  isInPlaces: boolean;
}

/** Set for good by the first element whose component has any of it. Projects without it do not pay for the search. */
let isUsed = false;
/**
 * For each component with defaults, by the name that React has for it: what its elements of this frame lack, if all of them lack the same.
 * Null if not, because React does not tell which element has thrown.
 */
let lacking = new Map<string, Lacking | null>();
/** Elements from the top of a module are there in every frame. */
let lackingAtLoad: typeof lacking | null = null;
/**
 * The function behind each name, or null if there is more than one. For all frames, because an element can be older than its frame. React only
 * says the name of what has thrown, so a shared one tells nothing.
 */
const functions = new Map<string, unknown>();
const learned = new WeakSet<object>();
const lazyOnes = new Set<Type>();
const isFunction = (value: unknown): boolean => typeof value === "function";
function learn(type: Type): void {
  if (learned.has(type)) return;
  learned.add(type);
  if (type.$$typeof === LAZY) return void lazyOnes.add(type);
  const run = (typeof type === "function" ? type : type.render) as Type | undefined;
  if (run === undefined || !isFunction(run)) return;
  for (const name of new Set([run.name, run.displayName])) if (typeof name === "string") functions.set(name, functions.has(name) && functions.get(name) !== run ? null : run);
}
/** What lazy() has loaded gets no element of its own. */
function learnLoaded(): void {
  for (const lazy of lazyOnes) {
    let type = lazy._payload?._result?.default as Type | undefined;
    for (; Object(type) === type; type = insideOf(type!)) learn(type!);
  }
}
/** To be called before each frame is rendered. */
export function beginElements(): void {
  lackingAtLoad ??= lacking;
  lacking = new Map(lackingAtLoad);
}

/** What memo() has inside. A project can write a `type` onto any other component, also the component itself. */
const insideOf = (type: Type): Type | undefined => (type.$$typeof === MEMO && type.type !== type ? (type.type as Type | undefined) : undefined);
const nameOf = (type: Type): string => String(type.displayName ?? type.name ?? (type.render ? nameOf(type.render) : insideOf(type) ? nameOf(insideOf(type)!) : "a component")) || "a component";
function missingDefaults({ defaultProps }: Type, props: Props): string[] {
  if (Object(defaultProps) !== defaultProps) return [];
  return Object.keys(defaultProps!).filter((name) => props[name] === undefined && defaultProps![name] !== undefined);
}
function withoutDefaults(type: Type, names: string[], props: Props): Diagnostic {
  return problem("reactRemoved", `<${nameOf(type)}> defaultProps`, `React 19 ignores defaultProps of a function component, so it got no ${names.join(", ")}`, "Use default values in the parameters, such as ({ size = 10 }) =>. If the component is from an npm package, look for a version for React 19.", sourceOf(props), "warning");
}
function withoutContext(type: Type, names: string[], props: Props): Diagnostic {
  return problem("reactRemoved", `<${nameOf(type)}> contextTypes`, `React 19 no longer has this kind of context, so it got no ${names.join(", ")}`, "Use createContext() and useContext() or contextType. If the component is from an npm package, look for a version for React 19.", sourceOf(props), "warning");
}
const isClass = (type: Type): boolean => typeof type === "function" && Boolean((type as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent);

function meet(given: unknown, props: Props): void {
  for (let type = given as Type | undefined; typeof type === "function" || (typeof type === "object" && type !== null); type = insideOf(type)) {
    learn(type);
    if (type.defaultProps === undefined && type.contextTypes === undefined && type.$$typeof !== LAZY) continue;
    isUsed = true;
    if (isClass(type)) return;
    if (type.defaultProps === undefined) continue;
    const names = missingDefaults(type, props);
    const name = String(type.name ?? type.render?.name);
    const known = lacking.get(name);
    if (known === null) continue;
    if (known === undefined) lacking.set(name, names.length === 0 ? null : { type, names, first: props, last: props, isInPlaces: false });
    else if (known.type !== type || known.names.join() !== names.join()) lacking.set(name, null);
    // A new object, because the one from the top of a module is shared by all frames.
    else lacking.set(name, { ...known, last: props, isInPlaces: isInPlaces(known) });
  }
}
const placeOf = (source: SourcePosition | null): string => (source === null ? "" : `${source.file}:${source.line}:${source.column}`);
const isInPlaces = ({ first, last, isInPlaces }: Lacking): boolean => isInPlaces || placeOf(sourceOf(first)) !== placeOf(sourceOf(last));
type Make = (type: unknown, props: Props, ...others: unknown[]) => { props: Props };
/** Packages call these directly, so they are replaced where everybody gets them from. */
for (const [from, name] of [[runtime, "jsx"], [runtime, "jsxs"], [React, "createElement"]] as [Record<string, Make>, string][]) {
  const make = from[name]!;
  from[name] = (type, ...others) => {
    const element = make(type, ...others);
    if (typeof type !== "string") meet(type, element.props);
    return element;
  };
}

/** To be asked when the frame is complete. An element may have got the value later, from cloneElement(), so only the tree tells. */
export function removedProblems(top: Fiber): Diagnostic[] {
  const all: Diagnostic[] = [];
  /** A component may be there thousands of times. */
  const said = new Map<Type, Set<string>>();
  function say(type: Type, names: string[], props: Props, make: typeof withoutDefaults): void {
    if (names.length === 0) return;
    let known = said.get(type);
    if (known === undefined) said.set(type, (known = new Set()));
    const key = `${make === withoutDefaults} ${names.join()} ${placeOf(sourceOf(props))}`;
    if (known.has(key)) return;
    known.add(key);
    all.push(make(type, names, props));
  }
  function visit(fiber: Fiber, given: readonly string[]): void {
    const types = new Set([fiber.elementType, fiber.type]) as Set<Type | null>;
    let inside = given;
    if (FUNCTIONS.includes(fiber.tag)) {
      for (const type of types) if (type !== null) say(type, missingDefaults(type, fiber.memoizedProps), fiber.memoizedProps, withoutDefaults);
    }
    if (READS_CONTEXT.includes(fiber.tag)) {
      const type = fiber.type as Type;
      say(type, Object.keys(type.contextTypes ?? {}).filter((name) => given.includes(name)), fiber.memoizedProps, withoutContext);
      if (fiber.tag === CLASS && type.childContextTypes) inside = [...given, ...Object.keys(type.childContextTypes)];
    }
    for (let child = fiber.child; child !== null; child = child.sibling) visit(child, inside);
  }
  if (isUsed) visit(top, []);
  return all;
}

/**
 * For a component that has thrown. Without a default that is a likely reason, and it is not in the finished tree. Returns its name, or null if
 * it has none that somebody would know.
 */
export function noteThrower(componentStack: string | null | undefined): string | null {
  const [, name] = /^\s*at (?:new )?([^\s(]+)/.exec(componentStack ?? "") ?? [];
  if (name === undefined) return null;
  const found = lacking.get(name);
  if (found) learnLoaded();
  if (found && functions.get(name) !== null) note({ ...withoutDefaults(found.type, found.names, found.first), ...(isInPlaces(found) ? { source: null } : {}) });
  return /^[A-Z]\w*$/.test(name) ? name : null;
}
