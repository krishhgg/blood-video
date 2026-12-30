import { createElement, type CSSProperties, type ReactNode, type Ref } from "react";
import { problem } from "./problem.ts";
import { rememberSource, sourceOf } from "./sources.ts";
import { report, splitProps, Timed, type TimingProps } from "./timeline.ts";

/** A host element that counts as written where the user wrote `owner`. */
function host(tag: string, props: Record<string, unknown>, owner: object): ReactNode {
  const element = createElement(tag, props);
  rememberSource(element.props, sourceOf(owner));
  return element;
}

// Recorded, development: a class that looks like Tailwind's switches off the inline style that would override it, whatever its variant.
const SIDES = ["top", "left", "right", "bottom"];
const DISPLAY = ["block", "inline-block", "inline", "flex", "inline-flex", "grid", "inline-grid", "contents", "flow-root", "list-item", "hidden"];
const CLASS_STYLES: readonly [RegExp, readonly string[]][] = [
  [/^inset-/, SIDES],
  ...SIDES.map((side): [RegExp, string[]] => [new RegExp(`^${side}-`), [side]]),
  [/^w-/, ["width"]],
  [/^h-/, ["height"]],
  [/^flex-(row|col)(-reverse)?$/, ["flexDirection"]],
  [new RegExp(`^(${DISPLAY.join("|")})$`), ["display"]],
];

function fillStyle(base: Record<string, unknown>, className: unknown, style: CSSProperties | undefined): Record<string, unknown> {
  const styles = { ...base };
  if (typeof className === "string") {
    for (const name of className.split(/\s+/)) {
      const utility = name.slice(name.lastIndexOf(":") + 1).replace(/^!/, "");
      for (const [pattern, properties] of CLASS_STYLES) if (pattern.test(utility)) for (const property of properties) delete styles[property];
    }
  }
  return { ...styles, ...style };
}

// Docs, absolute-fill, and recorded, development.
const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%", display: "flex" };

export interface SequenceProps extends TimingProps {
  children?: ReactNode;
  layout?: "absolute-fill" | "none";
  style?: CSSProperties;
  className?: string;
  width?: number;
  height?: number;
  ref?: Ref<unknown>;
}

export function Sequence(props: SequenceProps): ReactNode {
  const { timing, rest, problems } = splitProps("Sequence", props, sourceOf(props));
  const { children, layout = "absolute-fill", style, className, width, height, ref } = rest as SequenceProps;
  let content: ReactNode;
  if (layout === "none") {
    if (style !== undefined) throw new Error('A <Sequence layout="none"> has no element of its own, so it cannot have a style.');
    content = children;
  } else if (layout === "absolute-fill") {
    // Recorded, development: unlike AbsoluteFill, this one has no flex-direction.
    const base = { ...FILL, width: width ?? FILL.width, height: height ?? FILL.height };
    content = host("div", { style: fillStyle(base, className, style), className, ref, children }, props);
  } else throw new Error(`The layout of a <Sequence> is "absolute-fill" or "none", but got ${String(layout)}`);
  return [createElement(Timed, { key: "timed", timing: timing ?? {}, width, height }, content), ...problems];
}

export interface AbsoluteFillProps extends TimingProps {
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  ref?: Ref<unknown>;
  [attribute: string]: unknown;
}

export function AbsoluteFill(props: AbsoluteFillProps): ReactNode {
  const { timing, rest, problems } = splitProps("AbsoluteFill", props, sourceOf(props));
  const element = host("div", { ...rest, style: fillStyle({ ...FILL, flexDirection: "column" }, rest["className"], rest["style"] as CSSProperties) }, props);
  return timedElement(element, timing, problems);
}

function timedElement(element: ReactNode, timing: TimingProps | null, problems: ReactNode[]): ReactNode {
  if (timing === null && problems.length === 0) return element;
  return [createElement(Timed, { key: "timed", timing: timing ?? {} }, element), ...problems];
}

// Docs, img: these props. How a browser loads the picture. The renderer reads the file itself and reports one that it cannot read.
const IMAGE_LOADING = ["maxRetries", "pauseWhenLoading", "delayRenderRetries", "delayRenderTimeoutInMilliseconds", "onError", "onImageError", "effectsOutputSize"];

export interface ImgProps extends TimingProps {
  src: string;
  style?: CSSProperties;
  ref?: Ref<unknown>;
  [attribute: string]: unknown;
}

export function Img(props: ImgProps): ReactNode {
  const source = sourceOf(props);
  const { timing, rest, problems } = splitProps("Img", props, source);
  if (typeof rest["src"] !== "string" || rest["src"] === "") throw new Error('<Img> needs a "src".');
  const { effects, ...attributes } = rest;
  for (const name of IMAGE_LOADING) delete attributes[name];
  if (effects != null && !(Array.isArray(effects) && effects.length === 0)) problems.push(report(problem("componentProp", "<Img effects>", "effects are not supported", "Remove them, or apply them to the image file.", source), "effects"));
  return timedElement(host("img", attributes, props), timing, problems);
}

/**
 * Draws nothing, and is reported with the address of its file. The host decides what that means: a folder of pictures has no place
 * for a sound, but a video without it would be wrong. Only the host knows whether the file is there.
 */
export function Audio(props: object): ReactNode {
  const { src, muted } = props as { src?: unknown; muted?: unknown };
  if (typeof src !== "string" || src === "") return report(problem("audio", "Audio", 'it needs a "src"', "Give it the address of a sound file.", sourceOf(props)));
  if (muted === true) return null;
  // The whole file can be in such an address.
  const address = src.startsWith("data:") ? "data:" : src;
  return report(problem("audio", `<Audio src="${address}">`, "sound is not supported yet", "Remove it, and add the sound to the finished video with another program.", sourceOf(props)));
}
