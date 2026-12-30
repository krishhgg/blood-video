// What an IntersectionObserver tells, written down from the specification before the first run of record.mjs. The page is 800 x 600.
// Three answers of Chrome were different, and are marked with "Chrome".
// https://w3c.github.io/IntersectionObserver/#update-intersection-observations-algo
import { createElement as h, useEffect, useRef } from "react";

const four = ({ x, y, width, height }) => [x, y, width, height].join(" ");
const short = (value) => Math.round(value * 1e4) / 1e4;
/** The element, whether it is in view, how much of it, and which part. */
const all = ({ target, isIntersecting, intersectionRatio, intersectionRect }) => `${target.getAttribute("id")} ${isIntersecting} ${short(intersectionRatio)} (${four(intersectionRect)})`;
function useWatch(say, names, options, told = () => {}) {
  const refs = useRef({});
  const observer = useRef(null);
  useEffect(() => {
    observer.current = new IntersectionObserver((entries, self) => {
      say(entries.map(all).join(", "));
      told(entries, self);
    }, options);
    for (const name of names) observer.current.observe(refs.current[name]);
    return () => observer.current.disconnect();
  }, []);
  const box = (name, [left, top, width, height], more = {}, ...children) =>
    h("div", { key: name, id: name, ref: (element) => { if (element !== null) refs.current[name] = element; }, style: { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, ...more } }, ...children);
  return [box, refs, observer];
}

/** Each scene gets the frame and say(). `expected` has what was said in each frame. */
export const INTERSECTION = {
  "the first call has every element, and then only what changes": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a", "b"]);
      return h("div", null, box("a", [10, 20, 100, 50]), box("b", [frame < 2 ? 900 : 700, 0, 50, 50]));
    },
    expected: [["a true 1 (10 20 100 50), b false 0 (0 0 0 0)"], [], ["b true 1 (700 0 50 50)"], []],
  },
  "a part of it, and more of it is nothing new": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"]);
      return h("div", null, box("a", [-50 + 10 * frame, 20, 100, 50]));
    },
    expected: [["a true 0.5 (0 20 50 50)"], [], []],
  },
  // At -100 the element only touches the edge. That counts, with a ratio of 0.
  "several thresholds": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], { threshold: [1, 0, 0.5] });
      return h("div", null, box("a", [[-80, -50, -40, 0, -100, -101][frame], 20, 100, 50]));
    },
    expected: [["a true 0.2 (0 20 20 50)"], ["a true 0.5 (0 20 50 50)"], [], ["a true 1 (0 20 100 50)"], ["a true 0 (0 20 0 50)"], ["a false 0 (0 0 0 0)"]],
  },
  // Chrome. By the specification, an element is in view as soon as any part of it is.
  "less of it than the only threshold is not in view": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], { threshold: 0.5 });
      return h("div", null, box("a", [[-80, -70, -40, -90][frame], 20, 100, 50]));
    },
    expected: [["a false 0.2 (0 20 20 50)"], [], ["a true 0.6 (0 20 60 50)"], ["a false 0.1 (0 20 10 50)"]],
  },
  "an element without a size is in view if its place is": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"]);
      return h("div", null, box("a", [frame < 1 ? 5 : 900, 5, 0, 0]));
    },
    expected: [["a true 1 (5 5 0 0)"], ["a false 0 (0 0 0 0)"]],
  },
  "display: none": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"]);
      return h("div", null, box("a", [5, 5, 10, 10], { display: frame < 1 ? "none" : "block" }));
    },
    expected: [["a false 0 (0 0 0 0)"], ["a true 1 (5 5 10 10)"]],
  },
  "one that nobody can see is still in view": {
    scene: ({ say }) => {
      const [box] = useWatch(say, ["a", "b"]);
      return h("div", null, box("a", [5, 5, 10, 10], { opacity: "0" }), box("b", [5, 5, 10, 10], { visibility: "hidden" }));
    },
    expected: [["a true 1 (5 5 10 10), b true 1 (5 5 10 10)"], []],
  },
  "a margin": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], { rootMargin: "0px 0px -10%" }, ([{ rootBounds }]) => say(four(rootBounds)));
      return h("div", null, box("a", [5, [550, 530][frame], 10, 20]));
    },
    expected: [["a false 0 (0 0 0 0)", "0 0 800 540"], ["a true 0.5 (5 530 10 10)", "0 0 800 540"]],
  },
  "a margin outside of the page": {
    scene: ({ say }) => {
      const [box] = useWatch(say, ["a"], { rootMargin: "100px" }, ([{ rootBounds }]) => say(four(rootBounds)));
      return h("div", null, box("a", [850, 5, 10, 20]));
    },
    expected: [["a true 1 (850 5 10 20)", "-100 -100 1000 800"]],
  },
  "what an element around it cuts off": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["b"]);
      return h("div", null, box("a", [100, 100, 100, 100], { overflow: "hidden" }, box("b", [[50, 120][frame], 0, 100, 100])));
    },
    expected: [["b true 0.5 (150 100 50 100)"], ["b false 0 (0 0 0 0)"]],
  },
  "after a transform": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], undefined, ([{ boundingClientRect }]) => say(four(boundingClientRect)));
      return h("div", null, box("a", [10, 10, 100, 100], { transform: ["translateX(-60px)", "translateX(-120px)"][frame] }));
    },
    expected: [["a true 0.5 (0 10 50 100)", "-50 10 100 100"], ["a false 0 (0 0 0 0)", "-110 10 100 100"]],
  },
  // Chrome. The ratio is 0.74375, which a number of 32 bits puts below the half.
  "parts of a pixel": {
    scene: ({ say }) => {
      const [box] = useWatch(say, ["a", "b"], undefined, ([{ boundingClientRect }]) => say(four(boundingClientRect)));
      return h("div", null, box("a", [10.5, 20.25, 100.5, 50.75]), box("b", [-20.5, 10, 80, 10.5]));
    },
    expected: [["a true 1 (10.5 20.25 100.5 50.75), b true 0.7437 (0 10 59.5 10.5)", "10.5 20.25 100.5 50.75"]],
  },
  "a scale, also of the element that cuts off": {
    scene: ({ say }) => {
      const [box] = useWatch(say, ["b"], undefined, ([{ boundingClientRect }]) => say(four(boundingClientRect)));
      return h("div", null, box("a", [100, 100, 100, 100], { overflow: "hidden", transform: "scale(2)", transformOrigin: "0 0" }, box("b", [50, 0, 100, 100])));
    },
    expected: [["b true 0.5 (200 100 100 200)", "200 100 200 200"]],
  },
  "an element that goes away": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], undefined, ([{ boundingClientRect }]) => say(four(boundingClientRect)));
      return h("div", null, frame < 1 ? box("a", [10, 10, 100, 100]) : null);
    },
    expected: [["a true 1 (10 10 100 100)", "10 10 100 100"], ["a false 0 (0 0 0 0)", "0 0 0 0"], []],
  },
  "to watch it again does nothing, but after unobserve() it is told again": {
    scene: ({ frame, say }) => {
      const [box, refs, observer] = useWatch(say, ["a"]);
      useEffect(() => {
        if (frame === 2) observer.current.unobserve(refs.current.a);
        if (frame > 0) observer.current.observe(refs.current.a);
      });
      return h("div", null, box("a", [10, 10, 100, 100]));
    },
    expected: [["a true 1 (10 10 100 100)"], [], ["a true 1 (10 10 100 100)"], []],
  },
  "only once": {
    scene: ({ frame, say }) => {
      const [box] = useWatch(say, ["a"], undefined, ([{ target }], self) => self.unobserve(target));
      return h("div", null, box("a", [frame < 1 ? 10 : 900, 10, 100, 100]));
    },
    expected: [["a true 1 (10 10 100 100)"], [], []],
  },
  // The order is that of the specification. In Chrome it was not always the same.
  "two observers, in the order in which they were made": {
    varies: true,
    scene: ({ say }) => {
      const [box] = useWatch((text) => { say(`first: ${text}`); Promise.resolve().then(() => say("job")); }, ["a"]);
      const [other] = useWatch((text) => say(`second: ${text}`), ["b"]);
      return h("div", null, other("b", [1, 2, 3, 4]), box("a", [5, 6, 7, 8]));
    },
    expected: [["first: a true 1 (5 6 7 8)", "job", "second: b true 1 (1 2 3 4)"], []],
  },
  // Chrome. By the specification, the entries that are made stay, and are told.
  // The order is that of the specification. In Chrome it was not always the same.
  "an observer that stops a later one, or takes its element": {
    varies: true,
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { say(`first: ${text}`); later.current[0].current.disconnect(); later.current[2].current.unobserve(later.current[1].current.c); }, ["a"]);
      const [second, , observer] = useWatch((text) => say(`second: ${text}`), ["b"]);
      const [third, refs, last] = useWatch((text) => say(`third: ${text}`), ["c"]);
      later.current = [observer, refs, last];
      return h("div", null, box("a", [5, 6, 7, 8]), second("b", [1, 2, 3, 4]), third("c", [1, 2, 3, 4]));
    },
    expected: [["first: a true 1 (5 6 7 8)"], []],
  },
  // The order is that of the specification. In Chrome it was not always the same.
  "an observer that takes one of two elements from a later one": {
    varies: true,
    scene: ({ say }) => {
      const later = useRef(null);
      const [box] = useWatch((text) => { say(`first: ${text}`); later.current[1].current.unobserve(later.current[0].current.b); }, ["a"]);
      const [second, refs, observer] = useWatch((text) => say(`second: ${text}`), ["b", "c"]);
      later.current = [refs, observer];
      return h("div", null, box("a", [5, 6, 7, 8]), second("b", [1, 2, 3, 4]), second("c", [2, 2, 3, 4]));
    },
    expected: [["first: a true 1 (5 6 7 8)", "second: c true 1 (2 2 3 4)"], []],
  },
  // As above: ratios and thresholds are numbers of 32 bits, so a ratio of 0.3 reaches the threshold 0.3.
  "ratios and thresholds with all digits": {
    scene: ({ say }) => {
      const [box, , observer] = useWatch(() => {}, ["a", "b", "c", "d"], { threshold: [0.3, 0.1] }, (entries) => say([...entries.map(({ intersectionRatio, isIntersecting }) => `${intersectionRatio} ${isIntersecting}`), ...observer.current.thresholds].join(", ")));
      return h("div", null, box("a", [-70, 0, 100, 10]), box("b", [-90, 0, 100, 10]), box("c", [-2, 0, 3, 3]), box("d", [-20.5, 10, 80, 10.5]));
    },
    expected: [["0.30000001192092896 true, 0.10000000149011612 true, 0.3333333432674408 true, 0.7437499761581421 true, 0.10000000149011612, 0.30000001192092896"]],
  },
  "what it says of itself": {
    scene: ({ say }) => {
      useEffect(() => {
        const of = (options) => { const { root, rootMargin, thresholds } = new IntersectionObserver(() => {}, options); return JSON.stringify([root, rootMargin, thresholds]); };
        say([undefined, { threshold: [1, 0.25], rootMargin: "5px 10%" }, { threshold: [] }, { root: null, rootMargin: "" }].map(of).join(" "));
        const one = new IntersectionObserver(() => {});
        say(JSON.stringify([one.takeRecords(), one.scrollMargin, one.delay, one.trackVisibility, Object.isFrozen(one.thresholds)]));
      }, []);
      return h("div");
    },
    expected: [['[null,"0px 0px 0px 0px",[0]] [null,"5px 10% 5px 10%",[0.25,1]] [null,"0px 0px 0px 0px",[0]] [null,"0px 0px 0px 0px",[0]]', '[[],"0px 0px 0px 0px",0,false,true]']],
  },
  "what is not allowed": {
    scene: ({ say }) => {
      useEffect(() => {
        const nameOf = (run) => { try { run(); return "nothing"; } catch (error) { return error.name; } };
        const make = (options) => () => new IntersectionObserver(() => {}, options);
        const one = new IntersectionObserver(() => {});
        say([() => new IntersectionObserver(), () => new IntersectionObserver(5), () => IntersectionObserver(() => {}), make({ threshold: 2 }), make({ threshold: -1 }), make({ threshold: NaN }), make({ rootMargin: "5" }), make({ rootMargin: "5em" }), make({ rootMargin: "0" }), make({ root: {} }), () => one.observe(null), () => one.observe({}), () => one.unobserve(document.createElement("div"))].map(nameOf).join(" "));
      }, []);
      return h("div");
    },
    expected: [["TypeError TypeError TypeError RangeError RangeError TypeError SyntaxError SyntaxError SyntaxError TypeError TypeError TypeError nothing"]],
  },
};
