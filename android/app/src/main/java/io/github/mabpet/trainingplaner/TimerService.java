package io.github.mabpet.trainingplaner;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Keeps a running session going while the screen is off or another app is open
 * (a "foreground service": Android shows its notification and does not stop it).
 *
 * The web page (www/js/run-screen.js, through TimerPlugin) sends it what is happening
 * whenever something changes:
 *   title, name                 the session and the current interval
 *   running                     false while paused
 *   elapsed, duration           seconds done in the current interval / its length (null for
 *                               a button interval, which counts up)
 *   events                      what comes next: [{ in (ms from now), type ("tick" | "change"
 *                               | "end"), name, duration }]
 *   background                  true while the page cannot be seen: then this service plays
 *                               the beeps, vibrates and reads the names aloud (the page does
 *                               it while it is visible)
 *   speak, voice                read names aloud, with which voice (only installed voices)
 * The notification always shows the current interval; Android counts its time down itself.
 */
public class TimerService extends Service {

    private static final String CHANNEL = "session";
    private static final int NOTIFICATION_ID = 1;
    private static final Object EVENTS = new Object(); // marks the planned events in the handler

    // the service that runs right now, and data that came before it was started
    private static TimerService instance;
    private static JSONObject pending;
    private static boolean stopRequested;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private boolean hasData = false;

    private String title = "Training Planer";
    private boolean background = false;
    private boolean speakNames = false;
    private String voice = "";

    // ---------- Called by TimerPlugin ----------

    static synchronized void update(Context context, JSONObject data) {
        stopRequested = false;
        if (instance != null) {
            instance.apply(data);
            return;
        }
        pending = data;
        try {
            ContextCompat.startForegroundService(context, new Intent(context, TimerService.class));
        } catch (Exception e) {
            pending = null; // Android does not allow starting it right now (app in the background)
        }
    }

    static synchronized void stop() {
        pending = null;
        stopRequested = true;
        if (instance != null) instance.finish();
    }

    // ---------- The service ----------

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Running session",
            NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Shows the running session, so the timer keeps going with the screen off");
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        tts = new TextToSpeech(this, status -> ttsReady = status == TextToSpeech.SUCCESS);
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TrainingPlaner:timer");
        wakeLock.setReferenceCounted(false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Android needs the notification right away
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification("", null, null),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        synchronized (TimerService.class) {
            if (pending != null) {
                apply(pending);
                pending = null;
            } else if (stopRequested || !hasData) {
                finish();
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (wakeLock.isHeld()) wakeLock.release();
        tts.shutdown();
        synchronized (TimerService.class) {
            if (instance == this) instance = null;
        }
        super.onDestroy();
    }

    private void finish() {
        handler.post(() -> {
            handler.removeCallbacksAndMessages(EVENTS);
            if (wakeLock.isHeld()) wakeLock.release();
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            stopSelf();
        });
        synchronized (TimerService.class) {
            if (instance == this) instance = null;
        }
    }

    // New data from the page: show it and plan the next events
    private void apply(JSONObject data) {
        hasData = true;
        handler.post(() -> {
            handler.removeCallbacksAndMessages(EVENTS);
            title = data.optString("title", "Training Planer");
            background = data.optBoolean("background", false);
            speakNames = data.optBoolean("speak", false);
            voice = data.optString("voice", "");
            boolean running = data.optBoolean("running", false);

            Double duration = data.isNull("duration") ? null : data.optDouble("duration");
            long elapsedMs = Math.round(data.optDouble("elapsed", 0) * 1000);
            if (running) {
                showStep(data.optString("name", ""), duration, elapsedMs);
                // keep the processor awake so the beeps come on time (at most 6 hours)
                wakeLock.acquire(6 * 60 * 60 * 1000L);
            } else {
                show("Paused · " + data.optString("name", ""), null, null);
                if (wakeLock.isHeld()) wakeLock.release();
                return;
            }

            JSONArray events = data.optJSONArray("events");
            if (events == null) return;
            long base = SystemClock.uptimeMillis();
            for (int i = 0; i < events.length(); i++) {
                JSONObject event = events.optJSONObject(i);
                if (event == null) continue;
                handler.postAtTime(() -> fire(event), EVENTS, base + event.optLong("in", 0));
            }
        });
    }

    private void fire(JSONObject event) {
        switch (event.optString("type")) {
            case "tick":
                if (background) beep(TICK);
                break;
            case "change": {
                String name = event.optString("name", "");
                Double duration = event.isNull("duration") ? null : event.optDouble("duration");
                showStep(name, duration, 0);
                if (background) {
                    beep(CHANGE);
                    PhonePlugin.vibrate(this, 200);
                    if (speakNames) speak(name);
                }
                break;
            }
            case "end":
                show("Finished", null, null);
                if (background) {
                    beep(END);
                    if (speakNames) speak("Finished");
                }
                if (wakeLock.isHeld()) wakeLock.release();
                break;
            default:
                break;
        }
    }

    // ---------- The notification ----------

    // A timed interval counts down to its end, a button interval counts up
    private void showStep(String name, Double duration, long elapsedMs) {
        long now = System.currentTimeMillis();
        if (duration != null) show(name, now + Math.round(duration * 1000) - elapsedMs, null);
        else show(name, null, now - elapsedMs);
    }

    private void show(String text, Long countDownTo, Long countUpFrom) {
        getSystemService(NotificationManager.class)
            .notify(NOTIFICATION_ID, notification(text, countDownTo, countUpFrom));
    }

    private Notification notification(String text, Long countDownTo, Long countUpFrom) {
        // tapping the notification opens the app again
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent openApp = PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openApp)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (countDownTo != null) {
            builder.setWhen(countDownTo).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);
        } else if (countUpFrom != null) {
            builder.setWhen(countUpFrom).setShowWhen(true).setUsesChronometer(true);
        } else {
            builder.setShowWhen(false);
        }
        return builder.build();
    }

    // ---------- Beeps (the same tones as www/js/sound.js) ----------

    private static final int RATE = 44100;
    private static final short[] TICK = tone(880, 0.12);
    private static final short[] CHANGE = tone(1320, 0.35);
    private static final short[] END = tone(1760, 0.8);

    // A sine tone with a short fade in and a fade out, so it does not click
    private static short[] tone(double freq, double seconds) {
        int n = (int) (RATE * (seconds + 0.02));
        short[] data = new short[n];
        for (int i = 0; i < n; i++) {
            double t = (double) i / RATE;
            double volume = t < 0.01 ? t / 0.01 : Math.pow(0.0002, Math.min(1, (t - 0.01) / (seconds - 0.01)));
            data[i] = (short) (Math.sin(2 * Math.PI * freq * t) * volume * 0.5 * Short.MAX_VALUE);
        }
        return data;
    }

    private void beep(short[] sound) {
        try {
            AudioTrack track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build())
                .setAudioFormat(new AudioFormat.Builder()
                    .setSampleRate(RATE)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build())
                .setBufferSizeInBytes(sound.length * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build();
            track.write(sound, 0, sound.length);
            track.play();
            handler.postDelayed(track::release, sound.length * 1000L / RATE + 300);
        } catch (Exception ignored) {
            // no sound right now: the vibration and the notification still work
        }
    }

    // ---------- Reading names aloud (only voices installed on the phone) ----------

    private void speak(String text) {
        if (!ttsReady || text.isEmpty() || tts.getVoices() == null) return;
        for (Voice v : tts.getVoices()) {
            if (v.getName().equals(voice) && !v.isNetworkConnectionRequired()) {
                tts.setVoice(v);
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "training-planer");
                return;
            }
        }
    }
}
