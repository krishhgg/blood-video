import type { ElementType, Key } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { rememberSource } from "./sources.ts";

export { Fragment };

interface JsxSource {
  fileName: string;
  lineNumber: number;
  columnNumber: number;
}

/** What `<div />` compiles to. `source` is where it was written, counted from 1. */
export function jsxDEV(type: ElementType, props: object, key: Key | undefined, isStatic: boolean, source?: JsxSource) {
  const element = (isStatic ? jsxs : jsx)(type, props, key);
  if (source) rememberSource(element.props as object, { file: source.fileName, line: source.lineNumber, column: source.columnNumber });
  return element;
}
