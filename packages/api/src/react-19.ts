// What React 19 took away without an error, so that a project for React 18 may look different and nobody would know. It gets React 19 here.
// From https://react.dev/blog/2024/04/25/react-19-upgrade-guide, read on 2026-12-29. For the others in its list React throws by itself:
// string refs, module pattern factories and createFactory(). propTypes never changed a picture.
import React from "react";
import runtime from "react/jsx-runtime";
import type { Fiber } from "./motion.ts";
import { type Diagnostic, problem, type SourcePosition } from "./problem.ts";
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
}
type Props = Record<string, unknown>;
const LAZY = Symbol.for("react.lazy");
const MEMO = Symbol.for("react.memo");
const FUNCTIONS = [0, 11, 14, 15];
const CLASS = 1;
/** In React 18, a function got it as its second argument. */
const READS_CONTEXT = [0, 15, CLASS];

/** Set for good by the first element whose component has any of it. Projects without it do not pay for the search. */
let isUsed = false;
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

function meet(given: unknown): void {
  if (isUsed) return;
  for (let type = given as Type | undefined; typeof type === "function" || (typeof type === "object" && type !== null); type = insideOf(type)) {
    if (type.defaultProps !== undefined || type.contextTypes !== undefined || type.$$typeof === LAZY) isUsed = true;
  }
}
const placeOf = (source: SourcePosition | null): string => (source === null ? "" : `${source.file}:${source.line}:${source.column}`);
type Make = (type: unknown, props: Props, ...others: unknown[]) => { props: Props };
function watched(make: Make): Make {
  return (type, ...others) => {
    const element = make(type, ...others);
    if (typeof type !== "string") meet(type);
    return element;
  };
}
// Packages call these directly, so they are replaced where everybody gets them from. Not by a name in quotes: the renderer takes a quoted
// "createElement" for a package that makes elements of the page, and warns about style sheets. It knows only the one of React itself.
type Makers = Record<"jsx" | "jsxs" | "createElement", Make>;
(runtime as unknown as Makers).jsx = watched((runtime as unknown as Makers).jsx);
(runtime as unknown as Makers).jsxs = watched((runtime as unknown as Makers).jsxs);
(React as unknown as Makers).createElement = watched((React as unknown as Makers).createElement);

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
