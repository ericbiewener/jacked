import { App as CapacitorApp } from "@capacitor/app";
import { lazy, Suspense, useEffect, useState } from "react";
import { SignIn } from "./components/SignIn";
import { StartupScreen } from "./components/StartupScreen";
import { backend, sessionStorageKey } from "./data/backend";
import { dismissNotifications } from "./device";
import { androidApp, authCallback } from "./native";

const Journal = lazy(() => import("./Journal"));
export type Account = { id: string; demo: boolean; label: string };
const demoKey = "jacked.demo",
  ownerKey = "jacked.last-account";
const demoStorage = androidApp ? localStorage : sessionStorage;
function isAuthReturn() {
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.slice(1));
  return (
    query.has("code") ||
    query.has("error") ||
    hash.has("error") ||
    hash.has("access_token")
  );
}
function cachedAccount(): Account | null {
  if (!sessionStorageKey) return null;
  try {
    const owner: Account | null = JSON.parse(
      localStorage.getItem(ownerKey) ?? "null",
    );
    const session = JSON.parse(
      localStorage.getItem(sessionStorageKey) ?? "null",
    );
    // Only open the offline journal if it belongs to the persisted sign-in.
    return owner?.id &&
      !owner.demo &&
      owner.id === session?.user?.id &&
      session.refresh_token
      ? owner
      : null;
  } catch {
    return null;
  }
}
export default function App() {
  const [account, setAccount] = useState<Account | null>(() => {
    if (isAuthReturn()) return null;
    const demo = demoStorage.getItem(demoKey);
    return demo ? { id: demo, demo: true, label: "Demo" } : cachedAccount();
  });
  const [ready, setReady] = useState(!backend || !!account),
    [error, setError] = useState("");
  useEffect(() => {
    if (!androidApp) return;
    // Android delivers both launch and resume intents to this retained Capacitor event.
    const listener = CapacitorApp.addListener("appUrlOpen", async ({ url }) => {
      const pt = url === "dev.ebiewener.jacked://pt";
      if (pt || url === "dev.ebiewener.jacked://workout") {
        history.replaceState(null, "", pt ? "/?pt=1" : "/?workout=1");
        window.dispatchEvent(new Event("open-notification"));
        return;
      }
      if (url.split(/[?#]/, 1)[0] !== authCallback || !backend) return;
      const callback = new URL(url);
      const code = callback.searchParams.get("code");
      if (code) {
        const { error } = await backend.auth.exchangeCodeForSession(code);
        if (error) setError(error.message);
      } else {
        setError(
          callback.searchParams.get("error_description") ??
            "Google sign-in did not complete.",
        );
      }
    });
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, []);
  useEffect(() => {
    if (!backend) return;
    const {
      data: { subscription },
    } = backend.auth.onAuthStateChange((event, session) => {
      if (session) {
        const next: Account = {
          id: session.user.id,
          label: session.user.email ?? "My account",
          demo: false,
        };
        localStorage.setItem(ownerKey, JSON.stringify(next));
        demoStorage.removeItem(demoKey);
        setAccount((old) => (old?.id === next.id ? old : next));
      } else if (event === "SIGNED_OUT") {
        localStorage.removeItem(ownerKey);
        setAccount(null);
        void dismissNotifications();
      } else if (!demoStorage.getItem(demoKey)) {
        setAccount(isAuthReturn() ? null : cachedAccount());
      }
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);
  async function signOut() {
    if (account?.demo) {
      demoStorage.removeItem(demoKey);
      setAccount(null);
      void dismissNotifications();
      return;
    }
    const result = await backend?.auth.signOut({ scope: "local" });
    if (result?.error) {
      setError(result.error.message);
      return;
    }
    localStorage.removeItem(ownerKey);
    setAccount(null);
    void dismissNotifications();
  }
  return (
    <>
      {!ready ? (
        <StartupScreen message="Checking your sign-in…" />
      ) : account ? (
        <Suspense fallback={<StartupScreen message="Loading the app…" />}>
          <Journal
            key={account.id}
            account={account}
            signOut={() => void signOut()}
          />
        </Suspense>
      ) : (
        <SignIn
          openDemo={() => {
            const id = crypto.randomUUID();
            demoStorage.setItem(demoKey, id);
            setAccount({ id, demo: true, label: "Demo" });
          }}
        />
      )}
      {error && (
        <div className="toast" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}
