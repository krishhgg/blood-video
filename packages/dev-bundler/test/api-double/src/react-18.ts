import React, { type ReactNode } from "react";
import runtime from "react/jsx-runtime";

/** Marks every element that is made after this file ran, however the code reaches React. The real one is in packages/api. */
const marked = (make: (type: unknown, props: object | null, ...rest: never[]) => ReactNode) =>
  (type: unknown, props: object | null, ...rest: never[]) => make(type, typeof type === "string" ? { ...props, title: "seen" } : props, ...rest);

Object.assign(React, { createElement: marked(React.createElement as never) });
Object.assign(runtime, { jsx: marked(runtime.jsx as never), jsxs: marked(runtime.jsxs as never) });
