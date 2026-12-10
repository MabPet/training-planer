// Reading interval names aloud in the desktop app on macOS and Linux, with the voices
// installed on the computer (never online voices). On Windows the web view's
// speechSynthesis (the Windows voices) is used instead, see www/js/speech.js.
//
// It runs programs that come with the system:
//   macOS: `say`
//   Linux: `spd-say` (speech-dispatcher, installed on most desktops), otherwise `espeak-ng`
//          or `espeak`. Linux often has no voices: then the list is empty.
// A voice's id says which program it belongs to: "say:Samantha", "spd:English (America)",
// "espeak-ng:en-us".

use std::io::Write;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use crate::{in_background, lock};

// (id, name, language), e.g. ("say:Samantha", "Samantha", "en-US")
type Voice = (String, String, String);

// The `say` / espeak program that is speaking right now (stop = end it)
static SPEAKING: Mutex<Option<Child>> = Mutex::new(None);
// spd-say only hands the text to speech-dispatcher, which is stopped with `spd-say -C`
static USED_SPD: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub async fn speech_voices() -> Result<Vec<Voice>, String> {
    in_background(|| Ok(find_voices())).await
}

// Speaks `text` (stops whatever is being said first)
#[tauri::command]
pub async fn speech_speak(text: String, voice: String) -> Result<(), String> {
    in_background(move || {
        stop_now();
        let (program, name) = voice.split_once(':').ok_or("unknown voice")?;
        let mut command = match program {
            "say" => {
                let mut command = Command::new("say");
                command.args(["-v", name]); // the text comes on stdin
                command
            }
            "spd" => {
                USED_SPD.store(true, Ordering::Relaxed);
                let mut command = Command::new("spd-say");
                command.args(["-y", name, "--", &text]);
                command
            }
            "espeak-ng" | "espeak" => {
                let mut command = Command::new(program);
                command.args(["-v", name, "--stdin"]);
                command
            }
            _ => return Err("unknown voice".into()),
        };
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(crate::text)?; // (`text` here is the text to speak)
        if let Some(mut input) = child.stdin.take() {
            if program != "spd" {
                input.write_all(text.as_bytes()).map_err(crate::text)?;
            }
        } // (input is closed here: the program knows the text is complete)
        *lock(&SPEAKING) = Some(child);
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn speech_stop() -> Result<(), String> {
    in_background(|| {
        stop_now();
        Ok(())
    })
    .await
}

fn stop_now() {
    if let Some(mut child) = lock(&SPEAKING).take() {
        let _ = child.kill();
        let _ = child.wait();
    }
    if USED_SPD.load(Ordering::Relaxed) {
        let _ = Command::new("spd-say").arg("-C").stdin(Stdio::null()).status();
    }
}

// ---------- Which voices are installed ----------

// A program's output, or None if it is not installed or failed
#[cfg_attr(windows, allow(dead_code))]
fn output_of(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).stdin(Stdio::null()).output().ok()?;
    output.status.success().then(|| String::from_utf8_lossy(&output.stdout).into_owned())
}

#[cfg(target_os = "macos")]
fn find_voices() -> Vec<Voice> {
    output_of("say", &["-v", "?"]).map(|list| parse_say(&list)).unwrap_or_default()
}

#[cfg(all(unix, not(target_os = "macos")))]
fn find_voices() -> Vec<Voice> {
    if let Some(list) = output_of("spd-say", &["-L"]) {
        let voices = parse_spd(&list);
        if !voices.is_empty() {
            return voices;
        }
    }
    for program in ["espeak-ng", "espeak"] {
        if let Some(list) = output_of(program, &["--voices"]) {
            return parse_espeak(program, &list);
        }
    }
    Vec::new()
}

#[cfg(windows)]
fn find_voices() -> Vec<Voice> {
    Vec::new()
}

// "en_US" -> "en-US" (the way the web page writes languages)
fn language(code: &str) -> String {
    code.replace('_', "-")
}

// `say -v ?`:  "Samantha            en_US    # Hello! My name is Samantha."
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn parse_say(list: &str) -> Vec<Voice> {
    list.lines()
        .filter_map(|line| {
            let before = line.split('#').next()?.trim_end();
            let (name, lang) = before.rsplit_once(char::is_whitespace)?;
            let name = name.trim();
            (!name.is_empty()).then(|| (format!("say:{name}"), name.to_string(), language(lang)))
        })
        .collect()
}

// `spd-say -L`:  "     NAME   LANGUAGE   VARIANT"  then  "English (America)  en-US  none"
#[cfg_attr(windows, allow(dead_code))]
fn parse_spd(list: &str) -> Vec<Voice> {
    list.lines()
        .filter_map(|line| {
            let words: Vec<&str> = line.split_whitespace().collect();
            if words.len() < 3 || words[0] == "NAME" {
                return None;
            }
            let name = words[..words.len() - 2].join(" ");
            let lang = words[words.len() - 2];
            Some((format!("spd:{name}"), name, language(lang)))
        })
        .collect()
}

// `espeak-ng --voices`:
// "Pty Language       Age/Gender VoiceName          File        Other Languages"
// " 5  en-gb           --/M      English_(Great_Britain) gmw/en  (en 2)"
#[cfg_attr(windows, allow(dead_code))]
fn parse_espeak(program: &str, list: &str) -> Vec<Voice> {
    let mut voices: Vec<Voice> = Vec::new();
    for line in list.lines().skip(1) {
        let words: Vec<&str> = line.split_whitespace().collect();
        if words.len() < 4 {
            continue;
        }
        let lang = words[1];
        let id = format!("{program}:{lang}"); // espeak picks a voice by its language
        if voices.iter().any(|voice| voice.0 == id) {
            continue;
        }
        voices.push((id, words[3].replace('_', " "), language(lang)));
    }
    voices
}

#[cfg(test)]
mod tests {
    use super::*;

    fn voice(id: &str, name: &str, lang: &str) -> Voice {
        (id.into(), name.into(), lang.into())
    }

    // Asks the real computer for its voices (the GitHub workflow runs it on macOS and Linux):
    // cargo test -- --ignored --nocapture
    #[test]
    #[ignore]
    fn finds_installed_voices() {
        let voices = find_voices();
        println!("{} voices, e.g. {:?}", voices.len(), voices.iter().take(5).collect::<Vec<_>>());
        if cfg!(unix) {
            assert!(!voices.is_empty(), "no voices found");
        }
    }

    #[test]
    fn reads_say_voices() {
        let list = "Albert              en_US    # Hello! My name is Albert.\n\
                    Eddy (English (UK)) en_GB    # Hello! My name is Eddy.\n\
                    Anna                de_DE    # Hallo! Ich heiße Anna.\n";
        assert_eq!(
            parse_say(list),
            vec![
                voice("say:Albert", "Albert", "en-US"),
                voice("say:Eddy (English (UK))", "Eddy (English (UK))", "en-GB"),
                voice("say:Anna", "Anna", "de-DE"),
            ]
        );
    }

    #[test]
    fn reads_spd_voices() {
        let list = "     NAME       LANGUAGE        VARIANT\n\
                    English (America)  en-US  none\n\
                    German             de     none\n";
        assert_eq!(
            parse_spd(list),
            vec![
                voice("spd:English (America)", "English (America)", "en-US"),
                voice("spd:German", "German", "de"),
            ]
        );
    }

    #[test]
    fn reads_espeak_voices() {
        let list = "Pty Language       Age/Gender VoiceName          File                 Other Languages\n \
                    5  af              --/M      Afrikaans          gmw/af\n \
                    2  en-gb           --/M      English_(Great_Britain) gmw/en               (en 2)\n \
                    5  en-gb           --/M      English_(RP)       gmw/en-GB-x-rp\n";
        assert_eq!(
            parse_espeak("espeak-ng", list),
            vec![
                voice("espeak-ng:af", "Afrikaans", "af"),
                voice("espeak-ng:en-gb", "English (Great Britain)", "en-gb"),
            ]
        );
    }
}
