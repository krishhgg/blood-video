import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle, type Diagnostic, formatDiagnostic } from "../src/bundle.ts";
import { readConfig } from "../src/bundler-settings.ts";

const IMPORT = 'import { Config } from "@remotion/cli/config";\n';

function project(t: TestContext, files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "blood-video-settings-"));
  t.after(() => rmSync(root, { recursive: true }));
  for (const [name, text] of Object.entries({ "package.json": "{}", "src/index.ts": "console.log(1);\n", ...files })) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}

const short = ({ severity, feature, source }: Diagnostic) => `${severity} ${feature} ${source?.file === "remotion.config.ts" ? "" : `${source?.file}:`}${source?.line}:${source?.column}`;
const settingsOf = async (t: TestContext, files: Record<string, string>) => (await readConfig(project(t, files))).settings;
const found = async (t: TestContext, text: string) => (await settingsOf(t, { "remotion.config.ts": IMPORT + text })).map(short);

test("a setting that would make another film or another kind of file is an error", async (t) => {
  for (const call of [
    ...["prores", "h265", "av1", "vp8", "gif", "mp3", "wav", "aac", "h264-mkv", "h264-ts"].map((codec) => `setCodec("${codec}")`),
    ...["setScale(2)", "setScale(0.5)", "setFrameRange(5)", "setFrameRange([0, 9])", "setFrameRange([10, null])", "setEveryNthFrame(2)", "setImageSequence(true)"],
    ...["overrideWidth(10)", "overrideHeight(10)", "overrideFps(10)", "overrideDuration(10)", 'setVideoImageFormat("none")', 'setPixelFormat("yuva420p")'],
    ...["overrideFfmpegCommand(({ args }) => args)", "overrideFfmpegCommand(change)"],
  ]) assert.deepEqual(await found(t, `Config.${call};`), [`error ${call.slice(0, call.indexOf("("))} 2:1`], call);
});

test("a setting that leaves the film the same is a warning", async (t) => {
  for (const call of [
    ...["setCrf(14)", 'setX264Preset("slow")', 'setVideoBitrate("8M")', 'setEncodingBufferSize("1M")', 'setEncodingMaxRate("1M")', "setGopSize(10)", "setJpegQuality(100)"],
    ...['setCodec("vp9")', 'setPixelFormat("yuv444p10le")', 'setColorSpace("bt601")', 'setMetadata({ a: "b" })', 'setImageSequencePattern("[frame].[ext]")'],
    ...["setMuted(true)", 'setAudioCodec("pcm-16")', 'setAudioBitrate("128K")', "setSampleRate(44100)", "setPreferLosslessAudio(true)", "setForSeamlessAacConcatenation(true)", "setEnforceAudioTrack(true)"],
    ...["setChromiumDarkMode(true)", 'setChromiumFlags({ "--a": true })', "setChromiumFeatures({ A: true })", "setChromiumBlinkFeatures({ A: true })"],
  ]) assert.deepEqual(await found(t, `Config.${call};`), [`warning ${call.slice(0, call.indexOf("("))} 2:1`], call);
});

test("a setting that changes nothing here is not reported", async (t) => {
  for (const call of [
    ...['setCodec("h264")', "setCodec(`h264`)", 'setCodec("h2" + "64")', "setCodec(undefined)", "setCodec()", "setScale(1)", "setScale(1.0)", "setFrameRange(null)", "setEveryNthFrame(1)", "setImageSequence(false)"],
    ...['setVideoImageFormat("jpeg")', 'setVideoImageFormat("png")', 'setPixelFormat("yuv420p")', 'setColorSpace("default")', 'setColorSpace("bt709")', "setMuted(false)", "setSampleRate(48000)"],
    ...["setVideoBitrate(null)", "overrideWidth(null)", "setOverwriteOutput(true)", "setConcurrency(1)", 'setChromiumOpenGlRenderer("angle")', 'setPublicDir("public")'],
  ]) assert.deepEqual(await found(t, `Config.${call};`), [], call);
  assert.deepEqual(await found(t, '// Config.setScale(2);\n/*! Config.setScale(2) */\nconsole.log("Config.setScale(2)");'), []);
});

test("every setting of Remotion is known, and any other name is a warning", async (t) => {
  const { names, throws } = JSON.parse(readFileSync(new URL("recorded-settings.json", import.meta.url), "utf8")) as { names: string[]; throws: string[] };
  const unknown = async (list: string[]) => (await settingsOf(t, { "remotion.config.ts": IMPORT + list.map((name) => `Config.${name}(x);`).join("\n") })).filter(({ message }) => message.includes("not known here")).map(({ feature }) => feature);
  assert.ok(names.length > 90);
  assert.deepEqual(await unknown(names), []);
  assert.deepEqual(await unknown([...throws, "setNew"]), [...throws, "setNew"]);
});

test("each setting is named once, at the call that counts", async (t) => {
  assert.deepEqual(await found(t, 'Config.setCrf(1); Config.setScale(2);\nConfig.setCrf(2);\nConfig.setCodec("h264");'), ["warning setCrf 3:1", "error setScale 2:19"]);
  assert.deepEqual(await found(t, "Config.setScale(2);\nConfig.setScale(1);"), []);
  assert.deepEqual(await found(t, "Config.setScale(1);\nConfig.setScale(2);"), ["error setScale 3:1"]);
  for (const text of ['Config /* a */ . setScale (\n // b\n 2, /* c */\n);', 'Config["setScale"](2);', "Config?.setScale?.(2);", "Config.setScale(/* a */ 2);", "// a\nConfig.setScale(2);"]) {
    assert.deepEqual(await found(t, text), [`error setScale ${text.startsWith("//") ? 3 : 2}:1`], text);
  }
  const deep = { "remotion.config.ts": 'import "./tools/a";', "tools/a.ts": `import { Config as C } from "@remotion/cli/config";\nC.setScale(2);` };
  assert.deepEqual((await settingsOf(t, deep)).map(short), ["error setScale tools/a.ts:2:1"]);
});

test("a call that may not run, or whose value is not known, is only a warning", async (t) => {
  for (const [text, column] of [["if (x) Config.setScale(2);", 8], ["x && Config.setScale(2);", 6], ["const f = () => Config.setScale(2);\nf();", 17], ["Config.setScale(x);", 1], ["Config.setScale(x ? 1 : 2);", 1]] as const) {
    assert.deepEqual(await found(t, text), [`warning setScale 2:${column}`], text);
  }
  // Another call may run after it, or not.
  assert.deepEqual(await found(t, "Config.setScale(2);\nif (x) Config.setScale(1);"), ["warning setScale 2:1"]);
  assert.deepEqual(await found(t, "if (x) Config.setScale(1);"), []);
  // It is not known which of two configs counts.
  assert.deepEqual((await settingsOf(t, { "remotion.config.ts": `${IMPORT}Config.setScale(2);`, "remotion.config.js": "" })).map(short), ["warning setScale 2:1"]);
  // A config that is no code.
  assert.deepEqual(await found(t, "Config.setScale(2); Config.setCrf("), ["warning setScale 2:8", "warning setCrf 2:28"]);
});

test("a wrong film stops the bundle, unless the user accepts it, and no value is shown", async (t) => {
  const root = project(t, { "remotion.config.ts": `${IMPORT}Config.setScale(2);\nConfig.setMetadata({ key: "SECRET" });\nConfig.setVideoBitrate("SECRET");\nConfig.setCodec("SECRET");` });
  const entry = join(root, "src/index.ts");
  const names = ["setScale", "setMetadata", "setVideoBitrate", "setCodec"];
  const stopped = await bundle({ entry });
  assert.deepEqual([stopped.ok, stopped.diagnostics.map(({ code, severity, feature }) => [code, severity, feature])], [false, names.map((name, index) => ["BV1016", [0, 3].includes(index) ? "error" : "warning", name])]);
  const accepted = await bundle({ entry, ignoreBundlerSettings: true });
  assert.deepEqual([accepted.ok, accepted.diagnostics.map(({ severity, feature }) => [severity, feature])], [true, names.map((name) => ["warning", name])]);
  for (const { diagnostics } of [stopped, accepted]) assert.ok(!diagnostics.map(formatDiagnostic).join("\n").includes("SECRET"));
});
