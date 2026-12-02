import { ArrowUpRight, Dumbbell, History, Layers, Timer } from "lucide-react";
import { useState } from "react";
import { signInWithGoogle } from "../data/backend";
import { Brand } from "./Brand";
export function SignIn({ openDemo }: { openDemo: () => void }) {
  const [error, setError] = useState(
      () =>
        new URLSearchParams(location.search).get("error_description") ??
        new URLSearchParams(location.hash.slice(1)).get("error_description") ??
        "",
    ),
    [busy, setBusy] = useState(false);
  async function login() {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="signin">
      <header>
        <Brand />
        <span className="app-descriptor">Strength training journal</span>
      </header>
      <main className="cover">
        <div className="cover-content">
          <h1>
            Training
            <br />
            <em>journal.</em>
          </h1>
          <p>
            Log your sets, repeat your routines, and see what you lifted last
            time.
          </p>
          <div className="cover-actions">
            <button
              type="button"
              className="btn google"
              onClick={login}
              disabled={busy}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 48 48"
                width="20"
                height="20"
              >
                <path
                  fill="#4285F4"
                  d="M44 24.5c0-1.4-.1-2.8-.4-4.2H24v8h11.2c-.5 2.6-2 4.8-4.2 6.3v5.2h6.8C41.8 36.2 44 30.9 44 24.5Z"
                />
                <path
                  fill="#34A853"
                  d="M24 45c5.6 0 10.3-1.8 13.8-5.2L31 34.6a12.6 12.6 0 0 1-18.8-6.7h-7v5.4A21 21 0 0 0 24 45Z"
                />
                <path
                  fill="#FBBC05"
                  d="M12.2 27.9a12.6 12.6 0 0 1 0-7.8v-5.4h-7a21 21 0 0 0 0 18.6Z"
                />
                <path
                  fill="#EA4335"
                  d="M24 11.4c3.1 0 5.8 1 8 3.1l6-6A20.5 20.5 0 0 0 24 3 21 21 0 0 0 5.2 14.7l7 5.4A12.6 12.6 0 0 1 24 11.4Z"
                />
              </svg>
              {busy ? "Opening Google…" : "Continue with Google"}
            </button>
            <button type="button" className="btn demo-link" onClick={openDemo}>
              Explore the local demo <ArrowUpRight />
            </button>
          </div>
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
        </div>
        <figure
          className="cover-showcase"
          aria-label="Example workout from the local demo"
        >
          <div className="preview-stack">
            <div className="preview-card">
              <div className="preview-photo">
                <span className="preview-badge">
                  <i />
                  Demo session
                </span>
              </div>
              <div className="preview-body">
                <div className="preview-heading">
                  <div>
                    <h2>Upper body</h2>
                    <small>3 exercises · 9 sets</small>
                  </div>
                  <span className="workout-ring">
                    <Dumbbell />
                  </span>
                </div>
                <dl className="preview-exercises">
                  <div>
                    <dt>Barbell bench press</dt>
                    <dd>100 lb</dd>
                  </div>
                  <div>
                    <dt>Seated cable row</dt>
                    <dd>80 lb</dd>
                  </div>
                  <div>
                    <dt>Overhead press</dt>
                    <dd>45 lb</dd>
                  </div>
                </dl>
              </div>
            </div>
            <div className="preview-time">
              <span>
                <Timer size={19} />
                Session time
              </span>
              <strong>
                42 <small>min</small>
              </strong>
            </div>
          </div>
        </figure>
      </main>
      <div className="cover-features">
        <span>
          <Layers />
          Reusable routines
        </span>
        <span>
          <Timer />
          Automatic rest timers
        </span>
        <span>
          <History />
          Offline workout history
        </span>
      </div>
    </div>
  );
}
