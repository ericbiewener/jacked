import { lazy, Suspense, useEffect, useState } from "react";
import { Brand } from "./components/Brand";
import { SignIn } from "./components/SignIn";
import { backend } from "./data/backend";
import { dismissNotification } from "./device";

const Journal = lazy(() => import("./Journal"));
export type Account = { id: string; demo: boolean; label: string };
const demoKey = "jacked.demo",
  ownerKey = "jacked.last-account";
function stored(key: string): Account | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
export default function App() {
  const [account, setAccount] = useState<Account | null>(() => {
    const demo = sessionStorage.getItem(demoKey);
    return demo
      ? { id: demo, demo: true, label: "Demo" }
      : !navigator.onLine
        ? stored(ownerKey)
        : null;
  });
  const [ready, setReady] = useState(!backend || !!account),
    [error, setError] = useState("");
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
        sessionStorage.removeItem(demoKey);
        setAccount((old) => (old?.id === next.id ? old : next));
      } else if (event === "SIGNED_OUT") {
        localStorage.removeItem(ownerKey);
        setAccount(null);
        void dismissNotification();
      } else if (!sessionStorage.getItem(demoKey)) {
        setAccount(!navigator.onLine ? stored(ownerKey) : null);
      }
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);
  async function signOut() {
    if (account?.demo) {
      sessionStorage.removeItem(demoKey);
      setAccount(null);
      void dismissNotification();
      return;
    }
    const result = await backend?.auth.signOut({ scope: "local" });
    if (result?.error) {
      setError(result.error.message);
      return;
    }
    localStorage.removeItem(ownerKey);
    setAccount(null);
    void dismissNotification();
  }
  return (
    <>
      {!ready ? (
        <main className="loading">
          <Brand />
          <p>Opening your journal…</p>
        </main>
      ) : account ? (
        <Suspense
          fallback={
            <main className="loading">
              <Brand />
              <p>Opening your journal…</p>
            </main>
          }
        >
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
            sessionStorage.setItem(demoKey, id);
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
