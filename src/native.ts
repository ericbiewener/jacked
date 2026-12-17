import {
  Capacitor,
  type PermissionState,
  registerPlugin,
} from "@capacitor/core";

export const androidApp = Capacitor.getPlatform() === "android";
export const authCallback = "dev.ebiewener.jacked://auth/callback";

type WorkoutPermissions = {
  display: PermissionState;
  ptDisplay: PermissionState;
  exactAlarms: boolean;
};
export const workoutNotification = registerPlugin<{
  checkPermissions(): Promise<WorkoutPermissions>;
  requestPermissions(): Promise<WorkoutPermissions>;
  openAlarmSettings(): Promise<void>;
  sync(options: { active: boolean; end?: number }): Promise<void>;
  syncPT(options: { time?: string; plan?: string }): Promise<void>;
}>("WorkoutNotification");
