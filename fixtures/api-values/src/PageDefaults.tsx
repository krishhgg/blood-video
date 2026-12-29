import { useCurrentFrame } from "remotion";
import { emit, useReport } from "./emit";

// Without `input`: its natural width depends on the fonts of the machine.
const elements = ["div", "span", "p", "h1", "h2", "ul", "ol", "li", "a", "img", "svg", "button", "table", "pre", "strong"];

/** The computed style of a new, empty element in a block of 400x300 px. Custom properties are left out. */
const styleOf = (page: Document, name: string) => {
  const block = page.createElement("div");
  // Everything inherited keeps the value of the page.
  block.style.cssText = "position: absolute; left: 0; top: 0; width: 400px; height: 300px";
  const element = name === "svg" ? page.createElementNS("http://www.w3.org/2000/svg", name) : page.createElement(name);
  block.append(element);
  page.body.append(block);
  const style = page.defaultView!.getComputedStyle(element);
  const values = Object.fromEntries([...style].filter((key) => !key.startsWith("--")).map((key) => [key, style.getPropertyValue(key)]));
  block.remove();
  return values;
};

/** How the page of a render differs from an empty HTML page in the same browser. */
export const PageDefaults = () => {
  const frame = useCurrentFrame();
  useReport(() => {
    if (frame !== 0) return;
    const other = document.createElement("iframe");
    document.body.append(other);
    const empty = other.contentDocument!;
    empty.open();
    empty.write("<!doctype html><html><head></head><body></body></html>");
    empty.close();
    for (const name of elements) {
      const [here, there] = [styleOf(document, name), styleOf(empty, name)];
      const keys = [...new Set([...Object.keys(here), ...Object.keys(there)])].sort();
      emit({ element: name, compared: keys.length, different: Object.fromEntries(keys.filter((key) => here[key] !== there[key]).map((key) => [key, { empty: there[key] ?? null, render: here[key] ?? null }])) });
    }
    other.remove();

    const box = document.createElement("div");
    box.style.cssText = "position: absolute; width: 200px; height: 100px; padding: 20px; border: 5px solid";
    document.body.append(box);
    emit({ box: box.style.cssText, width: box.offsetWidth, height: box.offsetHeight });
    box.remove();
    emit({ page: { mode: document.compatMode, lang: document.documentElement.lang, bodyMargin: getComputedStyle(document.body).margin } });
  });
  return null;
};
