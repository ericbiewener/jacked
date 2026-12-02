import { createClient } from "@supabase/supabase-js";
import { androidApp, authCallback } from "../native";
import type { Database } from "./database.types";

const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// Use the same project-scoped key as existing installations.
export const sessionStorageKey = url
  ? `sb-${new URL(url).hostname.split(".")[0]}-auth-token`
  : undefined;
export const backend =
  url && key
    ? createClient<Database>(url, key, {
        auth: {
          flowType: "pkce",
          persistSession: true,
          storageKey: sessionStorageKey,
        },
      })
    : null;

export async function signInWithGoogle() {
  if (!backend)
    throw Error(
      "Google sign-in is awaiting server setup. You can try the demo on this device.",
    );
  if (!navigator.onLine)
    throw Error("Connect to the internet to sign in with Google.");
  const settings = await fetch(`${url}/auth/v1/settings`, {
    headers: { apikey: key },
  });
  if (!settings.ok)
    throw Error("Could not reach sign-in settings. Try again when connected.");
  if (!(await settings.json()).external?.google)
    throw Error(
      "Google sign-in is still being configured. The local demo is available.",
    );
  const { data, error } = await backend.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: androidApp ? authCallback : window.location.origin,
      skipBrowserRedirect: androidApp,
    },
  });
  if (error) throw error;
  if (androidApp) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url: data.url });
  }
}
