import { type ComponentType, createContext, createElement, type ReactNode, useContext, useMemo } from "react";
import { noteRoot, setFrameTime, setPageSize } from "./environment.ts";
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
}

export interface CompositionInfo {
  id: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  /** Props after a round trip through JSON, as the component gets them. */
  defaultProps: Data;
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

function read(props: CompositionProps, source: SourcePosition | null, tag: string): CompositionInfo {
  const diagnostics: Diagnostic[] = [];
  const bad = (message: string, fix: string) => diagnostics.push(problem("badComposition", `<${tag} id="${String(props.id)}">`, message, fix, source));
  const { id, width, height, fps, durationInFrames, component, defaultProps = {} } = props;
  // Docs, composition: "The ID can only contain letters, numbers and `-`."
  if (typeof id !== "string" || !/^[A-Za-z0-9-]+$/.test(id)) bad("the id may only have letters, digits and -", "Change the id.");
  for (const [name, value] of Object.entries({ width, height, durationInFrames })) if (!(Number.isInteger(value) && value > 0)) bad(`${name} must be a whole number above 0, but is ${String(value)}`, `Correct ${name}.`);
  if (durationInFrames > MOST_FRAMES) bad(`durationInFrames must be at most ${MOST_FRAMES}, but is ${durationInFrames}`, "Correct durationInFrames.");
  if (!(Number.isFinite(fps) && fps > 0)) bad(`fps must be a number above 0, but is ${String(fps)}`, "Correct fps.");
  if (component === undefined && !("lazyComponent" in props)) bad("it has no component", "Pass a component.");
  for (const name of ["lazyComponent", "calculateMetadata"]) {
    if ((props as unknown as Data)[name] != null) {
      diagnostics.push(problem("componentProp", `<${tag} ${name}>`, "this prop is not supported yet", name === "lazyComponent" ? "Import the component and pass it as component." : "Pass the final size, duration and props yourself.", source));
    }
  }
  if ((props as unknown as Data)["schema"] != null) diagnostics.push(problem("componentProp", `<${tag} schema>`, "the props are not checked against the schema", "", source, "warning"));
  const lost: string[] = [];
  const copied = portable(defaultProps, "defaultProps", lost) as Data;
  if (lost.length > 0) bad(`these values cannot be passed to a render: ${lost.join(", ")}`, "Use only JSON values and dates in defaultProps.");
  return { id, width, height, fps, durationInFrames, defaultProps: copied, diagnostics };
}

export const Composition = (props: CompositionProps): ReactNode => useComposition(props, sourceOf(props), "Composition");

/** Docs, still: a composition of one frame. Recorded, still: at 1 fps, also if the props say something else. */
export function Still(props: Omit<CompositionProps, "fps" | "durationInFrames">): ReactNode {
  const whole = useMemo(() => ({ ...props, fps: 1, durationInFrames: 1 }), [props]);
  return useComposition(whole, sourceOf(props), "Still");
}

function useComposition(props: CompositionProps, source: SourcePosition | null, tag: string): ReactNode {
  const selected = useContext(Selected);
  const info = useMemo(() => read(props, source, tag), [props, source, tag]);
  if (selected === null) return createElement(LISTED, { info });
  return selected.id === props.id ? createElement(Shown, { info, component: props.component, given: selected.props }) : null;
}

function Shown({ info, component, given }: { info: CompositionInfo; component: AnyComponent; given: Data }): ReactNode {
  const frame = useContext(Playhead);
  const video = useMemo((): VideoConfig => {
    const { diagnostics: _, defaultProps, ...metadata } = info;
    return {
      ...metadata,
      defaultProps,
      props: { ...defaultProps, ...given },
      defaultCodec: null,
      defaultOutName: null,
      defaultVideoImageFormat: null,
      defaultPixelFormat: null,
      defaultProResProfile: null,
      defaultSampleRate: null,
    };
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
  noteRoot();
}
