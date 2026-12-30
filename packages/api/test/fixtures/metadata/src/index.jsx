import { Composition, continueRender, delayRender, getInputProps, registerRoot, Still, useCurrentFrame, useVideoConfig } from "remotion";

/** A date, a Map or a Set as text, so that a test can see which of them arrived. */
const plain = (value) => {
  if (value instanceof Date) return `date ${value.getTime()}`;
  if (value instanceof Map) return ["map", ...[...value].map(plain)];
  if (value instanceof Set) return ["set", ...[...value].map(plain)];
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, plain(item)]));
  return Object.is(value, -0) ? "-0" : value;
};
let calls = 0;
const Shows = (props) => {
  const { props: whole, defaultProps, ...config } = useVideoConfig();
  return JSON.stringify({ frame: useCurrentFrame(), props: plain(props), whole: plain(whole), defaultProps: plain(defaultProps), input: getInputProps(), config, calls });
};
const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 5000));

const functions = {
  Numbers: ({ props }) => ({ durationInFrames: props.seconds * 10, fps: 10, width: 200, height: 100 }),
  Some: async () => ({ durationInFrames: 7, width: undefined }),
  Nothing: () => ({}),
  Waits: () => later({ durationInFrames: 9 }),
  Props: ({ props }) => ({ props: { ...props, title: `${props.title}!`, seconds: undefined } }),
  Fewer: () => ({ props: { only: 1 } }),
  Kinds: () => ({
    props: { date: new Date(5), bad: new Date(NaN), map: new Map([["a", [1]], [{ b: 2 }, new Set(["x"])]]), set: new Set([1, new Date(6)]), list: ["date", 5, undefined, null, []], zero: -0, nested: { ["__proto__"]: 1, list: [["list"], ["-0"]] } },
  }),
  Changes: ({ props, defaultProps }) => {
    props.title = "changed";
    props.deep.list.push(9);
    defaultProps.deep.list.push(9);
    return {};
  },
  Given: (given) => ({ props: { given: { ...given, abortSignal: [given.abortSignal.aborted, typeof given.abortSignal.addEventListener] }, input: getInputProps(), calls: ++calls } }),
  Formats: () => ({ defaultCodec: "vp9", defaultOutName: "film", defaultSampleRate: 44100 }),
  Unknown: () => ({ colour: 1, durationInFrames: 3 }),
  Throws: () => {
    throw new TypeError("no such film");
  },
  Rejects: async () => {
    await later();
    throw new Error("not found");
  },
  Never: () => new Promise(() => {}),
  Holds: () => (delayRender("the data"), {}),
  Continues: async () => {
    const handle = delayRender("the data");
    await later();
    continueRender(handle);
    return { durationInFrames: 4 };
  },
  Null: () => null,
  Undefined: () => {},
  List: () => [],
  Zero: () => ({ durationInFrames: 0 }),
  Half: () => ({ width: 10.5 }),
  Text: () => ({ height: "100" }),
  NullWidth: () => ({ width: null }),
  NoRate: () => ({ fps: NaN }),
  NullProps: () => ({ props: null }),
  Lost: () => {
    const round = {};
    round.again = { round };
    return { props: { f: () => 1, list: [Symbol.iterator], url: new (class Film {})(), round, far: Infinity } };
  },
  BadCodec: () => ({ defaultCodec: 1 }),
  Clock: () => ({ props: { at: Date.now() } }),
};
const size = { width: 64, height: 36, fps: 30, durationInFrames: 30 };
const defaultProps = { title: "default", seconds: 2, deep: { list: [1] } };

registerRoot(() => [
  ...Object.entries(functions).map(([id, calculateMetadata]) => <Composition key={id} id={id} component={Shows} {...size} defaultProps={defaultProps} calculateMetadata={calculateMetadata} />),
  <Composition key="Bare" id="Bare" component={Shows} calculateMetadata={() => ({ ...size, width: 65 })} />,
  <Composition key="Missing" id="Missing" component={Shows} calculateMetadata={() => ({ width: 65, height: 36, fps: 30 })} />,
  <Composition key="Plain" id="Plain" component={Shows} {...size} defaultProps={defaultProps} />,
  <Composition key="NoFunction" id="NoFunction" component={Shows} {...size} calculateMetadata={{}} />,
  <Composition key="LostDefaults" id="LostDefaults" component={Shows} {...size} defaultProps={{ f: () => 1 }} calculateMetadata={() => ({})} />,
  <Still key="Still" id="Still" component={Shows} width={10} height={10} calculateMetadata={() => ({ width: 20, props: { a: 1 } })} />,
  <Still key="LongStill" id="LongStill" component={Shows} width={10} height={10} calculateMetadata={() => ({ durationInFrames: 2 })} />,
  <Composition key="Twice" id="Twice" component={Shows} {...size} calculateMetadata={() => ({})} />,
  globalThis.twice && <Composition key="Twice2" id="Twice" component={Shows} {...size} calculateMetadata={() => ({})} />,
]);
