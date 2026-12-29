import { Component, createContext, createElement, type ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";
import * as api from "remotion";
import { confirm, confirm2, confirm3 } from "./confirm";
import * as development from "./development";
import { edges, edges2 } from "./edges";
import { type Api, build, observe, plain, type Tree } from "./evaluate";
import { far } from "./far";
import { margin } from "./margin";
import * as heldout from "./heldout";
import * as springs from "./springs";

const { AbsoluteFill, cancelRender, Composition, continueRender, delayRender, Img, Sequence, useCurrentFrame, useVideoConfig } = api;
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
const sets = { development, heldout, confirm, confirm2, confirm3, springs, springs60, springs50, limits, steady, edges, edges2, ...far, ...margin };
type SetProps = { set: keyof typeof sets };

/** One case per frame. */
const Values = ({ set }: SetProps) => {
  const index = useCurrentFrame();
  useReport(() => {
    const item = sets[set].cases[index];
    if (item) emit({ index, ...item, outputs: observe(api as unknown as Api, item) });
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
const parts = { AbsoluteFill, Config, Context, Handles, Img, Probe, Sequence };

class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() {
    return this.state.failed ? <b data-error="" /> : this.props.children;
  }
}

const describe = (element: Element) => ({
  tag: element.tagName.toLowerCase(),
  style: (element as HTMLElement).style.cssText,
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
        const elements = [...holder.querySelectorAll("*")];
        return set !== "development" ? { text: elements.flatMap((e) => (e.tagName === "I" ? [[e.id, e.textContent]] : [])) } : { text: holder.textContent, elements: elements.map(describe) };
      }),
    });
  });
  return (
    <div ref={root}>
      {(sets[set].trees as Tree[]).map((tree, index) => (
        <div key={index}>
          <Catch>{build(createElement, parts, tree) as ReactNode}</Catch>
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

const size = { width: 64, height: 48, fps: 30 };
export const Root = () => (
  <AroundRoot.Provider value="from around the composition">
    <Composition id="Values" component={Values} {...size} durationInFrames={Math.max(...Object.values(sets).map(({ cases }) => cases.length))} defaultProps={{ set: "development" }} />
    <Composition id="Trees" component={Trees} {...size} durationInFrames={60} defaultProps={{ set: "development" }} />
    <Composition id="Far" component={Trees} {...size} durationInFrames={100_060} defaultProps={{ set: "far1000" }} />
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
