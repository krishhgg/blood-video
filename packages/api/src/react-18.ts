// Runs only for a project that has React 18 installed, after setup.ts and before the project. The project gets React 19, and this file
// lets it make the elements that React 18 would have made, where React 19 does something else without an error. docs/react-18.md has
// the list. What cannot be seen here, such as the defaultProps of a lazy component, react-19.ts still reports in the finished tree.
import React from "react";
import runtime from "react/jsx-runtime";

type Props = Record<string, unknown>;
interface Type {
  $$typeof?: symbol;
  /** Of memo(): the component inside. */
  type?: unknown;
  defaultProps?: Props;
  Consumer?: unknown;
}
const MEMO = Symbol.for("react.memo");
const CONTEXT = Symbol.for("react.context");
/** A project can make a circle of components that have each other inside. */
const DEEPEST = 10;

/** The value of React 18 for a prop that is not given, also for a component inside memo(). */
function defaultsOf(type: unknown): Props | null {
  let all: Props | null = null;
  for (let deep = 0, one = type as Type | null | undefined; deep < DEEPEST && (typeof one === "function" || (typeof one === "object" && one !== null)); deep++) {
    if (one.defaultProps !== undefined && Object(one.defaultProps) === one.defaultProps) all = { ...(one.defaultProps as Props), ...(all ?? {}) };
    if (one.$$typeof !== MEMO) break;
    one = one.type as Type;
  }
  return all;
}

function withDefaults(type: unknown, props: Props | null | undefined): Props | null | undefined {
  const defaults = defaultsOf(type);
  if (defaults === null) return props;
  const filled = { ...props };
  for (const name of Object.keys(defaults)) if (filled[name] === undefined) filled[name] = defaults[name];
  return filled;
}

/** React 18 draws nothing for a bigint. The same value if there is none. */
function withoutBigints(child: unknown): unknown {
  if (typeof child === "bigint") return null;
  if (!Array.isArray(child)) return child;
  const all = child.map(withoutBigints);
  return all.some((one, index) => one !== child[index]) ? all : child;
}

/** In React 18, a context is its own consumer. In React 19 it is its provider, and that one never has a function inside. */
const isReader = (type: unknown, props: Props | null | undefined, child: unknown): boolean =>
  typeof child === "function" && (type as Type | null)?.$$typeof === CONTEXT && !Object.hasOwn(props ?? {}, "value");

type Make = (type: unknown, props: Props | null | undefined, ...others: unknown[]) => unknown;
type Makers = { createElement: Make; cloneElement: Make };
const jsxRuntime = runtime as unknown as { jsx: Make; jsxs: Make };
const drawsChildren = (type: unknown) => typeof type === "string" || type === React.Fragment;

for (const name of ["jsx", "jsxs"] as const) {
  const make = jsxRuntime[name];
  jsxRuntime[name] = (type, props, key) => {
    if (isReader(type, props, props?.["children"])) return make((type as Type).Consumer, props, key);
    if (!drawsChildren(type)) return make(type, withDefaults(type, props), key);
    const children = withoutBigints(props?.["children"]);
    return make(type, children === props?.["children"] ? props : { ...props, children }, key);
  };
}

// Always as React.createElement: the renderer takes any other one for a package that makes elements of the page, and warns about style sheets.
const make = (React as unknown as Makers).createElement;
(React as unknown as Makers).createElement = (type, props, ...children) => {
  if (isReader(type, props, children.length > 0 ? children[0] : props?.["children"])) return make((type as Type).Consumer, props, ...children);
  if (!drawsChildren(type)) return make(type, withDefaults(type, props), ...children);
  const given = props?.["children"];
  const drawn = withoutBigints(given);
  return make(type, drawn === given ? props : { ...props, children: drawn }, ...children.map(withoutBigints));
};

const { cloneElement } = React as unknown as Makers;
(React as unknown as Makers).cloneElement = (element, props, ...children) => {
  const type = (element as { type?: unknown } | null)?.type;
  if (drawsChildren(type)) return cloneElement(element, props, ...children.map(withoutBigints));
  // Only what is given as undefined gets the default. The element has the others already.
  const defaults = Object.keys(props ?? {}).some((name) => props![name] === undefined) ? defaultsOf(type) : null;
  if (defaults === null) return cloneElement(element, props, ...children);
  return cloneElement(element, Object.fromEntries(Object.entries(props!).map(([name, value]) => [name, value === undefined && name in defaults ? defaults[name] : value])), ...children);
};
