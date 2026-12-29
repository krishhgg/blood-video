// A change that cannot be undone must stop every later request. The refusals should make that impossible, so this goes around them.
import assert from "node:assert/strict";
import { test } from "node:test";

const { beginEvaluating, hasChanges, startNextFrameFresh, undoAfterFrame, undoChanges, untilFrameEnds } = await import("../src/environment.ts");

test("an object is protected once", () => {
  const target = {};
  const once = untilFrameEnds("it", target);
  assert.equal(untilFrameEnds("it", once), once);
  assert.equal(untilFrameEnds("it", target), once);
});

// First, because the tests below leave changes that cannot be undone.
test("a timer that is set while a frame is undone is refused", () => {
  beginEvaluating();
  let runs = 0;
  undoAfterFrame(() => void (runs++ === 0 && startNextFrameFresh())); // As setTimeout() does.
  assert.throws(undoChanges, /while a frame is undone/);
  undoChanges();
  assert.equal(hasChanges(), false);
});

test("undoing ends, also if it runs code of the project", () => {
  beginEvaluating();
  const inner = untilFrameEnds("inner", { a: 1 });
  // A Proxy of the project hides that there is a protected object behind it, so taking back a change of `outer` is a new one of `inner`.
  let writes = 0;
  const between = new Proxy(inner, {
    defineProperty(target, part, property) {
      if (++writes > 9) throw new Error("this goes on for ever");
      return Reflect.defineProperty(target, part, property);
    },
  });
  const outer = untilFrameEnds("outer", between) as { a: number };
  outer.a = 2;
  assert.throws(undoChanges, /a change to inner\.a while a frame is undone/);
  assert.deepEqual([outer.a, hasChanges()], [1, true]);
});

test("undoing says so if it does not work, each time", () => {
  beginEvaluating();
  const target: Record<string, unknown> = { a: 1 };
  const guarded = untilFrameEnds("it", target) as Record<string, unknown>;
  guarded["b"] = 2;
  guarded["a"] = 3;
  Object.defineProperty(target, "b", { configurable: false });
  for (let i = 0; i < 2; i++) assert.throws(undoChanges, /What a frame did to it\.b cannot be undone/);
  assert.equal(target["a"], 1);
  assert.ok(hasChanges());
});
