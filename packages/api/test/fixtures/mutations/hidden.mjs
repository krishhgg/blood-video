// What an observer hears while React hides an element, because something beside it is still loading. Each step is a render: the props of the
// element, and whether the thing beside it still loads. `expected` was written before Chrome was asked: React does not finish an element
// beside something that loads, so its changes come when it is shown again, first those and then the `display`.
const once = (before, after) => [[before, false], [before, true], [after, false]];
export const HIDDEN = {
  "nothing changes": { steps: once({ title: "a" }, { title: "a" }), expected: [[], ["style"], ["style"]] },
  "a style changes when it is shown again": { steps: once({ style: { width: 1 } }, { style: { width: 2 } }), expected: [[], ["style"], ["style", "style"]] },
  "two styles change when it is shown again": { steps: once({ style: { width: 1, height: 1 } }, { style: { width: 2, height: 2 } }), expected: [[], ["style"], ["style", "style", "style"]] },
  "a style goes when it is shown again": { steps: once({ style: { width: 1 } }, {}), expected: [[], ["style"], ["style", "style"]] },
  "an attribute changes when it is shown again": { steps: once({ title: "a" }, { title: "b" }), expected: [[], ["style"], ["title", "style"]] },
  "an attribute goes when it is shown again": { steps: once({ title: "a" }, {}), expected: [[], ["style"], ["title", "style"]] },
  "a class goes when it is shown again": { steps: once({ className: "a" }, {}), expected: [[], ["style"], ["class", "style"]] },
  "a style changes while it is hidden": {
    steps: [[{ style: { width: 1 } }, false], [{ style: { width: 1 } }, true], [{ style: { width: 2 } }, true], [{ style: { width: 2 } }, false]],
    expected: [[], ["style"], [], ["style", "style"]],
  },
  "a style changes when it is hidden": { steps: [[{ style: { width: 1 } }, false], [{ style: { width: 2 } }, true], [{ style: { width: 2 } }, false]], expected: [[], ["style"], ["style", "style"]] },
};
