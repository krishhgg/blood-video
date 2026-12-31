// `<p {...props} key="k" />` is the one kind of JSX that esbuild turns into React.createElement(), as React asks,
// and it leaves out the position. The source map still has it: esbuild maps each of these calls to the "<" of its element.
// It also marks them as pure, unless it is told to ignore such marks.
import { SourceMap, type SourceMapPayload } from "node:module";
import { sourcePath } from "./source-map.ts";

const PLACEHOLDER = 'bloodVideoKeyedJsx.positions = "blood-video:positions";';

/** A variable around the whole bundle. The name is long so that nothing else has it. */
export const KEYED_JSX_NAME = "bloodVideoKeyedJsx";

/** Part of every bundle. */
export const KEYED_JSX = `import { jsxDEV } from "react/jsx-dev-runtime";
bloodVideoKeyedJsx = function (index, type, { key, ...props }, ...children) {
  const [fileName, lineNumber, columnNumber] = bloodVideoKeyedJsx.positions[index];
  if (children.length > 0) props.children = children.length === 1 ? children[0] : children;
  for (const name in type?.defaultProps) if (props[name] === undefined) props[name] = type.defaultProps[name];
  return jsxDEV(type, props, key, children.length > 1, { fileName, lineNumber, columnNumber });
};
${PLACEHOLDER}
`;

/** Sends those calls through our JSX runtime. Each replacement has the length of the original, so the map stays right. */
export function addKeyedPositions(script: string, mapText: string, nameOf: (path: string) => string): string {
  const payload = JSON.parse(mapText) as SourceMapPayload;
  const map = new SourceMap(payload);
  const sources = new Map(payload.sources.map((name, index) => [name, payload.sourcesContent[index]?.split("\n")]));
  const positions: [string, number, number][] = [];
  const lines = script.split("\n").map((text, line) =>
    text.replace(/(\/\* @__PURE__ \*\/ )?\(0, \w+\.createElement\)\(/g, (call, _mark, column: number) => {
      // The entry starts at the mark. Without a mark, it starts at the name after "(0, ".
      const entry = map.findEntry(line, column + call.indexOf("(0, ") + 4);
      if (!("originalSource" in entry)) return call;
      const { originalSource, originalLine, originalColumn } = entry;
      // A call that the user wrote maps to its own name.
      if (sources.get(originalSource)?.[originalLine]?.[originalColumn] !== "<") return call;
      positions.push([nameOf(sourcePath(originalSource) ?? originalSource), originalLine + 1, originalColumn + 1]);
      return `bloodVideoKeyedJsx(${positions.length - 1}, `.padEnd(call.length);
    }),
  );
  return lines.join("\n").replace(PLACEHOLDER, () => `bloodVideoKeyedJsx.positions = ${JSON.stringify(positions)};`);
}
