// Keeping the screen on while a session runs, in the desktop app on macOS and Linux.
// (On Windows the web view's navigator.wakeLock works, see www/js/run-screen.js.)
//
// A small helper program that comes with the system holds the "do not dim / do not sleep"
// request for as long as it runs:
//   macOS: `caffeinate -d -i -w <this app>` (also ends by itself when the app closes)
//   Linux: `gnome-session-inhibit` (GNOME) or `systemd-inhibit` (most other desktops).
//          They run `cat`, which ends when the app closes its input (or the app quits).

use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use crate::{in_background, lock};

static HELPER: Mutex<Option<Child>> = Mutex::new(None);

// on = true: keep the screen on (returns whether it worked); false: allow sleep again
#[tauri::command]
pub async fn keep_awake(on: bool) -> Result<bool, String> {
    in_background(move || {
        stop_helper();
        Ok(on && start_helper())
    })
    .await
}

fn stop_helper() {
    if let Some(mut child) = lock(&HELPER).take() {
        drop(child.stdin.take()); // `cat` ends
        let _ = child.kill();
        let _ = child.wait();
    }
}

// Starts the first helper that works; it must still be running a moment later
// (e.g. gnome-session-inhibit ends at once outside GNOME).
#[cfg_attr(windows, allow(dead_code))]
fn try_helpers(helpers: &[(&str, Vec<String>)]) -> bool {
    for (program, args) in helpers {
        let started = Command::new(program)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        let Ok(mut child) = started else { continue }; // not installed
        std::thread::sleep(std::time::Duration::from_millis(300));
        if let Ok(None) = child.try_wait() {
            *lock(&HELPER) = Some(child);
            return true;
        }
    }
    false
}

#[cfg(target_os = "macos")]
fn start_helper() -> bool {
    let me = std::process::id().to_string();
    try_helpers(&[("caffeinate", vec!["-d".into(), "-i".into(), "-w".into(), me])])
}

#[cfg(all(unix, not(target_os = "macos")))]
fn start_helper() -> bool {
    let why = "A training session is running";
    let owned = |args: &[&str]| args.iter().map(|arg| arg.to_string()).collect::<Vec<_>>();
    try_helpers(&[
        (
            "gnome-session-inhibit",
            owned(&["--app-id", "io.github.mabpet.trainingplaner", "--reason", why, "--inhibit", "idle", "cat"]),
        ),
        (
            "systemd-inhibit",
            owned(&["--what=idle", "--who=Training Planer", &format!("--why={why}"), "--mode=block", "cat"]),
        ),
    ])
}

#[cfg(windows)]
fn start_helper() -> bool {
    false
}
