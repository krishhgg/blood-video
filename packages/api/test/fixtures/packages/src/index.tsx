// npm packages that ask for the time or for random numbers, and the same calls in the project's own code. One composition for each.
// This comes first, so that it runs before "remotion" and every package.
import { reach, saw } from "./loose.cjs";
import dayjs from "dayjs";
import _ from "lodash";
import { animate, motion, useMotionValue, useSpring, useTime } from "motion/react";
import { type ComponentType, useEffect, useMemo, useReducer, useState } from "react";
import { Composition, continueRender, delayRender, random, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";
import rough from "roughjs";
import { clocks, tween } from "test-tween";

const Text = ({ children }: { children: unknown }) => <p>{String(children)}</p>;
/** Shows what a function gives. */
const gives = (run: (frame: number) => unknown) => () => <Text>{run(useCurrentFrame())}</Text>;
/** Waits for a function that calls back with what to show. */
const later = (run: (done: (text: unknown) => void) => void) => () => {
  const [handle] = useState(() => delayRender("later"));
  const [text, setText] = useState<unknown>("nothing");
  useEffect(() => run((found) => (setText(found), continueRender(handle))), [handle]);
  return <Text>{text}</Text>;
};
const box = () => ({ x: 0 });

// While the project loads, nothing here may see the bundler's table.
reach("script");
void Promise.resolve().then(() => reach("job"));
setTimeout(() => reach("timer"), 0);

/** Shows how many timers have fired, for timers that the function sets after the first render. */
const counts = (set: (fired: () => void, frame: number) => void) => () => {
  const [[count, setCount], frame] = [useState(0), useCurrentFrame()];
  useEffect(() => set(() => setCount((old) => old + 1), frame), [frame]);
  return <Text>{[count, frame]}</Text>;
};
const chain = (length: number, fired: () => void): void => void (length > 0 && setTimeout(() => (fired(), chain(length - 1, fired)), 0));
const manyThenWaits = (count: number) => {
  useEffect(() => {
    for (let at = 1; at < count; at++) setTimeout(() => {}, 0);
    setTimeout(() => (delayRender("the last"), setInterval(() => {}, 10)), 0);
  }, []);
  return <Text>shown</Text>;
};
const Clocks = () => <Text>{(useCurrentFrame(), clocks())}</Text>;
const asks = (frame: number) => (frame === 0 ? "Math.random()" : "Date.now()");
const cases: Record<string, ComponentType> = {
  // Of a package.
  TweenSeek: () => {
    const [frame, { fps }] = [useCurrentFrame(), useVideoConfig()];
    const [{ target, move }] = useState(() => {
      const target = box();
      return { target, move: tween(target, "x", 100, 2, { paused: true }) };
    });
    move.seek(frame / fps);
    return <Text>{Math.round(target.x)}</Text>;
  },
  TweenAlone: () => {
    const [target] = useState(box);
    useCurrentFrame();
    useEffect(() => void tween(target, "x", 100, 2), [target]);
    return <Text>{target.x}</Text>;
  },
  Dayjs: gives(() => dayjs().toISOString()),
  Rough: () => {
    const { sets } = rough.generator().rectangle(1, 1, useCurrentFrame() + 9, 9);
    return <Text>{JSON.stringify(sets)}</Text>;
  },
  Random: gives(() => [_.random(0, 1, true), _.random(0, 1, true)]),
  Now: gives(() => _.now()),
  Kept: () => <Text>{[useState(() => _.random(0, 1, true))[0], useState(() => _.now())[0], useCurrentFrame()]}</Text>,
  Debounce: later((done) => _.debounce(() => done(_.now()), 50)()),
  Sometimes: gives((frame) => (frame % 3 === 0 ? _.random(0, 1, true) : "nothing")),
  // Lodash calls the function itself, and the stack shows nothing else.
  Handed: gives(() => _.times(3, Math.random)),
  Seeded: gives((frame) => [random("a"), random(1), random("1"), frame]),
  SeededInLodash: gives(() => _.times(2, random)),
  NoSeedHanded: gives(() => _.map([null, null], random)),
  // Of the project, also inside a package.
  OwnNoSeed: gives(() => random(null)),
  Own: gives(() => Math.random()),
  OwnTime: gives(() => Date.now()),
  OwnInLodash: gives(() => _.times(3, () => Math.random())),
  OwnInArray: gives(() => [1].map(Math.random)),
  OwnFunction: gives(() => _.times(1, new Function("return Math.random()") as () => number)),
  // Written as text, and called by lodash or React. In frame 0 it asks for a random number, and then for the time.
  EvalArrow: gives((frame) => _.times(1, (0, eval)(`() => ${asks(frame)}`) as () => number)),
  EvalDirect: gives((frame) => _.times(1, eval(`() => ${asks(frame)}`) as () => number)),
  EvalFunction: gives((frame) => _.times(1, new Function(`return ${asks(frame)}`) as () => number)),
  EvalGetter: gives((frame) => _.get((0, eval)(`({ get value() { return ${asks(frame)}; } })`), "value")),
  EvalField: gives((frame) => _.attempt(Reflect.construct, (0, eval)(`(class { value = ${asks(frame)}; })`), [])),
  EvalState: () => <Text>{useState((0, eval)(`() => ${asks(useCurrentFrame())}`) as () => number)[0]}</Text>,
  // React makes the call, but it is the project that asks.
  OwnState: () => <Text>{useState(Math.random)[0]}</Text>,
  OwnMemo: () => <Text>{useMemo(Date.now, [])}</Text>,
  OwnReducer: () => <Text>{useReducer((value: number) => value, undefined, Math.random)[0]}</Text>,
  OwnReducerTime: () => <Text>{useReducer((value: number) => value, undefined, Date.now)[0]}</Text>,
  OwnEffect: () => (useEffect(Math.random as () => void), <Text>there</Text>),
  OwnInTimer: later((done) => _.delay(() => done(new Date()), 5)),
  OwnInEval: gives(() => (0, eval)("Math.random()") as number),
  OwnCaught: gives(() => _.attempt(() => performance.now())),
  // Of motion.
  UseSpring: () => <motion.div style={{ x: useSpring(useCurrentFrame()) }} />,
  UseTime: () => <motion.div style={{ x: useTime() }} />,
  SetValue: () => {
    const [x, frame] = [useMotionValue(0), useCurrentFrame()];
    useEffect(() => x.set(frame), [x, frame]);
    return <motion.div style={{ x }} />;
  },
  Animate: () => {
    const x = useMotionValue(0);
    useCurrentFrame();
    useEffect(() => void animate(x, 100), [x]);
    return <motion.div style={{ x }} />;
  },
  // Neither asks for the time. The second makes a new component for each frame.
  MotionStyle: () => <motion.div style={{ x: useCurrentFrame() }} />,
  MotionKeyed: () => {
    const frame = useCurrentFrame();
    return <motion.div key={frame} style={{ x: frame }} />;
  },
  // Asks, and then shows what the project has set for its stacks.
  Settings: () => {
    const settings = Error as unknown as { stackTraceLimit: number; prepareStackTrace: () => string };
    return <Text>{[_.now() * 0 + settings.stackTraceLimit, settings.prepareStackTrace()]}</Text>;
  },
  Clocks,
  Whole: gives(() => [_.now() === dayjs().valueOf(), BigInt(_.now())]),
  Saw: gives(() => saw),
  // Has the packages and asks for nothing.
  // Timers that are left when the frame waits for nothing.
  Short: counts((fired) => void [setTimeout(fired, 0), setTimeout(fired), setTimeout(fired, -5)]),
  ShortInFew: counts((fired, frame) => void (frame % 3 === 0 && setTimeout(fired, 0))),
  ShortStops: counts((fired) => {
    setTimeout(() => (fired(), clearTimeout(second)), 0);
    const second = setTimeout(fired, 0);
  }),
  // Each timer sets the next one.
  Chain5: counts((fired) => chain(5, fired)),
  Chain6: counts((fired) => chain(6, fired)),
  TwoChains: counts((fired) => [2, 5].forEach((length) => chain(length, fired))),
  // The last of them lets the frame wait, with an interval that never ends.
  Short2000: () => manyThenWaits(2000),
  Short2001: () => manyThenWaits(2001),
  ShortByEffect: () => {
    const [count, setCount] = useState(0);
    useEffect(() => void (count < 9 && setTimeout(() => setCount(count + 1), 0)), [count]);
    return <Text>{count}</Text>;
  },
  ShortAndLong: counts((fired) => void [setTimeout(fired, 1), setTimeout(fired, 0)]),
  ShortThenWaits: () => {
    const [text, setText] = useState("first");
    useEffect(() => void setTimeout(() => {
      const handle = delayRender("later");
      setTimeout(() => (continueRender(handle), setTimeout(() => setText("third"), 0)), 500);
    }, 0), []);
    return <Text>{text}</Text>;
  },
  ShortThrows: counts(() => void setTimeout(() => { throw new Error("in a short timer"); }, 0)),
  Every: counts((fired) => void setInterval(fired, 0)),
  Limit: counts((fired) => { const limit = setTimeout(fired, 9000); clearTimeout(limit); }),
  LeftByLodash: counts((fired) => _.debounce(fired, 50)()),
  Silent: () => <p style={{ opacity: _.clamp(useCurrentFrame() / 30, 0, 1) }}>{dayjs("2020-06-01").year()}</p>,
};

const Given = ({ time }: { time: number }) => <Text>{time}</Text>;
registerRoot(() => (
  <>
    {Object.entries(cases).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={90} />)}
    <Composition id="Clocks24" component={Clocks} width={6} height={4} fps={24} durationInFrames={90} />
    {"rootAsks" in globalThis && <Composition id="Given" component={Given as never} defaultProps={{ time: _.now() } as never} width={6} height={4} fps={30} durationInFrames={90} />}
  </>
));
