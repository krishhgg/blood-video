import { type ComponentType, createContext, createElement, type ReactNode, useContext, useMemo } from "react";
import { setFrameTime, setPageSize } from "./environment.ts";
import { type Asked, correct, metadataFor, NO_DEFAULTS, type Numbers, propsOf, shown } from "./metadata.ts";
import { type Diagnostic, problem, type SourcePosition } from "./problem.ts";
import { sourceOf } from "./sources.ts";
import { Clock, report, Video, type VideoConfig } from "./timeline.ts";
import { LISTED, STAGE } from "./tree.ts";

/** SceneOps has 32 bits for the number of a frame. */
const MOST_FRAMES = 4294967296;

type Data = Record<string, unknown>;

// Any component: its props cannot be checked against defaultProps here, and projects have Remotion's own types for that.
type AnyComponent = ComponentType<any>;

export interface CompositionProps {
  id: string;
  component: AnyComponent;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  defaultProps?: Data;
  /** Docs, calculate-metadata. */
  calculateMetadata?: (options: any) => unknown;
}

export interface CompositionInfo {
  id: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  /** Props after a round trip through JSON, as the component gets them. */
  defaultProps: Data;
  /** Only if it has calculateMetadata() and nobody has asked for the result. Then the numbers above may be missing or wrong. */
  calculates?: true;
  /** All finished values, for bloodVideo.metadata. Only for the composition that the list was asked for. */
  metadata?: string;
  /** What stops this composition from being rendered. */
  diagnostics: Diagnostic[];
}

/** The composition to show, or null to list them all. */
export const Selected = createContext<{ id: string; props: Data } | null>(null);
/** The frame to show, for the selected composition only. */
export const Playhead = createContext(0);

/** Copies what survives a render in several workers. Reports the rest, which would arrive as something else. */
function portable(value: unknown, path: string, lost: string[]): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean" || value === undefined) return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : void lost.push(`${path} (${value})`);
  if (Array.isArray(value)) return value.map((item, index) => portable(item, `${path}[${index}]`, lost) ?? null);
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value) as null)) {
    return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => (item === undefined ? [] : [[key, portable(item, `${path}.${key}`, lost)]])));
  }
  lost.push(`${path} (${typeof value === "object" ? (value.constructor?.name ?? "object") : typeof value})`);
  return undefined;
}

function checkNumbers({ width, height, fps, durationInFrames }: Numbers, bad: (message: string, fix: string) => void): void {
  for (const [name, value] of Object.entries({ width, height, durationInFrames })) if (!(Number.isInteger(value) && value > 0)) bad(`${name} must be a whole number above 0, but is ${shown(value)}`, correct(name, value));
  if (typeof durationInFrames === "number" && durationInFrames > MOST_FRAMES) bad(`durationInFrames must be at most ${MOST_FRAMES}, but is ${durationInFrames}`, "Correct durationInFrames.");
  if (!(Number.isFinite(fps) && fps > 0)) bad(`fps must be a number above 0, but is ${shown(fps)}`, correct("fps", fps));
}

type ToAsk = Omit<Asked, "inputProps" | "overrides">;
const calculations = new WeakMap<CompositionInfo, ToAsk>();
/** What the finished values of a composition in the list are made from. */
export const calculationOf = (info: CompositionInfo): ToAsk | undefined => calculations.get(info);

function read(props: CompositionProps, source: SourcePosition | null, tag: string, isList: boolean): CompositionInfo {
  const diagnostics: Diagnostic[] = [];
  const bad = (message: string, fix: string) => diagnostics.push(problem("badComposition", `<${tag} id="${String(props.id)}">`, message, fix, source));
  const { id, component, defaultProps = {}, calculateMetadata = null } = props;
  const calculated = isList ? null : metadataFor(id);
  const { width, height, fps, durationInFrames } = calculated ?? props;
  const numbers: Numbers = { width, height, fps, durationInFrames };
  // Docs, composition: "The ID can only contain letters, numbers and `-`."
  if (typeof id !== "string" || !/^[A-Za-z0-9-]+$/.test(id)) bad("the id may only have letters, digits and -", "Change the id.");
  // Docs, calculate-metadata: what it returns wins over these, so only the result has to be right.
  if (calculateMetadata === null || calculated !== null) checkNumbers(numbers, bad);
  if (component === undefined && !("lazyComponent" in props)) bad("it has no component", "Pass a component.");
  if ((props as unknown as Data)["lazyComponent"] != null) diagnostics.push(problem("componentProp", `<${tag} lazyComponent>`, "this prop is not supported yet", "Import the component and pass it as component.", source));
  if (calculateMetadata !== null && typeof calculateMetadata !== "function") bad(`calculateMetadata must be a function, but is ${typeof calculateMetadata}`, "Pass a function.");
  else if (calculateMetadata !== null && !isList && calculated === null) {
    diagnostics.push(problem("componentProp", `<${tag} calculateMetadata>`, "the renderer has not run it before this frame", "Render with a version that supports it, or pass the final size, duration and props yourself.", source));
  }
  if ((props as unknown as Data)["schema"] != null) diagnostics.push(problem("componentProp", `<${tag} schema>`, "the props are not checked against the schema", "", source, "warning"));
  const lost: string[] = [];
  const copied = portable(defaultProps, "defaultProps", lost) as Data;
  if (lost.length > 0) bad(`these values cannot be passed to a render: ${lost.join(", ")}`, "Use only JSON values and dates in defaultProps.");
  const info: CompositionInfo = { id, ...numbers, defaultProps: copied, ...(isList && calculateMetadata !== null && { calculates: true }), diagnostics };
  if (isList) calculations.set(info, { id, tag, source, numbers, calculate: calculateMetadata, defaultProps: copied, check: checkNumbers });
  return info;
}

export const Composition = (props: CompositionProps): ReactNode => useComposition(props, sourceOf(props), "Composition");

/** Docs, still: a composition of one frame. Recorded, still: at 1 fps, also if the props say something else. */
export function Still(props: Omit<CompositionProps, "fps" | "durationInFrames">): ReactNode {
  const whole = useMemo(() => ({ ...props, fps: 1, durationInFrames: 1 }), [props]);
  return useComposition(whole, sourceOf(props), "Still");
}

function useComposition(props: CompositionProps, source: SourcePosition | null, tag: string): ReactNode {
  const selected = useContext(Selected);
  const info = useMemo(() => read(props, source, tag, selected === null), [props, source, tag, selected]);
  if (selected === null) return createElement(LISTED, { info });
  return selected.id === props.id ? createElement(Shown, { info, component: props.component, given: selected.props }) : null;
}

function Shown({ info, component, given }: { info: CompositionInfo; component: AnyComponent; given: Data }): ReactNode {
  const frame = useContext(Playhead);
  const video = useMemo((): VideoConfig => {
    const { id, width, height, fps, durationInFrames, defaultProps } = info;
    const calculated = metadataFor(id);
    const props = (calculated && propsOf(calculated)) ?? { ...defaultProps, ...given };
    return { id, width, height, fps, durationInFrames, defaultProps, props, ...NO_DEFAULTS, ...calculated?.defaults };
  }, [info, given]);
  // The same element every time, so only components that read the frame are evaluated again.
  const content = useMemo(() => (component === undefined ? null : createElement(component, video.props)), [component, video]);
  const problems = info.diagnostics.map((found, index) => report(found, `problem ${index}`));
  const works = !info.diagnostics.some(({ severity }) => severity === "error");
  if (works) {
    setFrameTime((frame * 1000) / info.fps);
    setPageSize(info);
  }
  // The stage says which frame it shows, because React keeps the old one while a component is loading.
  return createElement(STAGE, { info, frame }, ...problems, works && createElement(Video.Provider, { value: video }, createElement(Clock.Provider, { value: { at: frame, start: 0, own: 0, last: info.durationInFrames - 1 } }, content)));
}

/** Docs, folder: it only sorts the list in the Studio. */
export function Folder({ name, children }: { name: string; children?: ReactNode }): ReactNode {
  if (typeof name !== "string" || !/^[a-zA-Z0-9\u4E00-\u9FFF-]+$/.test(name)) throw new Error(`The name of a <Folder> may only have letters, digits, - and Chinese characters, but is ${JSON.stringify(name)}`);
  return children;
}

let root: ComponentType | null = null;
export const rootComponent = (): ComponentType | null => root;

export function registerRoot(component: ComponentType): void {
  if (typeof component !== "function" && (typeof component !== "object" || component === null)) throw new TypeError("registerRoot() needs a component.");
  if (root !== null) throw new Error("registerRoot() was called more than once.");
  root = component;
}
