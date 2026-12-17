import React from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import App from "./App";
import "./style.css";

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/service-worker.js').catch((error: unknown) => {
    console.warn('Hush offline support could not be enabled.', error);
  });
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <Toaster position="top-center" toastOptions={{
      duration: 3500,
      error: { duration: 5000 },
      style: { background: "#211e37", color: "#fff", border: "1px solid rgba(255,255,255,.12)" },
    }} />
  </React.StrictMode>,
);
