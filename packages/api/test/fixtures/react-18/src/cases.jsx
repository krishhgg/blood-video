// What React 18 does and React 19 does not. Each case draws text only, so that ../recorded.json can hold what both versions gave.
import React, { cloneElement, Component, createContext, createElement, forwardRef, Fragment, lazy, memo, PureComponent } from "react";
import * as kit from "kept-kit";

const show = ({ text, size }) => <p>{`${text} ${size}`}</p>;
const withDefaults = (type, defaultProps = { text: "default", size: 5 }) => Object.assign(type, { defaultProps });
function Plain(props) {
  return show(props);
}
withDefaults(Plain);
const Forwarded = withDefaults(forwardRef((props, ref) => <p ref={ref}>{props.text}</p>));
const Outside = withDefaults(memo((props) => show(props)));
const Inside = memo(Plain);
const Deep = memo(memo(Plain));
const Both = withDefaults(memo(withDefaults((props) => show(props))), { text: "outer" });
class Whole extends Component {
  static defaultProps = { text: "class", size: 1 };
  render = () => show(this.props);
}
class Pure extends PureComponent {
  static defaultProps = { text: "pure", size: 2 };
  render = () => show(this.props);
}
const Children = withDefaults(({ children }) => <p>{children}</p>, { children: "no child" });
const Late = lazy(async () => ({ default: Plain }));
const Colour = createContext("no colour");
Colour.displayName = "Colour";
const any = () => null;
export class Gives extends Component {
  static childContextTypes = { color: any };
  getChildContext = () => ({ color: "red" });
  render = () => this.props.children;
}
class Reads extends Component {
  static contextTypes = { color: any };
  render = () => <p>{String(this.context.color)}</p>;
}
const Returns = ({ value }) => value;
const Looks = ({ children }) => <p>{Object.keys(children.props).join()}</p>;
const read = (colour) => <p>{colour}</p>;

export const cases = {
  Written: () => <Plain />,
  Given: () => <Plain text="given" size={undefined} />,
  Null: () => <Plain text={null} size={0} />,
  Spread: () => <Plain {...{ text: "spread" }} key="k" />,
  Created: () => createElement(Plain, { text: "created" }),
  CreatedByReact: () => React.createElement(Inside),
  Cloned: () => cloneElement(<Plain text="first" size={1} />, { text: undefined }),
  ClonedMore: () => cloneElement(<Outside text="first" />, { size: 9 }),
  Forwarded: () => <Forwarded />,
  Outside: () => <Outside />,
  Inside: () => <Inside />,
  Deep: () => <Deep size={7} />,
  Both: () => <Both />,
  Whole: () => <Whole size={undefined} />,
  Pure: () => <Pure />,
  Children: () => <Children />,
  ChildrenGiven: () => <Children>{1}{2}</Children>,
  Late: () => <Late text="late" />,
  ContextRead: () => <Colour.Provider value="blue"><Colour>{read}</Colour></Colour.Provider>,
  ContextCreated: () => createElement(Colour, null, read),
  Consumer: () => <Colour.Consumer>{read}</Colour.Consumer>,
  Bigint: () => <p>{1n}</p>,
  BigintAmong: () => <p>a{2n}b{[3n, "c"]}</p>,
  BigintCreated: () => createElement("p", null, "a", 4n),
  BigintInFragment: () => <Fragment>a{5n}</Fragment>,
  BigintInText: () => <p>{`${6n}`}</p>,
  BigintReturned: () => <Returns value={7n} />,
  OldContext: () => <Gives><Reads /></Gives>,
  PropsOfChild: () => <Looks><Plain text="x" /></Looks>,
  PropsOfInside: () => <Looks><Inside text="x" /></Looks>,
  PackageCreated: kit.created,
  PackageWritten: kit.written,
  PackageCloned: kit.cloned,
};
