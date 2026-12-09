package io.github.mabpet.trainingplaner;

import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Reading interval names aloud with Android's own text-to-speech (called from www/js/speech.js;
 * the Android WebView has no speechSynthesis).
 *   getVoices()                  the voices installed on the phone: [{ voiceURI, name, lang, default }]
 *   speak({ text, voice })        say the text now with that voice (stops what is being said)
 *   stop()                        stop speaking
 * Privacy: only voices that work without the internet are offered and used, never online voices.
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {

    private TextToSpeech tts;
    private boolean ready = false;
    private boolean failed = false;
    // calls that came before the speech engine was ready
    private final List<PluginCall> waiting = new ArrayList<>();

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            synchronized (waiting) {
                ready = status == TextToSpeech.SUCCESS;
                failed = !ready;
                for (PluginCall call : waiting) run(call);
                waiting.clear();
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) tts.shutdown();
    }

    // Runs a call now, or later when the speech engine has started
    private boolean whenReady(PluginCall call) {
        synchronized (waiting) {
            if (ready || failed) return true;
            call.setKeepAlive(true);
            waiting.add(call);
            return false;
        }
    }

    private void run(PluginCall call) {
        call.setKeepAlive(false);
        switch (call.getMethodName()) {
            case "getVoices": getVoices(call); break;
            case "speak": speak(call); break;
            default: call.resolve();
        }
    }

    private List<Voice> offlineVoices() {
        List<Voice> result = new ArrayList<>();
        if (!ready || tts.getVoices() == null) return result;
        for (Voice voice : tts.getVoices()) {
            boolean notInstalled = voice.getFeatures() != null
                && voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
            if (!voice.isNetworkConnectionRequired() && !notInstalled) result.add(voice);
        }
        result.sort((a, b) -> a.getName().compareTo(b.getName()));
        return result;
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        if (!whenReady(call)) return;
        Voice standard = ready ? tts.getDefaultVoice() : null;
        JSArray list = new JSArray();
        for (Voice voice : offlineVoices()) {
            Locale locale = voice.getLocale();
            JSObject item = new JSObject();
            item.put("voiceURI", voice.getName());
            // e.g. "English (United States) · en-us-x-iol-local"
            item.put("name", locale.getDisplayName() + " · " + voice.getName());
            item.put("lang", locale.toLanguageTag());
            item.put("default", standard != null && standard.getName().equals(voice.getName()));
            list.put(item);
        }
        JSObject result = new JSObject();
        result.put("voices", list);
        call.resolve(result);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (!whenReady(call)) return;
        String text = call.getString("text", "");
        String voiceName = call.getString("voice", "");
        Voice chosen = null;
        for (Voice voice : offlineVoices()) {
            if (voice.getName().equals(voiceName)) chosen = voice;
        }
        JSObject result = new JSObject();
        if (chosen == null || text.isEmpty()) {
            result.put("spoken", false); // no offline voice: say nothing
            call.resolve(result);
            return;
        }
        tts.setVoice(chosen); // always set, so no online voice is used
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "training-planer");
        result.put("spoken", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (ready) tts.stop();
        call.resolve();
    }
}
