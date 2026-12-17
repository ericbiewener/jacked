package dev.ebiewener.jacked;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "WorkoutNotification",
    permissions = @Permission(alias = "display", strings = Manifest.permission.POST_NOTIFICATIONS)
)
public class WorkoutNotificationPlugin extends Plugin {
    @PluginMethod
    @PermissionCallback
    @Override
    public void checkPermissions(PluginCall call) {
        PermissionState state = Build.VERSION.SDK_INT >= 33 ? getPermissionState("display") : PermissionState.GRANTED;
        JSObject result = new JSObject();
        result.put("display", channelPermission(state, WorkoutNotification.isEnabled(getContext())));
        result.put("ptDisplay", channelPermission(state, WorkoutNotification.isEnabled(getContext(), PTReminder.CHANNEL)));
        result.put("exactAlarms", WorkoutNotification.canScheduleExactAlarms(getContext()));
        call.resolve(result);
    }

    private String channelPermission(PermissionState state, boolean enabled) {
        return (state == PermissionState.GRANTED && !enabled ? PermissionState.DENIED : state).toString();
    }

    @PluginMethod
    public void syncPT(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            PTReminder.sync(getContext(), call.getString("time"), call.getString("plan"));
            call.resolve();
        });
    }

    @PluginMethod
    @Override
    public void requestPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissionForAlias("display", call, "checkPermissions");
        } else {
            checkPermissions(call);
        }
    }

    @PluginMethod
    public void openAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31 && !WorkoutNotification.canScheduleExactAlarms(getContext())) {
            Intent settings = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.fromParts("package", getContext().getPackageName(), null));
            try {
                getActivity().startActivity(settings);
            } catch (ActivityNotFoundException error) {
                call.reject("Open Android Settings → Special app access → Alarms & reminders to enable rest alarms.");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void sync(PluginCall call) {
        // Serialize WebView changes with expiry broadcasts, which run on the main thread.
        getActivity().runOnUiThread(() -> {
            if (WorkoutNotification.update(getContext(), call.getBoolean("active", false), call.getLong("end", 0L))) {
                RestChime.play(getContext(), null);
            }
            call.resolve();
        });
    }
}
