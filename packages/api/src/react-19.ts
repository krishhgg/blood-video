// What React 19 took away without an error, so that the picture would be wrong and nobody would know. Projects for React 18 get React 19 here.
// From https://react.dev/blog/2024/04/25/react-19-upgrade-guide, read on 2026-12-29. For the others in its list React throws by itself:
// string refs, module pattern factories and createFactory(). propTypes never changed a picture.
import React from "react";
import runtime from "react/jsx-runtime";
import type { Fiber } from "./motion.ts";
import { addNew, type Diagnostic, note, problem } from "./problem.ts";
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
const FUNCTIONS = [0, 11, 14, 15];
const CLASS = 1;

/** Set for good by the first element whose component has any of it. Projects without it do not pay for the search. */
let isUsed = false;
/** Of each component that was made without its defaults, by the name that React has for it. */
const incomplete = new Map<string, Diagnostic>();

const nameOf = (type: Type): string => String(type.displayName ?? type.name ?? (type.render ? nameOf(type.render) : type.type ? nameOf(type.type as Type) : "a component")) || "a component";
function withoutDefaults(type: Type, props: Props): Diagnostic | null {
  const { defaultProps } = type;
  if (Object(defaultProps) !== defaultProps) return null;
  const names = Object.keys(defaultProps!).filter((name) => props[name] === undefined && defaultProps![name] !== undefined);
  if (names.length === 0) return null;
  return problem("reactRemoved", `<${nameOf(type)}> defaultProps`, `React 19 ignores defaultProps of a function component, so it got no ${names.join(", ")}`, "Use default values in the parameters, such as ({ size = 10 }) =>. If the component is from an npm package, look for a version for React 19.", sourceOf(props));
}
const isClass = (type: Type): boolean => typeof type === "function" && Boolean((type as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent);

function meet(given: unknown, props: Props): void {
  for (let type = given as Type | undefined; typeof type === "function" || (typeof type === "object" && type !== null); type = type.type as Type | undefined) {
    if (type.defaultProps === undefined && type.contextTypes === undefined && type.$$typeof !== LAZY) continue;
    isUsed = true;
    if (isClass(type)) return;
    const found = withoutDefaults(type, props);
    if (found !== null) incomplete.set(String(type.name ?? type.render?.name), found);
  }
}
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
  function visit(fiber: Fiber, given: readonly string[]): void {
    const types = new Set([fiber.elementType, fiber.type]) as Set<Type | null>;
    let inside = given;
    if (FUNCTIONS.includes(fiber.tag)) {
      for (const type of types) {
        const found = type === null ? null : withoutDefaults(type, fiber.memoizedProps);
        if (found !== null) addNew(all, found);
      }
    } else if (fiber.tag === CLASS) {
      const type = fiber.type as Type;
      const lost = Object.keys(type.contextTypes ?? {}).filter((name) => given.includes(name));
      if (lost.length > 0) addNew(all, problem("reactRemoved", `<${nameOf(type)}> contextTypes`, `React 19 no longer has this kind of context, so it got no ${lost.join(", ")}`, "Use createContext() and contextType. If the component is from an npm package, look for a version for React 19.", sourceOf(fiber.memoizedProps)));
      if (type.childContextTypes) inside = [...given, ...Object.keys(type.childContextTypes)];
    }
    for (let child = fiber.child; child !== null; child = child.sibling) visit(child, inside);
  }
  if (isUsed) visit(top, []);
  return all;
}

/** For a component that has thrown. Without a default that is a likely reason, and it is not in the finished tree. */
export function noteThrower(componentStack: string | null | undefined): void {
  const [, name] = /^\s*at (?:new )?([^\s(]+)/.exec(componentStack ?? "") ?? [];
  const found = name === undefined ? undefined : incomplete.get(name);
  if (found) note(found);
}
