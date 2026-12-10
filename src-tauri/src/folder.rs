// Sync folder for the desktop app on macOS and Linux (their web views cannot pick a folder).
// On Windows the web view (WebView2, like Edge) has a folder picker, so www/js/sync.js uses
// that there instead.
//
// The page calls these commands like the Android app's FolderPlugin (see www/js/sync.js,
// desktopFolder). `folder` is the full path of the folder the user picked, `path` is a file
// inside it: "file.json" or "subfolder/file.json".

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::process::Command;

use crate::{in_background, text};

// Shows the system's folder picker: Some((path, name)), or None if it was closed
#[tauri::command]
pub async fn folder_pick() -> Result<Option<(String, String)>, String> {
    in_background(|| {
        let Some(path) = ask_for_folder()? else { return Ok(None) };
        let path = match path.trim().trim_end_matches('/') {
            "" => return Ok(None),
            path => path.to_string(),
        };
        let name = Path::new(&path)
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.clone());
        Ok(Some((path, name)))
    })
    .await
}

// Can the app still use the folder? (false if it was moved or deleted)
#[tauri::command]
pub async fn folder_access(folder: String) -> Result<bool, String> {
    in_background(move || Ok(check_folder(&folder).is_ok())).await
}

// The *.json files in a subfolder ("" = the folder itself), which is created if missing:
// [(name, text)]. Syncthing conflict copies (*.sync-conflict-*) have no text.
#[tauri::command]
pub async fn folder_list(folder: String, sub: String) -> Result<Vec<(String, Option<String>)>, String> {
    in_background(move || list_files(&folder, &sub)).await
}

// A file's text, or None if it does not exist
#[tauri::command]
pub async fn folder_read(folder: String, path: String) -> Result<Option<String>, String> {
    in_background(move || {
        let file = inside(&folder, &path)?;
        match fs::read_to_string(file) {
            Ok(content) => Ok(Some(content)),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(error) => Err(text(error)),
        }
    })
    .await
}

// Writes a file (and its subfolder if missing)
#[tauri::command]
pub async fn folder_write(folder: String, path: String, content: String) -> Result<(), String> {
    in_background(move || write_file(&folder, &path, &content)).await
}

// ---------- The work (plain functions, so the tests below can use them) ----------

fn check_folder(folder: &str) -> Result<&Path, String> {
    let path = Path::new(folder);
    if !path.is_absolute() {
        return Err(format!("not a full path: {folder}"));
    }
    if !path.is_dir() {
        return Err("the folder is missing (moved or deleted?)".into());
    }
    Ok(path)
}

// `path` inside the folder. Only plain names are allowed (no "..", no other folders),
// so a file outside the sync folder can never be read or written.
fn inside(folder: &str, path: &str) -> Result<PathBuf, String> {
    let mut full = check_folder(folder)?.to_path_buf();
    for part in path.split('/') {
        if part.is_empty() || part == "." || part == ".." || part.contains(['\\', ':']) {
            return Err(format!("not allowed: {path}"));
        }
        full.push(part);
    }
    Ok(full)
}

fn list_files(folder: &str, sub: &str) -> Result<Vec<(String, Option<String>)>, String> {
    let dir = if sub.is_empty() { check_folder(folder)?.to_path_buf() } else { inside(folder, sub)? };
    if !dir.is_dir() {
        fs::create_dir(&dir).map_err(text)?;
    }
    let mut files = Vec::new();
    for entry in fs::read_dir(&dir).map_err(text)? {
        let entry = entry.map_err(text)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".json") || !entry.path().is_file() {
            continue;
        }
        let content = if name.contains(".sync-conflict-") {
            None
        } else {
            // cannot be read right now: "" counts as broken (like in the browser)
            Some(fs::read_to_string(entry.path()).unwrap_or_default())
        };
        files.push((name, content));
    }
    Ok(files)
}

// Written to a hidden temporary file first, then renamed: another program (e.g. Syncthing)
// never sees a half-written file.
fn write_file(folder: &str, path: &str, content: &str) -> Result<(), String> {
    let file = inside(folder, path)?;
    let dir = file.parent().ok_or("no folder")?;
    fs::create_dir_all(dir).map_err(text)?;
    let name = file.file_name().ok_or("no file name")?.to_string_lossy();
    let temporary = dir.join(format!(".{name}.tmp"));
    fs::write(&temporary, content).map_err(text)?;
    fs::rename(&temporary, &file).map_err(|error| {
        let _ = fs::remove_file(&temporary);
        text(error)
    })
}

// ---------- The folder picker of each system ----------

#[cfg(target_os = "macos")]
fn ask_for_folder() -> Result<Option<String>, String> {
    // AppleScript's "choose folder" (part of macOS). Closing it = an error = None.
    let output = Command::new("osascript")
        .args(["-e", r#"POSIX path of (choose folder with prompt "Choose the sync folder")"#])
        .output()
        .map_err(text)?;
    Ok(output.status.success().then(|| String::from_utf8_lossy(&output.stdout).into_owned()))
}

// Linux (and other Unix systems): zenity (GNOME and most others) or kdialog (KDE)
#[cfg(all(unix, not(target_os = "macos")))]
fn ask_for_folder() -> Result<Option<String>, String> {
    let title = "Choose the sync folder";
    let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
    let zenity = ("zenity", vec!["--file-selection", "--directory", "--title", title]);
    let kdialog = ("kdialog", vec!["--getexistingdirectory", home.as_str(), "--title", title]);
    let on_kde = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().contains("KDE");
    let pickers = if on_kde { [kdialog, zenity] } else { [zenity, kdialog] };
    for (program, args) in pickers {
        match Command::new(program).args(args).output() {
            Err(error) if error.kind() == ErrorKind::NotFound => continue, // not installed
            Err(error) => return Err(text(error)),
            Ok(output) => {
                return Ok(output.status.success().then(|| String::from_utf8_lossy(&output.stdout).into_owned()))
            }
        }
    }
    Err("no folder picker found: please install zenity or kdialog".into())
}

#[cfg(windows)]
fn ask_for_folder() -> Result<Option<String>, String> {
    Err("on Windows the app uses the web view's folder picker".into())
}

// ---------- Tests (cargo test, in src-tauri) ----------

#[cfg(test)]
mod tests {
    use super::*;

    fn test_folder(name: &str) -> String {
        let dir = std::env::temp_dir().join(format!("training-planer-test-{name}"));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir.to_string_lossy().into_owned()
    }

    #[test]
    fn write_list_read() {
        let folder = test_folder("files");
        assert_eq!(list_files(&folder, "session").unwrap(), vec![]); // creates the subfolder
        write_file(&folder, "session/a.json", "{\"id\":\"a\"}").unwrap();
        write_file(&folder, "session/a.json", "{\"id\":\"a\",\"v\":2}").unwrap(); // replaces it
        write_file(&folder, "plan/b.json", "{}").unwrap(); // creates the subfolder
        fs::write(Path::new(&folder).join("session/a.sync-conflict-1.json"), "x").unwrap();
        fs::write(Path::new(&folder).join("session/notes.txt"), "x").unwrap();
        let mut files = list_files(&folder, "session").unwrap();
        files.sort();
        assert_eq!(
            files,
            vec![
                ("a.json".to_string(), Some("{\"id\":\"a\",\"v\":2}".to_string())),
                ("a.sync-conflict-1.json".to_string(), None),
            ]
        );
        assert_eq!(list_files(&folder, "").unwrap(), vec![]);
        assert!(inside(&folder, "missing.json").is_ok());
        assert!(fs::read_to_string(inside(&folder, "plan/b.json").unwrap()).is_ok());
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn stays_inside_the_folder() {
        let folder = test_folder("inside");
        for bad in ["../x.json", "a/../../x.json", "", "/x.json", "a//b.json", "a\\b.json", "C:x.json"] {
            assert!(inside(&folder, bad).is_err(), "{bad} should not be allowed");
        }
        assert!(inside("relative/folder", "x.json").is_err());
        fs::remove_dir_all(&folder).unwrap();
        assert!(check_folder(&folder).is_err()); // deleted
    }
}
