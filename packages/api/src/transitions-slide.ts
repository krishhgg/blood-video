import { createElement, Fragment, type ReactNode, useMemo } from "react";
import { trimmed, wordsIn } from "./css-text.ts";
import { type Diagnostic, problem } from "./problem.ts";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "./transitions.ts";
import { around, type ContainerStyles } from "./transitions-none.ts";
import { useVideoConfig } from "./timeline.ts";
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
  const values = value.match(/(?:[^\t\n\f\r (]|\((?:[^()]|\([^()]*\))*\))+/g) ?? [];
  return sides.map((side, at) => [side, values[at] ?? values[at - 2] ?? values[0] ?? "auto"]);
}

/** "placed": its own style says where it is in both directions. "full": as large as the scene. Both are at the same place in a centered element. */
function placeOf(node: HostNode): "nothing" | "placed" | "full" | "moves" {
  if (node instanceof HostText) return trimmed(node.text) === "" ? "nothing" : "moves";
  if (node.tag === PROBLEM) return "nothing";
  const { className, style } = node.content;
  const has = new Map<string, string>();
  for (const name of wordsIn(className)) {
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
/** What is not in the middle, but would be in Remotion. Null if nothing is seen to differ. */
function offCenter(nodes: readonly HostNode[]): HostNode | null {
  const inFlow = nodes.filter((node) => /full|moves/.test(placeOf(node)));
  return inFlow.find((node) => placeOf(node) === "moves") ?? inFlow[1] ?? null;
}
const CENTER = 'Put it into an <AbsoluteFill>, or give slide() an enterStyle and an exitStyle with { justifyContent: "center", alignItems: "center" }.';
/**
 * Recorded, slides: Remotion centers what is in the element that slides, and we do not. And the scene that leaves is 0.01% of its size away
 * from ours, in the frames before the slide too. `away` says how far that is. It is null for the scene that enters, which is at the same place. `paints` is
 * true if the element that slides may show something itself, such as a background, also without a scene in it.
 */
const checkFor = (centered: boolean, away: string | null, paints: boolean) => (nodes: readonly HostNode[]): Diagnostic | null => {
  const moved = centered ? null : offCenter(nodes);
  if (moved === null && (away === null || (!paints && nodes.every((node) => placeOf(node) === "nothing")))) return null;
  const messages = [
    away !== null && `the scene that leaves can be 0.01% of its size away from its place in Remotion, which is ${away}. A hard edge can look a little different in every frame of the slide. The scene that enters is where it is in Remotion`,
    moved !== null && "Remotion shows what is in a sliding scene in its middle, but we do not, so the picture may differ",
  ];
  const fixes = [away !== null && "If each pixel counts, use another presentation, such as fade().", moved !== null && CENTER];
  const texts = (list: (string | false)[], between: string) => list.filter((text) => text !== false).join(between);
  return problem("apiPart", "slide()", texts(messages, ". And "), texts(fixes, " "), moved === null || moved instanceof HostText ? null : moved.source, "warning");
};

/** These alone never show anything. Any other style may, and nobody looks closer. */
const NEVER_PAINT = ["justifyContent", "alignItems"];
/** Of the element that slides, in pixels: what its own style says, or as large as the composition. */
const sizeOf = (own: unknown, whole: number): number => (typeof own === "number" && own > 0 ? own : whole);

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
  const { width, height } = useVideoConfig();
  // An own transform replaces ours, so then the place is that of the project.
  const [size, side] = move === "translateX" ? [sizeOf(style?.width, width), "wide"] : [sizeOf(style?.height, height), "high"];
  const away = presentationDirection === "entering" || style?.transform !== undefined ? null : `${Number((size / 10_000).toPrecision(2))} px for a scene that is ${size} px ${side}`;
  const paints = Object.keys(style ?? {}).some((name) => !NEVER_PAINT.includes(name));
  const check = useMemo(() => checkFor(centered, away, paints), [centered, away, paints]);
  const content = createElement(Fragment, null, children, createElement(PROBLEM, { check }));
  return around({ ...props, children: content }, { transform: `${move}(${sign * (presentationDirection === "entering" ? pushed - 100 : pushed)}%)` });
}
export const slide = (props: SlideProps = {}): TransitionPresentation<SlideProps> => ({ component: Slide, props });
