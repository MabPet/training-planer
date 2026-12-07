// A simple "Are you sure?" dialog. Returns a Promise: true = OK, false = Cancel.
//
// Example:  if (await confirmDialog("Delete it?", "Delete", true)) { ... }
// The back button answers "Cancel".

import { openOverlay, closeOverlay } from "./back-button.js";

export function confirmDialog(message, okLabel = "OK", danger = false) {
  const dialog = document.getElementById("confirm-dialog");
  const okButton = document.getElementById("confirm-ok");
  document.getElementById("confirm-message").textContent = message;
  okButton.textContent = okLabel;
  okButton.classList.toggle("danger", danger);
  dialog.returnValue = "cancel";
  dialog.showModal();
  const overlay = openOverlay(() => dialog.close()); // back = Cancel

  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      async () => {
        // wait until the history entry is gone, before the next screen changes it
        await closeOverlay(overlay);
        resolve(dialog.returnValue === "ok");
      },
      { once: true }
    );
  });
}
