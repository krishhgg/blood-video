import { Composition, continueRender, delayRender, getInputProps, registerRoot, Still, useCurrentFrame, useVideoConfig } from "remotion";

/** Dates as text, so that a test can see that they arrived. A Map or a Set would be an error. */
const plain = (value) => {
  if (value instanceof Date) return `date ${value.getTime()}`;
  if (value instanceof Map || value instanceof Set) throw new TypeError("a Map or a Set arrived");
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, plain(item)]));
  return value;
};
let calls = 0;
const Shows = (props) => {
  const { props: whole, defaultProps, ...config } = useVideoConfig();
  return JSON.stringify({ frame: useCurrentFrame(), props: plain(props), whole: plain(whole), defaultProps: plain(defaultProps), input: getInputProps(), config, calls });
};
const later = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 5000));

const functions = {
  Numbers: ({ props }) => ({ durationInFrames: props.seconds * 10, fps: 10, width: 200, height: 100 }),
  Some: async () => ({ durationInFrames: 7, width: undefined, height: null }),
  Nothing: () => ({}),
  Waits: () => later({ durationInFrames: 9 }),
  Props: ({ props }) => ({ props: { ...props, title: `${props.title}!`, seconds: undefined } }),
  Fewer: () => ({ props: { only: 1 } }),
  Kinds: () => ({
    props: {
      date: new Date(5),
      list: ["date", 5, undefined, null, [], new Date(6)],
      nested: { ["__proto__"]: 1, list: [["list"]], date: new Date(7) },
      map: new Map([["a", 1]]),
      set: new Set([1]),
      film: new (class Film {
        seconds = 3;
        play() {}
      })(),
      far: [NaN, Infinity, () => 1],
      run: () => 1,
      nothing: undefined,
    },
  }),
  Changes: ({ props, defaultProps }) => {
    props.title = "changed";
    props.deep.list.push(9);
    defaultProps.title = "not this";
    defaultProps.deep.list.push(8);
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
  Holds: () => (delayRender("the data"), { durationInFrames: 5 }),
  Continues: async () => {
    const handle = delayRender("the data");
    await later();
    continueRender(handle);
    return { durationInFrames: 4 };
  },
  Null: () => null,
  Undefined: () => {},
  List: () => [],
  Getters: () => new (class Meta { get durationInFrames() { return 5; } })(),
  Bases: () => Object.create({ durationInFrames: 5 }),
  NoClass: () => Object.assign(Object.create(null), { durationInFrames: 5 }),
  Boxes: () => ({ props: { number: new Number(5), text: new String("ab"), list: [new Boolean(true)], big: Object(1n) } }),
  Zero: () => ({ durationInFrames: 0 }),
  Half: () => ({ width: 10.5 }),
  Text: () => ({ height: "100" }),
  NoRate: () => ({ fps: NaN }),
  NullProps: () => ({ props: null, width: 70 }),
  Lost: () => {
    const round = {};
    round.again = { round };
    return { props: { round, big: [1n], date: new Date(NaN), own: new (class Film { toJSON() {} })() } };
  },
  BadCodec: () => ({ defaultCodec: 1 }),
  // As from `.env`, where everything is a text and may be a secret.
  Secrets: () => ({ width: "SECRET-1", height: "SECRET-2", fps: "SECRET-3", durationInFrames: "99999999999", defaultSampleRate: "SECRET-5" }),
  NoText: () => ({ width: Object.create(null), height: ["SECRET"], defaultCodec: Object.create(null) }),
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
  <Still key="LongStill" id="LongStill" component={Shows} width={10} height={10} calculateMetadata={() => ({ durationInFrames: 2, fps: 25 })} />,
  <Composition key="Twice" id="Twice" component={Shows} {...size} calculateMetadata={() => ({})} />,
  globalThis.twice && <Composition key="Twice2" id="Twice" component={Shows} {...size} calculateMetadata={() => ({})} />,
]);
