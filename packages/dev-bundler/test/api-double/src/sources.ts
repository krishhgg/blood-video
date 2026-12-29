export interface Source {
  fileName: string;
  lineNumber: number;
  columnNumber: number;
}

// Keyed by the props object, which React hands to the renderer unchanged. Components never see it.
const sources = new WeakMap<object, Source>();
export const rememberSource = (props: object, source: Source) => void sources.set(props, source);
export const sourceOf = (props: object) => sources.get(props) ?? null;
