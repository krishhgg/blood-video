import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CASES, ONE_OF_TWO, READS, REFUSED, SPELLED } from "./cases.mjs";

const SVG = "http://www.w3.org/2000/svg";
const childrenOf = (children) => (Array.isArray(children) ? children : children?.tag ? createElement(children.tag, null, children.children) : children);
const attributesOf = (element) => Object.fromEntries([...element.attributes].filter(({ name }) => name !== "style").map(({ name, value }) => [name, value]));
/** Everything that Chrome computes for the element, and custom properties, which are not in the list. */
function computed(element) {
  const style = getComputedStyle(element);
  return { ...Object.fromEntries([...style].map((name) => [name, style.getPropertyValue(name)])), ...Object.fromEntries(["--a", "--B", "--b"].map((name) => [name, style.getPropertyValue(name)])) };
}
function apply(element, [kind, name, ...rest]) {
  if (kind === "assign") element.style[name] = rest[0];
  else if (kind === "text") element.textContent = name;
  else if (kind === "setProperty" || kind === "removeProperty") element.style[kind](name, ...rest);
  else element[kind](name, ...rest);
}

const cases = CASES.map(({ name, tag = "div", steps }) => {
  const place = document.getElementById("root").appendChild(document.createElement("div"));
  let failed = null;
  const root = createRoot(place, { onUncaughtError: (error) => void (failed = error.name) });
  const ref = createRef();
  let wanted = { style: "", attributes: {}, text: "" };
  return {
    name,
    steps: steps.map(([step, expected]) => {
      failed = null;
      let element = ref.current;
      try {
        if (step[0] === "render") {
          const { children, ...props } = step[1];
          flushSync(() => root.render(createElement(tag, { ...props, ref }, ...[childrenOf(children)].flat())));
        } else apply(element, step);
      } catch (error) {
        failed = error.name;
      }
      element = ref.current;
      if (element === null) return { failed };
      const shown = { style: element.getAttribute("style") ?? "", attributes: attributesOf(element), text: element.textContent };
      if (failed !== null) shown.failed = failed;
      if (expected === REFUSED) return shown;
      wanted = { ...wanted, ...expected };
      const copy = document.createElementNS(tag === "svg" ? SVG : "http://www.w3.org/1999/xhtml", tag);
      if (wanted.style !== "") copy.setAttribute("style", wanted.style);
      for (const [key, value] of Object.entries(wanted.attributes)) copy.setAttributeNS(null, key, value);
      copy.textContent = wanted.text;
      // In the same place, so that nothing else can make a difference.
      element.replaceWith(copy);
      const other = computed(copy);
      copy.replaceWith(element);
      const real = computed(element);
      const styles = Object.keys(real).filter((key) => real[key] !== other[key]);
      const sameAttributes = JSON.stringify(Object.entries(shown.attributes).sort()) === JSON.stringify(Object.entries(wanted.attributes).sort());
      if (styles.length > 0 || !sameAttributes || shown.text !== wanted.text || failed !== null) Object.assign(shown, { differs: true, styles, wanted: { ...wanted } });
      return shown;
    }),
  };
});
/** On an element of its own for each. */
function readBack(name, text) {
  const element = document.createElement("div");
  element.style.setProperty(name, text);
  return element.style.getPropertyValue(name);
}
const reads = [...READS, ...ONE_OF_TWO].map(([name, text, expected]) => [name, text, readBack(name, text), expected]).map(([name, text, back, expected]) => (expected === undefined || back === expected ? [name, text, back] : [name, text, back, { expected }]));
// Every style that the browser has a name for, as CSS writes it, and names in it that these do not explain.
const { style } = document.createElement("div");
const inStyle = [];
for (const name in style) if (typeof style[name] === "string" && name !== "cssText") inStyle.push(name);
const names = [...new Set(inStyle.map((name) => (name === "cssFloat" ? "float" : name.replace(/^webkit/, "-webkit").replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`))))].sort();
// What belongs together: setting one gives the other a value too, or one that does so has both. `all` would put everything into one group.
const groups = new Map(names.map((name) => [name, [name]]));
for (const name of names) {
  if (name === "all") continue;
  style.cssText = "";
  style.setProperty(name, "inherit"); // Every property takes it. What is only for rules such as @font-face does not, and has no value here.
  for (const other of names) {
    if (other === "all" || style.getPropertyValue(other) === "" || groups.get(other) === groups.get(name)) continue;
    const both = [...groups.get(name), ...groups.get(other)].sort();
    for (const one of both) groups.set(one, both);
  }
}
style.cssText = "";
const spelled = SPELLED.map((name) => [name, name in style]);
const [, browser] = /((?:Headless)?Chrome\/[\d.]+)/.exec(navigator.userAgent) ?? [];
const out = document.body.appendChild(document.createElement("pre"));
out.id = "out";
out.textContent = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ browser, cases, reads, groups: [...new Set(groups.values())], spelled, inStyle }))));
