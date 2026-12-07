// The back button (browser, Android, mouse "back" button) for screens that are not
// pages: the session editor, the plan editor, the running screen and dialogs.
//
// When such a screen opens, it adds an entry to the browser history (same address).
// Pressing back removes that entry, and instead of leaving the page we call the
// screen's onBack function (e.g. "Cancel" in the editor).
// When the screen is closed with one of its own buttons, closeOverlay() removes the
// history entry again, so the next back press works normally.
//
// Usage:
//   const overlay = openOverlay(() => { ...what back should do... });
//   ...
//   await closeOverlay(overlay);   // closed with a button
//
// onBack may decide not to close (e.g. "Discard your changes?" -> Cancel).
// Then it calls openOverlay() again, so the next back press is caught again.

const stack = [];     // open overlays, the newest last
const waiting = [];   // closeOverlay() calls waiting for their history step

export function openOverlay(onBack) {
  const overlay = { onBack };
  stack.push(overlay);
  history.pushState({ overlay: true }, "");
  return overlay;
}

// Returns a Promise that resolves when the history entry is gone.
// Wait for it before changing the address (location.hash = ...).
export function closeOverlay(overlay) {
  const index = stack.indexOf(overlay);
  if (index === -1) return Promise.resolve(); // already removed by the back button
  stack.splice(index, 1);
  return new Promise((resolve) => {
    waiting.push(resolve);
    history.back();
  });
}

window.addEventListener("popstate", () => {
  // our own history.back() from closeOverlay()
  if (waiting.length > 0) {
    waiting.shift()();
    return;
  }
  // the user pressed back while a screen or dialog is open
  const overlay = stack.pop();
  if (overlay) overlay.onBack();
});

// After reloading the page, an old overlay entry may still be in the history: forget it
if (history.state && history.state.overlay) history.replaceState(null, "");
