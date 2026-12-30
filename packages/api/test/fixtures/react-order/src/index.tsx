// @ts-nocheck
import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot } from "remotion";
import { scenes } from "./scenes";

const Endless = () => {
  const [n, set] = useState(0);
  useEffect(() => set(n + 1), [n]);
  return n;
};
/** Only a promise that useEffect() starts lets the frame go. */
const held = (wait: (end: () => void) => void) => () => {
  const [hold] = useState(() => delayRender());
  const [text, set] = useState("waits");
  useEffect(() => wait(() => (set("done"), continueRender(hold))), [hold]);
  return text;
};
const HeldByPromise = held((end) => void Promise.resolve().then(end));
const HeldByAsync = held((end) => void (async () => (await null, await null, end()))());
registerRoot(() => Object.entries({ ...scenes, Endless, HeldByPromise, HeldByAsync }).map(([id, component]) => <Composition key={id} id={id} component={component} width={64} height={40} fps={30} durationInFrames={9} />));
