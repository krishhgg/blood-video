// What a host offers is taken before a project could change it.
import assert from "node:assert/strict";
import { test } from "node:test";

test("connect and the writer of the host are taken, and a project cannot reach them", async () => {
  class Native {}
  let connected: unknown = null;
  const offered = {
    SceneWriter: Native,
    connect(project: unknown) {
      assert.equal(this, offered);
      connected = project;
    },
  };
  Object.assign(globalThis, { bloodVideo: offered });
  const { connect } = await import("../src/host.ts");
  assert.equal("bloodVideo" in globalThis, false);
  // Too late, for both.
  Object.assign(globalThis, { bloodVideo: { SceneWriter: class {}, connect() {} } });
  assert.equal((await import("../src/wire.ts")).SceneWriter as unknown, Native);
  const project = {};
  connect!(project);
  assert.equal(connected, project);
});
