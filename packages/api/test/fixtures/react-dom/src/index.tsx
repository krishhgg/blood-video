// What react-dom gives without a page. One composition for each case.
import { Component, type ComponentType, type ReactNode, version } from "react";
import ReactDOM, { createPortal, preconnect, prefetchDNS, preload, preloadModule, version as domVersion } from "react-dom";
import { Composition, registerRoot, useCurrentFrame } from "remotion";
import { Button, clear, Dialog, open } from "test-portal";

class Boundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render = () => (this.state.failed ? <p>caught</p> : this.props.children);
}
const Modal = () => createPortal(
  <p>modal</p>,
  null as never,
);
const Words = () => createPortal("only text", null as never);
const says = (run: () => unknown) => () => <p>{String(run())}</p>;

const cases: Record<string, ComponentType> = {
  Unused: () => <Button>{`frame ${useCurrentFrame()}`}</Button>,
  Own: () => <div><Modal /></div>,
  OwnText: () => (
    <div>
      <Words />
    </div>
  ),
  OfPackage: () => (
    <Dialog>text</Dialog>
  ),
  Caught: () => <Boundary><Modal /></Boundary>,
  Dropped: says(() => (createPortal(<p>never shown</p>, null as never), "still here")),
  Hints: says(() => [preconnect("https://example.com"), prefetchDNS("https://example.com"), preload("a.png", { as: "image" }), preloadModule("a.js", { as: "script" })].join()),
  Version: says(() => domVersion === version && ReactDOM.version === version),
  Form: says(() => clear(null)),
  Root: says(() => open(null)),
  Preinit: says(() => ReactDOM.preinit("a.css", { as: "style" })),
};

registerRoot(() => Object.entries(cases).map(([id, component]) => <Composition key={id} id={id} component={component} width={6} height={4} fps={30} durationInFrames={9} />));
