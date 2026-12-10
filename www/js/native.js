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

// ---------- Desktop app (Tauri) ----------
//
// Inside the desktop app, Tauri adds `window.__TAURI_INTERNALS__` to the page.
// On Windows the desktop app's web view (WebView2, like Edge) can pick a folder, read aloud
// with the Windows voices and keep the screen on by itself. The web views on macOS and
// Linux cannot: there the app's own small Rust commands (src-tauri/src/*.rs) are used.
// (For testing them on Windows: localStorage.testDesktopCommands = "1", then reload.)

export const isDesktopApp = Boolean(window.__TAURI_INTERNALS__);

export const usesDesktopCommands =
  isDesktopApp &&
  (!navigator.userAgent.includes("Windows") || localStorage.getItem("testDesktopCommands") === "1");

// e.g. callDesktop("keep_awake", { on: true }). A failed command rejects with a text.
export function callDesktop(command, args = {}) {
  return window.__TAURI_INTERNALS__.invoke(command, args);
}
