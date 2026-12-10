// The desktop app: opens a window that shows the web app (www/, see tauri.conf.json).
//
// On macOS and Linux the web view cannot pick a folder, read aloud with offline voices or
// keep the screen on. For that the page calls these small commands of our own
// (www/js/native.js callDesktop). On Windows the web view (WebView2) can do all three itself.

mod awake;
mod folder;
mod speech;

use std::sync::{Mutex, MutexGuard};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            folder::folder_pick,
            folder::folder_access,
            folder::folder_list,
            folder::folder_read,
            folder::folder_write,
            speech::speech_voices,
            speech::speech_speak,
            speech::speech_stop,
            awake::keep_awake,
        ])
        .run(tauri::generate_context!())
        .expect("error while starting the Training Planer window");
}

// Runs slow work (files, other programs) outside the window's thread, so the app never freezes
pub(crate) async fn in_background<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(text)?
}

// An error as text (the page gets it as the reason of the rejected Promise)
pub(crate) fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}

// Locks a Mutex, also if a thread crashed while holding it
pub(crate) fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}
