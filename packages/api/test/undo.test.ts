// A change that cannot be undone must stop every later request. The refusals should make that impossible, so this goes around them.
import assert from "node:assert/strict";
import { test } from "node:test";

const { beginEvaluating, hasChanges, undoChanges, untilFrameEnds } = await import("../src/environment.ts");

test("an object is protected once", () => {
  const target = {};
  const once = untilFrameEnds("it", target);
  assert.equal(untilFrameEnds("it", once), once);
  assert.equal(untilFrameEnds("it", target), once);
});

test("undoing notes nothing, so it ends", () => {
  beginEvaluating();
  let changed = 0;
  const inner = untilFrameEnds("inner", { a: 1 });
  // A Proxy of the project hides that there is a protected object behind it.
  const between = new Proxy(inner, {
    defineProperty(target, part, property) {
      if (++changed > 9) throw new Error("this goes on for ever");
      return Reflect.defineProperty(target, part, property);
    },
  });
  const outer = untilFrameEnds("outer", between) as { a: number };
  outer.a = 2;
  undoChanges();
  assert.deepEqual([outer.a, changed, hasChanges()], [1, 2, false]);
  outer.a = 3;
  assert.ok(hasChanges(), "a change after that is noted again");
  undoChanges();
  assert.equal(outer.a, 1);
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
