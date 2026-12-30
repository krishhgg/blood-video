// What a MutationObserver for attributes hears. Each scene runs in Chrome (record.mjs) and in Blood Video, and gives a value for JSON.
// Chrome differs in the two scenes with several observers, and Blood Video follows Chrome. `expected` was written before Chrome was asked, from https://dom.spec.whatwg.org/#mutation-observers and https://drafts.csswg.org/cssom/.
const make = () => document.createElement("div");
const names = (records) => records.map(({ attributeName }) => attributeName);
const jobs = async () => {
  for (let i = 0; i < 5; i++) await null;
};
/** The names after each of the steps. */
const heard = (...steps) => {
  const element = make();
  const observer = new MutationObserver(() => {});
  observer.observe(element, { attributes: true });
  return steps.map((step) => (step(element), names(observer.takeRecords())));
};

export const SCENES = {
  "setAttribute() counts also with the same text": {
    run: () => heard((e) => e.setAttribute("title", "a"), (e) => e.setAttribute("title", "a"), (e) => e.setAttribute("DATA-Big", "1")),
    expected: [["title"], ["title"], ["data-big"]],
  },
  "removeAttribute() counts if it was there": {
    run: () => heard((e) => e.removeAttribute("title"), (e) => e.setAttribute("title", ""), (e) => e.removeAttribute("title")),
    expected: [[], ["title"], ["title"]],
  },
  "the class, as an attribute": {
    run: () => heard((e) => e.removeAttribute("class"), (e) => e.setAttribute("class", "a"), (e) => e.setAttribute("class", "a"), (e) => e.removeAttribute("class")),
    expected: [[], ["class"], ["class"], ["class"]],
  },
  "a style counts if it changes": {
    run: () => heard((e) => (e.style.opacity = "0.5"), (e) => (e.style.opacity = "0.5"), (e) => (e.style.opacity = 0.5), (e) => e.style.setProperty("opacity", "0.6"), (e) => (e.style.width = 5), (e) => (e.style.opacity = "")),
    expected: [["style"], [], [], ["style"], [], ["style"]],
  },
  "a custom property counts if it changes": {
    run: () => heard((e) => e.style.setProperty("--a", "1"), (e) => e.style.setProperty("--a", "1"), (e) => e.style.setProperty("--a", "2"), (e) => e.style.removeProperty("--a"), (e) => e.style.removeProperty("--a")),
    expected: [["style"], [], ["style"], ["style"], []],
  },
  "each style is a write of its own": {
    run: () => heard((e) => Object.assign(e.style, { opacity: "0.5", width: "5px" }), (e) => (e.style.margin = "1px 2px")),
    expected: [["style", "style"], ["style"]],
  },
  "cssText is one write": {
    run: () => heard((e) => (e.style.cssText = "opacity: 0.5; width: 5px"), (e) => (e.style.cssText = "opacity: 0.5; width: 5px"), (e) => e.setAttribute("style", "color: red"), (e) => (e.style.cssText = "")),
    expected: [["style"], ["style"], ["style"], ["style"]],
  },
  "the text is no attribute": { run: () => heard((e) => (e.textContent = "a")), expected: [[]] },
  "it is told once, after the code that writes": {
    run: async () => {
      const said = [];
      const element = make();
      const observer = new MutationObserver(function (records, second) {
        said.push([names(records), records.every(({ target }) => target === element), second === observer, this === observer]);
      });
      observer.observe(element, { attributes: true });
      Promise.resolve().then(() => said.push("job before"));
      element.setAttribute("title", "a");
      Promise.resolve().then(() => said.push("job after"));
      element.style.opacity = "0";
      said.push("code");
      await jobs();
      return said;
    },
    expected: ["code", "job before", [["title", "style"], true, true, true], "job after"],
  },
  "what a record has": {
    run: () => {
      const element = make();
      const observer = new MutationObserver(() => {});
      observer.observe(element, { attributes: true });
      element.setAttribute("title", "a");
      const [{ type, attributeName, attributeNamespace, oldValue, previousSibling, nextSibling }] = observer.takeRecords();
      return { type, attributeName, attributeNamespace, oldValue, previousSibling, nextSibling };
    },
    expected: { type: "attributes", attributeName: "title", attributeNamespace: null, oldValue: null, previousSibling: null, nextSibling: null },
  },
  "a filter, and other options for the same element": {
    run: () => {
      const element = make();
      const observer = new MutationObserver(() => {});
      const write = () => {
        for (const name of ["title", "id"]) element.setAttribute(name, "a");
        element.style.opacity = String(Number(element.style.opacity || 0) + 1);
        return names(observer.takeRecords());
      };
      observer.observe(element, { attributeFilter: ["style", "id"] });
      const first = write();
      observer.observe(element, { attributes: true, attributeFilter: ["title"] });
      const second = write();
      observer.observe(element, { attributeFilter: [] });
      return [first, second, write()];
    },
    expected: [["id", "style"], ["title"], []],
  },
  "disconnect() forgets what is not told": {
    run: async () => {
      const said = [];
      const element = make();
      const observer = new MutationObserver((records) => said.push(names(records)));
      observer.observe(element, { attributes: true });
      element.setAttribute("title", "a");
      observer.disconnect();
      element.setAttribute("title", "b");
      await jobs();
      observer.observe(element, { attributes: true });
      element.setAttribute("id", "a");
      await jobs();
      return said;
    },
    expected: [["id"]],
  },
  "a function that writes is told again": {
    run: async () => {
      const said = [];
      const element = make();
      const observer = new MutationObserver((records) => {
        said.push(names(records));
        if (said.length < 3) element.setAttribute("id", "a");
      });
      observer.observe(element, { attributes: true });
      element.setAttribute("title", "a");
      await jobs();
      return said;
    },
    expected: [["title"], ["id"], ["id"]],
  },
  "several observers, by what is told first": {
    run: async () => {
      const said = [];
      const [a, b] = [make(), make()];
      const [first, second] = ["first", "second"].map((name) => new MutationObserver((records) => said.push([name, names(records)])));
      first.observe(a, { attributes: true });
      second.observe(b, { attributes: true });
      b.setAttribute("title", "a");
      a.setAttribute("title", "a");
      await jobs();
      return said;
    },
    expected: [["second", ["title"]], ["first", ["title"]]],
  },
  "two observers of one element": {
    run: async () => {
      const said = [];
      const element = make();
      const [first, second] = ["first", "second"].map((name) => new MutationObserver((records) => said.push([name, names(records)])));
      second.observe(element, { attributes: true });
      first.observe(element, { attributes: true });
      element.setAttribute("title", "a");
      await jobs();
      return said;
    },
    expected: [["second", ["title"]], ["first", ["title"]]],
  },
  "one observer of two elements": {
    run: () => {
      const [a, b] = [make(), make()];
      const observer = new MutationObserver(() => {});
      observer.observe(a, { attributes: true });
      observer.observe(b, { attributeFilter: ["id"] });
      for (const name of ["title", "id"]) for (const one of [b, a]) one.setAttribute(name, "a");
      return observer.takeRecords().map(({ target, attributeName }) => [target === a ? "a" : "b", attributeName]);
    },
    expected: [["a", "title"], ["b", "id"], ["a", "id"]],
  },
};
