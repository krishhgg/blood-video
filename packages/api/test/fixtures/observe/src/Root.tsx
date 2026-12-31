import { Component, createContext, createElement, Fragment, type ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";
import { linearTiming, springTiming, TransitionSeries, useTransitionProgress } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { none } from "@remotion/transitions/none";
import { slide } from "@remotion/transitions/slide";
import * as api from "remotion";
import { confirm, confirm2, confirm3 } from "./confirm";
import * as development from "./development";
import { edges, edges2 } from "./edges";
import { type Api, build, observe, plain, timingOf, type Tree } from "./evaluate";
import { far } from "./far";
import { margin } from "./margin";
import * as heldout from "./heldout";
import { colors2, mixed, mixed2, small } from "./small";
import * as springs from "./springs";
import { transitions } from "./transitions";

const { AbsoluteFill, cancelRender, Composition, continueRender, delayRender, Folder, Freeze, Img, Loop, Sequence, Series, Still, Track, useCurrentFrame, useVideoConfig } = api;
const emit = (value: unknown) => console.log(`OBSERVED ${JSON.stringify(value)}`);

/** Runs `report` as soon as the page has been built, before the frame can be taken. */
const useReport = (report: () => void) =>
  useLayoutEffect(() => {
    try {
      report();
    } catch (error) {
      cancelRender(error);
    }
  });

const { springs60, springs50, limits, steady } = springs;
const sets = { development, heldout, confirm, confirm2, confirm3, springs, springs60, springs50, limits, steady, edges, edges2, ...small, mixed, mixed2, colors2, ...transitions, ...far, ...margin };
type SetProps = { set: keyof typeof sets };

/** One case per frame. */
const Values = ({ set }: SetProps) => {
  const index = useCurrentFrame();
  useReport(() => {
    const item = sets[set].cases[index];
    if (item) emit({ index, ...item, outputs: observe({ ...api, linearTiming, springTiming } as unknown as Api, item) });
  });
  return null;
};

const Probe = ({ id }: { id: string }) => {
  const { durationInFrames, width, height } = useVideoConfig();
  return <i id={id}>{JSON.stringify(plain([useCurrentFrame(), durationInFrames, width, height]))}</i>;
};
const AroundRoot = createContext("no value");
const Context = () => <i>{useContext(AroundRoot)}</i>;
const Config = () => <i>{JSON.stringify(plain(useVideoConfig()))}</i>;
const Handles = () => {
  const attempt = (run: () => unknown) => {
    try {
      return plain(run());
    } catch {
      return { error: true };
    }
  };
  const [text] = useState(() => {
    const handle = delayRender("one");
    return JSON.stringify({
      type: typeof handle,
      release: attempt(() => continueRender(handle)),
      again: attempt(() => continueRender(handle)),
      unknown: attempt(() => continueRender(12345)),
      missing: attempt(() => continueRender(undefined as unknown as number)),
      text: attempt(() => continueRender("x" as unknown as number)),
    });
  });
  return <i>{text}</i>;
};
const LoopProbe = ({ id }: { id: string }) => <i id={id}>{JSON.stringify(plain([useCurrentFrame(), useVideoConfig().durationInFrames, Loop.useLoop()]))}</i>;
/** `active` as a function, which data cannot hold. */
const FreezeBelow = ({ below, ...props }: { below: number; frame: number; children: ReactNode }) => <Freeze {...props} active={(frame) => frame < below} />;
const FreezeWhen = ({ value, ...props }: { value: unknown; frame: number; children: ReactNode }) => <Freeze {...props} active={() => value as boolean} />;
const Wrapped = (props: { durationInFrames: number; children: ReactNode }) => <Series.Sequence {...props} />;
const ProgressProbe = ({ id }: { id: string }) => {
  const { durationInFrames, width, height } = useVideoConfig();
  const { entering, exiting, isInTransitionSeries } = useTransitionProgress();
  return <i id={id}>{JSON.stringify(plain([useCurrentFrame(), durationInFrames, width, height, entering, exiting, isInTransitionSeries]))}</i>;
};
/** The documented props of a presentation, and what the hooks give in its place. */
const Shown = ({ children, presentationDirection, presentationProgress, presentationDurationInFrames, passedProps }: { children: ReactNode; presentationDirection: string; presentationProgress: number; presentationDurationInFrames: number; passedProps: object }) => (
  <u>
    <s>{JSON.stringify(plain([presentationDirection, presentationProgress, presentationDurationInFrames, passedProps, useCurrentFrame(), useVideoConfig().durationInFrames]))}</s>
    {children}
  </u>
);
const presentations: Record<string, (options: never) => unknown> = { fade, none, slide, shown: (props) => ({ component: Shown, props }) };
/** A timing or presentation is written as [name, options]. */
const prepare = ({ timing, presentation, ...props }: { timing?: [string]; presentation?: [string, never] }) => ({
  ...props,
  ...(timing ? { timing: timingOf({ Easing: api.Easing, linearTiming, springTiming } as unknown as Api, timing) } : {}),
  ...(presentation ? { presentation: presentations[presentation[0]]!(presentation[1]) } : {}),
});
const Box = ({ id }: { id: string }) => <AbsoluteFill id={id} data-box="" />;
const WrappedScene = (props: { durationInFrames: number; children: ReactNode }) => <TransitionSeries.Sequence {...props} />;
const inTransitions = { Box, ProgressProbe, TransitionSeries, "TransitionSeries.Overlay": TransitionSeries.Overlay, "TransitionSeries.Sequence": TransitionSeries.Sequence, "TransitionSeries.Transition": TransitionSeries.Transition, "#TransitionSeries.Transition": prepare, WrappedScene };
const parts = { ...inTransitions, AbsoluteFill, Config, Context, Folder, Fragment, Freeze, FreezeBelow, FreezeWhen, Handles, Img, Loop, LoopProbe, Probe, Sequence, Series, "Series.Sequence": Series.Sequence, Track, Wrapped };

/** An error counts for its own frame only: the next frame begins again, also in the same tab. */
class Catch extends Component<{ frame: number; children: ReactNode }, { failed: boolean; frame: number }> {
  override state = { failed: false, frame: this.props.frame };
  static getDerivedStateFromError = () => ({ failed: true });
  static getDerivedStateFromProps = ({ frame }: { frame: number }, state: { frame: number }) => (frame === state.frame ? null : { failed: false, frame });
  override render() {
    return this.state.failed ? <b data-error="" /> : this.props.children;
  }
}

const boxOf = (element: Element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return [x, y, width, height];
};
const describe = (element: Element) => ({
  tag: element.tagName.toLowerCase(),
  style: (element as HTMLElement).style.cssText,
  ...(element.hasAttribute("data-box") ? { box: boxOf(element) } : {}),
  attributes: Object.fromEntries([...element.attributes].filter(({ name }) => name !== "style").map(({ name, value }) => [name, value])),
});

const Trees = ({ set }: SetProps) => {
  const frame = useCurrentFrame();
  const root = useRef<HTMLDivElement>(null);
  useReport(() => {
    emit({
      frame,
      trees: [...root.current!.children].map((holder) => {
        if (holder.querySelector("[data-error]")) return { error: true };
        if (set === "drawn" || set === "drawn2") return { text: holder.textContent };
        const elements = [...holder.querySelectorAll("*")];
        return set !== "development" && !(set in small) && !(set in transitions) ? { text: elements.flatMap((e) => (e.tagName === "I" ? [[e.id, e.textContent]] : [])) } : { text: holder.textContent, elements: elements.map(describe) };
      }),
    });
  });
  return (
    <div ref={root}>
      {(sets[set].trees as Tree[]).map((tree, index) => (
        <div key={index}>
          <Catch frame={frame}>{build(createElement, parts, tree) as ReactNode}</Catch>
        </div>
      ))}
    </div>
  );
};

const Classes = () => {
  const root = useRef<HTMLDivElement>(null);
  useReport(() => {
    const kept = [...root.current!.children].map((element) => (element as HTMLElement).style.cssText);
    emit({ classes: development.classes.map((name, index) => [name, kept[index]]) });
  });
  return <div ref={root}>{development.classes.map((name) => <AbsoluteFill key={name} className={name} />)}</div>;
};

const OddProps = (props: Record<string, unknown>) => {
  useReport(() => emit({ props: Object.fromEntries(Object.entries(props).map(([key, value]) => [key, [Object.prototype.toString.call(value), plain(value)]])) }));
  return null;
};

const Settings = () => {
  const { id, width, height, fps, durationInFrames, defaultProps, props } = useVideoConfig();
  const frame = useCurrentFrame();
  useReport(() => emit({ still: { frame, id, width, height, fps, durationInFrames, defaultProps, props } }));
  return null;
};

const size = { width: 64, height: 48, fps: 30 };
export const Root = () => (
  <AroundRoot.Provider value="from around the composition">
    <Composition id="Values" component={Values} {...size} durationInFrames={Math.max(...Object.values(sets).map(({ cases }) => cases.length))} defaultProps={{ set: "development" }} />
    <Composition id="Trees" component={Trees} {...size} durationInFrames={60} defaultProps={{ set: "development" }} />
    <Composition id="Far" component={Trees} {...size} durationInFrames={100_060} defaultProps={{ set: "far1000" }} />
    <Folder name="Outer">
      <Folder name="Inner-1">
        <Still id="Still" component={Settings} width={64} height={48} defaultProps={{ a: 1 }} />
        <Still id="Still-2" component={Settings} width={64} height={48} {...{ fps: 25, durationInFrames: 50 }} />
      </Folder>
    </Folder>
    <Composition id="Classes" component={Classes} {...size} durationInFrames={1} />
    <Composition
      id="OddProps"
      component={OddProps}
      {...size}
      durationInFrames={1}
      defaultProps={{ a: 1, b: undefined, c: null, date: new Date(0), nested: { x: 1, y: undefined }, list: [1, undefined], nan: NaN, file: api.staticFile("a b.png"), call: () => 1, map: new Map([[1, 2]]) }}
    />
  </AroundRoot.Provider>
);
