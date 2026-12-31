// Code that asks for a part of the browser and catches the error.
import { Component, useEffect, useState } from "react";
import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
import { ask } from "./ask.js";

const caught = (name, use) => {
  try {
    return String(ask(name, use));
  } catch {
    return "caught";
  }
};

const Storage = () => caught("localStorage", () => localStorage.getItem("a"));
const Twice = () => [Storage(), Storage(), caught("navigator", () => navigator.userAgent)];
const Window = () => caught("window", () => window.localStorage);
const Misspelled = () => caught("navigatr", () => navigatr.userAgent);
const Typeof = () => typeof navigator + ("matchMedia" in globalThis) + globalThis.matchMedia?.("print");
const Uncaught = () => ask("navigator", () => navigator.userAgent);
const Both = () => [Storage(), h(Uncaught)];
const h = (Type) => <Type key="uncaught" />;
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? "fallback" : this.props.children);
}
const InBoundary = () => <Boundary><Uncaught /></Boundary>;
const Rejected = () => {
  const [handle] = useState(() => delayRender());
  const [text, setText] = useState("");
  useEffect(() => {
    Promise.resolve()
      .then(() => ask("fetch", () => fetch("data.json")))
      .catch(() => (setText("rejected"), continueRender(handle)));
  }, [handle]);
  return text;
};
/** Asks again when it goes away, which is after its last picture. */
const Leaves = () => {
  useEffect(() => () => void caught("indexedDB", () => indexedDB), []);
  return "leaves";
};
/** Frame 5 has a component that asks when it goes away. */
const LeavesLater = () => (useCurrentFrame() === 5 ? <Leaves /> : "other");
const many = (count) => {
  for (let index = 0; index < count; index++) caught(`missing${index}`, () => { throw new ReferenceError("missing"); });
  return String(count);
};
const Names256 = () => many(256);
const Names257 = () => many(257);
const LeavesMany = () => (useEffect(() => () => void many(300), []), "leaves");
/** After an error that a boundary has caught, the tree goes away at the end of the frame. */
const LeavesAtOnce = () => <><Leaves /><InBoundary /></>;
let known;
const Once = () => (known ??= caught("matchMedia", () => matchMedia("print")));
const ManyAndOnce = () => [useCurrentFrame() === 5 ? many(256) : "", <Once key="once" />];
const InOneFrame = () => (useCurrentFrame() === 5 ? caught("sessionStorage", () => sessionStorage.a) : "no");
const Mixed = () => <><Once /><InOneFrame /><Storage /><Misspelled /></>;

const scenes = { Storage, Twice, Window, Misspelled, Typeof, Uncaught, Both, InBoundary, Rejected, Leaves, LeavesLater, LeavesAtOnce, Names256, Names257, LeavesMany, Once, ManyAndOnce, Mixed };
registerRoot(() => Object.entries(scenes).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={24} />));
