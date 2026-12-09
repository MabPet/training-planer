// The Android app's own small plugins (Java code in
// android/app/src/main/java/io/github/mabpet/trainingplaner/*Plugin.java).
//
// Inside the Android app, Capacitor adds `window.Capacitor` to the page. Its
// nativePromise(plugin, method, options) calls the Java code and returns a Promise.
// In a normal browser there is no window.Capacitor: then isAndroidApp is false and the
// browser versions of the features are used instead (see run-screen.js, speech.js, sync.js).

export const isAndroidApp = Boolean(
  window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()
);

// e.g. callNative("Phone", "vibrate", { ms: 200 })
export function callNative(plugin, method, options = {}) {
  return window.Capacitor.nativePromise(plugin, method, options);
}
