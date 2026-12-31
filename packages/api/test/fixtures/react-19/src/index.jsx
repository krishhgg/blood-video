// Components as people wrote them for React 18. One composition for each case.
import React, { cloneElement, Component, forwardRef, lazy, memo } from "react";
import { Composition, registerRoot, useCurrentFrame } from "remotion";
import { Badge } from "old-kit";

const defaultProps = { text: "default", size: 5, unused: undefined };
function Plain({ text, size }) {
  return <p>{`${text} ${size}`}</p>;
}
Plain.defaultProps = defaultProps;
const Named = forwardRef(function Inner({ text }, ref) {
  return <p ref={ref}>{String(text)}</p>;
});
Named.defaultProps = { text: "default" };
Named.displayName = "Named";
const Remembered = memo(Plain);
function Simple({ text }) {
  return <p>{String(text)}</p>;
}
const Outside = memo(Simple);
Outside.defaultProps = { text: "default" };
const Late = lazy(async () => ({ default: Plain }));
class Whole extends Component {
  static defaultProps = { text: "default" };
  render = () => <p>{this.props.text}</p>;
}
function Needs({ list }) {
  return <p>{list.join()}</p>;
}
Needs.defaultProps = { list: [1, 2] };
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? <p>caught</p> : this.props.children);
}
const Sized = ({ children }) => cloneElement(children, { size: 9 });
const any = () => null;
class Reads extends Component {
  static contextTypes = { color: any, other: any };
  render = () => <p>{String(this.context.color)}</p>;
}
class Gives extends Component {
  static childContextTypes = { color: any };
  getChildContext = () => ({ color: "red" });
  render = () => this.props.children;
}
const ReadsAsFunction = (props, context) => <p>{String(context?.color)}</p>;
ReadsAsFunction.contextTypes = { color: any };
const ReadsInMemo = memo(ReadsAsFunction);
/** Some libraries put the component itself, or an older one, on it. */
function Circle({ text }) {
  return <p>{String(text)}</p>;
}
Circle.defaultProps = { text: "default" };
Circle.type = Circle;
const OddMemo = memo(Simple);
OddMemo.type = OddMemo;
function Tag({ color, children }) {
  if (children === "throws") throw new Error(`no such colour ${color}`);
  return <i>{children}</i>;
}
Tag.defaultProps = { color: "red" };
/** Other components with the name of one that lacks something. */
const others = { Badge: () => { throw new Error("another one"); } };
const LazyBadge = lazy(async () => ({ default: others.Badge }));
const Shared = ({ of: Other }) => (<Badge />, <Other />);
const withDefaults = { Badge: ({ list }) => <p>{list.join()}</p> };
withDefaults.Badge.defaultProps = { list: [1] };
/** Made once, so later frames make no new element of it. */
let once;
class Breaks extends Component {
  static defaultProps = { text: "default" };
  render() {
    throw new Error("broken");
  }
}
const Compared = memo(Simple, () => false);
Compared.defaultProps = { text: "default" };
/** In the list of compositions. */
const Rows = ({ hidden }) => (hidden ? null : <></>);
Rows.defaultProps = { hidden: true };

const cases = {
  Missing: () => <Plain text="given" />,
  Given: () => <Plain text="given" size={1} />,
  Null: () => <Plain text={null} size={1} />,
  Created: () => React.createElement(Plain, { text: "given" }),
  CreatedMemo: () => React.createElement(Remembered),
  Cloned: () => <Sized><Plain text="given" /></Sized>,
  Named: () => <Named />,
  Remembered: () => <Remembered />,
  Outside: () => <Outside />,
  Compared: () => <Compared />,
  Children: () => <Plain text="many">{1}{2}</Plain>,
  Breaks: () => <Breaks />,
  Late: () => <Late text="late" />,
  Whole: () => <Whole />,
  Crashes: () => <Needs />,
  Caught: () => <Boundary><Needs /></Boundary>,
  Once: () => <>{(once ??= <Plain text="once" />)}<b>{useCurrentFrame()}</b></>,
  Package: () => <Badge />,
  Context: () => <Gives><i><Reads /></i></Gives>,
  FunctionContext: () => <Gives><ReadsAsFunction /></Gives>,
  MemoContext: () => <Gives><ReadsInMemo /></Gives>,
  Circle: () => <Circle />,
  // The one that throws has its colour.
  OtherThrows: () => <><Tag>fine</Tag><Tag color="blue">throws</Tag></>,
  BadgeThrows: () => <withDefaults.Badge />,
  SharedName: () => <Shared of={others.Badge} />,
  SharedMemo: () => <Shared of={memo(others.Badge)} />,
  SharedRef: () => <Shared of={forwardRef(others.Badge)} />,
  SharedLazy: () => <Shared of={LazyBadge} />,
  SameThrows: () => <><Tag>fine</Tag><Tag>throws</Tag></>,
  Many: () => <><p>many</p>{Array.from({ length: 20000 }, (_, index) => <Plain key={index} text="given" />)}</>,
  NoContext: () => <Reads />,
};
const compositions = Object.entries(cases).map(([id, component]) => <Composition key={id} id={id} component={component} width={100} height={100} fps={30} durationInFrames={10} />);
if (globalThis.oddMemo) React.createElement(OddMemo);
registerRoot(() => <>{compositions}{globalThis.oldRoot && <Rows />}</>);
