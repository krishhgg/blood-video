// @ts-nocheck
import { useEffect, useLayoutEffect, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot } from "remotion";
import { scenes } from "./scenes";
import { timers } from "./timers";

const Endless = () => {
  const [n, set] = useState(0);
  useEffect(() => set(n + 1), [n]);
  return n;
};
/** A frame that waits until the project lets it go, in seven ways. */
const held =
  (wait: (end: () => void) => void, use = useEffect, shows = true) =>
  () => {
    const [hold] = useState(() => delayRender());
    const [text, set] = useState("waits");
    use(() => wait(() => (set("done"), continueRender(hold))), [hold]);
    return shows ? text : null;
  };
const promise = (end: () => void) => void Promise.resolve().then(end);
const timer = (end: () => void) => void setTimeout(end, 5);
const holds = {
  HeldByPromise: held(promise),
  HeldByAsync: held((end) => void (async () => (await null, await null, end()))()),
  HeldByTimer: held(timer),
  HeldByEffect: held((end) => end()),
  HeldByLayoutPromise: held(promise, useLayoutEffect),
  HeldByLayoutTimer: held(timer, useLayoutEffect),
  HeldWithoutElement: held(promise, useEffect, false),
};
registerRoot(() =>
  Object.entries({ ...scenes, ...timers, Endless, ...holds }).map(([id, component]) => (
    <Composition key={id} id={id} component={component} width={64} height={40} fps={30} durationInFrames={9} />
  )),
);
