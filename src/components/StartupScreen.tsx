import { useEffect, useState } from "react";
import { Brand } from "./Brand";

export function StartupScreen({
  message,
  error,
}: {
  message: string;
  error?: string;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="loading">
      <Brand />
      <p role={error ? "alert" : "status"}>{error || message}</p>
      {(error || slow) && (
        <button
          type="button"
          className="btn"
          onClick={() => window.location.reload()}
        >
          Retry
        </button>
      )}
    </main>
  );
}
