// When the children of an element change: what React renders one after the other, and what a project writes through a ref. record.mjs runs the
// steps in Chrome with react-dom. `own` are the steps after which an observer with `childList` hears something, and `below` those with `subtree`
// too. Both were written before Chrome was asked, from https://dom.spec.whatwg.org/#mutation-observers. An element is [tag, props, ...children].
const box = (...children) => ["div", null, ...children];
const p = (key, ...children) => ["p", { key }, ...children];
const write = (text) => ({ write: text });

export const CHILDREN = [
  { name: "nothing changes", steps: [box(p("a", "one")), box(p("a", "one"))], own: [], below: [] },
  { name: "only attributes and styles change", steps: [box(["p", { className: "a" }]), box(["p", { className: "b", style: { opacity: 0.5 } }])], own: [], below: [] },
  { name: "a child is added at the end", steps: [box(p("a")), box(p("a"), p("b"))], own: [1], below: [1] },
  { name: "a child is added in front", steps: [box(p("a")), box(p("b"), p("a"))], own: [1], below: [1] },
  { name: "a child is taken away and comes back", steps: [box(p("a"), p("b")), box(p("a")), box(p("a"), p("b"))], own: [1, 2], below: [1, 2] },
  { name: "children change places", steps: [box(p("a"), p("b"), p("c")), box(p("c"), p("a"), p("b"))], own: [1], below: [1] },
  { name: "a child gets another tag", steps: [box(["p", null]), box(["b", null])], own: [1], below: [1] },
  { name: "a grandchild is added", steps: [box(p("a")), box(p("a", ["b", null]))], own: [], below: [1] },
  { name: "a grandchild is taken away", steps: [box(p("a", ["b", null], ["i", null])), box(p("a", ["b", null]))], own: [], below: [1] },
  { name: "something far below is added", steps: [box(p("a", ["b", null, ["i", null]])), box(p("a", ["b", null, ["i", null, ["u", null]]]))], own: [], below: [1] },
  { name: "the only text changes", steps: [box("one"), box("two")], own: [], below: [] },
  { name: "a text comes and goes", steps: [box(), box("one"), box("")], own: [1, 2], below: [1, 2] },
  { name: "a text goes away", steps: [box("one"), box()], own: [1], below: [1] },
  { name: "a namespaced attribute changes below", steps: [["svg", null, ["use", { xlinkHref: "#a" }]], ["svg", null, ["use", { xlinkHref: "#b" }]]], own: [], below: [] },
  { name: "a namespaced attribute changes", steps: [["use", { xlinkHref: "#a" }], ["use", { xlinkHref: "#b" }]], own: [], below: [] },
  { name: "an empty text gets letters", steps: [box(""), box("one")], own: [1], below: [1] },
  { name: "a number changes", steps: [box(1), box(2), box(0)], own: [], below: [] },
  { name: "a text beside an element changes", steps: [box("one", ["b", null]), box("two", ["b", null])], own: [], below: [] },
  { name: "a text beside an element comes", steps: [box(null, ["b", null]), box("two", ["b", null])], own: [1], below: [1] },
  { name: "a text turns into an element", steps: [box("one"), box(["b", null])], own: [1], below: [1] },
  { name: "an element turns into a text", steps: [box(["b", null]), box("one")], own: [1], below: [1] },
  { name: "the text of a child changes", steps: [box(p("a", "one")), box(p("a", "two"))], own: [], below: [] },
  { name: "the text of a child comes", steps: [box(p("a")), box(p("a", "two"))], own: [], below: [1] },
  { name: "textContent is written", steps: [box("one"), write("two"), write("two")], own: [1, 2], below: [1, 2] },
  { name: "textContent is written over elements", steps: [box(["b", null]), write("two")], own: [1], below: [1] },
  { name: "textContent is made empty", steps: [box("one"), write(""), write("")], own: [1], below: [1] },
  { name: "React changes its text after a write", steps: [box("one"), write("two"), box("three")], own: [1], below: [1] },
];
