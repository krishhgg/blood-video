// Pages with a timer that an effect may come before or after. The log says what came first, and the page shows what the effect has read.
// For react-order.test.ts.
// @ts-nocheck
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useCurrentFrame } from "remotion";
const LOG = (globalThis.LOG ??= []);
const L = (x) => void LOG.push(x);
const page = (from, ms) => () => {
  const f = useCurrentFrame(),
    ref = useRef("none"),
    last = useRef(-1);
  const [seen, see] = useState("");
  const start = () =>
    void setTimeout(() => {
      L("t");
      ref.current = "timer";
    }, ms);
  if (last.current !== f) {
    last.current = f;
    ref.current = "none";
    if (from === "render") start();
  }
  useLayoutEffect(() => {
    L("l");
    if (from === "layout") start();
    if (from === "job") {
      start();
      Promise.resolve().then(() => L("j"));
    }
  }, [f]);
  useEffect(() => {
    L("e");
    see(ref.current);
    if (from === "effect") start();
  }, [f]);
  return <p id="s">{seen}</p>;
};
/** The same after an update that a timer starts. */
const again = (from, ms, by) => () => {
  const f = useCurrentFrame(),
    ref = useRef("none");
  const [n, set] = useState(-1);
  const [seen, see] = useState("");
  const now = n === f;
  useLayoutEffect(() => {
    ref.current = "none";
    if (!now) return;
    L("l");
    if (from === "layout")
      setTimeout(() => {
        L("t");
        ref.current = "timer";
      }, ms);
  }, [f, now]);
  useEffect(() => {
    if (!now) {
      if (by === "timer") setTimeout(() => set(f), 8);
      else set(f);
      return;
    }
    L("e");
    see(ref.current);
  }, [f, now]);
  return <p id="s">{seen}</p>;
};
export const timers = {};
for (const from of ["render", "layout", "job", "effect"]) for (const ms of [0, 1, 4]) timers[`${from}-${ms}`] = page(from, ms);
for (const by of ["timer", "effect"]) for (const ms of [0, 1, 4]) timers[`by-${by}-${ms}`] = again("layout", ms, by);
/** What one of them does in useLayoutEffect(). */
const edge =
  (start, more = () => {}) =>
  () => {
    const f = useCurrentFrame(),
      ref = useRef("none");
    const [seen, see] = useState("");
    const [, set] = useState(-1);
    const say = (what) => {
      L(what);
      ref.current = what;
    };
    useLayoutEffect(() => {
      ref.current = "none";
      L("l");
      start(say);
      more(() => set(f));
    }, [f]);
    useEffect(() => {
      L("e");
      see(ref.current);
    }, [f]);
    return <p id="s">{seen}</p>;
  };
timers.inJob = edge(
  (say) =>
    void Promise.resolve().then(() => {
      L("j");
      setTimeout(() => say("t"), 0);
    }),
);
timers.two = edge((say) => {
  setTimeout(() => say("t1"), 0);
  setTimeout(() => say("t2"), 0);
});
timers.nested = edge(
  (say) =>
    void setTimeout(() => {
      say("t1");
      setTimeout(() => say("t2"), 0);
    }, 0),
);
timers.jobOfTimer = edge(
  (say) =>
    void setTimeout(() => {
      say("t");
      Promise.resolve().then(() => say("j"));
    }, 0),
);
timers.interval = edge((say) => {
  const id = setInterval(() => {
    clearInterval(id);
    say("t");
  }, 0);
});
timers.none = edge((say) => void setTimeout(() => say("t")));
timers.minus = edge((say) => void setTimeout(() => say("t"), -5));
timers.half = edge((say) => void setTimeout(() => say("t"), 0.5));
timers.cleared = edge((say) => {
  const id = setTimeout(() => say("t"), 0);
  clearTimeout(id);
});
timers.layoutSets = edge(
  (say) => void setTimeout(() => say("t"), 0),
  (set) => set(),
);
timers.flush = () => {
  const f = useCurrentFrame(),
    ref = useRef("none");
  const [n, set] = useState(-1);
  const [seen, see] = useState("");
  const now = n === f;
  useLayoutEffect(() => {
    ref.current = "none";
    if (now) {
      L("l");
      setTimeout(() => {
        L("t");
        ref.current = "t";
      }, 0);
    }
  }, [f, now]);
  useEffect(() => {
    if (!now) setTimeout(() => flushSync(() => set(f)), 8);
    else {
      L("e");
      see(ref.current);
    }
  }, [f, now]);
  return <p id="s">{seen}</p>;
};
timers.states = () => {
  const f = useCurrentFrame();
  const [a, setA] = useState(-1);
  const [b, setB] = useState(-1);
  L(`r${+(a === f)}${+(b === f)}`);
  useLayoutEffect(
    () =>
      void setTimeout(() => {
        L("t");
        setA(f);
      }, 0),
    [f],
  );
  useEffect(() => {
    L("e");
    setB(f);
  }, [f]);
  return (
    <p id="s">
      {+(a === f)}
      {+(b === f)}
    </p>
  );
};
