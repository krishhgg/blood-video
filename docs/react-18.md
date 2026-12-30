# Projects made for React 18

Blood Video always runs a project on its own React, version 19.3.1. A project that has React 18 installed runs too, with the warning BV1015. Any other major version is an error.

For such a project, Blood Video makes elements the way React 18 does. Most code draws the same on both versions anyway. This page lists what differs between them, and what is left of it here. "Measured" means that a small component gave another result with React 19.3.1 than with 18.3.1, both as production builds. The comparison ran in Node with a small renderer of its own. `packages/api/test/fixtures/react-18/recorded.json` has results of both versions, and a test compares Blood Video with them.

## Works as in React 18

| What | React 19 by itself, measured |
|---|---|
| `defaultProps` of a function component, `memo` or `forwardRef`, also with `cloneElement` and for a component inside `memo` | ignores them with JSX |
| `<Context>` with a function as its child, instead of `<Context.Consumer>` | draws nothing |
| A bigint as a child of a tag or a fragment, also in a list | draws the number. React 18 draws nothing |

## Reported when it happens

Each of these is the warning BV3019 for the component, in the frame that draws it. A frame that is not rendered is not checked.

| What | React 18.3.1 | Here |
|---|---|---|
| `defaultProps` of a component inside `lazy` | the component gets the default | the value is `undefined` |
| `contextTypes`, `childContextTypes` and `getChildContext` | the component gets the value | the value is `undefined` |

These throw an error in React 19: refs as text, `React.createFactory`, a component that returns an object with `render`, and elements made by a copy of React 18's own code. An error boundary of the project can hide such an error, as it can hide any other.

**`@react-three/fiber` before version 9 does not run at all.** It takes a part of React that 19 no longer has, while it loads. The bundler stops with BV1015. Version 9 is made for React 19.

## Not reported

The picture can differ in these cases, and only the warning BV1015 points at them.

- **Code that asks for the version.** `React.version` is 19.3.1, so a package that knows both versions takes its way for React 19.
- **Code that knows React 18 from inside,** such as a check for `Symbol.for("react.element")`. The check fails. An old `react-is` does this too, and that one is reported, as BV1022.
- **A `ref` on a plain function component.** React 18 drops it. Here it is one of the props, so `{...props}` passes it on. Packages that know both versions rely on it. Code that copies all props of a child copies the `ref` too.
- **The props of a child,** if the child is a component inside `memo` and the inner one has `defaultProps`. `child.props` already has these defaults here.
- **A component that returns a bigint.** The number is drawn, and React 18 draws nothing.
- **A ref callback that returns a function.** React 19 calls that function at the end, and React 18 called the callback with `null`.
- **`useId()`** gives `_r_0_` instead of `:r0:`. This matters only to code that looks into the text.
- **How often and in which order components run,** for example inside an error boundary or `Suspense`. This matters only to a component that counts or remembers something while it runs.

`propTypes` are ignored. They never changed a picture, they only gave messages.

## Two versions in one project

A package can bring a React of its own, for example `node_modules/kit/node_modules/react`. That copy is never used: every package gets the same React as the project. Remotion 4.0.550 does this too, measured with the output of `remotion bundle` for 18.3.1 and 19.2.3 in both directions. So only the version that the project itself has installed decides whether this page applies.

To be sure, change the project to React 19. React describes the steps in its [upgrade guide](https://react.dev/blog/2024/04/25/react-19-upgrade-guide).
