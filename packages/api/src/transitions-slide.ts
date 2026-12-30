import { createElement, Fragment, type ReactNode } from "react";
import { type Diagnostic, problem } from "./problem.ts";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "./transitions.ts";
import { around, type ContainerStyles } from "./transitions-none.ts";
import { type HostNode, HostText, PROBLEM } from "./tree.ts";

export type SlideDirection = "from-left" | "from-right" | "from-top" | "from-bottom";
export type SlideProps = ContainerStyles & { direction?: SlideDirection };

const WAYS: Record<SlideDirection, [move: string, sign: 1 | -1]> = { "from-left": ["translateX", 1], "from-right": ["translateX", -1], "from-top": ["translateY", 1], "from-bottom": ["translateY", -1] };

/** Of Tailwind. What they set, and "auto" if the name ends with it. */
const CLASSES: readonly [RegExp, readonly string[]][] = [
  [/^-?inset-(?![xy]-)/, ["top", "right", "bottom", "left"]],
  [/^-?inset-x-/, ["left", "right"]],
  [/^-?inset-y-/, ["top", "bottom"]],
  [/^-?left-/, ["left"]],
  [/^-?right-/, ["right"]],
  [/^-?top-/, ["top"]],
  [/^-?bottom-/, ["bottom"]],
  [/^(w|size)-full$/, ["width"]],
  [/^(h|size)-full$/, ["height"]],
  [/^-?m[trblxyse]?-/, ["margin"]],
  [/^max-[wh]-/, ["max-width"]],
];
/** Shorthands of `inset`, with the sides in the order of their values. */
const SIDES: Record<string, readonly string[]> = { inset: ["top", "right", "bottom", "left"], "inset-block": ["top", "bottom"], "inset-inline": ["left", "right"] };
/** Missing values are those of the side before or opposite, as in CSS. The brackets of calc() can have spaces in them. */
function sidesOf(name: string, value: string): [side: string, value: string][] {
  const sides = SIDES[name];
  if (sides === undefined) return [[name, value]];
  const values = value.trim().match(/(?:[^\s(]|\((?:[^()]|\([^()]*\))*\))+/g) ?? [];
  return sides.map((side, at) => [side, values[at] ?? values[at - 2] ?? values[0] ?? "auto"]);
}

/** "placed": its own style says where it is in both directions. "full": as large as the scene. Both are at the same place in a centered element. */
function placeOf(node: HostNode): "nothing" | "placed" | "full" | "moves" {
  if (node instanceof HostText) return node.text.trim() === "" ? "nothing" : "moves";
  if (node.tag === PROBLEM) return "nothing";
  const { className, style } = node.content;
  const has = new Map<string, string>();
  for (const name of className.split(/\s+/)) {
    if (name === "absolute" || name === "fixed") has.set("position", name);
    for (const [pattern, names] of CLASSES) if (pattern.test(name)) for (const one of names) has.set(one, name.endsWith("-auto") ? "auto" : "100%");
  }
  // After the classes, because a style of the element itself wins over them.
  for (const [at, name] of style.names.entries()) for (const [one, value] of sidesOf(name, style.values[at]!)) has.set(one, value);
  if (has.get("display") === "none") return "nothing";
  const isSet = (name: string) => (has.get(name) ?? "auto") !== "auto";
  if (/^(absolute|fixed)$/.test(has.get("position") ?? "")) return (isSet("left") || isSet("right")) && (isSet("top") || isSet("bottom")) ? "placed" : "moves";
  const full = has.get("width") === "100%" && has.get("height") === "100%" && ![...has.keys()].some((name) => /^(margin|max-|padding|border)/.test(name));
  return full ? "full" : "moves";
}
/** Recorded, slides: Remotion centers what is in the element that slides. We do not, so say so where that can be seen. */
function check(nodes: readonly HostNode[]): Diagnostic | null {
  const inFlow = nodes.filter((node) => /full|moves/.test(placeOf(node)));
  const moved = inFlow.find((node) => placeOf(node) === "moves") ?? inFlow[1];
  if (moved === undefined) return null;
  const fix = 'Put it into an <AbsoluteFill>, or give slide() an enterStyle and an exitStyle with { justifyContent: "center", alignItems: "center" }.';
  return problem("apiPart", "slide()", "Remotion shows what is in a sliding scene in its middle, but we do not, so the picture may differ", fix, moved instanceof HostText ? null : moved.source, "warning");
}
const CHECK = createElement(PROBLEM, { check });

/**
 * Docs, transitions/presentations/slide: "the entering slide pushes out the exiting slide", and `direction` is where it comes from. The
 * rule is made from that sentence alone: both scenes move in the direction of the push, each by its own size. So two scenes of the same
 * size, without other transforms, always touch.
 */
function Slide(props: TransitionPresentationComponentProps<SlideProps>): ReactNode {
  const { presentationDirection, presentationProgress, passedProps, children } = props;
  const { direction = "from-left" } = passedProps;
  if (!Object.hasOwn(WAYS, direction)) throw new Error(`slide() goes ${Object.keys(WAYS).join(", ")}, but not ${JSON.stringify(direction)}`);
  const [move, sign] = WAYS[direction];
  const pushed = presentationProgress * 100;
  const style = presentationDirection === "entering" ? passedProps.enterStyle : passedProps.exitStyle;
  const centered = style?.justifyContent === "center" && style.alignItems === "center";
  const content = createElement(Fragment, null, children, centered ? null : CHECK);
  return around({ ...props, children: content }, { transform: `${move}(${sign * (presentationDirection === "entering" ? pushed - 100 : pushed)}%)` });
}
export const slide = (props: SlideProps = {}): TransitionPresentation<SlideProps> => ({ component: Slide, props });
