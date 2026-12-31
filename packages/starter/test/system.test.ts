import assert from "node:assert/strict";
import { test } from "node:test";
import { type Machine, refusal } from "../src/system.ts";

const V3 = ["avx", "avx2", "bmi1", "bmi2", "f16c", "fma", "abm", "movbe"];
const linux: Machine = { node: "24.3.0", platform: "linux", arch: "x64", glibc: "2.34", flags: ["sse2", ...V3] };
const said = (change: Partial<Machine>) => refusal("film", "22.18.0", { ...linux, ...change });

test("nothing is said where the program runs", () => {
  const good: Partial<Machine>[] = [{}, { node: "22.18.0" }, { node: "26.0.0" }, { glibc: "2.41" }, { glibc: "3.0" }, { arch: "arm64", flags: ["asimd", "atomics", "asimddp"] }, { arch: "arm64", flags: undefined }, { flags: undefined }, { flags: ["lzcnt", ...V3.filter((flag) => flag !== "abm")] }, { platform: "darwin", arch: "arm64", glibc: undefined, flags: undefined }];
  for (const change of good) assert.equal(said(change), undefined, JSON.stringify(change));
});

test("each other machine gets its own sentence", () => {
  const bad: [Partial<Machine>, RegExp][] = [
    [{ node: "22.17.9" }, /^film needs Node 22\.18\.0 or newer, and this is 22\.17\.9\./],
    [{ node: "20.19.0" }, /needs Node 22/],
    [{ platform: "win32" }, /no program for this system \(win32 x64\)/],
    [{ arch: "riscv64" }, /no program for this system \(linux riscv64\)/],
    [{ platform: "darwin" }, /Intel Macs.*install the arm64 version of Node/],
    [{ glibc: undefined }, /needs a Linux with glibc.*Alpine/],
    [{ glibc: "2.31" }, /needs glibc 2\.34 or newer, and this system has 2\.31/],
    // As a number, 2.4 would be newer than 2.34.
    [{ glibc: "2.4" }, /this system has 2\.4\./],
    [{ flags: ["sse2", ...V3.filter((flag) => flag !== "avx2" && flag !== "fma")] }, /AVX2.*does not show: avx2, fma\./],
    [{ flags: V3.filter((flag) => flag !== "abm") }, /does not show: lzcnt\./],
    [{ arch: "arm64", flags: ["fp", "asimd", "crc32"] }, /needs a processor with Armv8\.2 and dot product, .* does not show: asimddp, atomics\..*Raspberry Pi 5/],
    [{ arch: "arm64", flags: ["asimd", "atomics"] }, /does not show: asimddp\./],
  ];
  for (const [change, sentence] of bad) assert.match(said(change) ?? "", sentence);
});
