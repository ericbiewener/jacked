import { useEffect, useState } from "react";
import { Brand } from "./Brand";

export function StartupScreen({
  message,
  error,
  onRetry,
}: {
  message: string;
  error?: string;
  onRetry?: () => void;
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
      {(error || (slow && !onRetry)) && (
        <button
          type="button"
          className="btn"
          onClick={onRetry ?? (() => window.location.reload())}
        >
          Retry
        </button>
      )}
    </main>
  );
}
