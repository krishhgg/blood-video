// Settings of remotion.config.ts that change the video and are not applied. Meanings: https://www.remotion.dev/docs/config.
import { type Diagnostic, problem, type SourcePosition } from "./diagnostics.ts";

/** One use of a setting. `value` is its first argument, if that is a plain value. `runs` says that this line surely runs. */
export interface SettingUse {
  name: string;
  value: SettingValue;
  runs: boolean;
  at: SourcePosition;
}

/** `OBJECT` is an array, an object or a function that is written there. `COMPUTED` is anything else, and could be null too. */
export type SettingValue = string | number | boolean | null | undefined | typeof OBJECT | typeof COMPUTED;
export const OBJECT = Symbol("object");
export const COMPUTED = Symbol("computed");

const PLAIN = /^\??\.\s*[\w$]+(?:\?\.)?\((?:("(?:[^"\\\n]|\\.)*")|(-?[\d.]+(?:e[+-]?\d+)?)|(!0|true)|(!1|false)|(null)|(void 0|undefined)?)\s*[,)]/;
const WRITTEN = /^\??\.\s*[\w$]+(?:\?\.)?\(\s*(?:[[{]|(?:async )?(?:function\b|[\w$]+ =>|\([^()]*\) =>))/;

/** The first argument of the call in `code`, which starts after the name of Config and is printed by esbuild. */
export function argumentOf(code: string): SettingValue {
  const found = PLAIN.exec(code);
  if (found === null) return WRITTEN.test(code) ? OBJECT : COMPUTED;
  const [, text, number, yes, no, nothing] = found;
  if (text !== undefined) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return COMPUTED; // An escape that JSON does not have.
    }
  }
  if (number !== undefined) return Number(number);
  return yes !== undefined ? true : no !== undefined ? false : nothing !== undefined ? null : undefined;
}

type Result = "followed" | "warning" | "error";
interface Setting {
  message: string;
  judge: (value: Exclude<SettingValue, typeof COMPUTED>) => Result;
}

const followedIf = (otherwise: Result, ...values: unknown[]) => (value: unknown): Result => (value === undefined || value === null || values.includes(value) ? "followed" : otherwise);
/** The video is still the right film. */
const differs = (message: string, ...followed: unknown[]): Setting => ({ message, judge: followedIf("warning", ...followed) });
/** Another film, or a file of another kind, would come out. */
const wrong = (message: string, ...followed: unknown[]): Setting => ({ message, judge: followedIf("error", ...followed) });

const QUALITY = "this is not applied, so the quality and the size of the file differ";
const SOUND = "this is not applied, so the sound in the file differs";
const CHROME = "there is no Chrome here, so this is not applied, and the picture may differ";

const REPORTED: ReadonlyMap<string, Setting> = new Map([
  ["setCodec", {
    message: "this is not applied: the name of the output file decides the format, .mp4 or .webm",
    judge: (value) => (value === "vp9" ? "warning" : followedIf("error", "h264")(value)),
  }],
  ["setPixelFormat", {
    message: "this is not applied: the colours of a video are stored as yuv420p, without transparency",
    judge: (value) => (typeof value === "string" && value.startsWith("yuva") ? "error" : followedIf("warning", "yuv420p")(value)),
  }],
  ["setVideoImageFormat", wrong("a video without a picture is not supported", "jpeg", "png")],
  ["setImageSequence", wrong("this is not applied: a video is made and not one picture for each frame", false)],
  ["setFrameRange", wrong("this is not applied, so other frames are drawn")],
  ["setEveryNthFrame", wrong("this is not applied, so every frame is drawn", 1)],
  ["setScale", wrong("this is not applied, so the picture has another size", 1)],
  ["overrideWidth", wrong("this is not applied, so the composition keeps its own width")],
  ["overrideHeight", wrong("this is not applied, so the composition keeps its own height")],
  ["overrideFps", wrong("this is not applied, so the composition keeps its own frame rate")],
  ["overrideDuration", wrong("this is not applied, so the composition keeps its own length")],
  ["overrideFfmpegCommand", { message: "FFmpeg is not used, so this is not applied, and it is not known what it changes", judge: () => "error" }],
  ["setCrf", differs(QUALITY, 18)],
  ...["setX264Preset", "setVideoBitrate", "setEncodingBufferSize", "setEncodingMaxRate", "setGopSize"].map((name): [string, Setting] => [name, differs(QUALITY)]),
  ["setJpegQuality", differs("frames are not stored as JPEG on the way to the video, so this is not applied")],
  ["setColorSpace", differs("this is not applied: a video is stored in BT.709", "bt709")],
  ["setMetadata", differs("this is not applied, so the file does not have this text about itself")],
  ["setImageSequencePattern", differs("this is not applied, so pictures have other file names")],
  ["setMuted", differs("this is not applied, so sound of the composition is not left out", false)],
  ["setAudioCodec", differs(SOUND)],
  ["setAudioBitrate", differs(SOUND)],
  ["setSampleRate", differs(SOUND, 48000)],
  ["setPreferLosslessAudio", differs(SOUND, false)],
  ["setForSeamlessAacConcatenation", differs(SOUND, false)],
  ["setEnforceAudioTrack", differs("this is not applied, so a video without sound has no track for it", false)],
  ["setChromiumDarkMode", differs("this is not applied, so a style for dark mode is not used", false)],
  ["setChromiumFlags", differs(CHROME)],
  ["setChromiumFeatures", differs(CHROME)],
  ["setChromiumBlinkFeatures", differs(CHROME)],
]);

/** Settings that leave the video as it is, or that another part reports: names recorded with Remotion 4.0.550. */
const OTHERS = new Set([
  // Reported in bundler-settings.ts.
  ...["overrideWebpackConfig", "overrideRspackConfig", "overrideBundlerConfig", "setPublicDir"],
  // Only for a format that setCodec reports, or for a still.
  ...["setNumberOfGifLoops", "setProResProfile", "setProResBitsPerMacroblock", "setStillImageFormat"],
  // Read in bundler-settings.ts, for the entry file and for the command.
  ...["setEntryPoint", "setOutputLocation", "setOverwriteOutput"],
  // env-names.ts reports the variables.
  "setDotEnvLocation",
  // How the video is made, and not what is in it.
  ...["setConcurrency", "setHardwareAcceleration", "setDisallowParallelEncoding", "setDisableSharedMemoryCapture", "setOffthreadVideoCacheSizeInBytes", "setPreferredEffectBackend"],
  ...["setDelayRenderTimeoutInMilliseconds", "setTimeoutInMilliseconds", "setBinariesDirectory", "setBrowserExecutable", "setChromeMode", "setChromiumDisableWebSecurity"],
  ...["setChromiumHeadlessMode", "setChromiumIgnoreCertificateErrors", "setChromiumMultiProcessOnLinux", "setChromiumOpenGlRenderer", "setChromiumUserAgent"],
  ...["setBundleOutDir", "setCachingEnabled", "setPublicPath", "setRspack", "setExperimentalRspackEnabled", "setWebpackPollingInMilliseconds", "setPort", "setRendererPort"],
  ...["setLevel", "setLogLevel", "setRepro", "setPublicLicenseKey", "setBenchmarkConcurrencies", "setBenchmarkRuns"],
  // For renders on AWS.
  ...["setDeleteAfter", "setEnableCancellation", "setEnableFolderExpiry", "setLambdaInsights"],
  // For the Studio.
  ...["addElementLibrary", "setAllowHtmlInCanvasEnabled", "setAskAIEnabled", "setAudioContextMode", "setAudioLatencyHint", "setBeepOnFinish", "setBufferStateDelayInMilliseconds"],
  ...["setCanvasTabsEnabled", "setDefaultCodingAgent", "setDefaultEditor", "setDefaultPremountInSeconds", "setDoubleClickAction", "setEnableCrossSiteIsolation"],
  ...["setExperimentalNewLayout", "setForceNewStudioEnabled", "setHighContrast", "setIPv4", "setInteractivityEnabled", "setKeyboardShortcuts", "setKeyboardShortcutsEnabled"],
  ...["setMaxTimelineTracks", "setNumberOfSharedAudioTags", "setPreservePitchOnPlayback", "setPreviewSampleRate", "setSequenceActivityLimit", "setShouldOpenBrowser"],
  ...["setShowDiagnostics", "setShowLayerFrameNumbers", "setShowPremounting", "setStudioPort"],
]);

export const REPORTED_NAMES: readonly string[] = [...REPORTED.keys()];

const FIX = "Remove this line if the video is right without it. To keep it for Remotion, pass --ignore-bundler-settings, and every error of this kind is only a warning.";

/** For a setting in a file that cannot be read as code. */
export const uncertainSetting = (name: string, at: SourcePosition): Diagnostic => ({
  ...problem("ignoredSettings", name, "it cannot be told what this sets, and it is not applied", FIX, at),
  severity: "warning",
});

/** What the settings change that is not applied here, once for each. Never with its value, which may be private. */
export function outputSettings(uses: readonly SettingUse[]): Diagnostic[] {
  const byName = new Map<string, SettingUse[]>();
  for (const use of uses) byName.set(use.name, [...(byName.get(use.name) ?? []), use]);
  return [...byName].flatMap(([name, calls]): Diagnostic[] => {
    const setting = REPORTED.get(name);
    if (setting === undefined) {
      if (OTHERS.has(name)) return [];
      return [{ ...problem("ignoredSettings", name, "this setting is not known here, so it is not applied, and the video may differ", FIX, calls[0]!.at), severity: "warning" }];
    }
    const resultOf = ({ value }: SettingUse): Result | "unknown" => {
      if (value !== COMPUTED) return setting.judge(value);
      return setting.judge(null) === setting.judge(OBJECT) ? setting.judge(null) : "unknown";
    };
    // The last call counts, if it is certain that all of them run.
    if (calls.every(({ runs }) => runs)) {
      const last = calls.at(-1)!;
      const result = resultOf(last);
      if (result === "followed") return [];
      if (result === "unknown") return [uncertainSetting(name, last.at)];
      return [{ ...problem("ignoredSettings", name, setting.message, FIX, last.at), severity: result }];
    }
    const first = calls.find((call) => resultOf(call) !== "followed");
    if (first === undefined) return [];
    if (resultOf(first) === "unknown") return [uncertainSetting(name, first.at)];
    return [{ ...problem("ignoredSettings", name, `${setting.message}. It cannot be told whether this line runs`, FIX, first.at), severity: "warning" }];
  });
}
