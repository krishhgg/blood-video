// Written by test/fixtures/window/record.mjs, from Google Chrome for Testing 161.0.8219.4 on linux arm64. Do not change it by hand.
// What `navigator` has in a page that is no secure context. navigator.ts has the values that come from the computer.
export const NAVIGATOR_VALUES: Readonly<Record<string, unknown>> = {
  appCodeName: "Mozilla",
  appName: "Netscape",
  appVersion: "5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/161.0.8219.4 Safari/537.36",
  cookieEnabled: true,
  doNotTrack: null,
  globalPrivacyControl: false,
  hardwareConcurrency: 16,
  language: "en-US",
  languages: ["en-US"],
  maxTouchPoints: 0,
  onLine: true,
  pdfViewerEnabled: false,
  platform: "Linux x86_64",
  product: "Gecko",
  productSub: "20030107",
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/161.0.8219.4 Safari/537.36",
  vendor: "Google Inc.",
  vendorSub: "",
  webdriver: true,
};
export const NAVIGATOR_OBJECTS = `
connection geolocation ink mediaCapabilities mediaSession mimeTypes permissions plugins scheduling userActivation webkitPersistentStorage
webkitTemporaryStorage windowControlsOverlay`;
export const NAVIGATOR_FUNCTIONS = `
getGamepads javaEnabled sendBeacon vibrate`;
/** What is there only in a secure context, with the parts of each object. A function has none. */
export const NAVIGATOR_SECURE: Readonly<Record<string, string>> = {
  clearAppBadge: "",
  clipboard: "onclipboardchange read readText write writeText",
  cpuPerformance: "",
  credentials: "create get preventSilentAccess store",
  deviceMemory: "",
  devicePosture: "onchange type",
  getBattery: "",
  getInstalledRelatedApps: "",
  getUserMedia: "",
  gpu: "getPreferredCanvasFormat requestAdapter wgslLanguageFeatures",
  hid: "getDevices onconnect ondisconnect requestDevice",
  install: "",
  keyboard: "getLayoutMap lock unlock",
  locks: "query request",
  login: "setStatus",
  managed: "getManagedConfiguration onmanagedconfigurationchange",
  mediaDevices: "enumerateDevices getDisplayMedia getSupportedConstraints getUserMedia ondevicechange setCaptureHandleConfig",
  presentation: "defaultRequest receiver",
  registerProtocolHandler: "",
  requestMIDIAccess: "",
  requestMediaKeySystemAccess: "",
  serial: "getPorts onconnect ondisconnect requestPort",
  serviceWorker: "controller getRegistration getRegistrations oncontrollerchange onmessage onmessageerror ready register startMessages",
  setAppBadge: "",
  storage: "estimate getDirectory persist persisted",
  storageBuckets: "delete keys open",
  unregisterProtocolHandler: "",
  usb: "getDevices onconnect ondisconnect requestDevice",
  userAgentData: "brands getHighEntropyValues mobile platform toJSON",
  virtualKeyboard: "boundingRect hide ongeometrychange overlaysContent show",
  wakeLock: "request",
  webkitGetUserMedia: "",
  xr: "isSessionSupported ondevicechange requestSession",
};
