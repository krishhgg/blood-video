import type { ElementType, Key } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { rememberSource, type Source } from "./sources.ts";

export { Fragment };

export function jsxDEV(type: ElementType, props: object, key: Key | undefined, isStatic: boolean, source?: Source) {
  const element = (isStatic ? jsxs : jsx)(type, props, key);
  if (source) rememberSource(element.props as object, source);
  return element;
}
