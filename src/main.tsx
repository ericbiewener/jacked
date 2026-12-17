import "@fontsource-variable/urbanist/wght.css";
import "@fontsource-variable/doto/wght.css";
import { createRoot } from "react-dom/client";
import App from "./App";
import { androidApp } from "./native";
import "./style.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
if (!androidApp && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    // Development needs notification clicks without caching the Vite app.
    const worker = import.meta.env.PROD ? "/sw.js" : "/notifications.js";
    void navigator.serviceWorker.register(worker).catch(console.error);
  });
