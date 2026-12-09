// The desktop app: opens a window that shows the web app (www/, see tauri.conf.json).
// Desktop features of our own (sync folder, …) will be added here as small Tauri commands.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while starting the Training Planer window");
}
