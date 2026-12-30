// Written by test/fixtures/window/record.mjs, from Google Chrome for Testing 161.0.8219.4 on linux arm64. Do not change it by hand.
// What `navigator` has in a page that is no secure context. navigator.ts has the values that come from the computer.
export const NAVIGATOR_VALUES: Readonly<Record<string, unknown>> = {
  appCodeName: "Mozilla",
  appName: "Netscape",
  appVersion: "5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/161.0.8219.4 Safari/537.36",
  cookieEnabled: true,
  doNotTrack: null,
  globalPrivacyControl: false,
  hardwareConcurrency: 5,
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
