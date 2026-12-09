package io.github.mabpet.trainingplaner;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The timer with the screen off (called from www/js/run-screen.js):
 *   update({ ... })   a session is open: start or update TimerService (see there for the data)
 *   stop()            the session was closed: stop TimerService and remove its notification
 */
@CapacitorPlugin(name = "Timer")
public class TimerPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        askForNotificationsOnce();
        TimerService.update(getContext(), call.getData());
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        TimerService.stop();
        call.resolve();
    }

    // Android 13+ asks before an app may show notifications. Asked once, at the first session;
    // without it the timer still works, Android just hides the notification.
    private void askForNotificationsOnce() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences prefs = getContext().getSharedPreferences("timer", Context.MODE_PRIVATE);
        if (prefs.getBoolean("askedNotifications", false)) return;
        prefs.edit().putBoolean("askedNotifications", true).apply();
        ActivityCompat.requestPermissions(getActivity(),
            new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7301);
    }
}
