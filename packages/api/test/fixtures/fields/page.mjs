import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { CASES } from "./cases.mjs";

const seen = CASES.map(({ name, tag = "input", steps }) => {
  const host = document.createElement("div");
  document.body.append(host);
  document.activeElement?.blur();
  const root = createRoot(host);
  let focus = false;
  const texts = steps.map(([props], at) => {
    flushSync(() => root.render(createElement(tag, props)));
    if (at === 0) focus = document.activeElement === host.firstChild;
    return host.firstChild.value ?? "";
  });
  return { name, focus, texts };
});
const out = document.createElement("pre");
out.id = "out";
out.textContent = btoa(JSON.stringify({ browser: /Chrome\/[\d.]+/.exec(navigator.userAgent)[0], seen }));
document.body.append(out);
