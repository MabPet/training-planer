// No extra console window on Windows in the finished app (keep this line)
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    training_planer_lib::run();
}
