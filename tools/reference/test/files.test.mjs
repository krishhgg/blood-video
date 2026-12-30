import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { differences, finishFolder, hashList, hashListProblems, listFiles, outputFolder, save, toJson } from "../lib/files.mjs";
import { temporaryFolder } from "./folder.mjs";

const folder = (t, files) => {
  const dir = temporaryFolder(t);
  for (const [name, text] of Object.entries(files)) save(join(dir, name), text);
  return dir;
};

test("toJson keeps every value", () => {
  const value = { a: [1, 0.1, null, "x\n"], b: { c: [], d: {} }, e: [{ f: true }], long: Array(200).fill(1.5) };
  assert.deepEqual(JSON.parse(toJson(value)), value);
});

test("differences reports changed, missing and extra files", (t) => {
  const left = folder(t, { same: "1", changed: "1", "sub/gone": "1" });
  const right = folder(t, { same: "1", changed: "2", extra: "1" });
  assert.deepEqual(differences(left, left), []);
  assert.deepEqual(differences(left, right), ["changed: different bytes", "extra: only on the right", "sub/gone: only on the left"]);
});

test("differences refuses an empty folder", (t) => {
  assert.throws(() => differences(folder(t, { a: "1" }), folder(t, {})), /Nothing to compare/);
});

test("hashList uses the sha256sum format", (t) => {
  assert.equal(hashList(folder(t, { a: "abc" }), ["a"]), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  a\n");
});

test("hashListProblems notices every kind of damage", (t) => {
  const damaged = (damage) => {
    const dir = folder(t, { a: "1", "sub/b": "2" });
    save(join(dir, "SHA256SUMS"), hashList(dir, listFiles(dir)));
    damage?.(dir);
    return hashListProblems(dir);
  };
  const sums = (text) => (dir) => writeFileSync(join(dir, "SHA256SUMS"), text);
  assert.deepEqual(damaged(), []);
  assert.deepEqual(damaged((dir) => writeFileSync(join(dir, "a"), "x")), ["a: hash does not match"]);
  assert.deepEqual(damaged((dir) => writeFileSync(join(dir, "c"), "x")), ["c: not listed"]);
  assert.deepEqual(damaged((dir) => rmSync(join(dir, "a"))), ["a: listed but missing"]);
  assert.deepEqual(damaged(sums(`${"0".repeat(64)}  corrupted.png\n`)), ["a: not listed", "corrupted.png: listed but missing", "sub/b: not listed"]);
  const gone = folder(t, { a: "1", b: "2" });
  save(join(gone, "SHA256SUMS"), hashList(gone, ["a", "b"]));
  for (const file of ["a", "b"]) rmSync(join(gone, file));
  assert.deepEqual(hashListProblems(gone, (file) => file === "a"), ["b: listed but missing"]);
  assert.match(damaged(sums("garbage\n"))[0], /cannot read the line/);
  const twice = (dir) => writeFileSync(join(dir, "SHA256SUMS"), hashList(dir, ["a", "a", "sub/b"]));
  assert.deepEqual(damaged(twice), ["SHA256SUMS: a is listed twice"]);
  assert.match(damaged(sums(""))[0], /lists no files/);
});

test("outputFolder takes a new or an empty folder, and makes a new one when none is given", (t) => {
  const dir = folder(t, { "full/a": "1", file: "1", "usual/a": "1", "usual-2/a": "1" });
  mkdirSync(join(dir, "empty"));
  assert.equal(outputFolder(join(dir, "some/new"), "x"), join(dir, "some/new"));
  assert.equal(outputFolder(join(dir, "empty"), "x"), join(dir, "empty"));
  utimesSync(join(dir, "full"), 1, 1);
  for (const name of ["full", "file", ".", "full/../full"]) assert.throws(() => outputFolder(join(dir, name), "x"), /not an empty folder/, name);
  assert.deepEqual(listFiles(join(dir, "full")), ["a"]);
  assert.equal(statSync(join(dir, "full")).mtimeMs, 1000, "not even a mark was in it for a moment");
  assert.equal(outputFolder(undefined, join(dir, "usual")), join(dir, "usual-3"));
  assert.equal(outputFolder(undefined, join(dir, "other")), join(dir, "other"));
  // Still empty, but in use.
  for (const name of ["some/new", "empty", "other"]) assert.throws(() => outputFolder(join(dir, name), "x"), /another script is using it/, name);
  finishFolder(join(dir, "empty"));
  assert.deepEqual(listFiles(join(dir, "empty")), []);
});

test("of two scripts at the same time only one gets a folder", async (t) => {
  const dir = temporaryFolder(t);
  // Both wait for the same moment. Then each takes its folder, writes a file with its own number, and lists what is there.
  const code = `const { outputFolder, finishFolder, listFiles, save } = await import(process.argv[1]);
    const [given, usual, moment, id] = process.argv.slice(2);
    while (Date.now() < Number(moment));
    const out = outputFolder(given || undefined, usual);
    await new Promise((done) => setTimeout(done, 100));
    save(out + "/" + id, id);
    finishFolder(out);
    console.log(JSON.stringify([out, listFiles(out)]));`;
  const start = (given, usual, moment, id) => new Promise((done) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", code, new URL("../lib/files.mjs", import.meta.url).href, given, usual, String(moment), id]);
    let [said, problem] = ["", ""];
    child.stdout.on("data", (bytes) => (said += bytes));
    child.stderr.on("data", (bytes) => (problem += bytes));
    child.on("close", (status) => done({ status, problem, ...(status === 0 && { result: JSON.parse(said) }) }));
  });
  const both = (given, usual) => { const moment = Date.now() + 400; return Promise.all(["1", "2"].map((id) => start(given, usual, moment, id))); };
  for (let round = 0; round < 5; round++) {
    const usual = join(dir, `usual${round}`);
    const free = await both("", usual);
    assert.deepEqual(free.map((r) => r.status), [0, 0], free.map((r) => r.problem).join());
    assert.deepEqual(free.map((r) => r.result[0]).sort(), [usual, `${usual}-2`]);
    assert.deepEqual(free.map((r) => r.result[1]), [["1"], ["2"]]);
    const [fresh, empty] = [join(dir, `new${round}`), join(dir, `empty${round}`)];
    mkdirSync(empty);
    for (const given of [fresh, empty]) {
      const results = await both(given, "x");
      const winner = results.findIndex((r) => r.status === 0);
      assert.deepEqual(results.map((r) => r.status).sort(), [0, 1], results.map((r) => r.problem).join());
      assert.match(results[1 - winner].problem, /another script is using it/);
      assert.deepEqual(listFiles(given), [String(winner + 1)]);
    }
  }
});

test("a script that comes in between cannot spoil the hash list, nor lose its own mark", async (t) => {
  // Two real processes that stop at named steps until the test lets them go on. So each round has one fixed order.
  const code = `import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const [files, out, marks, id] = process.argv.slice(1);
    const { existsSync, writeFileSync, readdirSync } = fs;
    const pause = new Int32Array(new SharedArrayBuffer(4));
    const hold = (step) => {
      writeFileSync(marks + "/" + step, "");
      for (let n = 0; !existsSync(marks + "/" + step + ".go"); n++) if (n > 4000) process.exit(9); else Atomics.wait(pause, 0, 0, 5);
    };
    if (id === "B") {
      let looks = 0;
      fs.readdirSync = (...args) => { if (args[0] === out && ++looks === 2) hold("B-second-look"); return readdirSync(...args); };
      fs.writeFileSync = (path, ...rest) => { if (String(path).endsWith(".in-use")) hold("B-claim"); return writeFileSync(path, ...rest); };
    } else {
      fs.writeFileSync = (path, ...rest) => { if (String(path).endsWith("SHA256SUMS")) hold("A-list"); return writeFileSync(path, ...rest); };
    }
    syncBuiltinESMExports();
    const { outputFolder, saveHashList, save } = await import(files);
    outputFolder(out, "x");
    save(out + "/" + id, id);
    save(out + "/sub/.in-use", "a file of its own");
    saveHashList(out);
    hold(id + "-exit");`;
  for (const isLate of [false, true]) {
    const [out, marks] = [temporaryFolder(t), temporaryFolder(t)];
    const start = (id) => {
      const child = spawn(process.execPath, ["--input-type=module", "-e", code, new URL("../lib/files.mjs", import.meta.url).href, out, marks, id]);
      t.after(() => child.kill());
      let problem = "";
      child.stderr.on("data", (bytes) => (problem += bytes));
      return new Promise((done) => child.on("close", (status) => done({ status, problem })));
    };
    const reached = async (step) => {
      for (let n = 0; !existsSync(join(marks, step)); n++) {
        assert.ok(n < 2000, `nobody came to ${step}`);
        await new Promise((done) => setTimeout(done, 5));
      }
    };
    const go = (step) => writeFileSync(join(marks, `${step}.go`), "");

    const b = start("B");
    await reached("B-claim"); // It has seen an empty folder.
    const a = start("A");
    await reached("A-list"); // It has claimed the folder and filled it, and is about to write the list.
    assert.ok(existsSync(join(out, ".in-use")), "released before the list is there");
    if (isLate) {
      go("A-list");
      await reached("A-exit"); // Released, but still there.
      go("B-claim");
      await reached("B-second-look");
      go("A-exit");
      assert.equal((await a).status, 0);
      assert.ok(existsSync(join(out, ".in-use")), "the first script took the mark of the second away");
      go("B-second-look");
    } else {
      go("B-claim");
    }
    const second = await b;
    assert.equal(second.status, 1, second.problem);
    assert.match(second.problem, /another script is using it/);
    if (!isLate) {
      assert.ok(existsSync(join(out, ".in-use")), "the second script took the mark of the first away");
      go("A-list");
      go("A-exit");
      assert.equal((await a).status, 0);
    }
    assert.deepEqual(hashListProblems(out), []);
    assert.deepEqual(listFiles(out), ["A", "SHA256SUMS", "sub/.in-use"]);
  }
});

test("a script that fails leaves no mark behind", (t) => {
  const dir = join(temporaryFolder(t), "new");
  const code = `const { outputFolder } = await import(process.argv[1]); outputFolder(process.argv[2]); throw new Error("stop");`;
  assert.equal(spawnSync(process.execPath, ["--input-type=module", "-e", code, new URL("../lib/files.mjs", import.meta.url).href, dir]).status, 1);
  assert.deepEqual(listFiles(dir), []);
});

test("no script touches a folder that has something in it", (t) => {
  const scripts = readdirSync(join(import.meta.dirname, "..")).filter((name) => /^(capture|verify)-.*\.mjs$/.test(name));
  assert.ok(scripts.length >= 6);
  for (const script of scripts) {
    // The names that the scripts themselves use, too.
    const dir = folder(t, { "notes.txt": "keep", "run-1/a": "keep", SHA256SUMS: "keep" });
    const needed = { "capture-project.mjs": ["--project", "harbour-notes", "--composition", "Small"], "capture-clock.mjs": ["--entry", "index.ts", "--composition", "Small"] }[script] ?? [];
    const { status, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, "..", script), ...needed, "--out", "."], { cwd: dir, encoding: "utf8" });
    assert.equal(status, 1, script);
    assert.match(stderr, /already exists and is not an empty folder/, script);
    assert.deepEqual(listFiles(dir), ["SHA256SUMS", "notes.txt", "run-1/a"]);
    for (const file of listFiles(dir)) assert.equal(readFileSync(join(dir, file), "utf8"), "keep");
  }
});
