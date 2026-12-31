// What an <input> shows while React gives it other props, one step after the other: the text in it, or "refused" from the step on at which
// Blood Video says that it does not draw this. `focus` is whether it has the focus after the first step. The texts were written down from
// a first look at react-dom 19.3.1; record.mjs asks Chrome again for all of them.
export const CASES = [
  { name: "value changes", steps: [[{ value: "a" }, "a"], [{ value: "b" }, "b"], [{ value: "" }, ""]] },
  { name: "value wins over defaultValue", steps: [[{ value: "b", defaultValue: "c" }, "b"], [{ value: "b", defaultValue: "d" }, "b"]] },
  { name: "the same defaultValue", steps: [[{ defaultValue: "a" }, "a"], [{ defaultValue: "a", id: "x" }, "a"]] },
  { name: "defaultValue after an empty one", steps: [[{ defaultValue: "" }, ""], [{ defaultValue: "b" }, "b"]] },
  { name: "defaultValue after none", steps: [[{ placeholder: "p" }, ""], [{ defaultValue: "b" }, "b"]] },
  { name: "defaultValue before value", steps: [[{ defaultValue: "b" }, "b"], [{ value: "c" }, "c"]] },
  { name: "value and then the same defaultValue", steps: [[{ value: "b" }, "b"], [{ defaultValue: "b" }, "b"]] },
  { name: "numbers", steps: [[{ value: 7 }, "7"], [{ value: 7.5 }, "7.5"]] },
  { name: "defaultValue changes", steps: [[{ defaultValue: "a" }, "a"], [{ defaultValue: "b" }, "refused", "a"]] },
  { name: "defaultValue goes", steps: [[{ defaultValue: "b" }, "b"], [{}, "refused", "b"]] },
  { name: "value goes", steps: [[{ value: "b" }, "b"], [{}, "refused", "b"]] },
  { name: "value and then another defaultValue", steps: [[{ value: "b" }, "b"], [{ defaultValue: "c" }, "refused", "b"]] },
  { name: "an empty value and then a defaultValue", steps: [[{ value: "" }, ""], [{ defaultValue: "c" }, "refused", "c"]] },
  { name: "autoFocus", focus: true, steps: [[{ autoFocus: true }, "refused", ""]] },
  { name: "autoFocus that is false", steps: [[{ autoFocus: false, value: "a" }, "a"]] },
  { name: "autoFocus on a <button>", tag: "button", focus: true, steps: [[{ autoFocus: true }, "refused", ""]] },
  { name: "autoFocus on a <div>", tag: "div", steps: [[{ autoFocus: true, tabIndex: 0 }, ""]] },
];
