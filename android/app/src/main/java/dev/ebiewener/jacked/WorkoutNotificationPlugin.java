package dev.ebiewener.jacked;

import android.Manifest;
import android.os.Build;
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
        if (state == PermissionState.GRANTED && !WorkoutNotification.isEnabled(getContext())) {
            state = PermissionState.DENIED;
        }
        JSObject result = new JSObject();
        result.put("display", state.toString());
        call.resolve(result);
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
    public void sync(PluginCall call) {
        // Serialize WebView changes with expiry broadcasts, which run on the main thread.
        getActivity().runOnUiThread(() -> {
            WorkoutNotification.update(getContext(), call.getString("title"), call.getLong("end", 0L));
            call.resolve();
        });
    }
}
