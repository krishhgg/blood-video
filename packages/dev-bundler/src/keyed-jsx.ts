// `<p {...props} key="k" />` is the one kind of JSX that esbuild turns into React.createElement(), as React asks,
// and it leaves out the position. The source map still has it: only JSX maps such a call to a "<".
import { SourceMap, type SourceMapPayload } from "node:module";

const PLACEHOLDER = '"blood-video:positions"';

/** Part of every bundle. The name is long so that nothing else has it. */
export const KEYED_JSX = `import { jsxDEV } from "react/jsx-dev-runtime";
function bloodVideoKeyedJsx(index, type, { key, ...props }, ...children) {
  const [fileName, lineNumber, columnNumber] = bloodVideoKeyedJsx.positions[index];
  if (children.length > 0) props.children = children.length === 1 ? children[0] : children;
  for (const name in type?.defaultProps) if (props[name] === undefined) props[name] = type.defaultProps[name];
  return jsxDEV(type, props, key, children.length > 1, { fileName, lineNumber, columnNumber });
}
bloodVideoKeyedJsx.positions = ${PLACEHOLDER};
`;

/** Sends those calls through our JSX runtime. Each replacement has the length of the original, so the map stays right. */
export function addKeyedPositions(script: string, mapText: string): string {
  const payload = JSON.parse(mapText) as SourceMapPayload;
  const map = new SourceMap(payload);
  const sources = new Map(payload.sources.map((name, index) => [name, payload.sourcesContent[index]?.split("\n")]));
  const positions: [string, number, number][] = [];
  const lines = script.split("\n").map((text, line) =>
    text.replace(/(\/\* @__PURE__ \*\/ )?\(0, \w+\.createElement\)\(/g, (call, pure: string | undefined, column: number) => {
      const start = column + (pure?.length ?? 0);
      const entry = map.findEntry(line, start);
      if (!("originalSource" in entry) || entry.generatedLine !== line || entry.generatedColumn < column || entry.generatedColumn > start) return call;
      const { originalSource, originalLine, originalColumn } = entry;
      if (sources.get(originalSource)?.[originalLine]?.[originalColumn] !== "<") return call;
      positions.push([originalSource, originalLine + 1, originalColumn + 1]);
      return `bloodVideoKeyedJsx(${positions.length - 1}, `.padEnd(call.length);
    }),
  );
  return lines.join("\n").replace(PLACEHOLDER, () => JSON.stringify(positions));
}
