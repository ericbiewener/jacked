import "@fontsource-variable/urbanist/wght.css";
import "@fontsource-variable/doto/wght.css";
import { createRoot } from "react-dom/client";
import App from "./App";
import { androidApp } from "./native";
import "./style.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
if (import.meta.env.PROD && !androidApp && "serviceWorker" in navigator)
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(console.error);
  });
