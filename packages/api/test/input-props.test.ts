// getInputProps(). Docs, get-input-props: the props of the command line, for the root component too.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, frame, Replayer, shuffled } from "./engine-host.ts";

const script = await bundled(join(import.meta.dirname, "fixtures/input-props/src/index.jsx"));
async function viewer(realm = bareRealm()) {
  const host = await load(realm, script);
  const replayer = new Replayer();
  const show = async (composition: string, at: number, props: object) => JSON.parse(replayer.apply((await frame(host, composition, at, props)).bytes).tree()[0]!.text!) as unknown;
  const lengths = async (props?: object) => {
    const result = await ask(host, props === undefined ? { kind: "list" } : { kind: "list", props: JSON.stringify(props) });
    assert.ok(result.status === "compositions");
    return result.compositions.map(({ durationInFrames }) => durationInFrames);
  };
  return { show, lengths };
}

test("components and the root component get the props of the request", async () => {
  const quickjs = await quickJsRealm();
  try {
    for (const { show, lengths } of [await viewer(), await viewer(quickjs)]) {
      assert.deepEqual(await lengths(), [30, 30, 30]);
      assert.deepEqual(await lengths({ seconds: 2 }), [60, 60, 60], "other props, another list");
      assert.deepEqual(await lengths({}), [30, 30, 30]);
      // Without the default props of the composition, which only the component gets.
      assert.deepEqual(await show("Values", 45, { seconds: 2, title: "given" }), [45, 60, "given", { seconds: 2, title: "given" }]);
      assert.deepEqual(await show("Values", 5, {}), [5, 30, "default", {}]);
      assert.deepEqual(await show("Remembers", 5, { title: "a" }), { title: "a" });
      assert.deepEqual(await show("Remembers", 5, { title: "b" }), { title: "b" });
    }
  } finally {
    quickjs.dispose();
  }
});

test("at the top of a module it is an error that says where to call it", () => {
  assert.throws(() => bareRealm().run(`globalThis.asksEarly = true; ${script}`), /BV3003: getInputProps\(\) while the project loads: .*not known yet.*inside a component/);
});

test("1, 4 and 8 workers give the same frames in any order, also if a component changes the object", async () => {
  const props = { list: [1, 2], title: "given" };
  const jobs = Array.from({ length: 24 }, (_, index) => index);
  for (const [count, order] of [[1, jobs], [1, shuffled(jobs)], [4, shuffled(jobs, 2)], [8, shuffled(jobs, 3)]] as const) {
    const workers = await Promise.all(Array.from({ length: count }, () => viewer()));
    for (const [index, job] of order.entries()) {
      const { show } = workers[index % count]!;
      if (job % 2 === 0) assert.deepEqual(await show("Changes", job, props), [{ list: [1, 2, 3], title: "changed" }, props], `${count} workers`);
      else assert.deepEqual(await show("Values", job, props), [job, 30, "given", props], `${count} workers`);
    }
  }
});
