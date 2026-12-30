// Pages that mix promises, effects, states, timers and animation frames, and write down in which order things happen. For react-order.test.ts.
// @ts-nocheck
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useCurrentFrame } from "remotion";
const LOG = (globalThis.LOG ??= []);
const L = (x) => void LOG.push(x);
const job = (f) => void Promise.resolve().then(f);
const zero = (f) => void setTimeout(f, 0);
/** Runs both in each frame, and also when `also` changes. */
const both = (layout, effect, also = 0) => {
  const f = useCurrentFrame();
  useLayoutEffect(() => {
    L("l");
    layout?.(f);
  }, [f, also]);
  useEffect(() => {
    L("e");
    effect?.(f);
  }, [f, also]);
  return f;
};
/** A state that says in which frame it was set last, so that each frame sets it once. */
const useOnce = () => {
  const f = useCurrentFrame();
  const [s, set] = useState(-1);
  return [s === f ? 1 : 0, () => set(f)];
};
const Out = ({ children }) => <p>{children}</p>;
export const scenes = {
  LayoutJob() {
    L("r");
    both(() => job(() => L("j")));
    return <Out>x</Out>;
  },
  LayoutChain() {
    L("r");
    both(() =>
      job(() => {
        L("j1");
        job(() => {
          L("j2");
          job(() => L("j3"));
        });
      }),
    );
    return <Out>x</Out>;
  },
  Microtasks() {
    L("r");
    both(
      () =>
        queueMicrotask(() => {
          L("m1");
          queueMicrotask(() => L("m2"));
        }),
      () => queueMicrotask(() => L("me")),
    );
    return <Out>x</Out>;
  },
  TwoEffects() {
    const f = useCurrentFrame();
    L("r");
    useEffect(() => {
      L("e1");
      job(() => L("j1"));
    }, [f]);
    useEffect(() => {
      L("e2");
      job(() => L("j2"));
    }, [f]);
    return <Out>x</Out>;
  },
  LayoutSets() {
    const [a, set] = useOnce();
    L("r" + a);
    both(() => {
      set();
      job(() => L("j"));
    });
    return <Out>{a}</Out>;
  },
  JobSets() {
    const [a, set] = useOnce();
    L("r" + a);
    both(() =>
      job(() => {
        L("j");
        set();
      }),
    );
    return <Out>{a}</Out>;
  },
  EffectSets() {
    const [a, set] = useOnce();
    L("r" + a);
    both(null, () => {
      set();
      job(() => L("j"));
    });
    return <Out>{a}</Out>;
  },
  TwoJobsSet() {
    const [a, setA] = useOnce();
    const [b, setB] = useOnce();
    L("r" + a + b);
    both(() => {
      job(() => {
        L("j1");
        setA();
      });
      job(() => {
        L("j2");
        setB();
      });
    });
    return (
      <Out>
        {a}
        {b}
      </Out>
    );
  },
  EffectChain() {
    const [a, set] = useOnce();
    L("r" + a);
    both(null, () =>
      job(() => {
        L("j1");
        job(() => {
          L("j2");
          job(() => {
            L("j3");
            set();
          });
        });
      }),
    );
    return <Out>{a}</Out>;
  },
  AllSet() {
    const [a, setA] = useOnce();
    const [b, setB] = useOnce();
    const [c, setC] = useOnce();
    L("r" + a + b + c);
    both(
      () => {
        setA();
        job(() => {
          L("j");
          setB();
        });
      },
      () => setC(),
    );
    return (
      <Out>
        {a}
        {b}
        {c}
      </Out>
    );
  },
  Timers() {
    L("r");
    both(
      () => {
        zero(() => L("tl"));
        job(() => L("j"));
      },
      () => zero(() => L("te")),
    );
    return <Out>x</Out>;
  },
  Frames() {
    L("r");
    both(
      () => {
        requestAnimationFrame(() => L("al"));
        job(() => {
          L("j");
          requestAnimationFrame(() => L("aj"));
        });
      },
      () => requestAnimationFrame(() => L("ae")),
    );
    return <Out>x</Out>;
  },
  TimerSets() {
    const [a, set] = useOnce();
    L("r" + a);
    both(
      () => job(() => L("j")),
      () => {
        if (!a)
          zero(() => {
            L("t");
            set();
          });
      },
      a,
    );
    return <Out>{a}</Out>;
  },
  FrameSets() {
    const [a, set] = useOnce();
    L("r" + a);
    both(
      () => job(() => L("j")),
      () => {
        if (!a)
          requestAnimationFrame(() => {
            L("a");
            set();
          });
      },
      a,
    );
    return <Out>{a}</Out>;
  },
  TimerReads() {
    const [a, set] = useOnce();
    const [seen, see] = useState("-");
    const ref = useRef("-");
    L("r" + a);
    both(
      () => {
        ref.current = "early";
        job(() => {
          L("j");
          ref.current = "late";
        });
      },
      () => {
        if (!a)
          zero(() => {
            L("t");
            set();
          });
        else see(ref.current);
      },
      a,
    );
    return <Out>{seen}</Out>;
  },
  TimerFlushes() {
    const [a, set] = useOnce();
    L("r" + a);
    both(
      () => job(() => L("j")),
      () => {
        if (!a)
          zero(() => {
            L("t");
            flushSync(set);
            L("after");
          });
      },
      a,
    );
    return <Out>{a}</Out>;
  },
  Async() {
    const [a, set] = useOnce();
    L("r" + a);
    both(null, async () => {
      await null;
      L("j1");
      await null;
      L("j2");
      set();
      await null;
      L("j3");
    });
    return <Out>{a}</Out>;
  },
  JobsApart() {
    const [a, setA] = useOnce();
    const [b, setB] = useOnce();
    L("r" + a + b);
    both(null, () =>
      job(() => {
        L("j1");
        setA();
        job(() => {
          L("j2");
          setB();
        });
      }),
    );
    return (
      <Out>
        {a}
        {b}
      </Out>
    );
  },
  EffectAndJobSet() {
    const [a, setA] = useOnce();
    const [b, setB] = useOnce();
    const n = useRef(0),
      f = useCurrentFrame(),
      of = useRef(-1);
    if (of.current !== f) {
      of.current = f;
      n.current = 0;
    }
    n.current++;
    L("r" + a + b);
    both(null, () => {
      setA();
      job(() => {
        L("j");
        setB();
      });
    });
    return (
      <Out>
        {a}
        {b} in {n.current}
      </Out>
    );
  },
  EffectReads() {
    const [a, set] = useOnce();
    const [seen, see] = useState("-");
    const ref = useRef("-");
    L("r" + a);
    both(
      () => {
        ref.current = "early";
        job(() => {
          L("j");
          ref.current = "late";
        });
      },
      () => {
        if (!a) set();
        else see(ref.current);
      },
      a,
    );
    return <Out>{seen}</Out>;
  },
  TimerAndJobSet() {
    const [a, setA] = useOnce();
    const [b, setB] = useOnce();
    L("r" + a + b);
    both(() => {
      zero(() => {
        L("t");
        setA();
      });
      job(() => {
        L("j");
        setB();
      });
    });
    return (
      <Out>
        {a}
        {b}
      </Out>
    );
  },
  Family() {
    const f = useCurrentFrame();
    L("rp");
    const Child = scenes.Kid;
    useLayoutEffect(() => {
      L("lp");
      job(() => L("jp"));
    }, [f]);
    useEffect(() => {
      L("ep");
    }, [f]);
    return <Child />;
  },
  Cleans() {
    const f = useCurrentFrame();
    L("r");
    useLayoutEffect(() => {
      L("l");
      job(() => L("j"));
      return () => {
        L("cl");
        job(() => L("jcl"));
      };
    }, [f]);
    useEffect(() => {
      L("e");
      return () => {
        L("ce");
        job(() => L("jce"));
      };
    }, [f]);
    return <Out>x</Out>;
  },
  Kid() {
    const f = useCurrentFrame();
    L("rc");
    useLayoutEffect(() => {
      L("lc");
      job(() => L("jc"));
    }, [f]);
    useEffect(() => {
      L("ec");
      job(() => L("jec"));
    }, [f]);
    return <Out>x</Out>;
  },
};
