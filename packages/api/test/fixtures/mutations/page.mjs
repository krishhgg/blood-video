// What a MutationObserver hears of React and of writes through a ref, in the steps of ../refs/cases.mjs, the scenes of scenes.mjs, and hidden.mjs.
import { createElement, createRef, Suspense, use } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CASES } from "../refs/cases.mjs";
import { HIDDEN } from "./hidden.mjs";
import { SCENES } from "./scenes.mjs";
import { CHILDREN } from "./children.mjs";

const childrenOf = (children) => (Array.isArray(children) ? children : children?.tag ? createElement(children.tag, null, children.children) : children);
function apply(element, [kind, name, ...rest]) {
  if (kind === "assign") element.style[name] = rest[0];
  else if (kind === "text") element.textContent = name;
  else if (kind === "setProperty" || kind === "removeProperty") element.style[kind](name, ...rest);
  else element[kind](name, ...rest);
}
const steps = CASES.map(({ name, tag = "div", steps }) => {
  const root = createRoot(document.getElementById("root").appendChild(document.createElement("div")), { onUncaughtError() {} });
  const ref = createRef();
  const observer = new MutationObserver(() => {});
  const told = steps.map(([step], at) => {
    try {
      if (step[0] === "render") {
        const { children, ...props } = step[1];
        flushSync(() => root.render(createElement(tag, { ...props, ref }, ...[childrenOf(children)].flat())));
      } else apply(ref.current, step);
    } catch {}
    if (at === 0) observer.observe(ref.current, { attributes: true });
    return observer.takeRecords().map(({ attributeName }) => attributeName);
  });
  observer.disconnect();
  return [name, told];
});
const built = (one) => (Array.isArray(one) ? createElement(one[0], one[1], ...one.slice(2).map(built)) : one);
/** The steps after which an observer with these options has heard something. */
const changed = (steps, options) => {
  const root = createRoot(document.getElementById("root").appendChild(document.createElement("div")));
  const ref = createRef();
  const observer = new MutationObserver(() => {});
  const told = steps.map((step, at) => {
    if (Array.isArray(step)) flushSync(() => root.render(createElement(step[0], { ...step[1], ref }, ...step.slice(2).map(built))));
    else ref.current.textContent = step.write;
    if (at === 0) observer.observe(ref.current, options);
    return observer.takeRecords().length > 0 ? [at] : [];
  });
  observer.disconnect();
  return told.flat();
};
const children = CHILDREN.map(({ name, steps }) => [name, { own: changed(steps, { childList: true }), below: changed(steps, { childList: true, subtree: true }) }]);
const never = new Promise(() => {});
const Loads = () => use(never);
const hidden = Object.entries(HIDDEN).map(([name, { steps }]) => {
  const root = createRoot(document.getElementById("root").appendChild(document.createElement("div")));
  const ref = createRef();
  const observer = new MutationObserver(() => {});
  const told = steps.map(([props, loads], at) => {
    flushSync(() => root.render(createElement(Suspense, null, createElement("p", { ...props, ref }), loads ? createElement(Loads) : null)));
    if (at === 0) observer.observe(ref.current, { attributes: true });
    return observer.takeRecords().map(({ attributeName }) => attributeName);
  });
  observer.disconnect();
  return [name, told];
});
const scenes = [];
for (const [name, { run }] of Object.entries(SCENES)) scenes.push([name, await run()]);
const [, browser] = /((?:Headless)?Chrome\/[\d.]+)/.exec(navigator.userAgent) ?? [];
const out = document.body.appendChild(document.createElement("pre"));
out.id = "out";
out.textContent = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ browser, steps: Object.fromEntries(steps), hidden: Object.fromEntries(hidden), scenes: Object.fromEntries(scenes), children: Object.fromEntries(children) }))));
