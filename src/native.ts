import {
  Capacitor,
  type PermissionState,
  registerPlugin,
} from "@capacitor/core";

export const androidApp = Capacitor.getPlatform() === "android";
export const authCallback = "dev.ebiewener.jacked://auth/callback";

type DisplayPermission = { display: PermissionState };
export const workoutNotification = registerPlugin<{
  checkPermissions(): Promise<DisplayPermission>;
  requestPermissions(): Promise<DisplayPermission>;
  sync(options: { title?: string; end?: number }): Promise<void>;
}>("WorkoutNotification");
